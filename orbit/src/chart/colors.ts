/** The colours that are drawn on a canvas, where the style sheet does not reach. Keep them equal to base.css. */
export const COLOR = {
  up: "#26d3a4", down: "#ff5f7a", ink: "#aab8e0", bright: "#eaf0ff", accent: "#4f7dff", soft: "#8fb0ff", violet: "#b69cff", gold: "#ffc266",
  grid: "rgba(126,156,255,0.06)", edge: "rgba(126,156,255,0.18)", label: "#26397c", clear: "rgba(0,0,0,0)",
} as const;
export const FONT = '"Geist Variable", system-ui, sans-serif';
const RGB = { up: "38,211,164", down: "255,95,122", accent: "79,125,255", soft: "143,176,255" } as const;
export const fade = (name: keyof typeof RGB, alpha: number): string => `rgba(${RGB[name]},${alpha})`;
