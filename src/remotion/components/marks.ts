import type { ANNOTATION_SHAPES } from "../../types/timeline";

export type Mark = (typeof ANNOTATION_SHAPES)[number];
/** What each drawn mark is called in the editor. */
export const MARK_NAMES: Record<Mark, string> = {
  circle: "Circle", box: "Box", underline: "Underline", arrow: "Arrow", cross: "Cross", bracket: "Brackets",
  check: "Tick", loop: "Curly arrow", wave: "Wavy line", double: "Two lines", scribble: "Scribble", highlight: "Highlighter", corners: "Corners", burst: "Rays", star: "Star", heart: "Heart",
};

const n = (value: number) => value.toFixed(1);

/** The mark as one line, drawn inside a box of this size. A little imperfect on purpose, so it reads as drawn by hand. */
export function markPath(shape: Mark, w: number, h: number, thickness: number): string {
  switch (shape) {
    case "circle": return `M ${w * 0.56} ${h * 0.02} C ${w * 0.1} ${-h * 0.05}, ${-w * 0.05} ${h * 0.4}, ${w * 0.05} ${h * 0.66} C ${w * 0.17} ${h * 1.03}, ${w * 0.74} ${h * 1.08}, ${w * 0.95} ${h * 0.66} C ${w * 1.08} ${h * 0.28}, ${w * 0.78} ${-h * 0.03}, ${w * 0.4} ${h * 0.05}`;
    case "box": return `M 0 ${h * 0.01} L ${w} 0 L ${w * 0.995} ${h} L ${w * 0.004} ${h * 0.995} Z`;
    case "underline": return `M 0 ${h * 0.5} C ${w * 0.3} ${h * 0.2}, ${w * 0.7} ${h * 0.25}, ${w} ${h * 0.42} C ${w * 0.7} ${h * 0.45}, ${w * 0.4} ${h * 0.6}, ${w * 0.16} ${h * 0.86}`;
    case "arrow": return `M 0 ${h} C ${w * 0.12} ${h * 0.35}, ${w * 0.5} ${h * 0.05}, ${w} ${h * 0.24} M ${w * 0.78} 0 L ${w} ${h * 0.24} L ${w * 0.8} ${h * 0.56}`;
    case "cross": return `M 0 0 L ${w} ${h} M ${w} 0 L 0 ${h}`;
    case "bracket": return `M ${w * 0.18} 0 L 0 0 L 0 ${h} L ${w * 0.18} ${h} M ${w * 0.82} 0 L ${w} 0 L ${w} ${h} L ${w * 0.82} ${h}`;
    case "check": return `M ${w * 0.02} ${h * 0.56} C ${w * 0.14} ${h * 0.66}, ${w * 0.26} ${h * 0.82}, ${w * 0.35} ${h * 0.98} C ${w * 0.5} ${h * 0.62}, ${w * 0.72} ${h * 0.24}, ${w * 0.99} ${h * 0.02}`;
    case "loop": return `M ${w * 0.02} ${h * 0.86} C ${w * 0.16} ${h * 0.34}, ${w * 0.42} ${h * 0.02}, ${w * 0.55} ${h * 0.2} C ${w * 0.68} ${h * 0.4}, ${w * 0.5} ${h * 0.72}, ${w * 0.39} ${h * 0.6} C ${w * 0.28} ${h * 0.46}, ${w * 0.56} ${h * 0.16}, ${w * 0.96} ${h * 0.42} M ${w * 0.84} ${h * 0.12} L ${w * 0.97} ${h * 0.43} L ${w * 0.74} ${h * 0.62}`;
    case "wave": {
      const waves = Math.max(2, Math.round(w / Math.max(40, h * 1.5)));
      const step = w / (waves * 2);
      return `M 0 ${n(h * 0.5)}` + Array.from({ length: waves * 2 }, (_, i) => `Q ${n((i + 0.5) * step)} ${n(i % 2 ? h * 1.02 : h * -0.02)} ${n((i + 1) * step)} ${n(h * 0.5)}`).join("");
    }
    case "double": return `M ${w * 0.01} ${h * 0.2} C ${w * 0.34} ${h * 0.04}, ${w * 0.7} ${h * 0.02}, ${w} ${h * 0.14} M ${w * 0.05} ${h * 0.88} C ${w * 0.36} ${h * 0.7}, ${w * 0.68} ${h * 0.7}, ${w * 0.93} ${h * 0.8}`;
    case "scribble": {
      const rows = Math.max(3, Math.min(14, Math.round(h / (thickness * 2.1))));
      return `M ${n(w * 0.04)} ${n(h * 0.06)}` + Array.from({ length: rows * 2 }, (_, i) => { const y = ((i + 1) / (rows * 2)) * h; const right = i % 2 === 0; return `C ${n(w * (right ? 0.4 : 0.66))} ${n(y - h * 0.08)}, ${n(w * (right ? 0.75 : 0.3))} ${n(y - h * 0.05)}, ${n(w * (right ? 0.97 - (i % 3) * 0.02 : 0.02 + (i % 4) * 0.018))} ${n(y)}`; }).join("");
    }
    case "highlight": return `M ${w * 0.01} ${h * 0.54} C ${w * 0.3} ${h * 0.48}, ${w * 0.7} ${h * 0.52}, ${w * 0.99} ${h * 0.47}`;
    case "corners": {
      const [a, b] = [Math.min(w, h) * 0.24, Math.min(w, h) * 0.24];
      return `M 0 ${n(b)} V 0 H ${n(a)} M ${n(w - a)} 0 H ${w} V ${n(b)} M ${w} ${n(h - b)} V ${h} H ${n(w - a)} M ${n(a)} ${h} H 0 V ${n(h - b)}`;
    }
    case "burst": return Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2 - Math.PI / 2; const near = i % 2 ? 0.7 : 0.62; return `M ${n(w / 2 + (Math.cos(a) * w * near) / 2)} ${n(h / 2 + (Math.sin(a) * h * near) / 2)} L ${n(w / 2 + (Math.cos(a) * w) / 2)} ${n(h / 2 + (Math.sin(a) * h) / 2)}`; }).join("");
    case "star": return `M${Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2 - Math.PI / 2; const r = i % 2 ? 0.21 : 0.52; return `${n(w / 2 + Math.cos(a) * w * r)} ${n(h * 0.53 + Math.sin(a) * h * r)}`; }).join("L")}Z`;
    case "heart": return `M ${w * 0.5} ${h * 0.98} C ${w * 0.08} ${h * 0.66}, ${-w * 0.06} ${h * 0.36}, ${w * 0.1} ${h * 0.12} C ${w * 0.24} ${-h * 0.06}, ${w * 0.44} ${h * 0.02}, ${w * 0.5} ${h * 0.26} C ${w * 0.56} ${h * 0.02}, ${w * 0.76} ${-h * 0.06}, ${w * 0.9} ${h * 0.12} C ${w * 1.06} ${h * 0.36}, ${w * 0.92} ${h * 0.66}, ${w * 0.5} ${h * 0.98} Z`;
  }
}
