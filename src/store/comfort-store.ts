import { create } from "zustand";
import { z } from "zod";
import { COMFORT_KEY } from "@/store/comfort-script";

/** How the editor itself looks and behaves for the person using it. Nothing here changes the video. */
export const TEXT_SIZES = ["small", "normal", "large", "largest"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
/** How much larger than usual each size is, for the few things that are measured in pixels. */
export const TEXT_SCALE: Record<TextSize, number> = { small: 0.9, normal: 1, large: 1.14, largest: 1.3 };
export type MotionChoice = "system" | "less" | "full";

const ComfortSchema = z.object({
  text: z.enum(TEXT_SIZES).catch("normal").default("normal"),
  /** Always on. Off follows the computer's own contrast setting. */
  contrast: z.boolean().catch(false).default(false),
  motion: z.enum(["system", "less", "full"]).catch("system").default("system"),
  /** Bigger buttons, handles and rows. */
  targets: z.boolean().catch(false).default(false),
  /** A thick ring around whatever the keyboard is on. */
  focus: z.boolean().catch(false).default(false),
  /** Tells screen readers what just changed. */
  spoken: z.boolean().catch(true).default(true),
  /** Shortcuts of one letter without a modifier. Speech input can set them off by accident. */
  letters: z.boolean().catch(true).default(true),
  /** Keys people chose themselves, by action. An empty list switches the shortcut off. */
  keys: z.record(z.string(), z.array(z.string().max(40)).max(4)).catch({}).default({}),
});
export type Comfort = z.infer<typeof ComfortSchema>;

const DEFAULTS = ComfortSchema.parse({});

function load(): Comfort {
  try {
    return ComfortSchema.safeParse(JSON.parse((typeof window === "undefined" ? null : localStorage.getItem(COMFORT_KEY)) ?? "{}")).data ?? DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export const useComfort = create<Comfort>()(() => load());

/** Writes the choices onto the page, where globals.css picks them up. */
function apply({ text, contrast, motion, targets, focus }: Comfort): void {
  const { dataset } = document.documentElement;
  const set = (key: string, value: string | undefined) => (value === undefined ? delete dataset[key] : (dataset[key] = value));
  set("text", text === "normal" ? undefined : text);
  set("contrast", contrast ? "more" : undefined);
  set("motion", motion === "system" ? undefined : motion);
  set("targets", targets ? "large" : undefined);
  set("focus", focus ? "strong" : undefined);
}

export function setComfort(patch: Partial<Comfort>): void {
  useComfort.setState(patch);
  const now = useComfort.getState();
  apply(now);
  try {
    localStorage.setItem(COMFORT_KEY, JSON.stringify(now));
  } catch (error) {
    console.warn("The accessibility settings could not be saved", error);
  }
}
export const resetComfort = () => setComfort({ ...DEFAULTS, keys: useComfort.getState().keys });
export const isComfortDefault = (state: Comfort) => (Object.keys(DEFAULTS) as (keyof Comfort)[]).every((key) => key === "keys" || state[key] === DEFAULTS[key]);

/** How much more room controls take than usual, to tell how many fit side by side. */
export const useCrowding = () => useComfort((state) => TEXT_SCALE[state.text] * (state.targets ? 1.2 : 1));

/** Whether things should keep still: the choice made here, else the computer's own setting. */
export function prefersLessMotion(): boolean {
  const { motion } = useComfort.getState();
  return motion === "less" || (motion === "system" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}
