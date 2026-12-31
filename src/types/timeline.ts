import { z } from "zod";
import { BriefSchema, DirectorRequestSchema } from "../lib/ai/providers";
import { SpeechEngineSchema } from "../lib/speech";
import { isColour } from "../lib/colour";

export const NOT_A_COLOUR = "Not a colour";
export const zColor = () => z.string().refine(isColour, NOT_A_COLOUR);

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
  /** Which voice this is, counting from 0, when whoever listened told the voices apart. */
  speaker: z.number().int().nonnegative().optional(),
});
export type TranscriptWord = z.infer<typeof TranscriptWordSchema>;

/* ------------------------------------------------------------------ */
/* Visual theme                                                        */
/* ------------------------------------------------------------------ */

export const PresetIdSchema = z.enum([
  "editorial-dark",
  "clean-saas-light",
  "high-energy-creator",
  "swiss-grid",
  "broadcast",
  "soft-studio",
  "keynote",
  "liquid-glass",
  "paper",
  "gallery",
]);
export type PresetId = z.infer<typeof PresetIdSchema>;

export const TRANSITION_KINDS = [
  // Dissolve
  "fade", "dip", "blur_fade", "glow", "luma",
  // Slide
  "slide", "push", "cover", "split", "strips",
  // Wipe
  "wipe", "soft_wipe", "clock", "iris", "diamond", "blinds", "checker", "zigzag",
  // Zoom
  "push_cut", "zoom_in", "zoom_out", "spin", "whip",
  // Stylised
  "glitch", "rgb_split", "shake", "flash", "light_leak", "color_panels", "shutter",
  // 3D
  "cube", "flip", "doors", "swing", "fold", "tumble", "carousel",
  // Digital
  "dither", "pixelate", "scanlines", "tiles", "slices", "datamosh",
  // Organic
  "ink", "liquid", "burn", "ripple", "smoke",
  // Shapes
  "circles", "hexagons", "star", "brush", "blocks",
  // Camera
  "crash_zoom", "dolly", "roll_through", "lens", "stretch",
  // Film and light
  "film_roll", "tv_off", "strobe", "spotlight", "mirror",
  // Modern
  "depth_push", "card_swap", "feed_swipe", "parallax", "glide_blur", "fluted", "glass_orb", "light_edge", "curve", "stairs", "gradient_wash", "shockwave", "focus_pull", "warp", "aperture", "snapshot", "paper_tear",
  // In pieces
  "reels", "ribbons", "tiles_fall", "melt", "dust", "video_wall", "echo_slide", "colour_echo", "shatter", "puzzle", "spiral",
  // Playful
  "shuffle", "jelly_push", "drop_in", "newspaper", "room", "zipper", "digital_rain", "tunnel", "heart", "bubbles", "chevrons", "speed_lines", "equalizer", "soundwave",
  // Shows and explainers
  "card_slide", "slit", "open_up", "bar_wipe", "mosaic", "stinger",
] as const;
export const TransitionKindSchema = z.enum(TRANSITION_KINDS);
export type TransitionKind = z.infer<typeof TransitionKindSchema>;

export const DirectionSchema = z.enum(["left", "right", "up", "down"]);
export type Direction = z.infer<typeof DirectionSchema>;

export const EASES = ["smooth", "linear", "ease_in", "ease_out", "snappy", "back", "bounce", "elastic", "glide", "swift", "spring", "anticipate"] as const;
export const EaseSchema = z.enum(EASES);
export type Ease = z.infer<typeof EaseSchema>;

/** Typefaces that can be chosen by hand. A look brings its own. */
export const TYPEFACE_IDS = [
  "geist", "inter-tight", "montserrat", "poppins", "space-grotesk", "funnel", "bricolage", "unbounded", "syne", "archivo-black", "anton", "bebas",
  "instrument-serif", "playfair", "caveat", "marker", "geist-mono", "doto",
] as const;
export const TypefaceSchema = z.enum(TYPEFACE_IDS);
export type TypefaceId = z.infer<typeof TypefaceSchema>;

export const CAPTION_MODES = [
  "underline", "pill", "pop", "karaoke", "box", "plain", "glow", "word",
  "highlighter", "stack", "bounce", "scatter", "typed", "outline", "gradient",
  "blur_in", "glass", "serif_mix", "spotlight", "roll", "chips", "magnet", "block",
] as const;
export const CaptionModeSchema = z.enum(CAPTION_MODES);
export type CaptionMode = z.infer<typeof CaptionModeSchema>;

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
    /** A second colour of someone's own. Looks do not have one. */
    second: zColor().optional(),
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
    mode: CaptionModeSchema,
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

/** Someone's own colours and typefaces on top of a look, for the whole video. Left out, a value follows the look. */
export const ThemeOverrideSchema = z.object({
  accent: zColor(),
  /** Used by the graphics that have a second colour of their own to choose. */
  second: zColor(),
  text: zColor(),
  background: zColor(),
  surface: zColor(),
  heading: TypefaceSchema,
  body: TypefaceSchema,
  numeric: TypefaceSchema,
  /** Corners of cards, in pixels of the 1080px design. */
  corners: z.number().min(0).max(80),
}).partial();
export type ThemeOverride = z.infer<typeof ThemeOverrideSchema>;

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
  layout: z.enum(["columns", "rows"]).optional(),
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

export const LOWER_THIRD_DESIGNS = ["bar", "boxed", "line", "tag", "split", "glass", "slanted", "drawn", "corners", "chip", "marker", "offset", "dot", "grand"] as const;
export const LowerThirdPropsSchema = z.object({
  heading: z.string(),
  subheading: z.string(),
  design: z.enum(LOWER_THIRD_DESIGNS).optional(),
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

export const TITLE_DESIGNS = ["center", "block", "outline", "stack", "minimal", "half", "framed", "cinema", "poster", "echo", "band", "rules"] as const;
export const TitleCardPropsSchema = z.object({
  eyebrow: z.string().optional(),
  title: z.string(),
  subtitle: z.string().optional(),
  design: z.enum(TITLE_DESIGNS).optional(),
});

export const TextPropsSchema = z.object({
  text: z.string(),
  /** Pixels on a 1080px short side. */
  size: z.number().min(12).max(400),
  align: z.enum(["left", "center", "right"]),
  font: z.enum(["heading", "body", "numeric"]),
  background: z.enum(["none", "solid", "blur"]),
  shadow: z.boolean(),
});

export const LineChartPropsSchema = z.object({
  title: z.string(),
  suffix: z.string().optional(),
  points: z.array(z.object({ label: z.string(), value: z.number() })).min(2).max(8),
});

export const ComparisonPropsSchema = z.object({
  title: z.string(),
  prefix: z.string().optional(),
  suffix: z.string().optional(),
  before: z.object({ label: z.string(), value: z.number() }),
  after: z.object({ label: z.string(), value: z.number() }),
});

export const ChecklistPropsSchema = z.object({
  title: z.string(),
  items: z.array(z.string()).min(1).max(6),
  mark: z.enum(["check", "cross", "dot"]).optional(),
});

export const CalloutPropsSchema = z.object({
  text: z.string(),
  detail: z.string().optional(),
  arrow: z.enum(["none", "left", "right", "up", "down"]).optional(),
});

export const SocialPropsSchema = z.object({
  platform: z.string(),
  handle: z.string(),
  action: z.string(),
});

export const MessagePropsSchema = z.object({
  name: z.string(),
  text: z.string(),
  side: z.enum(["left", "right"]).optional(),
});

export const CountdownPropsSchema = z.object({
  from: z.number().int().min(1).max(60),
  label: z.string().optional(),
});

export const TypewriterPropsSchema = z.object({ text: z.string() });

export const MediaPropsSchema = z.object({
  src: z.string().optional(),
  kind: z.enum(["image", "video"]),
  /** `full` covers the speaker, `card` frames it in the look, `free` is a bare cut-out such as a logo. */
  fit: z.enum(["full", "card", "free"]),
  /** Width as a share of the frame, for card and free. */
  width: z.number().min(0.05).max(1),
  round: z.number().min(0).max(1).optional(),
  volume: z.number().min(0).max(2).optional(),
});

export const ANNOTATION_SHAPES = ["circle", "box", "underline", "arrow", "cross", "bracket", "check", "loop", "wave", "double", "scribble", "highlight", "corners", "burst", "star", "heart"] as const;
export const AnnotationPropsSchema = z.object({
  shape: z.enum(ANNOTATION_SHAPES),
  width: z.number().min(20).max(1800),
  height: z.number().min(10).max(1200),
  thickness: z.number().min(2).max(40),
});

/** A place on a map, how the camera looks at it, and for how long. */
export const MapStopSchema = z.object({
  name: z.string().max(80),
  /** A second line under the name. */
  note: z.string().max(120).optional(),
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-85).max(85),
  /** Where the camera looks, when the place itself is not to be in the middle. */
  view: z.object({ lng: z.number().min(-180).max(180), lat: z.number().min(-85).max(85) }).optional(),
  /** 0 is the whole world, 10 a city, 16 a street. */
  zoom: z.number().min(0).max(20),
  /** Degrees from straight down. */
  pitch: z.number().min(0).max(80),
  /** Degrees from north. */
  bearing: z.number().min(-360).max(360),
  /** Seconds the camera stays, and seconds it takes to get here. */
  hold: z.number().min(0).max(120),
  travel: z.number().min(0).max(120).optional(),
  /** The road from the stop before to this one, as an encoded line. Left out, it is the shortest way. */
  path: z.string().max(8000).optional(),
});
export type MapStop = z.infer<typeof MapStopSchema>;
export const MAX_STOPS = 12;

/**
 * Values a motion graphic's own controls can hold. What each one means, its limits and its
 * default live with the graphic (`src/remotion/graphics`), so adding one never touches this file.
 */
export const ParamSchema = z.union([
  z.string().max(2000),
  z.number(),
  z.boolean(),
  z.array(z.string().max(300)).max(16),
  z.array(z.object({ label: z.string().max(80), value: z.number() })).max(16),
  z.array(MapStopSchema).max(MAX_STOPS),
]);
export type Param = z.infer<typeof ParamSchema>;
export const MotionGraphicPropsSchema = z.object({
  kind: z.string().min(1).max(40),
  /** Only what differs from the graphic's defaults needs to be here. */
  params: z.record(z.string().max(40), ParamSchema),
});

/* ------------------------------------------------------------------ */
/* Effects                                                             */
/* ------------------------------------------------------------------ */

/** How an effect's strength behaves while it plays. */
export const EFFECT_PACES = ["steady", "fade_in", "fade_out", "fade_both", "pulse", "flicker", "voice"] as const;
export const EffectPaceSchema = z.enum(EFFECT_PACES);
export type EffectPace = z.infer<typeof EffectPaceSchema>;

/**
 * One effect in a stack. What it draws, its settings and their limits live with the effect
 * (`src/remotion/effects`), so a project from a newer version still opens with it left out.
 */
export const EffectSchema = z.object({
  id: z.string().min(1),
  kind: z.string().min(1).max(40),
  /** Switched off, with its settings kept. */
  off: z.boolean().optional(),
  /** Strength. At 0 the picture is untouched. */
  amount: z.number().min(0).max(1),
  pace: EffectPaceSchema.optional(),
  /** Seconds for a fade, speed for anything that repeats. */
  tempo: z.number().min(0.1).max(10).optional(),
  /** Only what differs from the effect's defaults needs to be here. */
  params: z.record(z.string().max(40), ParamSchema),
});
export type Effect = z.infer<typeof EffectSchema>;
export const MAX_EFFECTS = 12;
export const EffectsSchema = z.array(EffectSchema).max(MAX_EFFECTS);

/** Where a block of effects works. Boxes and ellipses can be moved, turned and keyed like any graphic. */
export const AREAS = ["frame", "box", "ellipse"] as const;
export type Area = (typeof AREAS)[number];
export const AdjustmentPropsSchema = z.object({
  area: z.enum(AREAS),
  /** Size of a box or an ellipse, in pixels of the 1080px design. */
  width: z.number().min(20).max(4000),
  height: z.number().min(20).max(4000),
  /** Softness of its edge. */
  feather: z.number().min(0).max(400),
  /** Works everywhere except inside the area. */
  inverted: z.boolean().optional(),
  fadeInFrames: z.number().int().min(0),
  fadeOutFrames: z.number().int().min(0),
});

/** What the AI Director may place. The rest are for people, from the library. */
export const AI_OVERLAY_TYPES = [
  "stat_counter",
  "bar_chart",
  "donut_chart",
  "lower_third",
  "progress_steps",
  "kinetic_quote",
  "broll_card",
] as const;

export const OVERLAY_TYPES = [
  ...AI_OVERLAY_TYPES,
  "title_card",
  "text",
  "line_chart",
  "comparison",
  "checklist",
  "callout",
  "social",
  "message",
  "countdown",
  "typewriter",
  "media",
  "annotation",
  "motion",
  "adjustment",
] as const;
export const OverlayTypeSchema = z.enum(OVERLAY_TYPES);
export type OverlayType = z.infer<typeof OverlayTypeSchema>;

export const PlacementSchema = z.enum(["left", "center", "right"]);
export type Placement = z.infer<typeof PlacementSchema>;

/** What the speaker's picture does: fill the frame, step aside, or shrink to a window. */
export const STAGES = ["full", "dim", "blur", "push", "left", "right", "frame", "corner", "circle"] as const;
export const StageSchema = z.enum(STAGES);
export type Stage = z.infer<typeof StageSchema>;

/* ------------------------------------------------------------------ */
/* Layers                                                              */
/* ------------------------------------------------------------------ */

export const LAYER_KINDS = ["graphics", "captions", "video", "sound"] as const;
export const LayerKindSchema = z.enum(LAYER_KINDS);
export type LayerKind = z.infer<typeof LayerKindSchema>;

export const LABELS = ["violet", "blue", "cyan", "green", "amber", "orange", "rose", "grey"] as const;
export const LabelSchema = z.enum(LABELS);
export type Label = z.infer<typeof LabelSchema>;

export const BLENDS = ["normal", "screen", "lighten", "multiply", "overlay", "soft-light", "difference"] as const;
export const BlendSchema = z.enum(BLENDS);
export type Blend = z.infer<typeof BlendSchema>;

const itemName = z.string().max(60);

/** What a layer is meant for. It only decides its icon, its hint and what lands on it by itself; anything may go on it. */
export const LAYER_ROLES = ["graphics", "text", "media", "effects", "music", "voice", "sound"] as const;
export const LayerRoleSchema = z.enum(LAYER_ROLES);
export type LayerRole = z.infer<typeof LayerRoleSchema>;

/**
 * One row of the timeline. The list runs from the front of the picture to the back, then
 * sound. There is always exactly one captions layer and one video layer.
 */
export const LayerSchema = z.object({
  id: z.string().min(1),
  kind: LayerKindSchema,
  name: itemName,
  role: LayerRoleSchema.optional(),
  label: LabelSchema.optional(),
  /** Not drawn, or for a sound layer not heard, in the preview and in exports. */
  hidden: z.boolean().optional(),
  /** On the video layer: silences the voice but keeps the picture. */
  muted: z.boolean().optional(),
  locked: z.boolean().optional(),
  /** While any layer is soloed, others of its sort step back. */
  solo: z.boolean().optional(),
  opacity: z.number().min(0).max(1).optional(),
  blend: BlendSchema.optional(),
  volume: z.number().min(0).max(2).optional(),
  /** On everything the layer holds, for the whole video. */
  effects: EffectsSchema.optional(),
  /** Row height in the timeline, in pixels. */
  height: z.number().int().min(20).max(200).optional(),
  /** Shown as a thin strip in the timeline, to save room. */
  folded: z.boolean().optional(),
});
export type Layer = z.infer<typeof LayerSchema>;

/* ------------------------------------------------------------------ */
/* Motion                                                              */
/* ------------------------------------------------------------------ */

export const KeyframeSchema = z.object({
  /** Frames from the start of the block. */
  frame,
  value: z.number(),
  /** How the value travels to the *next* keyframe. */
  ease: EaseSchema,
});
export type Keyframe = z.infer<typeof KeyframeSchema>;

export const TRANSFORM_KEYS = ["x", "y", "scale", "rotation", "opacity"] as const;
export type TransformKey = (typeof TRANSFORM_KEYS)[number];
export const TransformSchema = z.object({
  /** Offset from where the look places it, in pixels on a 1080px short side. */
  x: z.number(),
  y: z.number(),
  scale: z.number().min(0.05).max(8),
  /** Degrees. */
  rotation: z.number(),
  opacity: z.number().min(0).max(1),
});
export type Transform = z.infer<typeof TransformSchema>;

export const MOTION_KINDS = [
  "none", "fade", "rise",
  "blur_rise", "mask_up", "mask_side", "glide_in", "float_3d", "zoom_blur", "soft_wipe", "soft_circle", "flash_in", "squash", "page_open", "slant", "halftone",
  "drop", "from_left", "from_right", "zoom", "pop", "shrink", "blur",
  "wipe_right", "wipe_up", "center_out", "circle", "flip_x", "flip_y", "swing", "roll", "stamp", "glitch", "elastic_drop",
  "unfold", "slam", "spiral", "skate", "drift", "jelly", "scan", "flicker", "hinge", "diamond", "tilt_up", "whip",
  "blinds", "checker", "line_open", "stretch_in", "somersault", "pendulum", "parachute", "rocket", "stop_motion", "ghosts", "corner_grow", "barrel_roll", "ta_da", "double_pop", "land_and_grow",
] as const;
export const MotionKindSchema = z.enum(MOTION_KINDS);
export type MotionKind = z.infer<typeof MotionKindSchema>;

export const LOOP_KINDS = [
  "none", "levitate", "sway_3d", "shimmer", "push_in", "nudge", "boil", "hue",
  "float", "pulse", "breathe", "sway", "wiggle", "shake", "tilt", "spin", "blink",
  "bob", "orbit", "heartbeat", "swing", "glow", "flicker", "drift", "stutter",
  "voice_grow", "voice_glow", "voice_shake", "hop", "rubber", "spin_3d", "tick", "jello", "stomp", "lean", "dance", "soft_focus", "slow_pan", "ghosts",
] as const;
export const LoopKindSchema = z.enum(LOOP_KINDS);
export type LoopKind = z.infer<typeof LoopKindSchema>;

const motionEdge = z.object({
  kind: MotionKindSchema,
  durationInFrames: duration,
  ease: EaseSchema,
  /** How far it moves, turns or blurs. 1 is as designed. */
  amount: z.number().min(0).max(3).optional(),
  /** Comes from, or leaves to, the other side. */
  flip: z.boolean().optional(),
  /** Frames to wait before an entrance, or to be gone before the end. */
  wait: frame.optional(),
});
export type MotionEdge = z.infer<typeof motionEdge>;
/** Anything left out follows the look's own entrance and exit. */
export const MotionSchema = z.object({
  in: motionEdge.optional(),
  out: motionEdge.optional(),
  loop: z.object({ kind: LoopKindSchema, amount: z.number().min(0).max(1), /** Times as fast as usual. */ speed: z.number().min(0.1).max(5).optional() }).optional(),
});
export type Motion = z.infer<typeof MotionSchema>;

/** Per-graphic colours on top of the look. Left out, a colour keeps following the look. */
export const StyleOverrideSchema = z.object({
  accent: zColor().optional(),
  surface: zColor().optional(),
  text: zColor().optional(),
  font: TypefaceSchema.optional(),
});
export type StyleOverride = z.infer<typeof StyleOverrideSchema>;

/** Stays on for the whole video, or for all of the talk but not its intro and outro, however long that gets. */
export const LASTS = ["video", "talk"] as const;
export const LastsSchema = z.enum(LASTS);
export type Lasts = z.infer<typeof LastsSchema>;

const overlayBase = {
  id: z.string().min(1),
  /** What the editor calls it. Left out, it is named after its content. */
  name: itemName.optional(),
  startFrame: frame,
  durationInFrames: duration,
  placement: PlacementSchema,
  /** Id of the graphics layer it sits on. */
  layer: z.string().min(1),
  /** What the speaker's picture does while this is on screen. */
  stage: StageSchema.optional(),
  /** Captions wait while this is on screen, because it says the same. */
  hushes: z.boolean().optional(),
  transform: TransformSchema.optional(),
  keyframes: z.partialRecord(z.enum(TRANSFORM_KEYS), z.array(KeyframeSchema)).optional(),
  motion: MotionSchema.optional(),
  style: StyleOverrideSchema.optional(),
  effects: EffectsSchema.optional(),
  lasts: LastsSchema.optional(),
  template: z.string().max(60).optional(),
};

export const OverlayBlockSchema = z.discriminatedUnion("type", [
  z.object({ ...overlayBase, type: z.literal("stat_counter"), props: StatCounterPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("bar_chart"), props: BarChartPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("donut_chart"), props: DonutChartPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("lower_third"), props: LowerThirdPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("progress_steps"), props: ProgressStepsPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("kinetic_quote"), props: KineticQuotePropsSchema }),
  z.object({ ...overlayBase, type: z.literal("broll_card"), props: BrollCardPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("title_card"), props: TitleCardPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("text"), props: TextPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("line_chart"), props: LineChartPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("comparison"), props: ComparisonPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("checklist"), props: ChecklistPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("callout"), props: CalloutPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("social"), props: SocialPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("message"), props: MessagePropsSchema }),
  z.object({ ...overlayBase, type: z.literal("countdown"), props: CountdownPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("typewriter"), props: TypewriterPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("media"), props: MediaPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("annotation"), props: AnnotationPropsSchema }),
  z.object({ ...overlayBase, type: z.literal("motion"), props: MotionGraphicPropsSchema }),
  /** Nothing of its own to see: its effects change whatever is behind it. */
  z.object({ ...overlayBase, type: z.literal("adjustment"), props: AdjustmentPropsSchema }),
]);
export type OverlayBlock = z.infer<typeof OverlayBlockSchema>;
export type OverlayOf<T extends OverlayType> = Extract<OverlayBlock, { type: T }>;
export type OverlayProps<T extends OverlayType> = OverlayOf<T>["props"];

/* ------------------------------------------------------------------ */
/* Timeline                                                            */
/* ------------------------------------------------------------------ */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 2;

export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;

export const LOOKS = [
  "none", "punch", "warm_film", "cool_steel", "teal_orange", "faded", "noir", "silver", "sunset", "forest", "dream", "vhs",
  "golden_hour", "neon_night", "clean", "matte", "bleach", "duotone",
] as const;
export const LookSchema = z.enum(LOOKS);
export type Look = z.infer<typeof LookSchema>;

const amount = z.number().min(-1).max(1);
const strength = z.number().min(0).max(1);
/** Colour for one clip. Zero everywhere leaves the footage untouched. */
export const GradeSchema = z.object({
  look: LookSchema,
  lookAmount: strength,
  exposure: amount,
  contrast: amount,
  saturation: amount,
  temperature: amount,
  tint: amount,
  vignette: strength,
  grain: strength,
  blur: strength,
});
export type Grade = z.infer<typeof GradeSchema>;

export const CAMERA_MOVES = [
  "none", "push_in", "pull_out", "pan_left", "pan_right", "tilt_up", "tilt_down", "drift", "handheld", "snap_zoom", "beat_pulse", "impact_shake",
  "zoom_steps", "dutch", "swing_in", "earthquake", "orbit",
] as const;
export const CameraMoveSchema = z.enum(CAMERA_MOVES);
export type CameraMove = z.infer<typeof CameraMoveSchema>;

export const FRAMING_KEYS = ["zoom", "focusX", "focusY", "rotation"] as const;
export type FramingKey = (typeof FRAMING_KEYS)[number];

/** What a clip shows when nothing of the recording plays in it. */
export const StillSchema = z.object({
  /** Its ground. Left out, the look decides. */
  color: zColor().optional(),
  /** Source frame that is held still instead of a plain ground. */
  frame: frame.optional(),
});
export type Still = z.infer<typeof StillSchema>;

/** How one shot passes into the next where nobody put a transition. */
export const JOINS = ["cut", "dissolve", "settle", "blur", "glide"] as const;
export const JoinSchema = z.enum(JOINS);
export type Join = z.infer<typeof JoinSchema>;

/**
 * What keeps a video from feeling chopped up. It covers every change of picture: the cuts of the edit,
 * and the ones that were already in the recording because it was filmed with several cameras.
 */
export const FlowSchema = z.object({
  /** Between two pieces of the same shot, where words were taken out. */
  jump: JoinSchema,
  jumpFrames: z.number().int().min(2).max(30),
  /** Between two cameras or two people. */
  change: JoinSchema,
  changeFrames: z.number().int().min(2).max(45),
  /** How far the camera slowly moves in while a shot lasts, as a share of the picture. */
  push: z.number().min(0).max(0.2),
  /** Shots shorter than this many frames are flashes. A neighbour is shown instead of them. */
  least: z.number().int().min(0).max(60),
  /** Two graphics with the same layout keep it between them when they are this close, in frames. */
  settle: z.number().int().min(0).max(150),
});
export type Flow = z.infer<typeof FlowSchema>;

/** A kept piece of the source video. Segments are always contiguous on the timeline. */
export const ARollSegmentSchema = z.object({
  id: z.string().min(1),
  name: itemName.optional(),
  startFrame: frame,
  durationInFrames: duration,
  /** First source frame shown by this segment. */
  sourceStartFrame: frame,
  zoom: z.number().min(MIN_ZOOM).max(MAX_ZOOM),
  /** Point kept in view when zooming or cropping, as a fraction of the source picture. */
  focusX: z.number().min(0).max(1),
  focusY: z.number().min(0).max(1),
  /** Source frames played per timeline frame. */
  speed: z.number().min(MIN_SPEED).max(MAX_SPEED).optional(),
  /** 1 is the recorded level. */
  volume: z.number().min(0).max(2).optional(),
  rotation: z.number().min(-180).max(180).optional(),
  mirrored: z.boolean().optional(),
  grade: GradeSchema.optional(),
  move: z.object({ kind: CameraMoveSchema, amount: strength }).optional(),
  /** How the shot before passes into this one. Left out, it is as in the rest of the video. */
  join: JoinSchema.optional(),
  /** How the speaker sits in the frame during this clip, when no graphic asks for something else. */
  stage: StageSchema.optional(),
  effects: EffectsSchema.optional(),
  keyframes: z.partialRecord(z.enum(FRAMING_KEYS), z.array(KeyframeSchema)).optional(),
  /** Time of its own, with nothing of the recording in it: room for an intro, a title, a held frame. */
  still: StillSchema.optional(),
  /** A line from later on, heard before the talk begins. The intro goes behind it. */
  teaser: z.boolean().optional(),
  /** Id of the brand template that put it here, which may take it away again. */
  template: z.string().max(60).optional(),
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
  direction: DirectionSchema.optional(),
  ease: EaseSchema.optional(),
  color: zColor().optional(),
  /** A second colour, for the ones that use two. */
  color2: zColor().optional(),
  /** How strong the effect is, where that means something: blur, shake, glitch, zoom. */
  intensity: z.number().min(0).max(1).optional(),
  /** How many strips, tiles, teeth or rays it is made of. */
  pieces: z.number().int().min(2).max(80).optional(),
  /** Motion blur along the way it moves. */
  blur: z.number().min(0).max(1).optional(),
  /** Where it opens from, across and down, from 0 to 1. */
  x: z.number().min(0).max(1).optional(),
  y: z.number().min(0).max(1).optional(),
  /** A logo that passes by, for the ones that carry one. */
  image: z.string().max(300).optional(),
  template: z.string().max(60).optional(),
});
export type TransitionBlock = z.infer<typeof TransitionBlockSchema>;

export const CaptionWordSchema = z.object({
  text: z.string(),
  /** Frames relative to the start of the caption. */
  from: frame,
  to: frame,
  /** Drawn larger and in the highlight colour. */
  strong: z.boolean().optional(),
});
export type CaptionWord = z.infer<typeof CaptionWordSchema>;

/** From this moment of the clip, in seconds, the person to look at is `x` of the way across, from 0 to 1. */
export const SubjectSchema = z.object({
  at: z.number().nonnegative(),
  x: z.number().min(0).max(1),
  /** Which camera this is. The same number means the same view of the room. */
  angle: z.number().int().nonnegative().optional(),
});
export type Subject = z.infer<typeof SubjectSchema>;

export const SpeakerSchema = z.object({
  id: z.string().min(1),
  name: itemName,
  color: zColor(),
  /** What they do, for name straps and credits. */
  role: z.string().max(80).optional(),
});
export type Speaker = z.infer<typeof SpeakerSchema>;

export const CaptionBlockSchema = z.object({
  id: z.string().min(1),
  /** Id of the person talking, when the editor has said who it is. */
  speaker: z.string().optional(),
  startFrame: frame,
  durationInFrames: duration,
  words: z.array(CaptionWordSchema).min(1),
});
export type CaptionBlock = z.infer<typeof CaptionBlockSchema>;

/** Changes to the look's caption style. Left out, a setting follows the look. */
export const CAPTION_ENTRANCES = ["none", "fade", "pop", "rise", "blur", "slide", "zoom", "tilt", "wipe"] as const;
export const CAPTION_EXITS = ["none", "fade", "sink", "blur", "shrink", "lift"] as const;
export const CaptionOverrideSchema = z.object({
  mode: CaptionModeSchema,
  uppercase: z.boolean(),
  maxWords: z.number().int().min(1).max(10),
  /** Multiplies the look's size. */
  scale: z.number().min(0.4).max(2.5),
  /** Height on the frame, 0 at the top and 1 at the bottom. */
  position: z.number().min(0).max(1),
  color: zColor(),
  highlight: zColor(),
  font: z.enum(["body", "heading", "numeric"]),
  /** A typeface of its own. Wins over `font`. */
  typeface: TypefaceSchema,
  weight: z.number().int().min(100).max(900),
  italic: z.boolean(),
  /** Space between letters, in ems. */
  tracking: z.number().min(-0.12).max(0.5),
  lineHeight: z.number().min(0.7).max(2.2),
  align: z.enum(["left", "center", "right"]),
  /** Widest a line may be, as a share of the frame. */
  width: z.number().min(0.15).max(1),
  /** Sideways from the middle, as a share of the frame. */
  offset: z.number().min(-0.5).max(0.5),
  /** Degrees. */
  tilt: z.number().min(-30).max(30),
  /** What is behind the words. Left out, the style decides. */
  backdrop: z.enum(["none", "box", "lines", "glass"]),
  backdropColor: zColor(),
  backdropOpacity: z.number().min(0).max(1),
  backdropRadius: z.number().min(0).max(80),
  backdropPadding: z.number().min(0).max(80),
  /** Pixels of the 1080px design. */
  outline: z.number().min(0).max(24),
  outlineColor: zColor(),
  shadow: z.number().min(0).max(1),
  glow: z.number().min(0).max(1),
  /** How visible words are before they are said. */
  upcoming: z.number().min(0).max(1),
  /** Size of the word being said, next to the others. */
  activeScale: z.number().min(0.7).max(2),
  /** How each new phrase arrives, how it goes, and how fast everything moves. */
  enter: z.enum(CAPTION_ENTRANCES),
  leave: z.enum(CAPTION_EXITS),
  speed: z.number().min(0.3).max(3),
  /** Words that carry the point are drawn larger. */
  emphasis: z.boolean(),
  /** Highlights use each speaker's own colour. */
  bySpeaker: z.boolean(),
}).partial();
export type CaptionOverride = z.infer<typeof CaptionOverrideSchema>;

/** A piece of music that takes over from another one. */
export const TrackSchema = z.object({
  name: z.string(),
  src: z.string().min(1),
  sourceDurationInFrames: duration,
  /** Times as loud as the block it is part of. */
  level: z.number().min(0).max(4).optional(),
});
export type Track = z.infer<typeof TrackSchema>;
export const MAX_TURNS = 7;

export const AudioBlockSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  src: z.string().min(1),
  /** Id of the sound layer it sits on. */
  layer: z.string().min(1),
  startFrame: frame,
  durationInFrames: duration,
  sourceStartFrame: frame,
  sourceDurationInFrames: duration,
  volume: z.number().min(0).max(2),
  fadeInFrames: frame,
  fadeOutFrames: frame,
  /** Drops under the voice while captions show someone speaking. */
  duck: z.boolean().optional(),
  /** Starts over when it ends, for as long as the block is. */
  repeat: z.boolean().optional(),
  /** Tracks that take over from this one, the next one at every chapter, and then from the first again. */
  turns: z.array(TrackSchema).min(1).max(MAX_TURNS).optional(),
  lasts: LastsSchema.optional(),
  template: z.string().max(60).optional(),
});
export type AudioBlock = z.infer<typeof AudioBlockSchema>;

export const MarkerSchema = z.object({
  id: z.string().min(1),
  frame,
  label: z.string().max(80),
  /** A new part of the video starts here, and the label is its title. */
  chapter: z.boolean().optional(),
});
export type Marker = z.infer<typeof MarkerSchema>;

/** What shows around the picture when it does not fill the frame. */
export const BACKDROPS = ["look", "blur", "aurora", "grid", "dots", "dither", "waves"] as const;
export const BackdropSchema = z.enum(BACKDROPS);
export type Backdrop = z.infer<typeof BackdropSchema>;

/** What a brand template sets for the whole video. */
const DressSchema = z.object({ activePresetId: PresetIdSchema, theme: ThemeOverrideSchema.optional(), captionStyle: CaptionOverrideSchema.optional() });

export const TimelineProjectSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  fps: z.number().int().positive(),
  width: duration,
  height: duration,
  durationInFrames: duration,
  activePresetId: PresetIdSchema,
  /** Own colours and typefaces, on top of the look. */
  theme: ThemeOverrideSchema.optional(),
  aRollSrc: z.string(),
  sourceDurationInFrames: duration,
  aRollSegments: z.array(ARollSegmentSchema).min(1),
  overlays: z.array(OverlayBlockSchema),
  transitions: z.array(TransitionBlockSchema),
  captions: z.array(CaptionBlockSchema),
  captionStyle: CaptionOverrideSchema.optional(),
  audio: z.array(AudioBlockSchema).optional(),
  markers: z.array(MarkerSchema).optional(),
  /** Front to back, then sound. */
  layers: z.array(LayerSchema).min(1),
  speakers: z.array(SpeakerSchema).optional(),
  /** `fill` crops the footage to the frame. `fit` shows all of it over the backdrop. */
  fit: z.enum(["fill", "fit"]).optional(),
  backdrop: BackdropSchema.optional(),
  /** Width over height of the original footage, once it is known. */
  sourceAspect: z.number().positive().optional(),
  /** Where the person to look at is in each shot of the clip, found when it was added. */
  subject: z.array(SubjectSchema).optional(),
  /** Frames and zooms by `subject`. On unless someone switched it off. */
  follow: z.boolean().optional(),
  /** Soft passes from shot to shot. Left out, every cut is a hard one. */
  flow: FlowSchema.optional(),
  /** Loudness of the original recording, one base64 byte per 1/30 s. Drives sound-reactive graphics. */
  loudness: z.string().optional(),
  /** How the video looked before a brand template, and what the template made of it, so that it can be taken off again. */
  dressed: z.object({ before: DressSchema, after: DressSchema, grade: GradeSchema.optional() }).optional(),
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
  z.object({ ...beatBase, type: z.literal("bar_chart"), props: BarChartPropsSchema.omit({ layout: true }) }),
  z.object({ ...beatBase, type: z.literal("donut_chart"), props: DonutChartPropsSchema }),
  z.object({ ...beatBase, type: z.literal("lower_third"), props: LowerThirdPropsSchema.omit({ design: true }) }),
  z.object({ ...beatBase, type: z.literal("progress_steps"), props: ProgressStepsPropsSchema }),
  z.object({ ...beatBase, type: z.literal("kinetic_quote"), props: KineticQuotePropsSchema }),
  z.object({ ...beatBase, type: z.literal("broll_card"), props: BrollCardPropsSchema.omit({ imageSrc: true }) }),
  z.object({ ...beatBase, type: z.literal("checklist"), props: ChecklistPropsSchema }),
  z.object({ ...beatBase, type: z.literal("title_card"), props: TitleCardPropsSchema.omit({ design: true }) }),
  z.object({
    ...beatBase,
    type: z.literal("key_phrase"),
    props: z.object({ text: z.string().describe("Two to six words, exactly as spoken."), highlight: z.string().optional().describe("The word or two in it to mark.") }),
  }),
  z.object({
    ...beatBase,
    type: z.literal("timeline"),
    props: z.object({
      title: z.string(),
      events: z.array(z.object({ when: z.string().describe("A date or year, at most 10 characters."), what: z.string().describe("At most six words.") })).describe("Two to five moments, oldest first."),
      active: z.number().int().describe("Which event is being talked about now, counted from 1. Use 0 for all of them."),
    }),
  }),
  z.object({
    ...beatBase,
    type: z.literal("definition"),
    props: z.object({ term: z.string(), meaning: z.string().describe("One plain sentence, at most 20 words.") }),
  }),
  z.object({
    ...beatBase,
    type: z.literal("versus"),
    props: z.object({ left: z.string().describe("At most three words."), right: z.string().describe("At most three words."), leftNote: z.string().optional(), rightNote: z.string().optional() }),
  }),
  z.object({
    ...beatBase,
    type: z.literal("code"),
    props: z.object({ file: z.string(), code: z.string().describe("At most six short lines.") }),
  }),
  z.object({
    ...beatBase,
    type: z.literal("flow"),
    props: z.object({ title: z.string(), steps: z.array(z.string()).describe("Two to four parts, in the order things travel. At most two words each.") }),
  }),
  z.object({
    ...beatBase,
    type: z.literal("map"),
    props: z.object({ places: z.array(z.object({ name: z.string(), lng: z.number().describe("Degrees east."), lat: z.number().describe("Degrees north."), close: z.enum(["country", "region", "city", "building"]).optional() })).describe("One to four places that are named, in the order they matter.") }),
  }),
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
  /** Who should listen. Left out, the server takes the best thing it has. */
  engine: SpeechEngineSchema.optional(),
  /** The key for a service that listens over the internet. */
  apiKey: z.string().trim().max(400).optional(),
});

export const TranscribeResponseSchema = z.object({
  transcript: z.array(TranscriptWordSchema),
  /** `none` means nobody listened. `mock` only appears in edits from an earlier version. */
  source: z.enum(["local", "deepgram", "elevenlabs", "xai", "sample", "mock", "none"]),
  /** Loudness of the recording, for sound-reactive graphics. */
  loudness: z.string().optional(),
  /** Where the speaker is in each shot, for framing. */
  subject: z.array(SubjectSchema).optional(),
});
export type TranscribeResponse = z.infer<typeof TranscribeResponseSchema>;

/** One line of the answer while a clip is being heard. The last one is `done` or `error`. */
export const TranscribeLineSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("progress"), share: z.number() }),
  z.object({ type: z.literal("done"), result: TranscribeResponseSchema }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);
export type TranscribeLine = z.infer<typeof TranscribeLineSchema>;

/** How much the cut leaves alone. A calm one breathes, a tight one never stops. */
export const PACES = ["calm", "natural", "tight"] as const;
export const PaceSchema = z.enum(PACES);
export type Pace = z.infer<typeof PaceSchema>;
export const CutOptionsSchema = z.object({ pauses: z.boolean(), fillers: z.boolean(), pace: PaceSchema.default("natural") });
export type CutOptions = z.infer<typeof CutOptionsSchema>;

export const AiEditRequestSchema = z.object({
  transcript: z.array(TranscriptWordSchema),
  activePresetId: PresetIdSchema,
  durationInFrames: duration,
  aRollSrc: z.string().default(""),
  title: z.string().optional(),
  loudness: z.string().optional(),
  sourceAspect: z.number().positive().optional(),
  subject: z.array(SubjectSchema).optional(),
  trim: z.boolean().default(true),
  cut: CutOptionsSchema.default({ pauses: true, fillers: true, pace: "natural" }),
  /** Off to start from a plain cut with captions and no graphics. */
  graphics: z.boolean().default(true),
  /** Only these parts of the talk, in seconds of the recording, and a line from them to open with. */
  keep: z.object({ stretches: z.array(z.object({ start: z.number(), end: z.number() })).min(1).max(200), hook: z.object({ start: z.number(), end: z.number() }).nullable() }).optional(),
  /** Who directs. Null for nobody, and then the built-in rules do. Left out, the server decides. */
  director: DirectorRequestSchema.nullish(),
  brief: BriefSchema.default({ notes: "", density: "balanced" }),
});
export type AiEditRequest = z.input<typeof AiEditRequestSchema>;

export const AiEditResponseSchema = z.object({
  project: TimelineProjectSchema,
  director: z.enum(["model", "sample", "rules", "none"]),
  model: z.string().optional(),
  stats: z.object({
    fillersRemoved: z.number().int(),
    silencesRemoved: z.number().int(),
    secondsRemoved: z.number(),
  }),
  notes: z.array(z.string()),
});
export type AiEditResponse = z.infer<typeof AiEditResponseSchema>;

/** Asks only for a plan, to direct an edit that is already open. */
export const AiPlanRequestSchema = z.object({
  transcript: z.array(TranscriptWordSchema).min(1),
  /** Who directs. Null for nobody, and then the built-in rules do. Left out, the server decides. */
  director: DirectorRequestSchema.nullish(),
  brief: BriefSchema,
});
export type AiPlanRequest = z.input<typeof AiPlanRequestSchema>;
export const AiPlanResponseSchema = z.object({ plan: AiEditPlanSchema, model: z.string().optional(), notes: z.array(z.string()) });
export type AiPlanResponse = z.infer<typeof AiPlanResponseSchema>;

export const RenderOptionsSchema = z.object({
  /** Pixels on the shorter side: 1080 for Full HD, 2160 for 4K. */
  shortSide: z.union([z.literal(720), z.literal(1080), z.literal(1440), z.literal(2160)]).default(1080),
  quality: z.enum(["draft", "standard", "high"]).default("standard"),
});
export type RenderOptions = z.infer<typeof RenderOptionsSchema>;
