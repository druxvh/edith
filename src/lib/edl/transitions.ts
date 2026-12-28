import type { ARollSegment, TransitionBlock } from "../../types/timeline";
import { isStill, sourceEnd, speedOf } from "./segments";

export const MIN_TRANSITION_FRAMES = 6;
export const MAX_TRANSITION_FRAMES = 60;
export const DEFAULT_TRANSITION_FRAMES = 16;

/**
 * Longest transition a cut can carry.
 *
 * Both clips keep playing underneath a transition, so it needs unused source footage
 * ("handles") on each side: half its length after the outgoing clip and half before
 * the incoming one. It also may not eat more than half of either clip. A clip that holds
 * still has as much of itself as it takes, and so has the footage next to one: its first or
 * last picture stands still until the recording begins, or after it has ended.
 */
export function maxTransitionFrames(
  segments: ARollSegment[],
  index: number,
  sourceDurationInFrames: number,
): number {
  const outgoing = segments[index - 1];
  const incoming = segments[index];
  if (!outgoing || !incoming) return 0;
  const free = isStill(outgoing) || isStill(incoming);
  const half = Math.min(
    free ? Infinity : Math.floor((sourceDurationInFrames - sourceEnd(outgoing)) / speedOf(outgoing)),
    free ? Infinity : Math.floor(incoming.sourceStartFrame / speedOf(incoming)),
    Math.floor(outgoing.durationInFrames / 2),
    Math.floor(incoming.durationInFrames / 2),
  );
  return Math.max(0, Math.min(MAX_TRANSITION_FRAMES, half * 2));
}

export interface ResolvedTransition extends TransitionBlock {
  /** The cut this transition is centred on. */
  cutFrame: number;
  segmentIndex: number;
  /** Even, and never longer than the available handles. */
  effectiveFrames: number;
}

/** Pairs each transition with its cut and drops any that cannot be drawn. */
export function resolveTransitions(
  segments: ARollSegment[],
  transitions: TransitionBlock[],
  sourceDurationInFrames: number,
): ResolvedTransition[] {
  return transitions
    .flatMap((transition) => {
      const segmentIndex = segments.findIndex((segment) => segment.id === transition.toSegmentId);
      if (segmentIndex < 1) return [];
      const limit = maxTransitionFrames(segments, segmentIndex, sourceDurationInFrames);
      const effectiveFrames = Math.floor(Math.min(transition.durationInFrames, limit) / 2) * 2;
      if (effectiveFrames < MIN_TRANSITION_FRAMES) return [];
      return [
        { ...transition, segmentIndex, effectiveFrames, cutFrame: segments[segmentIndex].startFrame },
      ];
    })
    .sort((a, b) => a.cutFrame - b.cutFrame);
}
