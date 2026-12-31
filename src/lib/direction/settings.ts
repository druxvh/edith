import type { Manual, Measured, Reference, Tone } from "../../types/direction";
import type { CaptionOverride, PresetId, ThemeOverride } from "../../types/timeline";
import { getPreset } from "../../remotion/presets";
import { readableOn } from "../../remotion/readable";
import { DEFAULT_FLOW } from "../edl/flow";
import { chromaOf, lightnessOf, rgbOf } from "./stills";

/** Turns what was measured into choices in Edith. A model that has looked at the references improves on these. */

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const round = (value: number, digits = 2) => Number(value.toFixed(digits));

/** A captions band of this height, as a share of the picture, holds letters of one line at this size. */
const SIZE_OF_BAND = 1.33;

const known = (references: Reference[]): Measured[] => references.flatMap((r) => (r.measured ? [r.measured] : []));
/** Only moving references say anything about rhythm. */
export const moving = (references: Reference[]): Measured[] => known(references).filter((m) => m.shots.length > 0);

/** An average that gives a long video more to say than a short one, and a picture a little. */
function average(list: Measured[], value: (m: Measured) => number | undefined): number | undefined {
  let [sum, weight] = [0, 0];
  for (const m of list) {
    const v = value(m);
    if (v === undefined) continue;
    const w = m.seen ? Math.max(10, m.seen) : 20;
    sum += v * w;
    weight += w;
  }
  return weight > 0 ? sum / weight : undefined;
}
export function toneAcross(references: Reference[]): Tone | undefined {
  // Pictures that were drawn say nothing about how footage should look.
  const filmed = known(references).filter((m) => m.flat < 0.9);
  if (filmed.length === 0) return undefined;
  const of = (key: keyof Tone) => round(average(filmed, (m) => m.tone[key])!, 3);
  return { brightness: of("brightness"), contrast: of("contrast"), saturation: of("saturation"), warmth: of("warmth"), tint: of("tint"), blacks: of("blacks"), whites: of("whites") };
}

/** The colour that stands out: one that was painted on, else the strongest there is. */
export function accentOf(references: Reference[]): string | undefined {
  const all = known(references);
  const painted = all.flatMap((m) => m.painted).filter((hex) => chromaOf(hex) > 0.09);
  if (painted.length > 0) return painted[0];
  const strongest = all.flatMap((m) => m.palette).sort((a, b) => chromaOf(b.hex) - chromaOf(a.hex))[0];
  return strongest && chromaOf(strongest.hex) > 0.12 ? strongest.hex : undefined;
}
function groundAcross(references: Reference[]): { hex: string; share: number } | undefined {
  const with_ = known(references).filter((m) => m.ground && m.flat > 0.03).sort((a, b) => b.flat - a.flat);
  return with_[0] && { hex: with_[0].ground!, share: with_[0].flat };
}

/** The look whose ground, type and temper come closest. */
function lookFor(references: Reference[]): PresetId {
  const ground = groundAcross(references);
  const changes = average(moving(references), (m) => m.changesPerMinute) ?? 0;
  if (ground) {
    const [r, , b] = rgbOf(ground.hex);
    const light = lightnessOf(ground.hex);
    if (chromaOf(ground.hex) > 0.11) return changes > 20 ? "high-energy-creator" : "swiss-grid";
    if (light > 0.8) return r - b > 22 ? "paper" : r - b > 6 ? "gallery" : "clean-saas-light";
    return light < 0.2 ? "keynote" : "editorial-dark";
  }
  if (changes > 28) return "high-energy-creator";
  const tone = toneAcross(references);
  return tone && tone.brightness > 0.52 ? "clean-saas-light" : "editorial-dark";
}

function themeFor(references: Reference[], look: PresetId): ThemeOverride | undefined {
  const accent = accentOf(references);
  const ground = groundAcross(references);
  const second = known(references).flatMap((m) => m.painted).find((hex) => hex !== accent && accent && chromaOf(hex) > 0.09 && hueApart(hex, accent) > 40);
  const theme: ThemeOverride = {
    ...(accent && { accent }),
    ...(second && { second }),
    ...(ground && { background: ground.hex, text: readableOn(ground.hex) }),
  };
  const own = getPreset(look).palette;
  if (theme.background?.toLowerCase() === own.background.toLowerCase()) delete theme.background;
  return Object.keys(theme).length > 0 ? theme : undefined;
}
export function hueApart(a: string, b: string): number {
  const hue = (hex: string) => { const [r, g, bl] = rgbOf(hex).map((v) => v / 255); const [top, low] = [Math.max(r, g, bl), Math.min(r, g, bl)]; if (top === low) return 0; const d = top - low; return ((top === r ? (g - bl) / d + 6 : top === g ? (bl - r) / d + 2 : (r - g) / d + 4) % 6) * 60; };
  const d = Math.abs(hue(a) - hue(b));
  return Math.min(d, 360 - d);
}

/** Captions that sit, and are as big and as bright, as those in the references. */
export function captionsFor(references: Reference[], look: PresetId): Manual["captions"] {
  const seen = known(references).find((m) => m.captions)?.captions;
  if (!seen) return { on: true, style: {} };
  const own = getPreset(look).captionStyle.fontSize;
  const style: CaptionOverride = {
    mode: seen.highlight ? "highlighter" : "plain",
    color: seen.color.toUpperCase(),
    ...(seen.highlight && { highlight: seen.highlight.toUpperCase() }),
    position: round(clamp(seen.y, 0.05, 0.95)),
    scale: round(clamp((seen.height * 1080 * SIZE_OF_BAND) / own, 0.5, 2.2)),
  };
  return { on: true, style };
}

/** How much closer the camera gets, how it moves, and how shots pass into each other. */
function rhythmFor(references: Reference[]): Pick<Manual, "flow" | "pace" | "camera" | "transitions"> {
  const videos = moving(references);
  if (videos.length === 0) return { flow: DEFAULT_FLOW, pace: "natural", camera: { moves: [], amount: 0.2 }, transitions: { often: "chapters", kinds: ["glide_blur", "fade"], sound: false } };
  const soft = average(videos, (m) => m.soft) ?? 0;
  const shot = average(videos, (m) => m.shot) ?? 4;
  const push = average(videos, (m) => m.push) ?? 0;
  const changes = average(videos, (m) => m.changesPerMinute) ?? 10;
  const motion = average(videos, (m) => m.motion) ?? 0;
  const seen = videos.reduce((sum, m) => sum + (m.seen ?? 0), 0) / 60;
  const count = (by: "melt" | "move") => videos.reduce((sum, m) => sum + m.shots.filter((s) => s.by === by).length, 0) / Math.max(0.2, seen);
  const [melts, moves] = [count("melt"), count("move")];
  return {
    flow: {
      ...DEFAULT_FLOW,
      // Inside one shot a hard cut is only ever a stumble, whatever the reference does between shots.
      change: soft >= 0.45 && melts >= moves ? "dissolve" : soft >= 0.12 ? "settle" : "cut",
      changeFrames: soft >= 0.45 ? 16 : 12,
      push: round(clamp(push, 0, 0.12), 3),
      least: shot < 1.4 ? 8 : DEFAULT_FLOW.least,
    },
    pace: shot > 6.5 ? "calm" : shot < 2.4 ? "tight" : "natural",
    camera: { moves: push > 0.015 ? [] : push < -0.015 ? ["pull_out"] : motion > 0.55 ? ["handheld"] : [], amount: 0.2 },
    transitions: {
      often: moves + melts > 6 ? "often" : moves + melts > 1.5 ? "sometimes" : changes > 0 && soft > 0.03 ? "chapters" : "never",
      kinds: moves >= melts && moves > 0 ? ["glide_blur", "depth_push", "whip"] : melts > 0 ? ["fade", "blur_fade"] : ["glide_blur"],
      sound: false,
    },
  };
}

/** Everything that can be set from measurements alone. */
export function manualFrom(references: Reference[]): Manual {
  const look = lookFor(references);
  const theme = themeFor(references, look);
  const tone = toneAcross(references);
  const videos = moving(references);
  const flat = average(videos, (m) => m.flat) ?? 0;
  const rhythm = rhythmFor(references);
  const sound = videos.find((m) => m.sound?.bed)?.sound;
  const bars = average(videos, (m) => m.bars ?? 0) ?? 0;
  const pace = rhythm.pace;
  return {
    look,
    ...(theme && { theme }),
    captions: captionsFor(references, look),
    colour: { match: tone ? 0.6 : 0, ...(tone && { tone }), look: tone && tone.saturation < 0.05 ? "silver" : "none", amount: tone && tone.saturation < 0.05 ? 1 : 0.7, grain: 0, vignette: 0 },
    ...rhythm,
    graphics: { amount: videos.length === 0 ? "balanced" : flat > 0.14 ? "rich" : flat > 0.03 ? "balanced" : "light", kinds: [], layouts: [] },
    music: { track: sound ? (pace === "calm" ? "soft-light" : pace === "tight" ? "forward" : "easy-walk") : null, volume: sound ? round(clamp(0.62 - (sound.voice - sound.between) / 70, 0.12, 0.6)) : 0.3 },
    bars: bars > 0.03 ? round(bars, 3) : 0,
  };
}
