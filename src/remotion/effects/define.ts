import type { CSSProperties } from "react";
import type { Fields, Params } from "../graphics/define";

/**
 * An effect says what can be changed about it and how it looks on one frame. The editor builds
 * its form from the first, and the picture, the export and the library thumbnails all call the
 * second, so adding an effect takes one entry and no other code.
 */
export const EFFECT_CATEGORIES = ["Focus", "Light", "Colour", "Print", "Retro", "Movement", "Edges", "Graphics"] as const;
export type EffectCategory = (typeof EFFECT_CATEGORIES)[number];

/** What an effect can be put on: footage or a whole layer, a single graphic, or whatever is behind a block. */
export type Surface = "picture" | "graphic" | "area";

export interface EffectFrame {
  /** Strength now, from 0 to 1. At 0 an effect must change nothing. */
  k: number;
  /** Seconds since the block it is on began. */
  t: number;
  frame: number;
  on: Surface;
  /** One pixel of the 1080px design. */
  unit: number;
  width: number;
  height: number;
  /** Screen pixels for one pixel of the video: below 1 in a small preview, 1 or more in an export. */
  screen: number;
  /** Loudness of the voice from 0 to 1, on this frame or a few away from it. */
  voice: (offset?: number) => number;
  /** Turns a setting's colour, which may be one of the look's own, into red, green and blue from 0 to 1. */
  rgb: (color: string) => Rgb;
  /** The same as text for CSS. */
  css: (color: string) => string;
}
export type Rgb = [r: number, g: number, b: number];

export interface EffectLook {
  /** Steps in order: CSS filter functions, or SVG filter markup, which starts with "<". */
  filter?: string[];
  /** Drawn above the picture. */
  over?: CSSProperties[];
  /** Movement of the picture inside its frame. Not possible for whatever is behind a block. */
  transform?: string;
  /** Cut-outs. They also cut whatever earlier effects drew above the picture. */
  clip?: string;
  mask?: CSSProperties;
  /** Other styles for the box around the picture and the one inside it. */
  outer?: CSSProperties;
  inner?: CSSProperties;
}

export interface EffectDef<F extends Fields = Fields> {
  name: string;
  /** What it does, in one plain sentence. */
  about: string;
  category: EffectCategory;
  on: readonly Surface[];
  fields: F;
  /** Times a second that it can flash, so people can be warned. */
  flashes?: (params: Params<F>) => number;
  draw: (params: Params<F>, frame: EffectFrame) => EffectLook;
}
export const effect = <const F extends Fields>(def: EffectDef<F>): EffectDef => def as unknown as EffectDef;

export const EVERYWHERE = ["picture", "graphic", "area"] as const;
export const PICTURES = ["picture", "area"] as const;
