import type { PointerEvent as ReactPointerEvent } from "react";
import { reveal } from "@/components/editor/actions";
import {
  canTransitionInto,
  moveCaption,
  moveOverlay,
  trimCaption,
  trimOverlay,
  trimSegment,
  updateTransition,
} from "@/lib/edl/edit";
import { clamp } from "@/lib/edl/time";
import { MAX_TRANSITION_FRAMES, MIN_TRANSITION_FRAMES } from "@/lib/edl/transitions";
import { currentFrame, pausePlayback, seekTo } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, useUiStore, type TrackId } from "@/store/ui-store";
import type { TimelineProject } from "@/types/timeline";

export type DragMode = "move" | "start" | "end";

/** Elements the drag talks to directly, so it can stay outside React. */
export interface DragSurface {
  scroller: HTMLElement;
  content: HTMLElement;
  guide: HTMLElement;
}

const CLICK_SLOP_PX = 3;
const SNAP_PX = 7;
const EDGE_PX = 36;

interface Bounds {
  start: number;
  end: number;
}

function boundsOf(project: TimelineProject, track: TrackId, id: string): Bounds | null {
  if (track === "transition") {
    const transition = project.transitions.find((t) => t.id === id);
    const cut = project.aRollSegments.find((s) => s.id === transition?.toSegmentId)?.startFrame;
    if (!transition || cut === undefined) return null;
    return { start: cut - transition.durationInFrames / 2, end: cut + transition.durationInFrames / 2 };
  }
  const blocks = { aroll: project.aRollSegments, overlay: project.overlays, caption: project.captions }[track];
  const block = blocks.find((b) => b.id === id);
  return block ? { start: block.startFrame, end: block.startFrame + block.durationInFrames } : null;
}

/** Moments worth lining up with: the playhead, every cut, and the edges of other graphics. */
function snapPoints(project: TimelineProject, track: TrackId, id: string): number[] {
  if (track === "transition") return [];
  if (track === "aroll") return [currentFrame()];
  return [
    0,
    project.durationInFrames,
    currentFrame(),
    ...project.aRollSegments.map((s) => s.startFrame),
    ...project.overlays.filter((o) => o.id !== id).flatMap((o) => [o.startFrame, o.startFrame + o.durationInFrames]),
  ];
}

function snap(edges: number[], points: number[], reach: number): { offset: number; at: number } | null {
  let best: { offset: number; at: number } | null = null;
  for (const edge of edges) {
    for (const at of points) {
      const offset = at - edge;
      if (Math.abs(offset) <= reach && (!best || Math.abs(offset) < Math.abs(best.offset))) best = { offset, at };
    }
  }
  return best;
}

/** The edit for a drag of `delta` frames, always computed from the project as it was at the start. */
function editFor(track: TrackId, id: string, mode: DragMode, from: TimelineProject, bounds: Bounds) {
  if (track === "overlay" || track === "caption") {
    const [move, trim] = track === "overlay" ? [moveOverlay, trimOverlay] : [moveCaption, trimCaption];
    if (mode === "move") return (delta: number) => move(from, id, Math.max(0, bounds.start + delta));
    return (delta: number) => trim(from, id, mode, (mode === "start" ? bounds.start : bounds.end) + delta);
  }
  if (track === "aroll") {
    return mode === "move" ? null : (delta: number) => trimSegment(from, id, mode, delta);
  }
  if (mode !== "move") {
    // Transitions stay centred on their cut, so both edges move together.
    const length = bounds.end - bounds.start;
    return (delta: number) => {
      const next = 2 * Math.round(length / 2 + (mode === "end" ? delta : -delta));
      return updateTransition(from, id, { durationInFrames: clamp(next, MIN_TRANSITION_FRAMES, MAX_TRANSITION_FRAMES) });
    };
  }
  const cut = (bounds.start + bounds.end) / 2;
  const taken = new Set(from.transitions.filter((t) => t.id !== id).map((t) => t.toSegmentId));
  const cuts = from.aRollSegments.filter((s) => !taken.has(s.id) && canTransitionInto(from, s.id));
  return (delta: number) => {
    const nearest = cuts.reduce((best, s) =>
      Math.abs(s.startFrame - cut - delta) < Math.abs(best.startFrame - cut - delta) ? s : best,
    );
    return updateTransition(from, id, { toSegmentId: nearest.id });
  };
}

let dragCount = 0;

export function beginDrag(
  event: ReactPointerEvent<HTMLElement>,
  { track, id, mode, ppf, surface }: { track: TrackId; id: string; mode: DragMode; ppf: number; surface: DragSurface },
): void {
  if (event.button !== 0) return;
  event.stopPropagation();
  const from = useProjectStore.getState().project;
  const bounds = from && boundsOf(from, track, id);
  if (!from || !bounds) return;

  const target = event.currentTarget;
  const { scroller, content, guide } = surface;
  const { pointerId } = event;
  target.setPointerCapture(pointerId);

  const edit = editFor(track, id, mode, from, bounds);
  const points = snapPoints(from, track, id);
  const mergeKey = `drag:${++dragCount}`;
  const originX = event.clientX;
  const originScroll = scroller.scrollLeft;
  let pointer = { x: event.clientX, alt: event.altKey };
  let moved = false;
  let raf = 0;

  const apply = () => {
    if (!edit) return;
    let delta = (pointer.x - originX + scroller.scrollLeft - originScroll) / ppf;
    const edges = mode === "move" ? [bounds.start, bounds.end] : [mode === "start" ? bounds.start : bounds.end];
    const snapped = pointer.alt ? null : snap(edges.map((edge) => edge + delta), points, SNAP_PX / ppf);
    if (snapped) delta += snapped.offset;
    guide.style.opacity = snapped ? "1" : "0";
    if (snapped) guide.style.transform = `translateX(${snapped.at * ppf}px)`;

    editProject(() => edit(delta), { mergeKey, mergeWindow: Infinity });

    if (track !== "aroll") return;
    const project = useProjectStore.getState().project!;
    // The A-roll closes its own gaps. Shifting the view keeps the dragged edge under the pointer.
    if (mode === "start") {
      const shift = (from.durationInFrames - project.durationInFrames) * ppf;
      content.style.transform = `translateX(${shift}px)`;
      guide.style.opacity = "0";
    }
    const now = boundsOf(project, track, id);
    if (now) seekTo(mode === "start" ? now.start : now.end - 1);
  };

  const scrollAtEdges = () => {
    const box = scroller.getBoundingClientRect();
    const past = pointer.x > box.right - EDGE_PX ? pointer.x - (box.right - EDGE_PX) : pointer.x < box.left + EDGE_PX ? pointer.x - (box.left + EDGE_PX) : 0;
    const before = scroller.scrollLeft;
    if (past !== 0) scroller.scrollLeft += clamp(past / 3, -16, 16);
    if (scroller.scrollLeft !== before) apply();
    raf = requestAnimationFrame(scrollAtEdges);
  };

  const move = (e: PointerEvent) => {
    pointer = { x: e.clientX, alt: e.altKey };
    if (!moved) {
      if (Math.abs(e.clientX - originX) < CLICK_SLOP_PX || !edit) return;
      moved = true;
      if (track === "aroll") pausePlayback();
      select({ track, id });
      useUiStore.setState({ dragPxPerSecond: ppf * from.fps });
      raf = requestAnimationFrame(scrollAtEdges);
    }
    apply();
  };

  const finish = (e: PointerEvent) => {
    cancelAnimationFrame(raf);
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", finish);
    target.removeEventListener("pointercancel", finish);
    guide.style.opacity = "0";
    content.style.transform = "";
    if (moved) {
      useUiStore.setState({ dragPxPerSecond: null });
      if (e.type === "pointercancel") editProject(() => from, { mergeKey, mergeWindow: Infinity });
    } else if (e.type === "pointerup") {
      reveal({ track, id });
    }
  };

  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", finish);
  target.addEventListener("pointercancel", finish);
}
