import type { Tone } from "../../types/direction";
import type { Grade } from "../../types/timeline";
import { toneOf, type Still } from "./stills";

/**
 * Colour matching: finds the settings of Edith's own colour controls that bring one recording as close as
 * they can to the colours of another. It tries them on a few thousand pixels, with the same arithmetic the
 * picture goes through on screen.
 */
export type Match = Pick<Grade, "exposure" | "contrast" | "saturation" | "temperature" | "tint">;
const NOTHING: Match = { exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0 };

const WARM: [number, number, number] = [255, 138, 31];
const COOL: [number, number, number] = [31, 123, 255];
const MAGENTA: [number, number, number] = [255, 47, 208];
const GREEN: [number, number, number] = [34, 211, 94];

const clip = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);
/** Lays a colour over another the way "soft light" does in a browser. */
function soft(under: number, over: number): number {
  if (over <= 0.5) return under - (1 - 2 * over) * under * (1 - under);
  const d = under <= 0.25 ? ((16 * under - 12) * under + 4) * under : Math.sqrt(under);
  return under + (2 * over - 1) * (d - under);
}

/** What the colour controls make of some pixels. */
export function graded(pixels: Uint8Array, { exposure, contrast, saturation, temperature, tint }: Match): Uint8Array {
  const out = new Uint8Array(pixels.length);
  const [light, punch, colour] = [1 + exposure * 0.6, 1 + contrast * 0.6, 1 + saturation];
  const layers = [[temperature, WARM, COOL], [tint, MAGENTA, GREEN]].flatMap(([value, up, down]) => (Math.abs(value as number) > 0.005 ? [{ over: ((value as number) > 0 ? up : down) as [number, number, number], opacity: Math.abs(value as number) * 0.75 }] : []));
  for (let i = 0; i + 2 < pixels.length; i += 3) {
    let [r, g, b] = [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255];
    [r, g, b] = [clip(r * light), clip(g * light), clip(b * light)];
    [r, g, b] = [clip((r - 0.5) * punch + 0.5), clip((g - 0.5) * punch + 0.5), clip((b - 0.5) * punch + 0.5)];
    const y = 0.213 * r + 0.715 * g + 0.072 * b;
    [r, g, b] = [clip(y + (r - y) * colour), clip(y + (g - y) * colour), clip(y + (b - y) * colour)];
    for (const { over, opacity } of layers) {
      r += (soft(r, over[0] / 255) - r) * opacity;
      g += (soft(g, over[1] / 255) - g) * opacity;
      b += (soft(b, over[2] / 255) - b) * opacity;
    }
    out[i] = clip(r) * 255; out[i + 1] = clip(g) * 255; out[i + 2] = clip(b) * 255;
  }
  return out;
}

/** Further than this and it no longer looks like the same recording. */
const LIMITS: Record<keyof Match, [number, number]> = { exposure: [-0.5, 0.6], contrast: [-0.5, 0.5], saturation: [-1, 0.6], temperature: [-0.6, 0.6], tint: [-0.3, 0.3] };

function distance(tone: Tone, goal: Tone, m: Match): number {
  const d = (key: keyof Tone, weight: number) => ((tone[key] - goal[key]) * weight) ** 2;
  const effort = m.exposure ** 2 + m.contrast ** 2 + m.saturation ** 2 + m.temperature ** 2 + m.tint ** 2;
  return d("brightness", 1.7) + d("contrast", 1) + d("saturation", 1.3) + d("warmth", 1.1) + d("tint", 0.8) + d("blacks", 0.9) + d("whites", 0.4) + effort * 0.006;
}

/** The settings that bring `own` closest to `goal`, scaled by how strongly it should follow. */
export function matchColour(own: Still[], goal: Tone, strength: number): Match {
  if (own.length === 0 || strength <= 0) return NOTHING;
  const all = own.reduce((sum, s) => sum + s.data.length / 3, 0);
  const every = Math.max(1, Math.floor(all / 2400));
  const sample: number[] = [];
  let k = 0;
  for (const { data } of own) for (let i = 0; i + 2 < data.length; i += 3) if (k++ % every === 0) sample.push(data[i], data[i + 1], data[i + 2]);
  const pixels = Uint8Array.from(sample);
  const score = (m: Match) => distance(toneOf([{ data: graded(pixels, m), width: pixels.length / 3, height: 1 }]), goal, m);
  let best: Match = NOTHING;
  let least = score(best);
  // One control after another, first in big steps and then in small ones around the best so far.
  for (const reach of [1, 0.4, 0.15]) {
    for (const key of ["exposure", "contrast", "saturation", "temperature", "tint", "exposure"] as const) {
      const [low, high] = LIMITS[key];
      const middle = best[key];
      for (let step = -5; step <= 5; step++) {
        const value = Math.max(low, Math.min(high, middle + (step / 5) * reach * (high - low) * 0.5));
        const tried = { ...best, [key]: value };
        const s = score(tried);
        if (s < least - 1e-6) [best, least] = [tried, s];
      }
    }
  }
  const scaled = (value: number) => { const v = Number((value * strength).toFixed(2)); return Math.abs(v) < 0.02 ? 0 : v; };
  return { exposure: scaled(best.exposure), contrast: scaled(best.contrast), saturation: scaled(best.saturation), temperature: scaled(best.temperature), tint: scaled(best.tint) };
}
