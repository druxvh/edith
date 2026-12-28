import type { PresetTheme, ThemeOverride, TimelineProject } from "../types/timeline";
import { getPreset } from "./presets";
import { faceOf, typeface } from "./typefaces";

/** How light a colour is to the eye, from 0 to 1. Anything but a plain hex colour counts as dark. */
export function lightness(color: string): number {
  const hex = /^#([0-9a-f]{6})/i.exec(color)?.[1];
  if (!hex) return 0;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return r * 0.299 + g * 0.587 + b * 0.114;
}
/** Black or white, whichever can be read on a colour. */
export const readableOn = (color: string) => (lightness(color) > 0.58 ? "#0B0C0F" : "#FFFFFF");

const HEADING = 700;
const known = new WeakMap<ThemeOverride, Map<string, PresetTheme>>();
/**
 * A look with someone's own colours and typefaces on it, worked out so that everything still
 * belongs together. The same input gives the same object, so stores and memos can compare it.
 */
export function themed(look: PresetTheme, own: ThemeOverride | undefined): PresetTheme {
  if (!own || Object.values(own).every((value) => value === undefined)) return look;
  const made = known.get(own) ?? new Map<string, PresetTheme>();
  known.set(own, made);
  const theme = made.get(look.id) ?? withOwn(look, own);
  made.set(look.id, theme);
  return theme;
}

function withOwn(look: PresetTheme, own: ThemeOverride): PresetTheme {
  const { accent, second, text, background, surface, heading, body, numeric, corners } = own;
  const glass = look.card.style === "glass";
  const palette: PresetTheme["palette"] = {
    ...look.palette,
    ...(accent && { accent, onAccent: readableOn(accent), chartMuted: `color-mix(in srgb, ${accent} 45%, ${look.palette.track})`, ...(look.card.style === "solid" && { surfaceBorder: accent }) }),
    ...(second && { second }),
    ...(text && { text, mutedText: `color-mix(in srgb, ${text} 72%, transparent)`, track: `color-mix(in srgb, ${text} 14%, transparent)` }),
    ...(background && { background }),
    // A ground of their own asks for cards of the same family, unless those were chosen too.
    ...(surface ? { surface } : background && !glass ? { surface: `color-mix(in srgb, ${background} 90%, #FFFFFF)` } : background && glass ? { surface: `color-mix(in srgb, ${background} 62%, transparent)` } : {}),
  };
  const figures = numeric ?? heading;
  return {
    ...look,
    palette,
    fonts: {
      ...look.fonts,
      ...(heading && { ...named("heading", heading, HEADING), headingTracking: "-0.02em" }),
      ...(body && named("body", body, look.fonts.bodyWeight)),
      ...(figures && { ...named("numeric", figures, HEADING), numericTracking: "-0.02em" }),
    },
    ...(corners !== undefined && { card: { ...look.card, radius: corners } }),
    ...(accent && { captionStyle: { ...look.captionStyle, highlight: accent, ...(look.captionStyle.mode === "pill" && { activeColor: readableOn(accent) }) } }),
  };
}
function named<K extends "heading" | "body" | "numeric">(part: K, id: NonNullable<ThemeOverride["heading"]>, weight: number) {
  const { fontFamily, fontWeight } = faceOf(id, weight);
  return { [part]: fontFamily, [`${part}Weight`]: fontWeight };
}

/** The look a video really has. */
export const themeOf = (project: Pick<TimelineProject, "activePresetId" | "theme">): PresetTheme => themed(getPreset(project.activePresetId), project.theme);

/** Fetches the typefaces someone chose for the whole video. Called by what draws it. */
export function fetchFaces(own: ThemeOverride | undefined, look: PresetTheme): void {
  if (!own) return;
  if (own.heading) typeface(own.heading, HEADING);
  if (own.body) for (const weight of [look.fonts.bodyWeight, 600]) typeface(own.body, weight);
  if (own.numeric ?? own.heading) typeface((own.numeric ?? own.heading)!, HEADING);
}
