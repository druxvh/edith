import type { PointerEvent as ReactPointerEvent } from "react";
import { newId, reveal } from "@/components/studio/actions";
import * as edit from "@/lib/edl/edit";
import { clamp } from "@/lib/edl/time";
import { MAX_TRANSITION_FRAMES, MIN_TRANSITION_FRAMES } from "@/lib/edl/transitions";
import { currentFrame, pausePlayback, seekTo } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, useUiStore, type TrackId } from "@/store/ui-store";
import type { TimelineProject } from "@/types/timeline";

export type DragMode = "move" | "start" | "end";

/** Elements a drag talks to directly, so it can stay outside React. */
export interface DragSurface {
  scroller: HTMLElement;
  /** Carries `--ripple`, which slides every lane while an A-roll edge is dragged. */
  bench: HTMLElement;
  /** Zero-width line whose left edge is frame 0. */
  origin: HTMLElement;
  guide: HTMLElement;
}

const CLICK_SLOP_PX = 3;
const SNAP_PX = 8;
const EDGE_PX = 36;
/** Width of the track headers, which cover the left of the scroller. Small screens show only the track codes. */
export const COMPACT_QUERY = "(max-width: 1023px)";
export const headerWidth = (compact: boolean) => (compact ? 40 : 172);

interface Bounds {
  start: number;
  end: number;
}

export function boundsOf(project: TimelineProject, track: TrackId, id: string): Bounds | null {
  if (track === "transition") {
    const transition = project.transitions.find((t) => t.id === id);
    const cut = project.aRollSegments.find((s) => s.id === transition?.toSegmentId)?.startFrame;
    if (!transition || cut === undefined) return null;
    return { start: cut - transition.durationInFrames / 2, end: cut + transition.durationInFrames / 2 };
  }
  const blocks = { aroll: project.aRollSegments, overlay: project.overlays, caption: project.captions, audio: project.audio ?? [] }[track];
  const block = blocks.find((b) => b.id === id);
  return block ? { start: block.startFrame, end: block.startFrame + block.durationInFrames } : null;
}

/** Moments worth lining up with: the playhead, markers, cuts, and the edges of other blocks. */
export function snapPoints(project: TimelineProject, except: string | null): number[] {
  const edges = (blocks: { id: string; startFrame: number; durationInFrames: number }[]) =>
    blocks.filter((b) => b.id !== except).flatMap((b) => [b.startFrame, b.startFrame + b.durationInFrames]);
  return [
    0,
    project.durationInFrames,
    currentFrame(),
    ...(project.markers ?? []).map((m) => m.frame),
    ...project.aRollSegments.map((s) => s.startFrame),
    ...edges(project.overlays),
    ...edges(project.audio ?? []),
  ];
}

export function snap(edges: number[], points: number[], reach: number): { offset: number; at: number } | null {
  let best: { offset: number; at: number } | null = null;
  for (const edge of edges) {
    for (const at of points) {
      const offset = at - edge;
      if (Math.abs(offset) <= reach && (!best || Math.abs(offset) < Math.abs(best.offset))) best = { offset, at };
    }
  }
  return best;
}

/** The graphics track under a point, or null when the pointer is over some other lane. */
export function overlayTrackAt(y: number): number | null {
  for (const lane of document.querySelectorAll<HTMLElement>("[data-lane^='overlay-']")) {
    const box = lane.getBoundingClientRect();
    if (y >= box.top && y < box.bottom) return Number(lane.dataset.lane!.slice(8));
  }
  return null;
}

type Apply = (delta: number, pointer: { x: number; y: number }) => TimelineProject;

/** The edit for a drag of `delta` frames, always computed from the project as it was at the start. */
function editFor(track: TrackId, id: string, mode: DragMode, from: TimelineProject, bounds: Bounds): Apply {
  if (track === "overlay") {
    if (mode === "move") return (delta, { y }) => edit.moveOverlay(from, id, Math.max(0, bounds.start + delta), overlayTrackAt(y) ?? undefined);
    return (delta) => edit.trimOverlay(from, id, mode, (mode === "start" ? bounds.start : bounds.end) + delta);
  }
  if (track === "caption" || track === "audio") {
    const [move, trim] = track === "audio" ? [edit.moveAudio, edit.trimAudio] : [edit.moveCaption, edit.trimCaption];
    if (mode === "move") return (delta) => move(from, id, Math.max(0, bounds.start + delta));
    return (delta) => trim(from, id, mode, (mode === "start" ? bounds.start : bounds.end) + delta);
  }
  if (track === "aroll") {
    if (mode !== "move") return (delta) => edit.trimSegment(from, id, mode, delta);
    // Clips have no gaps between them, so moving one means changing its place in the order.
    const index = from.aRollSegments.findIndex((s) => s.id === id);
    const others = from.aRollSegments.filter((s) => s.id !== id);
    return (delta) => {
      const middle = (bounds.start + bounds.end) / 2 + delta;
      const to = others.filter((s) => s.startFrame + s.durationInFrames / 2 < middle).length;
      return to === index ? from : edit.moveSegment(from, id, to);
    };
  }
  if (mode !== "move") {
    // Transitions stay centred on their cut, so both edges move together.
    const length = bounds.end - bounds.start;
    return (delta) => {
      const next = 2 * Math.round(length / 2 + (mode === "end" ? delta : -delta));
      return edit.updateTransition(from, id, { durationInFrames: clamp(next, MIN_TRANSITION_FRAMES, MAX_TRANSITION_FRAMES) });
    };
  }
  const cut = (bounds.start + bounds.end) / 2;
  const taken = new Set(from.transitions.filter((t) => t.id !== id).map((t) => t.toSegmentId));
  const cuts = from.aRollSegments.filter((s) => !taken.has(s.id) && edit.canTransitionInto(from, s.id));
  return (delta) => {
    const nearest = cuts.reduce((best, s) =>
      Math.abs(s.startFrame - cut - delta) < Math.abs(best.startFrame - cut - delta) ? s : best,
    );
    return edit.updateTransition(from, id, { toSegmentId: nearest.id });
  };
}

let dragCount = 0;

/** Splits whatever is under the razor, at the pointer. */
export function cutAt(track: TrackId, id: string, frame: number): void {
  editProject((p) => {
    if (track === "overlay") return edit.splitOverlay(p, id, frame, newId("overlay"));
    if (track === "caption") return edit.splitCaption(p, id, frame, newId("cap"));
    return edit.splitAt(p, frame);
  });
}

export function beginDrag(
  event: ReactPointerEvent<HTMLElement>,
  { track, id, mode, ppf, surface }: { track: TrackId; id: string; mode: DragMode; ppf: number; surface: DragSurface },
): void {
  if (event.button !== 0) return;
  const { tool, snapping } = useUiStore.getState();
  // The hand pans from anywhere, so blocks let its presses through to the timeline.
  if (tool === "hand") return;
  event.stopPropagation();
  const from = useProjectStore.getState().project;
  const bounds = from && boundsOf(from, track, id);
  if (!from || !bounds) return;

  const { scroller, bench, origin, guide } = surface;
  const points = snapPoints(from, id);
  if (tool === "razor") {
    const at = (event.clientX - origin.getBoundingClientRect().left) / ppf;
    const snapped = snapping && !event.altKey ? snap([at], points.filter((p) => p > bounds.start && p < bounds.end), SNAP_PX / ppf) : null;
    cutAt(track, id, Math.round(snapped?.at ?? at));
    return;
  }

  const target = event.currentTarget;
  target.setPointerCapture(event.pointerId);
  const apply = editFor(track, id, mode, from, bounds);
  // Only free blocks and trimmed edges line up with things. Clips and transitions live on cuts.
  const snaps = snapping && track !== "transition" && !(track === "aroll" && mode === "move");
  const mergeKey = `drag:${++dragCount}`;
  const originX = event.clientX;
  const originScroll = scroller.scrollLeft;
  let pointer = { x: event.clientX, y: event.clientY, alt: event.altKey };
  let moved = false;
  let raf = 0;

  const run = () => {
    let delta = (pointer.x - originX + scroller.scrollLeft - originScroll) / ppf;
    const edges = mode === "move" ? [bounds.start, bounds.end] : [mode === "start" ? bounds.start : bounds.end];
    const snapped = snaps && !pointer.alt ? snap(edges.map((e) => e + delta), points, SNAP_PX / ppf) : null;
    if (snapped) {
      delta += snapped.offset;
      guide.style.transform = `translateX(${snapped.at * ppf}px)`;
    }
    guide.style.opacity = snapped ? "1" : "0";

    editProject(() => apply(delta, pointer), { mergeKey, mergeWindow: Infinity });

    if (track !== "aroll" || mode === "move") return;
    const project = useProjectStore.getState().project!;
    // The A-roll closes its own gaps. Shifting the lanes keeps the dragged edge under the pointer.
    if (mode === "start") {
      bench.style.setProperty("--ripple", `${(from.durationInFrames - project.durationInFrames) * ppf}px`);
      guide.style.opacity = "0";
    }
    const now = boundsOf(project, track, id);
    if (now) seekTo(mode === "start" ? now.start : now.end - 1);
  };

  const scrollAtEdges = () => {
    const box = scroller.getBoundingClientRect();
    const left = box.left + headerWidth(window.matchMedia(COMPACT_QUERY).matches) + EDGE_PX;
    const past = pointer.x > box.right - EDGE_PX ? pointer.x - (box.right - EDGE_PX) : pointer.x < left ? pointer.x - left : 0;
    const before = scroller.scrollLeft;
    if (past !== 0) scroller.scrollLeft += clamp(past / 3, -16, 16);
    if (scroller.scrollLeft !== before) run();
    raf = requestAnimationFrame(scrollAtEdges);
  };

  const move = (e: PointerEvent) => {
    pointer = { x: e.clientX, y: e.clientY, alt: e.altKey };
    if (!moved) {
      if (Math.hypot(e.clientX - originX, track === "overlay" ? e.clientY - event.clientY : 0) < CLICK_SLOP_PX) return;
      moved = true;
      if (track === "aroll") pausePlayback();
      select({ track, id });
      useUiStore.setState({ dragPxPerSecond: ppf * from.fps });
      raf = requestAnimationFrame(scrollAtEdges);
    }
    run();
  };

  const finish = (e: PointerEvent) => {
    cancelAnimationFrame(raf);
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", finish);
    target.removeEventListener("pointercancel", finish);
    guide.style.opacity = "0";
    bench.style.setProperty("--ripple", "0px");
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

/** Drags one keyframe dot along its block. */
export function dragKeyframe(event: ReactPointerEvent<HTMLElement>, options: { track: "overlay" | "aroll"; id: string; frame: number; start: number; ppf: number }): void {
  if (event.button !== 0) return;
  event.stopPropagation();
  const { track, id, frame, start, ppf } = options;
  const from = useProjectStore.getState().project;
  if (!from) return;
  if (event.altKey) {
    editProject((p) => edit.deleteKeyframes(p, track, id, frame));
    return;
  }
  const originX = event.clientX;
  const mergeKey = `drag:${++dragCount}`;
  let moved = false;
  // The dot is re-created as its frame changes, so the window follows the pointer instead.
  const move = (e: PointerEvent) => {
    if (!moved && Math.abs(e.clientX - originX) < CLICK_SLOP_PX) return;
    moved = true;
    editProject(() => edit.moveKeyframes(from, track, id, frame, frame + (e.clientX - originX) / ppf), { mergeKey, mergeWindow: Infinity });
  };
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
    if (!moved) seekTo(start + frame);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
}
