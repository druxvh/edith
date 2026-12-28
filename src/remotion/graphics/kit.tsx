import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { ease } from "../../lib/edl/animate";
import type { Ease, PresetTheme } from "../../types/timeline";
import { hash } from "../fx/noise";
import { clamp01, useBlockMotion, useExit } from "../motion";
import { useCanvas, useTextIn, useTextStyles, useTheme } from "../theme";
import { lightness } from "../theme-of";

/** Names of the look's own colours. A graphic that uses one follows a change of look. */
export const TONES = { accent: "Accent", second: "Second colour", text: "Text", background: "Background", surface: "Surface", white: "White", black: "Black" } as const;
export type Tone = keyof typeof TONES;
export function tone(palette: PresetTheme["palette"], value: string): string {
  switch (value) {
    case "accent": return palette.accent;
    case "second": return palette.second ?? palette.accent;
    case "text": return palette.text;
    case "background": return palette.background;
    case "surface": return palette.surface;
    case "white": return "#FFFFFF";
    case "black": return "#000000";
    default: return value;
  }
}
export const alpha = (color: string, share: number) => `color-mix(in srgb, ${color} ${(clamp01(share) * 100).toFixed(1)}%, transparent)`;

/** Black or white, whichever reads better on a colour. Look colours bring their own answer. */
export function inkOn(palette: PresetTheme["palette"], value: string): string {
  if (value === "accent") return palette.onAccent;
  const hex = /^#([0-9a-f]{6})$/i.exec(tone(palette, value))?.[1];
  if (!hex) return palette.background;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return r * 0.299 + g * 0.587 + b * 0.114 > 0.58 ? "#0B0C0F" : "#FFFFFF";
}

/** Everything a graphic needs to draw one frame. Times are in seconds from its start. */
export function useGraphic() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const theme = useTheme();
  const canvas = useCanvas();
  const styles = useTextStyles();
  const exit = useExit();
  const { ownsIn } = useBlockMotion();
  const seconds = frame / fps;
  const textIn = useTextIn();
  return {
    ...canvas,
    textIn,
    ...styles,
    theme,
    palette: theme.palette,
    fonts: theme.fonts,
    card: theme.card,
    frame,
    fps,
    seconds,
    length: durationInFrames / fps,
    /** 0 to 1 over the whole block. */
    progress: clamp01(frame / Math.max(1, durationInFrames - 1)),
    exit,
    /** The look's spring, started after a delay. */
    pop: (delay = 0, config: { damping?: number; stiffness?: number } = {}) => (ownsIn && delay <= 0 ? 1 : spring({ frame: frame - delay * fps, fps, config: { ...theme.spring, ...config } })),
    /** A plain 0 to 1 between two moments. */
    ramp: (from: number, to: number, easing: Ease = "ease_out") => ease(easing, (seconds - from) / Math.max(0.0001, to - from)),
  };
}

/** Dark letters stand on something pale, where a shadow would only be a smudge. */
export const isDarkInk = (ink: string) => /^#[0-9a-f]{6}/i.test(ink) && lightness(ink) < 0.42;
export const softShadow = (u: (px: number) => number, strength = 0.6, ink = "#FFFFFF") => (isDarkInk(ink) ? "none" : `0 ${u(3)}px ${u(24)}px rgba(0,0,0,${strength})`);

/** The look's card material, for graphics that are not a plain card. */
export function useSurface(): CSSProperties {
  const { card, palette, u } = useGraphic();
  return {
    background: palette.surface,
    border: `${Math.max(1, u(card.style === "solid" ? 5 : 1.5))}px solid ${palette.surfaceBorder}`,
    borderRadius: u(card.radius),
    boxShadow: card.shadow === "none" ? undefined : card.shadow,
    ...(card.style === "glass" && { backdropFilter: `blur(${u(card.blur)}px) saturate(1.3)`, WebkitBackdropFilter: `blur(${u(card.blur)}px) saturate(1.3)` }),
  };
}

/** Splits text the way it is animated, keeping words whole so lines still break between them. */
export function Pieces({ text, by, children }: { text: string; by: "letters" | "words"; children: (piece: string, index: number, count: number) => ReactNode }) {
  const words = text.split(/(\s+)/).filter(Boolean);
  const count = by === "letters" ? [...text.replace(/\s/g, "")].length : words.filter((w) => w.trim()).length;
  let index = 0;
  return words.map((word, w) => {
    if (!word.trim()) return <span key={w} style={{ whiteSpace: "pre-wrap" }}>{word}</span>;
    if (by === "words") return <span key={w}>{children(word, index++, count)}</span>;
    return <span key={w} style={{ display: "inline-block", whiteSpace: "nowrap" }}>{[...word].map((letter, i) => <span key={i}>{children(letter, index++, count)}</span>)}</span>;
  });
}

const comparable = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Which words of a text belong to a phrase someone wants picked out. */
export function marks(text: string, phrase: string): Set<number> {
  const words = text.split(/\s+/).filter(Boolean).map(comparable);
  const wanted = phrase.split(/\s+/).map(comparable).filter(Boolean);
  const found = new Set<number>();
  if (wanted.length === 0) return found;
  for (let i = 0; i + wanted.length <= words.length; i++) {
    if (wanted.every((w, k) => words[i + k] === w)) wanted.forEach((_, k) => found.add(i + k));
  }
  // Single words listed out of order still count.
  if (found.size === 0) words.forEach((word, i) => wanted.includes(word) && found.add(i));
  return found;
}

/** A chapter of the video, in seconds. */
export interface ChapterSpan {
  title: string;
  from: number;
  to: number;
}
const ChaptersContext = createContext<ChapterSpan[]>([]);
/** Takes them in frames of the finished video. */
export const ChaptersProvider = ChaptersContext.Provider;
/** The chapters as a graphic sees them, counted from its own first moment. Empty when the video has none. */
export function useChapters(): ChapterSpan[] {
  const start = useContext(BlockStartContext);
  const { fps } = useVideoConfig();
  return useContext(ChaptersContext).map(({ title, from, to }) => ({ title, from: (from - start) / fps, to: (to - start) / fps }));
}

export interface SoundLevels {
  /** Loudness from 0 to 1 on a frame of the finished video. */
  at: (timelineFrame: number) => number;
}
const LevelsContext = createContext<SoundLevels | null>(null);
export const LevelsProvider = LevelsContext.Provider;
const BlockStartContext = createContext(0);
export const BlockStartProvider = BlockStartContext.Provider;

/** Loudness around a frame of the finished video. Without a recording it makes up a believable voice. */
export function useVoiceAt(timelineFrame: number, local = timelineFrame): (offset?: number) => number {
  const levels = useContext(LevelsContext);
  return (offset = 0) => {
    if (levels) return levels.at(timelineFrame + offset);
    const f = local + offset;
    if (f < 0) return 0;
    const phrase = 0.55 + 0.45 * Math.sin(f / 21) * Math.sin(f / 9.3);
    return clamp01(Math.max(0.04, phrase) * (0.45 + hash(Math.floor(f / 2)) * 0.6));
  };
}

/** Loudness around the current frame of a graphic. */
export function useLevels(): (offset?: number) => number {
  const start = useContext(BlockStartContext);
  const frame = useCurrentFrame();
  return useVoiceAt(start + frame, frame);
}
export { clamp01, hash };
