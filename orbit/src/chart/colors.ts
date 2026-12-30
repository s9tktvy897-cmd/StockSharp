/** The colours that are drawn on a canvas, where the style sheet does not reach. Keep them equal to base.css. */
export const COLOR = {
  up: "#4ab07c", down: "#e5625a", ink: "#a8a398", bright: "#edeae3", accent: "#d8c3a0", soft: "#b8ab90", violet: "#a893b5", gold: "#d8b26a",
  grid: "rgba(255,248,235,0.045)", edge: "#22211f", label: "#3b3934", clear: "rgba(0,0,0,0)",
} as const;
export const FONT = '"Libre Franklin Variable", "Helvetica Neue", Arial, sans-serif';
const RGB = { up: "74,176,124", down: "229,98,90", accent: "216,195,160", soft: "184,171,144" } as const;
export const fade = (name: keyof typeof RGB, alpha: number): string => `rgba(${RGB[name]},${alpha})`;
