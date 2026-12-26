import { effectDef } from "../../remotion/effects";
import { EFFECT_CATEGORIES, type EffectCategory, type Surface } from "../../remotion/effects/define";
import type { EffectPace, OverlayProps, Param } from "../../types/timeline";
import type { EffectSeed } from "../edl/effects-edit";

/**
 * Ready-made effects. Most are one effect with settings that look good at once. Mixes stack a
 * few, and area effects come with a shape of their own that can be dragged over a face or a name.
 */
export const EFFECT_GROUPS = ["Mixes", ...EFFECT_CATEGORIES.slice(0, -1), "Areas", "Graphics"] as const;
export type EffectGroup = (typeof EFFECT_GROUPS)[number];

export interface EffectTemplate {
  id: string;
  name: string;
  about: string;
  group: EffectGroup;
  seeds: EffectSeed[];
  /** Set when it only makes sense on part of the picture. */
  area?: Partial<OverlayProps<"adjustment">>;
  /** What every effect in it can be put on. */
  on: Surface[];
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const surfacesOf = (seeds: EffectSeed[]): Surface[] => (["picture", "graphic", "area"] as const).filter((s) => seeds.every((seed) => effectDef(seed.kind)?.on.includes(s)));

const template = (group: EffectGroup, name: string, about: string, seeds: EffectSeed[], area?: EffectTemplate["area"]): EffectTemplate => ({ id: `effect-${slug(group)}-${slug(name)}`, name, about, group, seeds, area, on: area ? ["area"] : surfacesOf(seeds) });

type More = { name?: string; about?: string; amount?: number; pace?: EffectPace; tempo?: number };
/** One effect, as it comes or with other settings and a name of its own. */
const one = (kind: string, params: Record<string, Param> = {}, { name, about, ...seed }: More = {}): EffectTemplate => {
  const def = effectDef(kind)!;
  return template(def.category as Exclude<EffectCategory, "Areas">, name ?? def.name, about ?? def.about, [{ kind, params, ...seed }]);
};
const mix = (name: string, about: string, seeds: EffectSeed[]) => template("Mixes", name, about, seeds);
const area = (name: string, about: string, seeds: EffectSeed[], shape: EffectTemplate["area"]) => template("Areas", name, about, seeds, shape);

export const EFFECT_TEMPLATES: EffectTemplate[] = [
  mix("Cinema", "Teal shadows, warm lights, glowing lamps and fine grain.", [{ kind: "split_tone", params: {} }, { kind: "halation", params: { strength: 0.9 } }, { kind: "film_grain", params: { strength: 0.35 } }, { kind: "vignette", params: { strength: 0.5 } }]),
  mix("Neon city", "Violet and cyan light with split colours.", [{ kind: "split_tone", params: { shadows: "#3A12B8", lights: "#25E0FF", strength: 0.8 } }, { kind: "bloom", params: { strength: 1.3, color: "#FF7BE5" } }, { kind: "colour_fringe", params: { offset: 6 } }]),
  mix("Home video", "A family tape from the nineties.", [{ kind: "worn_tape", params: { wear: 0.35 } }, { kind: "projector", params: { margin: 34, round: 60 } }]),
  mix("Silent film", "Black and white, scratched and trembling.", [{ kind: "black_white", params: { contrast: 1.3, warmth: 0.5 } }, { kind: "old_film", params: { age: 0.8, scratches: 0.7 } }]),
  mix("Security camera", "Cold, grey and noisy.", [{ kind: "black_white", params: { lens: "green", contrast: 1.2 } }, { kind: "scan_lines", params: { gap: 5, dark: 0.35 } }, { kind: "static", params: { solid: 0.09 } }, { kind: "vignette", params: {} }]),
  mix("Memory", "Soft, warm and far away.", [{ kind: "dream_lens", params: { glow: 0.7 } }, { kind: "light_leaks", params: { speed: 0.4 }, amount: 0.8 }, { kind: "soft_edges", params: { feather: 60 } }]),
  mix("Music video", "Kicks on the beat, leaks of light, split colours.", [{ kind: "beat_zoom", params: {} }, { kind: "light_leaks", params: { first: "#FF2E7E", second: "#5B4BFF", speed: 1.4 } }, { kind: "colour_fringe", params: { offset: 8 }, pace: "pulse", tempo: 1 }]),
  mix("Bad signal", "The connection is about to drop.", [{ kind: "glitch", params: { often: 0.65 } }, { kind: "scan_lines", params: { drift: 0.6 } }, { kind: "colour_fringe", params: { offset: 5, shiver: 0.8 } }]),
  mix("Arcade", "Big pixels on an old monitor.", [{ kind: "posterise", params: { levels: 6, vivid: 1.6 } }, { kind: "pixelate", params: { size: 16 } }, { kind: "old_monitor", params: {} }]),
  mix("Magazine", "Coarse dots and two inks.", [{ kind: "duotone", params: { dark: "#13213F", light: "#FF8F6B" } }, { kind: "halftone", params: { size: 9, keep: true, paper: "#FFE3D1" }, amount: 0.75 }]),
  mix("Tension", "The edges close in while the camera trembles.", [{ kind: "vignette", params: { strength: 0.95, size: 0.25 }, pace: "fade_in", tempo: 3 }, { kind: "shake", params: { strength: 5, speed: 1.6 } }, { kind: "brightness", params: { light: -0.18, contrast: 0.18 } }]),

  one("blur"), one("motion_blur"), one("tilt_shift"), one("focus_spot"), one("dream_lens"), one("sharpen"), one("clarity"), one("pixelate"),
  one("blur", { radius: 40 }, { name: "Comes into focus", about: "Starts blurred and clears within a second.", pace: "fade_out", tempo: 1 }),
  one("blur", { radius: 40 }, { name: "Loses focus", about: "Ends in a blur.", pace: "fade_in", tempo: 1.2 }),

  one("bloom"), one("halation"), one("light_leaks"),
  one("light_leaks", { first: "#3B82FF", second: "#22E0C8", speed: 0.5 }, { name: "Cool leaks", about: "Blue and green light drifts in from the sides." }),
  one("sun_rays"), one("spotlight"),
  one("spotlight", { size: 0.5, wander: 0.8 }, { name: "Search light", about: "A pool of light that wanders over a dark picture." }),
  one("neon_edges"), one("neon_edges", { color: "#FF4FD8", keep: 0.04, strength: 1.8 }, { name: "Only outlines", about: "Pink lines on black, nothing else." }),
  one("brightness"), one("brightness", { light: 0.4 }, { name: "Glows with the voice", about: "Brightens whenever someone speaks.", pace: "voice" }),
  one("strobe"),

  one("duotone"), one("duotone", { dark: "#0B1D51", middle: "#D7263D", light: "#FFE8C2", three: true }, { name: "Tritone", about: "Three colours, from shadows to lights." }),
  one("split_tone"), one("one_colour"), one("tint"), one("black_white"),
  one("black_white", { lens: "red", contrast: 1.45 }, { name: "Hard black and white", about: "Through a red filter, with deep blacks." }),
  one("heat_map"), one("heat_map", { palette: "infrared" }, { name: "Infrared", about: "Pinks and whites, as a sensor would see it." }), one("heat_map", { palette: "aurora" }, { name: "Aurora", about: "Night blue through to green." }), one("heat_map", { palette: "gold" }, { name: "Gold leaf", about: "Everything cast in metal." }),
  one("posterise"), one("negative"), one("colour_spin"), one("colour_spin", { turn: 0, speed: 1.2 }, { name: "Endless colours", about: "The hues never stop turning." }),
  one("green_screen"), one("drop_black"),

  one("halftone"), one("halftone", { keep: true, size: 11 }, { name: "Colour halftone", about: "Newspaper dots in full colour." }),
  one("comic"), one("sketch"), one("ink"), one("ink", { ink: "#0A2A6B", paper: "#FFD84D", level: 0.45 }, { name: "Two inks", about: "Navy on yellow, like a gig poster." }),
  one("dither"), one("dither", { tones: "4", pixel: 6, dark: "#0F380F", light: "#9BBC0F" }, { name: "Pocket console", about: "Four greens on a small screen." }),
  one("painted"), one("blueprint"), one("emboss"),

  one("worn_tape"), one("glitch"), one("glitch", { often: 1, tear: 260, split: 34 }, { name: "Heavy glitch", about: "Torn apart without a pause." }),
  one("colour_fringe"), one("colour_fringe", { offset: 14, shiver: 1 }, { name: "Shivering fringe", about: "Split colours that never sit still." }),
  one("old_monitor"), one("film_grain"), one("old_film"), one("projector"), one("scan_lines"), one("static"), one("night_vision"),

  one("shake"), one("shake", { feel: "rough", strength: 34, speed: 1.4, turn: 1.6 }, { name: "Impact", about: "A hard jolt that dies away.", pace: "fade_out", tempo: 0.8 }),
  one("slow_drift"), one("voice_zoom"), one("beat_zoom"), one("tilt_3d"), one("mirror"), one("wave"), one("heat_haze"), one("underwater"), one("fluted_glass"), one("frosted_glass"),

  one("vignette"), one("vignette", { color: "#FFFFFF", strength: 0.9, size: 0.5 }, { name: "White vignette", about: "Fades to white at the edges, for dreams and memories." }),
  one("rounded_frame"), one("border"), one("border", { style: "corners", width: 8, inset: 54 }, { name: "Corner marks", about: "Four bright corners, like a viewfinder." }),
  one("soft_edges"), one("crop"), one("crop", { left: 0, right: 0, top: 0.12, bottom: 0.12 }, { name: "Bars close in", about: "Cinema bars that slide in.", pace: "fade_in", tempo: 1 }),

  area("Blur a face", "Hides a face, a name or a number plate. Drag it into place, and key its position to follow.", [{ kind: "blur", params: { radius: 44 } }], { area: "ellipse", width: 420, height: 520, feather: 50 }),
  area("Pixelate a part", "The same with big blocks.", [{ kind: "pixelate", params: { size: 34 } }], { area: "box", width: 520, height: 320, feather: 0 }),
  area("Black bar", "Covers with a solid colour.", [{ kind: "fill", params: {} }], { area: "box", width: 620, height: 110, feather: 0 }),
  area("Light one part", "Everything outside goes dark and grey.", [{ kind: "brightness", params: { light: -0.55 } }, { kind: "black_white", params: {}, amount: 0.7 }], { area: "ellipse", width: 760, height: 620, feather: 160, inverted: true }),
  area("Blur the rest", "Keeps one part sharp.", [{ kind: "blur", params: { radius: 30 } }], { area: "ellipse", width: 820, height: 700, feather: 180, inverted: true }),
  area("Glass pane", "Fluted glass over part of the picture.", [{ kind: "fluted_glass", params: { rib: 46 } }], { area: "box", width: 700, height: 900, feather: 0 }),
  area("Colour window", "A tinted window that can be moved.", [{ kind: "duotone", params: {} }], { area: "box", width: 760, height: 760, feather: 0 }),

  one("drop_shadow"), one("outline"),
  template("Graphics", "Sticker", "A bold edge and a soft shadow.", [{ kind: "outline", params: { width: 12, color: "accent" } }, { kind: "drop_shadow", params: { distance: 14, softness: 18 } }]),
  one("glow"), one("glow", { size: 60, strength: 2 }, { name: "Neon sign", about: "A strong glow that flickers now and then.", pace: "flicker", tempo: 0.4 }),
  one("long_shadow"), one("reflection"), one("see_through"),
];

export const effectTemplate = (id: string): EffectTemplate | undefined => EFFECT_TEMPLATES.find((t) => t.id === id);
