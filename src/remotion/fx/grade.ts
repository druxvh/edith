import type { CSSProperties } from "react";
import type { Grade, Look } from "../../types/timeline";
import { hash } from "./noise";

interface Recipe {
  brightness?: number;
  contrast?: number;
  saturate?: number;
  sepia?: number;
  hue?: number;
  blur?: number;
  layers?: { background: string; blend: CSSProperties["mixBlendMode"]; opacity: number }[];
}

/** Colour looks. Each is a filter plus tinted layers, scaled together by one amount. */
const RECIPES: Record<Look, Recipe> = {
  none: {},
  punch: { contrast: 1.22, saturate: 1.35, brightness: 1.03 },
  warm_film: { contrast: 1.06, saturate: 1.08, sepia: 0.22, layers: [{ background: "#ff9a3c", blend: "soft-light", opacity: 0.35 }, { background: "#3a1d00", blend: "lighten", opacity: 0.35 }] },
  cool_steel: { contrast: 1.1, saturate: 0.75, layers: [{ background: "#3f7fd6", blend: "soft-light", opacity: 0.45 }] },
  teal_orange: { contrast: 1.14, saturate: 1.15, layers: [{ background: "linear-gradient(#0a7f8c, #ff8a3d)", blend: "soft-light", opacity: 0.55 }, { background: "#00303a", blend: "lighten", opacity: 0.4 }] },
  faded: { contrast: 0.82, saturate: 0.78, brightness: 1.08, layers: [{ background: "#5a5470", blend: "lighten", opacity: 0.4 }] },
  noir: { saturate: 0, contrast: 1.45, brightness: 0.92 },
  silver: { saturate: 0.12, contrast: 1.18, brightness: 1.08 },
  sunset: { saturate: 1.2, contrast: 1.05, layers: [{ background: "linear-gradient(200deg, #ff5f6d, #ffc371 60%, #7b2ff7)", blend: "soft-light", opacity: 0.6 }] },
  forest: { saturate: 0.92, contrast: 1.08, layers: [{ background: "#1f6b3a", blend: "soft-light", opacity: 0.5 }, { background: "#0b2413", blend: "lighten", opacity: 0.4 }] },
  dream: { brightness: 1.1, saturate: 1.12, contrast: 0.92, layers: [{ background: "radial-gradient(circle at 50% 35%, rgba(255,240,250,0.9), rgba(255,170,220,0.25) 60%, transparent)", blend: "screen", opacity: 0.32 }] },
  vhs: { contrast: 1.12, saturate: 1.45, brightness: 1.04, hue: -6, layers: [{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.3) 0 0.11%, transparent 0.11% 0.33%)", blend: "multiply", opacity: 0.7 }, { background: "linear-gradient(90deg, #ff2f6d, transparent 30% 70%, #28d7ff)", blend: "soft-light", opacity: 0.55 }] },
  golden_hour: { contrast: 1.08, saturate: 1.22, brightness: 1.04, sepia: 0.12, layers: [{ background: "linear-gradient(115deg, rgba(255,190,90,0.95), rgba(255,120,60,0.35) 45%, transparent 75%)", blend: "soft-light", opacity: 0.85 }, { background: "radial-gradient(ellipse at 8% 0%, rgba(255,214,140,0.75), transparent 48%)", blend: "screen", opacity: 0.5 }] },
  neon_night: { contrast: 1.24, saturate: 1.3, brightness: 0.88, layers: [{ background: "linear-gradient(100deg, #ff1f8f, #5b2bff 50%, #00d0ff)", blend: "soft-light", opacity: 0.75 }, { background: "#120a3a", blend: "lighten", opacity: 0.6 }] },
  clean: { contrast: 1.08, saturate: 1.1, brightness: 1.07 },
  matte: { contrast: 0.9, saturate: 0.86, brightness: 1.03, layers: [{ background: "#232a36", blend: "lighten", opacity: 0.75 }, { background: "#ffe9cf", blend: "multiply", opacity: 0.3 }] },
  bleach: { contrast: 1.5, saturate: 0.42, brightness: 1.06 },
  duotone: { saturate: 0, contrast: 1.2, brightness: 1.05, layers: [{ background: "#ff6a4d", blend: "multiply", opacity: 1 }, { background: "#1b2a8a", blend: "lighten", opacity: 1 }] },
};

export const NO_GRADE = { filter: undefined, layers: [] as CSSProperties[] };

const NOISE = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 1.6 -0.35'/></filter><rect width='220' height='220' filter='url(#n)'/></svg>`,
)}")`;

/** `unit` is one pixel of the 1080px design, so grain and blur look the same at any size. */
export function gradeLook(grade: Grade | undefined, frame: number, unit: number): { filter: string | undefined; layers: CSSProperties[] } {
  if (!grade) return NO_GRADE;
  const recipe = RECIPES[grade.look];
  const k = grade.lookAmount;
  const mix = (value: number | undefined, neutral: number) => (value === undefined ? neutral : neutral + (value - neutral) * k);

  const brightness = mix(recipe.brightness, 1) * (1 + grade.exposure * 0.6);
  const contrast = mix(recipe.contrast, 1) * (1 + grade.contrast * 0.6);
  const saturate = mix(recipe.saturate, 1) * (1 + grade.saturation);
  const sepia = mix(recipe.sepia, 0);
  const hue = mix(recipe.hue, 0);
  const blur = mix(recipe.blur, 0) + grade.blur * 40;

  const parts: string[] = [];
  if (Math.abs(brightness - 1) > 0.002) parts.push(`brightness(${brightness.toFixed(3)})`);
  if (Math.abs(contrast - 1) > 0.002) parts.push(`contrast(${contrast.toFixed(3)})`);
  if (Math.abs(saturate - 1) > 0.002) parts.push(`saturate(${Math.max(0, saturate).toFixed(3)})`);
  if (sepia > 0.002) parts.push(`sepia(${sepia.toFixed(3)})`);
  if (Math.abs(hue) > 0.05) parts.push(`hue-rotate(${hue.toFixed(2)}deg)`);
  if (blur > 0.05) parts.push(`blur(${(blur * unit).toFixed(2)}px)`);

  const layers: CSSProperties[] = (recipe.layers ?? []).map((layer) => ({ background: layer.background, mixBlendMode: layer.blend, opacity: layer.opacity * k }));
  const tone = (value: number, warm: string, cool: string) => {
    if (Math.abs(value) > 0.005) layers.push({ background: value > 0 ? warm : cool, mixBlendMode: "soft-light", opacity: Math.abs(value) * 0.75 });
  };
  tone(grade.temperature, "#ff8a1f", "#1f7bff");
  tone(grade.tint, "#ff2fd0", "#22d35e");
  if (grade.vignette > 0) {
    layers.push({ background: "radial-gradient(ellipse at 50% 50%, transparent 42%, rgba(0,0,0,0.92) 118%)", opacity: grade.vignette });
  }
  if (grade.grain > 0) {
    const step = Math.floor(frame / 2);
    const size = 330 * unit;
    layers.push({
      backgroundImage: NOISE,
      backgroundSize: `${size.toFixed(1)}px`,
      backgroundPosition: `${(hash(step) * size).toFixed(1)}px ${(hash(step + 77) * size).toFixed(1)}px`,
      mixBlendMode: "overlay",
      opacity: grade.grain * 0.85,
    });
  }
  return { filter: parts.length > 0 ? parts.join(" ") : undefined, layers };
}
