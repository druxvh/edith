import { isStill, sourceEnd, speedOf } from "../lib/edl/segments";
import { resolveTransitions, type ResolvedTransition } from "../lib/edl/transitions";
import type { ARollSegment, TimelineProject } from "../types/timeline";

/** Consecutive segments that play the source without a break, so one <video> can cover them. */
export interface Clip {
  key: string;
  segments: ARollSegment[];
  durationInFrames: number;
  sourceStartFrame: number;
  /** Extra timeline frames played under the transitions on either side. */
  head: number;
  tail: number;
  transitionIn: ResolvedTransition | null;
  /** Source frames per timeline frame, shared by every segment in the clip. */
  speed: number;
}

/**
 * Turns segments into what `<TransitionSeries>` needs. That component overlaps clips and
 * so shortens the timeline by each transition's length. Playing half a transition of
 * unused footage on each side of the cut cancels that out, and every caption and graphic
 * stays on the exact frame the editor shows.
 */
export function buildClips(
  project: Pick<TimelineProject, "aRollSegments" | "transitions" | "sourceDurationInFrames">,
): Clip[] {
  const resolved = new Map(
    resolveTransitions(project.aRollSegments, project.transitions, project.sourceDurationInFrames).map(
      (transition) => [transition.segmentIndex, transition],
    ),
  );
  const clips: Clip[] = [];
  project.aRollSegments.forEach((segment, index) => {
    const transition = resolved.get(index);
    const current = clips.at(-1);
    const continues =
      current &&
      !transition &&
      !isStill(segment) &&
      current.speed === speedOf(segment) &&
      sourceEnd(current.segments.at(-1)!) === segment.sourceStartFrame;
    if (continues) {
      current.segments.push(segment);
      current.durationInFrames += segment.durationInFrames;
      return;
    }
    const half = transition ? transition.effectiveFrames / 2 : 0;
    if (current) current.tail = half;
    clips.push({
      key: segment.id,
      segments: [segment],
      durationInFrames: segment.durationInFrames,
      sourceStartFrame: segment.sourceStartFrame,
      head: half,
      tail: 0,
      transitionIn: transition ?? null,
      speed: speedOf(segment),
    });
  });
  return clips;
}
