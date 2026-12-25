import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { useTheme } from "./theme";

/** Frames a block uses to leave. Entrances take as long as the theme's spring needs. */
const EXIT_FRAMES = 12;

/** Theme spring from 0 to 1, starting at `delay`. */
export function useThemeSpring(delay = 0): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { spring: config } = useTheme();
  return spring({ frame: frame - delay, fps, config });
}

/** Same spring for many staggered items, without calling a hook in a loop. */
export function useStaggeredSpring(): (delay: number) => number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { spring: config } = useTheme();
  return (delay) => spring({ frame: frame - delay, fps, config });
}

/** 0 while the block is on screen, rising to 1 on its very last frame. */
export function useExit(): number {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const length = Math.min(EXIT_FRAMES, Math.max(1, Math.floor(durationInFrames / 3)));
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
