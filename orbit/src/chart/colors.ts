/** The colours that are drawn on a canvas, where the style sheet does not reach. Keep them equal to base.css. */
export const COLOR = {
  up: "#4ab07c", down: "#e5625a", ink: "#a3a3a3", bright: "#ededed", accent: "#f7f7f7", soft: "#a6a6a6", violet: "#a893b5", gold: "#f0b429",
  grid: "rgba(255,255,255,0.045)", edge: "#222222", label: "#383838", clear: "rgba(0,0,0,0)",
} as const;
export const FONT = '"Libre Franklin Variable", "Helvetica Neue", Arial, sans-serif';
const RGB = { up: "74,176,124", down: "229,98,90", accent: "255,255,255", soft: "166,166,166" } as const;
export const fade = (name: keyof typeof RGB, alpha: number): string => `rgba(${RGB[name]},${alpha})`;
