import type { ARollSegment, TimelineProject, TransitionBlock } from "../../types/timeline";
import { DEFAULT_TRANSITION_FRAMES, maxTransitionFrames, MIN_TRANSITION_FRAMES } from "./transitions";

/** Manual edits to the transitions between clips. */

export function canTransitionInto(project: TimelineProject, segmentId: string): boolean {
  const index = project.aRollSegments.findIndex((s) => s.id === segmentId);
  return maxTransitionFrames(project.aRollSegments, index, project.sourceDurationInFrames) >= MIN_TRANSITION_FRAMES;
}

type TransitionPatch = Partial<Omit<TransitionBlock, "id" | "toSegmentId">>;

/** Adds a transition to a cut, or changes the one already there. */
export function setTransition(project: TimelineProject, toSegmentId: string, id: string, patch: TransitionPatch = {}): TimelineProject {
  const existing = project.transitions.find((t) => t.toSegmentId === toSegmentId);
  if (existing) return updateTransition(project, existing.id, patch);
  if (!canTransitionInto(project, toSegmentId)) return project;
  const block: TransitionBlock = { id, toSegmentId, durationInFrames: DEFAULT_TRANSITION_FRAMES, kind: "preset", ...patch };
  return { ...project, transitions: [...project.transitions, block] };
}

export const addTransition = (project: TimelineProject, toSegmentId: string, id: string): TimelineProject =>
  project.transitions.some((t) => t.toSegmentId === toSegmentId) ? project : setTransition(project, toSegmentId, id);

/** Gives every transition in the video the same style. */
export const setAllTransitions = (project: TimelineProject, patch: TransitionPatch): TimelineProject => ({
  ...project,
  transitions: project.transitions.map((t) => ({ id: t.id, toSegmentId: t.toSegmentId, durationInFrames: t.durationInFrames, kind: t.kind, ...patch })),
});

export function updateTransition(
  project: TimelineProject,
  id: string,
  patch: Partial<Omit<TransitionBlock, "id">>,
): TimelineProject {
  const { toSegmentId } = patch;
  if (toSegmentId) {
    const taken = project.transitions.some((t) => t.id !== id && t.toSegmentId === toSegmentId);
    if (taken || !canTransitionInto(project, toSegmentId)) return project;
  }
  return { ...project, transitions: project.transitions.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
}

/** The cut closest to a frame that has room for a transition. */
export function nearestCut(project: TimelineProject, frame: number): ARollSegment | null {
  const cuts = project.aRollSegments.slice(1).filter((s) => canTransitionInto(project, s.id));
  if (cuts.length === 0) return null;
  return cuts.reduce((best, s) => (Math.abs(s.startFrame - frame) < Math.abs(best.startFrame - frame) ? s : best));
}

/** Every cut that can take a transition. */
export const openCuts = (project: TimelineProject): ARollSegment[] => project.aRollSegments.slice(1).filter((s) => canTransitionInto(project, s.id));

/** Puts the same transition on every cut that has room for one. */
export function transitionEverywhere(project: TimelineProject, patch: TransitionPatch, newId: () => string): TimelineProject {
  return openCuts(project).reduce((next, cut) => setTransition(next, cut.id, newId(), patch), project);
}
