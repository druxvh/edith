import { zColor } from "@remotion/zod-types";
import { z } from "zod";
import { AudioBlockSchema, CaptionOverrideSchema, LayerSchema, LookSchema, LOWER_THIRD_DESIGNS, OverlayBlockSchema, PlacementSchema, PresetIdSchema, StillSchema, StyleOverrideSchema, ThemeOverrideSchema, TransitionBlockSchema } from "./timeline";

/**
 * A brand template: everything the videos of one show have in common. It is made of ordinary
 * timeline blocks, so whatever can be made in the editor can be part of a template, and
 * everything it adds to a video stays editable there.
 *
 * Words in a template may hold a name in braces, which is filled in when it is applied:
 * {title}, {show}, {logo}, {host}, {role}, {date}, and on a chapter card {chapter} and {number}.
 */

/** What a transition of a template looks like. Where it goes is decided when it is applied. */
export const TemplateTransitionSchema = TransitionBlockSchema.omit({ id: true, toSegmentId: true, template: true });
export type TemplateTransition = z.infer<typeof TemplateTransitionSchema>;

/** Time of its own before or after the talk. Its blocks count their frames from its start. */
export const TemplatePartSchema = z.object({
  durationInFrames: z.number().int().min(6).max(3600),
  still: StillSchema,
  overlays: z.array(OverlayBlockSchema).max(30),
  audio: z.array(AudioBlockSchema).max(20),
  /** Out of the intro into the talk, or out of the talk into the outro. */
  transition: TemplateTransitionSchema.optional(),
});
export type TemplatePart = z.infer<typeof TemplatePartSchema>;

export const BrandTemplateSchema = z.object({
  id: z.string().min(1).max(60),
  name: z.string().min(1).max(60),
  updatedAt: z.number(),
  /** Name of the show, or of the person or company behind it. */
  show: z.string().max(80),
  /** Address of the logo, empty while there is none. */
  logo: z.string().max(300),
  /** Who is always there. In a video with a single voice, this is who gets the name strap. */
  host: z.object({ name: z.string().max(60), role: z.string().max(80) }).optional(),
  look: PresetIdSchema,
  theme: ThemeOverrideSchema.optional(),
  captions: CaptionOverrideSchema.optional(),
  /** Colour of the footage. */
  grade: LookSchema.optional(),
  /** Layers of its own, front to back, then sound. The blocks below name them. */
  layers: z.array(LayerSchema).max(20),
  intro: TemplatePartSchema.optional(),
  outro: TemplatePartSchema.optional(),
  /** A card in front of every chapter, with its title on it. */
  chapter: TemplatePartSchema.optional(),
  /** Graphics that stay on: the logo in the corner, a topic bar, a progress bar. */
  lasting: z.array(OverlayBlockSchema).max(12),
  /** Name straps, one for each person who has a name, the first time they speak. */
  names: z.object({ design: z.enum(LOWER_THIRD_DESIGNS), seconds: z.number().min(1).max(20), placement: PlacementSchema, style: StyleOverrideSchema.optional() }).optional(),
  /** Transitions where the talk jumps, on every so many of those cuts. */
  cuts: z.object({ transition: TemplateTransitionSchema, every: z.number().int().min(1).max(20) }).optional(),
  music: AudioBlockSchema.optional(),
  /** Colour of its card in lists. */
  color: zColor().optional(),
});
export type BrandTemplate = z.infer<typeof BrandTemplateSchema>;
