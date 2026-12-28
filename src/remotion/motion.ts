import { createContext, useContext, type CSSProperties } from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { useTheme } from "./theme";

/** What the timeline has set for the block being drawn: where it sits and how it moves. */
export interface BlockMotion {
  transform: CSSProperties;
  edge: CSSProperties;
  loop: CSSProperties;
  /** True when a chosen animation replaces the look's own entrance or exit. */
  ownsIn: boolean;
  ownsOut: boolean;
  /** The graphic is one sheet and moves itself, through `useSheet`. */
  sheet: boolean;
}
const BlockMotionContext = createContext<BlockMotion>({ transform: {}, edge: {}, loop: {}, ownsIn: false, ownsOut: false, sheet: false });
export const BlockMotionProvider = BlockMotionContext.Provider;
export const useBlockMotion = () => useContext(BlockMotionContext);

/** One set of styles that does what two nested elements would, the outer one first. */
export function joinStyles(outer: CSSProperties, inner: CSSProperties): CSSProperties {
  const joined: CSSProperties = { ...inner, ...outer };
  const both = (key: "transform" | "filter", order: (string | undefined)[]) => {
    const value = order.filter(Boolean).join(" ");
    if (value) joined[key] = value;
  };
  both("transform", [outer.transform, inner.transform]);
  both("filter", [inner.filter, outer.filter]);
  if (outer.opacity !== undefined && inner.opacity !== undefined) joined.opacity = Number(outer.opacity) * Number(inner.opacity);
  return joined;
}

/**
 * Puts the block's animations on the sheet itself. Glass can only blur the picture behind it
 * while nothing around it is blurred, faded or masked, so they must not sit on a wrapper.
 */
export function useSheet(own: CSSProperties): CSSProperties {
  const { edge, loop, sheet } = useBlockMotion();
  return sheet ? joinStyles(edge, joinStyles(loop, own)) : own;
}

/** Frames a block uses to leave. Entrances take as long as the theme's spring needs. */
const EXIT_FRAMES = 12;

/** Theme spring from 0 to 1, starting at `delay`. */
export function useThemeSpring(delay = 0): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { spring: config } = useTheme();
  return spring({ frame: frame - delay, fps, config });
}

/** The look's entrance. Already finished when the block brings its own animation. */
export function useEnter(delay = 0): number {
  const value = useThemeSpring(delay);
  return useBlockMotion().ownsIn ? 1 : value;
}

/** Same spring for many staggered items, without calling a hook in a loop. */
export function useStaggeredSpring(): (delay: number) => number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { spring: config } = useTheme();
  return (delay) => spring({ frame: frame - delay, fps, config });
}

/** How many frames a block of this length takes to leave. */
export const exitFrames = (durationInFrames: number) => Math.min(EXIT_FRAMES, Math.max(1, Math.floor(durationInFrames / 3)));

/** 0 while the block is on screen, rising to 1 on its very last frame. */
export function useExit(): number {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { ownsOut } = useBlockMotion();
  const length = exitFrames(durationInFrames);
  if (ownsOut) return 0;
  return interpolate(frame, [durationInFrames - 1 - length, durationInFrames - 1], [0, 1], {
    easing: Easing.in(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Decimal places a value was written with, so 2.4 counts up as 0.1, 0.2 and never 0.137. */
function decimalsOf(value: number): number {
  const [, fraction = ""] = String(value).split(".");
  return Math.min(2, fraction.length);
}

export function formatCount(current: number, target: number): string {
  const decimals = decimalsOf(target);
  return current.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
