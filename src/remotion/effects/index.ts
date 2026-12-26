import type { Effect, Param } from "../../types/timeline";
import { resolveParams, type Fields } from "../graphics/define";
import * as colour from "./colour";
import type { EffectDef, Surface } from "./define";
import * as edges from "./edges";
import * as focus from "./focus";
import * as light from "./light";
import * as movement from "./movement";
import * as print from "./print";
import * as retro from "./retro";

/** Every effect by the name stored in a project. */
export const EFFECTS: Record<string, EffectDef> = {
  blur: focus.softBlur, motion_blur: focus.motionBlur, tilt_shift: focus.tiltShift, focus_spot: focus.focusSpot, sharpen: focus.sharpen, clarity: focus.detail, pixelate: focus.pixelate, dream_lens: focus.dreamLens,
  bloom: light.bloom, halation: light.halation, light_leaks: light.lightLeaks, sun_rays: light.sunRays, spotlight: light.spotlight, strobe: light.flash, neon_edges: light.neonEdges, brightness: light.exposure,
  duotone: colour.gradientMap, heat_map: colour.heatMap, posterise: colour.posterize, negative: colour.negative, colour_spin: colour.colourSpin, tint: colour.tint, split_tone: colour.splitTone, one_colour: colour.oneColour, green_screen: colour.greenScreen, drop_black: colour.dropBlack, black_white: colour.blackWhite, fill: colour.cover,
  halftone: print.halftone, dither: print.dither, sketch: print.sketch, comic: print.comic, ink: colour.ink, emboss: print.emboss, painted: print.painted, blueprint: print.blueprint,
  colour_fringe: retro.colourFringe, glitch: retro.glitch, worn_tape: retro.wornTape, old_monitor: retro.oldMonitor, film_grain: retro.filmGrain, old_film: retro.oldFilm, projector: retro.projector, scan_lines: retro.scanLines, static: retro.tvStatic, night_vision: retro.nightVision,
  wave: movement.wave, heat_haze: movement.heatHaze, underwater: movement.underwater, fluted_glass: movement.flutedGlass, frosted_glass: movement.frostedGlass, shake: movement.shake, voice_zoom: movement.voiceZoom, beat_zoom: movement.beatZoom, slow_drift: movement.drift, tilt_3d: movement.tilt3d, mirror: movement.mirror,
  vignette: edges.vignette, rounded_frame: edges.roundCorners, border: edges.border, soft_edges: edges.softEdges, crop: edges.crop,
  drop_shadow: edges.dropShadow, outline: edges.outline, glow: edges.glow, long_shadow: edges.longShadow, reflection: edges.reflection, see_through: edges.fade,
};

/** A project from a newer version may name an effect this one does not have. */
export const effectDef = (kind: string): EffectDef | undefined => (Object.hasOwn(EFFECTS, kind) ? EFFECTS[kind] : undefined);
export const effectName = (kind: string): string => effectDef(kind)?.name ?? "Unknown effect";
export const worksOn = (kind: string, on: Surface): boolean => effectDef(kind)?.on.includes(on) ?? false;
/** The settings to draw with: what was chosen where it fits, the defaults everywhere else. */
export const effectParams = (def: EffectDef, params: Record<string, Param>) => resolveParams(def as { fields: Fields } as Parameters<typeof resolveParams>[0], params);
/** Times a second that an effect flashes, or 0. */
export const flashesPerSecond = (effect: Effect): number => {
  const def = effectDef(effect.kind);
  if (!def || effect.off || effect.amount === 0) return 0;
  return Math.max(def.flashes?.(effectParams(def, effect.params) as never) ?? 0, effect.pace === "flicker" ? 4 * (effect.tempo ?? 1) : 0);
};
