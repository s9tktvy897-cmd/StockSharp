import dayLarge from "../assets/earth-day.jpg";
import daySmall from "../assets/earth-day-small.jpg";
import night from "../assets/earth-night.jpg";

const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;
/** Every pixel looks up which place on Earth it shows. The light comes from where the sun is now. */
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 middle; uniform float radius; uniform vec3 sun; uniform vec2 centre;
uniform sampler2D dayMap; uniform sampler2D nightMap;
out vec4 colour;
const float PI = 3.141592653589793;
vec4 look(sampler2D map, vec2 uv, vec2 dx, vec2 dy) { return textureGrad(map, uv, dx, dy); }
void main() {
  vec2 p = (gl_FragCoord.xy - middle) / radius;
  float far = length(p);
  vec3 outward = vec3(cos(centre.y) * cos(centre.x), cos(centre.y) * sin(centre.x), sin(centre.y));
  vec3 east = vec3(-sin(centre.x), cos(centre.x), 0.0);
  vec3 north = cross(outward, east);
  vec2 edge = far > 1.0 ? p / far : p;
  float z = sqrt(max(0.0, 1.0 - dot(edge, edge)));
  vec3 place = edge.x * east + edge.y * north + z * outward;
  float light = dot(place, sun);
  // Derivatives are taken before any branch; the jump at the date line is removed.
  vec2 uv = vec2(atan(place.y, place.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(place.z, -1.0, 1.0)) / PI);
  vec2 dx = dFdx(uv); vec2 dy = dFdy(uv);
  dx.x -= round(dx.x); dy.x -= round(dy.x);
  float lit = smoothstep(-0.25, 0.35, light);
  vec3 air = vec3(0.32, 0.58, 1.0);
  vec3 halo = air * exp(-(far - 1.0) * 26.0) * (0.10 + 0.55 * lit) * step(far, 1.4);
  if (far > 1.0 + 1.0 / radius) { colour = vec4(halo, 1.0); return; }
  vec3 dayColour = look(dayMap, uv, dx, dy).rgb;
  vec3 nightColour = look(nightMap, uv, dx, dy).rgb;
  float water = smoothstep(0.02, 0.12, dayColour.b - dayColour.r);
  vec3 shine = vec3(1.0, 0.92, 0.78) * pow(max(0.0, dot(reflect(-sun, place), outward)), 28.0) * 0.38 * water;
  float day = smoothstep(-0.10, 0.22, light);
  vec3 ground = pow(dayColour, vec3(0.86)) * (0.38 + 0.85 * max(light, 0.0)) + shine;
  vec3 dark = nightColour * 1.15 + dayColour * 0.17;
  vec3 result = mix(dark, ground, day);
  result += air * pow(1.0 - z, 3.0) * (0.06 + 0.62 * lit);
  colour = vec4(mix(result, halo, smoothstep(1.0 - 1.0 / radius, 1.0 + 1.0 / radius, far)), 1.0);
}`;

const load = (url: string) => new Promise<HTMLImageElement>((done, fail) => {
  const image = new Image();
  image.onload = () => done(image);
  image.onerror = () => fail(new Error("Kaart niet geladen"));
  image.src = url;
});
const direction = (lon: number, lat: number): [number, number, number] => {
  const [x, y] = [(lon * Math.PI) / 180, (lat * Math.PI) / 180];
  return [Math.cos(y) * Math.cos(x), Math.cos(y) * Math.sin(x), Math.sin(y)];
};

/** The Earth from the satellite pictures of NASA, drawn by the graphics chip. `ready` is false when that is not possible. */
export class Earth {
  ready = false;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly places: Record<string, WebGLUniformLocation | null> = {};
  private stopped = false;
  private readonly canvas: HTMLCanvasElement;
  private readonly onReady: () => void;
  private readonly lost = (e: Event) => { e.preventDefault(); this.ready = false; this.onReady(); };

  constructor(canvas: HTMLCanvasElement, small: boolean, onReady: () => void) {
    this.canvas = canvas;
    this.onReady = onReady;
    this.gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    canvas.addEventListener("webglcontextlost", this.lost);
    if (this.gl && this.build(this.gl)) void this.fill(this.gl, small).catch(() => {});
  }
  private build(gl: WebGL2RenderingContext): boolean {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, "corner");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    for (const name of ["middle", "radius", "sun", "centre", "dayMap", "nightMap"]) this.places[name] = gl.getUniformLocation(program, name);
    gl.uniform1i(this.places.dayMap!, 0);
    gl.uniform1i(this.places.nightMap!, 1);
    return true;
  }
  /** The small picture shows quickly; a large screen gets the sharp one after it. */
  private async fill(gl: WebGL2RenderingContext, small: boolean): Promise<void> {
    const [day, dark] = await Promise.all([load(daySmall), load(night)]);
    if (this.stopped) return;
    this.put(gl, 0, day);
    this.put(gl, 1, dark);
    this.ready = true;
    this.onReady();
    if (small || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return;
    const sharp = await load(dayLarge);
    if (this.stopped) return;
    this.put(gl, 0, sharp);
    this.onReady();
  }
  private put(gl: WebGL2RenderingContext, unit: number, image: HTMLImageElement): void {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const sharper = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharper) gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }
  draw(width: number, height: number, ratio: number, radius: number, lon: number, lat: number, sun: [number, number]): void {
    const { gl, canvas, places } = this;
    if (!gl || !this.ready) return;
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    gl.viewport(0, 0, w, h);
    gl.uniform2f(places.middle!, w / 2, h / 2);
    gl.uniform1f(places.radius!, radius * ratio);
    gl.uniform3f(places.sun!, ...direction(...sun));
    gl.uniform2f(places.centre!, (lon * Math.PI) / 180, (lat * Math.PI) / 180);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  stop(): void {
    this.stopped = true;
    this.ready = false;
    this.canvas.removeEventListener("webglcontextlost", this.lost);
  }
}
