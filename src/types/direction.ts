import { z } from "zod";
import { DENSITIES, DirectorRequestSchema } from "../lib/ai/providers";
import { CameraMoveSchema, CaptionOverrideSchema, FlowSchema, LookSchema, PaceSchema, PresetIdSchema, StageSchema, ThemeOverrideSchema, TransitionKindSchema } from "./timeline";

/**
 * A direction is how a video should feel, taken from videos and pictures someone likes and kept as a
 * preset. It has three parts: what was measured in the references, what was understood about them, and
 * the choices in Edith that follow from both. The choices are what an edit uses, and all of them can be
 * changed by hand.
 */

const seconds = z.number().nonnegative();
const share = z.number().min(0).max(1);
const Hex = z.string().regex(/^#[0-9a-f]{6}$/i);

/** How one shot gave way to the next: at once, by melting into it, or by moving. */
export const PASSES = ["cut", "melt", "move"] as const;
export const ShotSchema = z.object({
  at: seconds,
  seconds,
  /** The colour of the shot as a whole. */
  color: Hex,
  /** How it came in. The first one has nothing before it. */
  by: z.enum(PASSES).optional(),
});
export type Shot = z.infer<typeof ShotSchema>;

/** Colour as numbers that can be compared with another recording, each from 0 to 1 unless it says otherwise. */
export const ToneSchema = z.object({
  brightness: share,
  contrast: share,
  saturation: share,
  /** From -1, blue, to 1, orange. */
  warmth: z.number().min(-1).max(1),
  /** From -1, green, to 1, magenta. */
  tint: z.number().min(-1).max(1),
  /** How dark the darkest parts are, and how bright the brightest. Lifted blacks look like film. */
  blacks: share,
  whites: share,
});
export type Tone = z.infer<typeof ToneSchema>;

export const SwatchSchema = z.object({ hex: Hex, share });

/** What can be counted without understanding anything. */
export const MeasuredSchema = z.object({
  /** Length of the whole thing, and how much of it was looked at. A picture has neither. */
  seconds: seconds.optional(),
  seen: seconds.optional(),
  shots: z.array(ShotSchema).max(600),
  /** Seconds a shot usually lasts: half are shorter, half are longer. */
  shot: seconds.optional(),
  changesPerMinute: z.number().nonnegative().optional(),
  /** Of all changes, how many melt or move instead of cutting. */
  soft: share.optional(),
  /** Changes of picture within the same view of the same place, as when words were taken out. */
  jumps: share.optional(),
  /** How much the camera usually closes in during a shot, as a share of the picture. */
  push: z.number().min(-0.3).max(0.3).optional(),
  /** How much moves, from still to restless. */
  motion: share.optional(),
  tone: ToneSchema,
  palette: z.array(SwatchSchema).max(8),
  /** Strong colours that were painted on, as opposed to filmed. The first one is the accent. */
  painted: z.array(Hex).max(6).default([]),
  /** Time that belongs to flat, drawn pictures instead of filmed ones, and the ground they stand on. */
  flat: share,
  ground: Hex.optional(),
  /** Lettering that comes and goes low in the picture while people talk. */
  captions: z.object({ share, y: share, height: share, color: Hex, highlight: Hex.optional(), backdrop: Hex.optional() }).optional(),
  /** Black bars above and below. */
  bars: share.optional(),
  sound: z.object({
    /** Decibels below full scale, when someone talks and in between. */
    voice: z.number(),
    between: z.number(),
    /** Something plays under the talk. */
    bed: z.boolean(),
  }).optional(),
});
export type Measured = z.infer<typeof MeasuredSchema>;

export const REFERENCE_KINDS = ["video", "picture", "link"] as const;
export const ReferenceSchema = z.object({
  id: z.string().min(1).max(80),
  kind: z.enum(REFERENCE_KINDS),
  name: z.string().max(160),
  /** The page of a link. Files are not kept, only the stills below. */
  url: z.string().max(200).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  /** Moments worth seeing, as pictures this app has stored. */
  frames: z.array(z.object({ at: seconds.optional(), src: z.string().max(300) })).max(24),
  measured: MeasuredSchema.optional(),
  /** What someone who looked at it noticed, and when. */
  moments: z.array(z.object({ at: seconds.optional(), what: z.string().max(240) })).max(12).default([]),
});
export type Reference = z.infer<typeof ReferenceSchema>;
export const MAX_REFERENCES = 6;

export const HOW_OFTEN = ["never", "chapters", "sometimes", "often"] as const;
export const GRAPHIC_AMOUNTS = ["none", ...DENSITIES] as const;

/** The choices in Edith that make an edit feel like the references. */
export const ManualSchema = z.object({
  look: PresetIdSchema,
  theme: ThemeOverrideSchema.optional(),
  captions: z.object({ on: z.boolean(), style: CaptionOverrideSchema }),
  /** The colour to bring the footage to, and a look on top of it. */
  colour: z.object({ match: share, tone: ToneSchema.optional(), look: LookSchema, amount: share, grain: share, vignette: share }),
  /** How shots pass into each other. Left out, every cut is a hard one. */
  flow: FlowSchema.optional(),
  /** How much a first cut takes out. */
  pace: PaceSchema,
  camera: z.object({ moves: z.array(CameraMoveSchema).max(4), amount: share }),
  transitions: z.object({ often: z.enum(HOW_OFTEN), kinds: z.array(TransitionKindSchema).max(5), sound: z.boolean() }),
  graphics: z.object({ amount: z.enum(GRAPHIC_AMOUNTS), /** Kinds of graphic from the library that suit it, best first. */ kinds: z.array(z.string().max(40)).max(12), /** Where the speaker goes while one is on screen. */ layouts: z.array(StageSchema).max(4) }),
  music: z.object({ track: z.string().max(60).nullable(), volume: z.number().min(0).max(1) }),
  bars: z.number().min(0).max(0.2),
});
export type Manual = z.infer<typeof ManualSchema>;

/** What a direction decides. Someone may want only the captions of one video, and only the colours of another. */
export const PARTS = ["feel", "rhythm", "captions", "graphics", "sound"] as const;
export const PartSchema = z.enum(PARTS);
export type Part = z.infer<typeof PartSchema>;

const line = z.string().trim().min(1).max(240);
export const EditDirectionSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().max(60),
  updatedAt: z.number(),
  /** What it feels like, in a sentence or two. */
  summary: z.string().max(900),
  references: z.array(ReferenceSchema).max(MAX_REFERENCES),
  /** The model that read the references, or null when they were only measured. */
  readBy: z.string().max(200).nullable(),
  manual: ManualSchema,
  /** Parts of the manual that are followed. The others are left as they are in the video. */
  parts: z.array(PartSchema).default([...PARTS]),
  /** How such a video is put together, from the first second to the last. */
  shape: z.array(line).max(8),
  /** What to do, and what to stay away from, where a setting cannot say it. */
  rules: z.array(line).max(14),
  avoid: z.array(line).max(14),
});
export type EditDirection = z.infer<typeof EditDirectionSchema>;

/* ------------------------------------------------------------------ */
/* Asking                                                              */
/* ------------------------------------------------------------------ */

/** Pages of YouTube, which Google's models can watch by address. Nothing here ever fetches them. */
export const VIDEO_LINK = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})(?:[?&#/].*)?$/;
export const linkId = (address: string): string | null => VIDEO_LINK.exec(address.trim())?.[1] ?? null;
export const linkOf = (id: string): string => `https://www.youtube.com/watch?v=${id}`;

export const StudyRequestSchema = z.object({
  references: z.array(z.object({ id: z.string().min(1).max(80), kind: z.enum(REFERENCE_KINDS), name: z.string().max(160), src: z.string().max(300) })).min(1).max(MAX_REFERENCES),
  /** Who looks at them. Left out, they are only measured. */
  look: DirectorRequestSchema.optional(),
  /** What they are after. Everything when left out. */
  parts: z.array(PartSchema).min(1).optional(),
});
export type StudyRequest = z.input<typeof StudyRequestSchema>;

/** One line of the answer while the references are studied. */
export const StudyLineSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("doing"), text: z.string(), share: z.number().min(0).max(1).optional() }),
  z.object({ type: z.literal("reference"), reference: ReferenceSchema }),
  z.object({ type: z.literal("done"), direction: EditDirectionSchema.omit({ id: true, updatedAt: true }), /** Why nobody read them, when someone was asked to. */ problem: z.string().optional() }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);
export type StudyLine = z.infer<typeof StudyLineSchema>;
