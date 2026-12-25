import { spring } from "remotion";
import { cn } from "@/lib/utils";
import type { PresetTheme } from "@/types/timeline";

const FRAMES = 36;

/** Draws the preset's real spring, so its overshoot is visible at a glance. */
export function SpringCurve({ preset, className }: { preset: PresetTheme; className?: string }) {
  const points = Array.from({ length: FRAMES + 1 }, (_, frame) => {
    const value = spring({ frame, fps: 30, config: preset.spring });
    return `${((frame / FRAMES) * 100).toFixed(1)},${(38 - value * 26).toFixed(1)}`;
  });
  return (
    <svg viewBox="0 0 100 40" className={className} aria-hidden="true">
      <line x1="0" x2="100" y1="12" y2="12" stroke="currentColor" strokeOpacity="0.22" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
      <polyline points={points.join(" ")} fill="none" stroke={preset.palette.accent} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Named from the damping ratio: the lower it is, the further the motion overshoots. */
export function motionName({ spring: { damping, stiffness, mass } }: PresetTheme): string {
  const ratio = damping / (2 * Math.sqrt(stiffness * mass));
  return ratio > 0.75 ? "Smooth" : ratio > 0.5 ? "Snappy" : "Punchy";
}

export function Swatches({ preset, className }: { preset: PresetTheme; className?: string }) {
  const { background, text, accent } = preset.palette;
  return (
    <span className={cn("flex overflow-hidden rounded-[5px] ring-1 ring-white/15", className)} aria-hidden="true">
      {[background, text, accent].map((color, i) => (
        <span key={i} className="flex-1" style={{ background: color }} />
      ))}
    </span>
  );
}
