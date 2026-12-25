import { zColor } from "@remotion/zod-types";
import { z } from "zod";

/**
 * Single source of truth for everything Edith stores, renders or accepts from a model.
 *
 * Two ideas are kept strictly apart:
 *  - *What* is on screen: `TimelineProject`, made of semantic beats and plain numbers.
 *  - *How* it looks: `PresetTheme`, referenced by id only.
 * Switching `activePresetId` therefore re-skins the whole video without touching a beat.
 */

const frame = z.number().int().nonnegative();
const duration = z.number().int().positive();

/* ------------------------------------------------------------------ */
/* Transcript                                                          */
/* ------------------------------------------------------------------ */

export const TranscriptWordSchema = z.object({
  word: z.string().min(1),
  /** Seconds from the start of the source video. */
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  confidence: z.number().min(0).max(1),
  isFiller: z.boolean(),
});
export type TranscriptWord = z.infer<typeof TranscriptWordSchema>;

/* ------------------------------------------------------------------ */
/* Visual theme                                                        */
/* ------------------------------------------------------------------ */

export const PresetIdSchema = z.enum([
  "editorial-dark",
  "clean-saas-light",
  "high-energy-creator",
]);
export type PresetId = z.infer<typeof PresetIdSchema>;

export const TransitionKindSchema = z.enum(["fade", "slide", "wipe", "push_cut"]);
export type TransitionKind = z.infer<typeof TransitionKindSchema>;

export const PresetThemeSchema = z.object({
  id: PresetIdSchema,
  name: z.string(),
  description: z.string(),
  palette: z.object({
    background: zColor(),
    surface: zColor(),
    surfaceBorder: zColor(),
    text: zColor(),
    mutedText: zColor(),
    accent: zColor(),
    /** Bars that are not the highlighted one. */
    chartMuted: zColor(),
    onAccent: zColor(),
    track: zColor(),
  }),
  fonts: z.object({
    heading: z.string(),
    body: z.string(),
    /** Used for large numerals: stats, chart values, percentages. */
    numeric: z.string(),
    headingWeight: z.number().int(),
    bodyWeight: z.number().int(),
    numericWeight: z.number().int(),
    headingTracking: z.string(),
    numericTracking: z.string(),
    uppercaseHeadings: z.boolean(),
  }),
  card: z.object({
    style: z.enum(["glass", "shadow", "solid"]),
    /** Pixels at 1080p; scaled with the composition. */
    radius: z.number().nonnegative(),
    blur: z.number().nonnegative(),
    shadow: z.string(),
  }),
  spring: z.object({
    damping: z.number().positive(),
    stiffness: z.number().positive(),
    mass: z.number().positive(),
  }),
  captionStyle: z.object({
    mode: z.enum(["underline", "pill", "pop"]),
    uppercase: z.boolean(),
    maxWords: z.number().int().positive(),
    fontSize: z.number().positive(),
    fontWeight: z.number().int(),
    color: zColor(),
    activeColor: zColor(),
    highlight: zColor(),
    stroke: z.boolean(),
  }),
  defaultTransition: TransitionKindSchema,
});
export type PresetTheme = z.infer<typeof PresetThemeSchema>;

/* ------------------------------------------------------------------ */
/* Overlay beats                                                       */
/* ------------------------------------------------------------------ */

export const StatCounterPropsSchema = z.object({
  value: z.number(),
  prefix: z.string().optional(),
  suffix: z.string().optional(),
  label: z.string(),
  sublabel: z.string().optional(),
});

export const BarChartPropsSchema = z.object({
  title: z.string(),
  /** Unit shown after every value, for example "%". */
  suffix: z.string().optional(),
  items: z
    .array(z.object({ label: z.string(), value: z.number() }))
    .min(1)
    .max(6),
});

export const DonutChartPropsSchema = z.object({
  title: z.string(),
  percentage: z.number().min(0).max(100),
  label: z.string(),
});

export const LowerThirdPropsSchema = z.object({
  heading: z.string(),
  subheading: z.string(),
});

export const ProgressStepsPropsSchema = z.object({
  title: z.string(),
  steps: z.array(z.string()).min(1).max(6),
  activeIndex: z.number().int().nonnegative(),
});

export const KineticQuotePropsSchema = z.object({
  quote: z.string(),
  accentWord: z.string().optional(),
});

export const BrollCardPropsSchema = z.object({
  title: z.string(),
  caption: z.string().optional(),
  /** An uploaded still. Without one the card shows a themed title plate. */
  imageSrc: z.string().optional(),
});

export const OVERLAY_TYPES = [
  "stat_counter",
  "bar_chart",
  "donut_chart",
  "lower_third",
  "progress_steps",
  "kinetic_quote",
  "broll_card",
] as const;
export const OverlayTypeSchema = z.enum(OVERLAY_TYPES);
export type OverlayType = z.infer<typeof OverlayTypeSchema>;

export const PlacementSchema = z.enum(["left", "center", "right"]);
export type Placement = z.infer<typeof PlacementSchema>;

const overlayBase = {
  id: z.string().min(1),
  startFrame: frame,
  durationInFrames: duration,
  placement: PlacementSchema,
};

export const OverlayBlockSchema = z.discriminatedUnion("type", [
  z.object({ ...overlayBase, type: z.literal("stat_counter"), props: StatCounterPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("bar_chart"), props: BarChartPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("donut_chart"), props: DonutChartPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("lower_third"), props: LowerThirdPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("progress_steps"), props: ProgressStepsPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("kinetic_quote"), props: KineticQuotePropsSchema }),
  z.object({ ...overlayBase, type: z.literal("broll_card"), props: BrollCardPropsSchema }),
]);
export type OverlayBlock = z.infer<typeof OverlayBlockSchema>;
export type OverlayOf<T extends OverlayType> = Extract<OverlayBlock, { type: T }>;
export type OverlayProps<T extends OverlayType> = OverlayOf<T>["props"];

/* ------------------------------------------------------------------ */
/* Timeline                                                            */
/* ------------------------------------------------------------------ */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 2;

/** A kept piece of the source video. Segments are always contiguous on the timeline. */
export const ARollSegmentSchema = z.object({
  id: z.string().min(1),
  startFrame: frame,
  durationInFrames: duration,
  /** First source frame shown by this segment. */
  sourceStartFrame: frame,
  zoom: z.number().min(MIN_ZOOM).max(MAX_ZOOM),
  /** Point kept in view when zooming or cropping, as a fraction of the source picture. */
  focusX: z.number().min(0).max(1),
  focusY: z.number().min(0).max(1),
});
export type ARollSegment = z.infer<typeof ARollSegmentSchema>;

/**
 * A transition lives on the cut *into* a segment, so it can never drift off a cut.
 * `preset` follows the active theme; any other value is a manual override.
 */
export const TransitionBlockSchema = z.object({
  id: z.string().min(1),
  toSegmentId: z.string().min(1),
  durationInFrames: duration,
  kind: z.union([z.literal("preset"), TransitionKindSchema]),
});
export type TransitionBlock = z.infer<typeof TransitionBlockSchema>;

export const CaptionWordSchema = z.object({
  text: z.string(),
  /** Frames relative to the start of the caption. */
  from: frame,
  to: frame,
});
export type CaptionWord = z.infer<typeof CaptionWordSchema>;

export const CaptionBlockSchema = z.object({
  id: z.string().min(1),
  startFrame: frame,
  durationInFrames: duration,
  words: z.array(CaptionWordSchema).min(1),
});
export type CaptionBlock = z.infer<typeof CaptionBlockSchema>;

export const TimelineProjectSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  fps: z.number().int().positive(),
  width: duration,
  height: duration,
  durationInFrames: duration,
  activePresetId: PresetIdSchema,
  aRollSrc: z.string(),
  sourceDurationInFrames: duration,
  aRollSegments: z.array(ARollSegmentSchema).min(1),
  overlays: z.array(OverlayBlockSchema),
  transitions: z.array(TransitionBlockSchema),
  captions: z.array(CaptionBlockSchema),
});
export type TimelineProject = z.infer<typeof TimelineProjectSchema>;

/* ------------------------------------------------------------------ */
/* AI Director output                                                  */
/* ------------------------------------------------------------------ */

/**
 * What the model may return: beats pinned to transcript word indexes, never frames,
 * never styling. Frames are worked out in code after silence trimming.
 */
const beatBase = {
  anchorWord: z
    .number()
    .int()
    .describe("Index of the transcript word where this beat should appear."),
  durationSeconds: z.number().describe("How long the graphic stays on screen, 3 to 7 seconds."),
  placement: PlacementSchema.describe("Side of the frame. Use center only for kinetic_quote."),
};

export const AiBeatSchema = z.discriminatedUnion("type", [
  z.object({ ...beatBase, type: z.literal("stat_counter"), props: StatCounterPropsSchema }),
  z.object({ ...beatBase, type: z.literal("bar_chart"), props: BarChartPropsSchema }),
  z.object({ ...beatBase, type: z.literal("donut_chart"), props: DonutChartPropsSchema }),
  z.object({ ...beatBase, type: z.literal("lower_third"), props: LowerThirdPropsSchema }),
  z.object({ ...beatBase, type: z.literal("progress_steps"), props: ProgressStepsPropsSchema }),
  z.object({ ...beatBase, type: z.literal("kinetic_quote"), props: KineticQuotePropsSchema }),
  z.object({ ...beatBase, type: z.literal("broll_card"), props: BrollCardPropsSchema.omit({ imageSrc: true }) }),
  z.object({
    type: z.literal("punch_zoom"),
    anchorWord: z.number().int().describe("First word covered by the zoom."),
    endWord: z.number().int().describe("Last word covered by the zoom."),
    scale: z.number().describe("1.08 for a subtle push, up to 1.3 for strong emphasis."),
  }),
  z.object({
    type: z.literal("transition"),
    anchorWord: z.number().int().describe("First word of the new section."),
  }),
]);
export type AiBeat = z.infer<typeof AiBeatSchema>;

export const AiEditPlanSchema = z.object({
  title: z.string().describe("Short project title, at most 6 words."),
  beats: z.array(AiBeatSchema),
});
export type AiEditPlan = z.infer<typeof AiEditPlanSchema>;

/* ------------------------------------------------------------------ */
/* API contracts                                                       */
/* ------------------------------------------------------------------ */

export const TranscribeRequestSchema = z.object({
  src: z.string().min(1),
  durationInSeconds: z.number().positive(),
});

export const TranscribeResponseSchema = z.object({
  transcript: z.array(TranscriptWordSchema),
  /** `mock` means the words do not come from the uploaded video. */
  source: z.enum(["deepgram", "sample", "mock"]),
});
export type TranscribeResponse = z.infer<typeof TranscribeResponseSchema>;

export const AiEditRequestSchema = z.object({
  transcript: z.array(TranscriptWordSchema),
  activePresetId: PresetIdSchema,
  durationInFrames: duration,
  aRollSrc: z.string().default(""),
  title: z.string().optional(),
  /** Off when the transcript is only a stand-in, so real speech is never cut by fake timings. */
  trim: z.boolean().default(true),
});
export type AiEditRequest = z.input<typeof AiEditRequestSchema>;

export const AiEditResponseSchema = z.object({
  project: TimelineProjectSchema,
  director: z.enum(["model", "sample", "rules"]),
  stats: z.object({
    fillersRemoved: z.number().int(),
    silencesRemoved: z.number().int(),
    secondsRemoved: z.number(),
  }),
  notes: z.array(z.string()),
});
export type AiEditResponse = z.infer<typeof AiEditResponseSchema>;
