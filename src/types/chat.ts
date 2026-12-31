import { z } from "zod";
import { DirectorRequestSchema } from "../lib/ai/providers";
import { CAMERA_MOVES, DirectionSchema, JOINS, LOOKS, STAGES } from "./timeline";

/**
 * Editing by talking. A model never touches the video: it answers in words and with a list of changes
 * from this file, and the editor carries them out one by one. What is not in here cannot happen.
 */

/** A moment: "1:23.4" on the clock of the video, "start", "end", "now", an id such as "g4", or words that are said, in quotes. */
const When = z.union([z.string().trim().min(1).max(240), z.number().transform(String)]);
const range = { from: When, to: When };
/** The whole video when left out. */
const maybeRange = { from: When.optional(), to: When.optional() };
const seconds = z.number().positive().max(3600);
const share = z.number().min(0).max(1);
const Hex = z.string().regex(/^#[0-9a-f]{6}$/i);
/** What a graphic says and how it is set. Checked against the graphic itself when it is placed. */
const Settings = z.record(z.string().max(40), z.unknown());

const where = {
  /** Pixels from the middle of a 1920 by 1080 picture. */
  x: z.number().min(-960).max(960).optional(),
  y: z.number().min(-540).max(540).optional(),
  size: z.number().min(0.1).max(4).optional(),
  side: z.enum(["left", "center", "right"]).optional(),
  layout: z.enum(STAGES).optional(),
};

export const CHANGES = {
  cut: z.object({ do: z.literal("cut"), ...range }),
  keep_only: z.object({ do: z.literal("keep_only"), parts: z.array(z.object(range)).min(1).max(60) }),
  bring_back: z.object({ do: z.literal("bring_back"), words: z.string().min(1).max(600) }),
  move: z.object({ do: z.literal("move"), ...range, before: When }),
  open_with: z.object({ do: z.literal("open_with"), from: When.optional(), to: When.optional(), nothing: z.boolean().optional() }),
  tighten: z.object({ do: z.literal("tighten"), pauses: z.number().min(0.2).max(5).optional(), fillers: z.boolean().optional(), ...maybeRange }),
  calm: z.object({ do: z.literal("calm") }),
  best_parts: z.object({ do: z.literal("best_parts"), seconds: z.number().min(10).max(10_800) }),
  speed: z.object({ do: z.literal("speed"), ...range, speed: z.number().min(0.25).max(4) }),
  freeze: z.object({ do: z.literal("freeze"), at: When, seconds }),
  camera: z.object({ do: z.literal("camera"), ...maybeRange, move: z.enum(CAMERA_MOVES).optional(), amount: share.optional(), zoom: z.number().min(1).max(2).optional() }),
  layout: z.object({ do: z.literal("layout"), ...maybeRange, layout: z.enum(STAGES) }),
  colour: z.object({ do: z.literal("colour"), ...maybeRange, look: z.enum(LOOKS).optional(), amount: share.optional(), exposure: z.number().min(-1).max(1).optional(), contrast: z.number().min(-1).max(1).optional(), saturation: z.number().min(-1).max(1).optional(), temperature: z.number().min(-1).max(1).optional(), tint: z.number().min(-1).max(1).optional(), vignette: share.optional(), grain: share.optional() }),
  effect: z.object({ do: z.literal("effect"), effect: z.string().max(80), ...maybeRange, amount: share.optional() }),
  smooth: z.object({ do: z.literal("smooth"), on: z.boolean(), cuts: z.enum(JOINS).optional(), shots: z.enum(JOINS).optional(), push: z.number().min(0).max(0.2).optional() }),
  transition: z.object({ do: z.literal("transition"), at: z.union([z.enum(["every", "chapters"]), When]), kind: z.string().max(40), seconds: z.number().min(0.1).max(2).optional(), direction: DirectionSchema.optional() }),
  add: z.object({ do: z.literal("add"), what: z.string().min(1).max(40), at: When, seconds: seconds.optional(), until: When.optional(), settings: Settings.default({}), name: z.string().max(60).optional(), pause_talk: z.boolean().optional(), ...where }),
  change: z.object({ do: z.literal("change"), id: z.string().min(1).max(80), at: When.optional(), seconds: seconds.optional(), until: When.optional(), settings: Settings.optional(), name: z.string().max(60).optional(), ...where }),
  remove: z.object({ do: z.literal("remove"), ids: z.array(z.string().min(1).max(80)).min(1).max(200) }),
  clear: z.object({ do: z.literal("clear"), what: z.enum(["graphics", "transitions", "effects", "music", "sounds", "camera", "colour", "chapters", "layouts"]), ...maybeRange }),
  captions: z.object({ do: z.literal("captions"), on: z.boolean().optional(), style: z.string().max(40).optional(), size: z.number().min(0.4).max(2.5).optional(), height: share.optional(), color: Hex.optional(), highlight: Hex.optional(), uppercase: z.boolean().optional(), words: z.number().int().min(1).max(10).optional() }),
  fix_words: z.object({ do: z.literal("fix_words"), heard: z.string().min(1).max(200), right: z.string().min(1).max(200) }),
  look: z.object({ do: z.literal("look"), look: z.string().max(40) }),
  colours: z.object({ do: z.literal("colours"), accent: Hex.optional(), second: Hex.optional(), background: Hex.optional(), surface: Hex.optional(), text: Hex.optional(), corners: z.number().min(0).max(80).optional(), headings: z.string().max(40).optional(), body: z.string().max(40).optional() }),
  music: z.object({ do: z.literal("music"), track: z.string().max(60).nullable().optional(), volume: z.number().min(0).max(2).optional() }),
  sound: z.object({ do: z.literal("sound"), sound: z.string().max(60), at: When, volume: z.number().min(0).max(2).optional() }),
  voice: z.object({ do: z.literal("voice"), volume: z.number().min(0).max(2), ...maybeRange }),
  chapters: z.object({ do: z.literal("chapters"), chapters: z.array(z.object({ at: When, title: z.string().min(1).max(80) })).min(1).max(60), keep_others: z.boolean().optional() }),
  person: z.object({ do: z.literal("person"), id: z.string().max(80), name: z.string().max(60).optional(), role: z.string().max(80).optional(), show_name: z.boolean().optional() }),
  shape: z.object({ do: z.literal("shape"), shape: z.enum(["16:9", "9:16", "1:1", "4:5"]) }),
  title: z.object({ do: z.literal("title"), title: z.string().min(1).max(80) }),
  recipe: z.object({ do: z.literal("recipe"), recipe: z.string().max(40) }),
  template: z.object({ do: z.literal("template"), template: z.string().max(80).nullable() }),
  direction: z.object({ do: z.literal("direction"), direction: z.string().max(80) }),
  picture: z.object({ do: z.literal("picture"), prompt: z.string().min(3).max(1200), at: When, seconds: seconds.optional(), full: z.boolean().optional(), name: z.string().max(60).optional() }),
  say: z.object({ do: z.literal("say"), text: z.string().min(1).max(1200), at: When }),
} as const;
export type ChangeName = keyof typeof CHANGES;
export type Change = { [K in ChangeName]: z.infer<(typeof CHANGES)[K]> }[ChangeName];
export type ChangeOf<K extends ChangeName> = z.infer<(typeof CHANGES)[K]>;

/* ------------------------------------------------------------------ */
/* The conversation                                                    */
/* ------------------------------------------------------------------ */

/** One thing that was done, or could not be. Kept so that a conversation can be read again later. */
export const StepSchema = z.object({
  label: z.string(),
  /** Where in the video to look, in seconds of the version it left behind. */
  at: z.number().nonnegative().optional(),
  until: z.number().nonnegative().optional(),
  /** Why it did not work. */
  problem: z.string().optional(),
  /** Something that was kept in mind, which changed nothing about the video. */
  note: z.boolean().optional(),
});
export type Step = z.infer<typeof StepSchema>;

/** Something the person pointed at instead of describing it. */
export const MentionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("range"), from: z.number().nonnegative(), to: z.number().nonnegative() }),
  z.object({ kind: z.literal("moment"), at: z.number().nonnegative() }),
  /** A graphic, a sound, a transition, a clip, a person or a chapter, by its id in the project. */
  z.object({ kind: z.literal("item"), track: z.enum(["overlay", "audio", "transition", "aroll", "person", "chapter"]), id: z.string(), label: z.string() }),
  z.object({ kind: z.literal("reference"), id: z.string(), label: z.string() }),
]);
export type Mention = z.infer<typeof MentionSchema>;

export const MessageSchema = z.object({
  id: z.string(),
  by: z.enum(["person", "edith"]),
  text: z.string().max(8000),
  mentions: z.array(MentionSchema).optional(),
  steps: z.array(StepSchema).optional(),
  ideas: z.array(z.string()).optional(),
  /** What could not be finished, in words for the person. */
  error: z.string().optional(),
  /** The model that answered, or null for the built-in rules. */
  model: z.string().nullable().optional(),
  at: z.number(),
});
export type Message = z.infer<typeof MessageSchema>;

export const MAX_MESSAGES = 200;
export const ConversationSchema = z.object({
  messages: z.array(MessageSchema).max(MAX_MESSAGES).default([]),
  /** Lasting wishes, in the person's own terms. They go with every request about this video. */
  remember: z.array(z.string().max(300)).max(40).default([]),
  /** The direction this video follows, by id, with its words so that it survives the preset being deleted. */
  direction: z.object({ id: z.string(), name: z.string(), brief: z.string().max(6000) }).nullable().default(null),
});
export type Conversation = z.infer<typeof ConversationSchema>;

/* ------------------------------------------------------------------ */
/* Asking                                                              */
/* ------------------------------------------------------------------ */

export const ChatRequestSchema = z.object({
  director: DirectorRequestSchema.optional(),
  /** The video as it is now, written out for the model. */
  context: z.string().max(900_000),
  history: z.array(z.object({ by: z.enum(["person", "edith"]), text: z.string().max(12_000) })).max(60),
  message: z.string().min(1).max(12_000),
  /** What the app can do right now beyond cutting and drawing. */
  can: z.object({ picture: z.boolean().default(false), say: z.boolean().default(false) }).default({ picture: false, say: false }),
  /** Names of what this person has saved, for the model to choose from. */
  templates: z.array(z.string().max(80)).max(60).default([]),
  directions: z.array(z.string().max(80)).max(60).default([]),
  /** Think longer before answering. */
  careful: z.boolean().default(false),
});
export type ChatRequest = z.input<typeof ChatRequestSchema>;

/** One line of the answer while it is being written. */
export const ChatLineSchema = z.discriminatedUnion("type", [
  /** The reply as far as it is written, and then the whole of it. */
  z.object({ type: z.literal("saying"), text: z.string() }),
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({ type: z.literal("change"), change: z.unknown() }),
  z.object({ type: z.literal("remember"), text: z.string() }),
  z.object({ type: z.literal("forget"), text: z.string() }),
  z.object({ type: z.literal("ideas"), ideas: z.array(z.string()) }),
  z.object({ type: z.literal("thinking") }),
  z.object({ type: z.literal("done"), model: z.string() }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);
export type ChatLine = z.infer<typeof ChatLineSchema>;
/** The lines that come from the model itself. */
export type ChangeLine = Exclude<ChatLine, { type: "saying" | "thinking" | "done" | "error" }>;
