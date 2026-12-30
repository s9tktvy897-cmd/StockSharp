export type Side = "left" | "right" | "top" | "bottom";
/** Place of each node in percent. Left and right are a column, top and bottom are one or two rows. */
export function places(count: number, side: Side): [x: number, y: number][] {
  return Array.from({ length: count }, (_, i): [number, number] => {
    if (side === "left" || side === "right") return [side === "left" ? 13 : 87, 50 + (i - (count - 1) / 2) * 11];
    const perRow = count > 4 ? Math.ceil(count / 2) : count;
    const row = Math.floor(i / perRow);
    const inRow = row === 0 ? perRow : count - perRow;
    const x = 50 + ((i % perRow) - (inRow - 1) / 2) * 24;
    return [x, side === "top" ? 5 + row * 12 : 95 - row * 12];
  });
}
