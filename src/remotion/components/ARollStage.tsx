import { createContext, useMemo, type ReactNode } from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { stageCues, type StageCue } from "../../lib/edl/stage";
import type { OverlayBlock, OverlayType, Stage, TimelineProject } from "../../types/timeline";
import { isCardGraphic } from "../graphics/layout";
import { mixPose, stagePose, type StagePose } from "../stage";
import { useCanvas, useTheme } from "../theme";

/** Graphics that sit beside the speaker, and so need room made for them in a tall frame. */
const CARDS = new Set<OverlayType>(["stat_counter", "bar_chart", "donut_chart", "progress_steps", "broll_card", "line_chart", "comparison", "checklist"]);
export const isCard = (overlay: OverlayBlock) =>
  CARDS.has(overlay.type) || (overlay.type === "media" && overlay.props.fit === "card") || (overlay.type === "motion" && isCardGraphic(overlay.props.kind));

export type Cue = Omit<StageCue, "stage"> & { stage: Stage | "split" };

/**
 * In a tall frame the speaker fills the picture, so a card would sit on their face. Unless
 * someone chose a layout, the picture moves up into the top half while a card is showing.
 */
export function withSplits(cues: StageCue[], overlays: OverlayBlock[], fps: number): Cue[] {
  const spans: { from: number; to: number }[] = [];
  for (const card of overlays.filter((o) => isCard(o) && !o.stage).sort((a, b) => a.startFrame - b.startFrame)) {
    const to = card.startFrame + card.durationInFrames - 8;
    const last = spans.at(-1);
    // Two cards close together share one move instead of bouncing the picture down and up.
    if (last && card.startFrame - last.to < fps) last.to = Math.max(last.to, to);
    else spans.push({ from: card.startFrame, to });
  }
  const edges = [...new Set([...cues.map((c) => c.startFrame), ...spans.flatMap((s) => [s.from, s.to])])].sort((a, b) => a - b);
  const result: Cue[] = [];
  for (const startFrame of edges) {
    const chosen = cues.findLast((cue) => cue.startFrame <= startFrame)?.stage ?? "full";
    const stage = chosen === "full" && spans.some((s) => startFrame >= s.from && startFrame < s.to) ? ("split" as const) : chosen;
    if (result.at(-1)?.stage !== stage) result.push({ startFrame, stage });
  }
  return result;
}

/** Width over height of the window the picture is seen through, which a layout can change from frame to frame. */
export const WindowAspect = createContext<number | null>(null);

/**
 * Moves and shapes the speaker's picture. Everything inside keeps its own framing.
 *
 * `arrivals` are the spans in which a card of its own comes in, a title or a chapter. A layout was meant for the
 * speaker, so whatever is left of one is gone by the time the card is there.
 */
export function ARollStage({ project, overlays, arrivals = [], children }: { project: Pick<TimelineProject, "overlays" | "aRollSegments" | "layers"> & Partial<Pick<TimelineProject, "flow">>; overlays: OverlayBlock[]; arrivals?: [number, number][]; children: ReactNode }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { width, height, unit, portrait } = useCanvas();
  const { palette, spring: config } = useTheme();
  const cues = useMemo(() => {
    const chosen = stageCues(project);
    return portrait ? withSplits(chosen, overlays, fps) : chosen;
  }, [project, overlays, portrait, fps]);

  // Each move starts from wherever the one before it had got to, so quick changes never jump.
  const poseAt = (index: number): StagePose => {
    const target = stagePose(cues[index].stage, width, height);
    if (index === 0) return target;
    const moved = spring({ frame: frame - cues[index].startFrame, fps, config: { ...config, overshootClamping: true }, durationInFrames: Math.round(fps * (project.flow ? 0.85 : 0.6)) });
    const card = arrivals.find(([from, to]) => cues[index].startFrame <= to && frame >= from && cues[index].startFrame > from - fps);
    const t = card ? moved + (1 - moved) * (card[1] > card[0] ? Math.min(1, (frame - card[0]) / (card[1] - card[0])) : 1) : moved;
    return t >= 1 ? target : mixPose(poseAt(index - 1), target, t, width, height);
  };
  const current = cues.findLastIndex((cue) => cue.startFrame <= frame);
  const pose = poseAt(Math.max(0, current));
  const { x, y, w, h, radius, dim, blur, zoom, shadow } = pose;

  return (
    <AbsoluteFill
      data-stage={cues[Math.max(0, current)].stage}
      style={{
        left: `${x * 100}%`,
        top: `${y * 100}%`,
        width: `${w * 100}%`,
        height: `${h * 100}%`,
        right: "auto",
        bottom: "auto",
        overflow: "hidden",
        borderRadius: radius * unit,
        boxShadow: shadow > 0.01 ? `0 ${40 * unit}px ${110 * unit}px rgba(0,0,0,${0.42 * shadow}), 0 0 0 ${2 * unit}px color-mix(in srgb, ${palette.text} ${(shadow * 16).toFixed(1)}%, transparent)` : undefined,
      }}
    >
      {/* Kept to itself, or a scene that a transition lifts to the front would rise above the dimming too. */}
      <AbsoluteFill style={{ isolation: "isolate", transform: zoom !== 1 ? `scale(${zoom})` : undefined, transformOrigin: "50% 40%", filter: blur > 0.2 ? `blur(${blur * unit}px)` : undefined }}><WindowAspect value={(w * width) / (h * height)}>{children}</WindowAspect></AbsoluteFill>
      {dim > 0.005 ? <AbsoluteFill style={{ background: "#000", opacity: dim }} /> : null}
    </AbsoluteFill>
  );
}
