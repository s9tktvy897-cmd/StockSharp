import { crc32, deflateSync, inflateSync } from "node:zlib";

/**
 * Makes a PNG small, without a native library. Handles what logos use: 8 bits per channel, not interlaced.
 * Returns null for anything else, so the caller can do without the picture.
 */
const SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const MAX_SIDE = 2500;

function paeth(a: number, b: number, c: number): number {
  const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8);
  return out;
}

export function shrinkPng(file: Buffer, side: number): Buffer | null {
  try {
    if (!file.subarray(0, 8).equals(SIGNATURE)) return null;
    let [width, height, type] = [0, 0, 0];
    let [palette, clear] = [Buffer.alloc(0), Buffer.alloc(0)];
    const parts: Buffer[] = [];
    for (let at = 8; at + 8 <= file.length;) {
      const size = file.readUInt32BE(at);
      const name = file.toString("latin1", at + 4, at + 8);
      const data = file.subarray(at + 8, at + 8 + size);
      if (name === "IHDR") {
        [width, height, type] = [data.readUInt32BE(0), data.readUInt32BE(4), data[9]!];
        if (data[8] !== 8 || data[12] !== 0 || !CHANNELS[type] || !width || !height || width > MAX_SIDE || height > MAX_SIDE) return null;
      } else if (name === "PLTE") palette = Buffer.from(data);
      else if (name === "tRNS") clear = Buffer.from(data);
      else if (name === "IDAT") parts.push(data);
      else if (name === "IEND") break;
      at += size + 12;
    }
    const step = CHANNELS[type];
    if (!step || parts.length === 0) return null;
    const line = width * step;
    const raw = inflateSync(Buffer.concat(parts), { maxOutputLength: (line + 1) * height });
    if (raw.length !== (line + 1) * height) return null;
    // Undo the filter each line was packed with.
    const pixels = Buffer.alloc(line * height);
    for (let y = 0; y < height; y++) {
      const filter = raw[y * (line + 1)]!;
      if (filter > 4) return null;
      const [from, to] = [y * (line + 1) + 1, y * line];
      for (let x = 0; x < line; x++) {
        const left = x >= step ? pixels[to + x - step]! : 0;
        const above = y ? pixels[to + x - line]! : 0;
        const corner = y && x >= step ? pixels[to + x - line - step]! : 0;
        const guess = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? above : filter === 3 ? (left + above) >> 1 : paeth(left, above, corner);
        pixels[to + x] = raw[from + x]! + guess;
      }
    }
    const color = (i: number): [number, number, number, number] => {
      const p = i * step;
      const v = pixels[p]!;
      if (type === 3) return [palette[v * 3] ?? 0, palette[v * 3 + 1] ?? 0, palette[v * 3 + 2] ?? 0, clear[v] ?? 255];
      return step <= 2 ? [v, v, v, step === 2 ? pixels[p + 1]! : 255] : [v, pixels[p + 1]!, pixels[p + 2]!, step === 4 ? pixels[p + 3]! : 255];
    };
    // Each new pixel is the average of the block it stands for. The picture keeps its shape inside a square.
    const scale = Math.min(1, side / Math.max(width, height));
    const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
    const out = Buffer.alloc((side * 4 + 1) * side);
    const [padX, padY] = [Math.floor((side - w) / 2), Math.floor((side - h) / 2)];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let [r, g, b, a, n] = [0, 0, 0, 0, 0];
        const [x0, y0] = [Math.floor((x * width) / w), Math.floor((y * height) / h)];
        const [x1, y1] = [Math.max(x0 + 1, Math.floor(((x + 1) * width) / w)), Math.max(y0 + 1, Math.floor(((y + 1) * height) / h))];
        for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
          const [cr, cg, cb, ca] = color(j * width + i);
          r += cr * ca; g += cg * ca; b += cb * ca; a += ca; n++;
        }
        const to = (y + padY) * (side * 4 + 1) + 1 + (x + padX) * 4;
        if (a) { out[to] = Math.round(r / a); out[to + 1] = Math.round(g / a); out[to + 2] = Math.round(b / a); }
        out[to + 3] = Math.round(a / n);
      }
    }
    const head = Buffer.alloc(13);
    head.writeUInt32BE(side, 0);
    head.writeUInt32BE(side, 4);
    head[8] = 8;
    head[9] = 6;
    return Buffer.concat([SIGNATURE, chunk("IHDR", head), chunk("IDAT", deflateSync(out, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
  } catch {
    return null; // a broken file
  }
}
