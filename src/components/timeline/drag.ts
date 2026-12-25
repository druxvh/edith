import type { PointerEvent as ReactPointerEvent } from "react";
import { newId, reveal } from "@/components/studio/actions";
import * as edit from "@/lib/edl/edit";
import { addLayer, layerById } from "@/lib/edl/layers";
import { clamp } from "@/lib/edl/time";
import { MAX_TRANSITION_FRAMES, MIN_TRANSITION_FRAMES } from "@/lib/edl/transitions";
import { currentFrame, pausePlayback, seekTo } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { sameRef, select, selectedRefs, toggleSelected, useUiStore } from "@/store/ui-store";
import type { TimelineProject } from "@/types/timeline";

export type DragMode = "move" | "start" | "end";

/** Elements a drag talks to directly, so it can stay outside React. */
export interface DragSurface {
  scroller: HTMLElement;
  /** Carries `--ripple`, which slides every row while a clip's edge is dragged. */
  bench: HTMLElement;
  /** Zero-width line whose left edge is frame 0. */
  origin: HTMLElement;
  /** Vertical line at the moment things snap to. */
  guide: HTMLElement;
  /** Horizontal line where a new layer would go. */
  insert: HTMLElement;
  /** Follows the pointer with the time and the layer. */
  tip: HTMLElement;
  headers: () => number;
}

const CLICK_SLOP_PX = 3;
export const SNAP_PX = 8;
const EDGE_PX = 36;
/** How close to the line between two rows counts as "between them". */
const BETWEEN_PX = 6;

interface Bounds {
  start: number;
  end: number;
}

export function boundsOf(project: TimelineProject, ref: edit.BlockRef): Bounds | null {
  if (ref.track === "transition") {
    const transition = project.transitions.find((t) => t.id === ref.id);
    const cut = project.aRollSegments.find((s) => s.id === transition?.toSegmentId)?.startFrame;
    if (!transition || cut === undefined) return null;
    return { start: cut - transition.durationInFrames / 2, end: cut + transition.durationInFrames / 2 };
  }
  const block = edit.blockById(project, ref) as { startFrame: number; durationInFrames: number } | undefined;
  return block ? { start: block.startFrame, end: block.startFrame + block.durationInFrames } : null;
}

/** Moments worth lining up with: the playhead, markers, cuts, and the edges of other blocks. */
export function snapPoints(project: TimelineProject, except: ReadonlySet<string> = new Set()): number[] {
  const edges = (blocks: { id: string; startFrame: number; durationInFrames: number }[]) => blocks.filter((b) => !except.has(b.id)).flatMap((b) => [b.startFrame, b.startFrame + b.durationInFrames]);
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

export const clock = (frame: number, fps: number): string => {
  const seconds = Math.max(0, frame / fps);
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;
};

/* ------------------------------------------------------------------ */
/* Rows                                                                */
/* ------------------------------------------------------------------ */

export type RowTarget = { layer: string } | { insert: number; y: number };

/**
 * What a point on the timeline means for something of this sort: a row it can go on, or the
 * line between two rows, where a new layer would be made.
 */
export function rowAt(y: number, kind: "graphics" | "sound", root: ParentNode = document): RowTarget | null {
  const rows = [...root.querySelectorAll<HTMLElement>("[data-layer]")].map((row) => ({ id: row.dataset.layer!, kind: row.dataset.kind!, box: row.getBoundingClientRect() }));
  if (rows.length === 0) return null;
  const visual = rows.filter((row) => row.kind !== "sound");
  const allowed = kind === "sound" ? rows.filter((row) => row.kind === "sound") : visual;
  const first = allowed[0] ?? rows.at(-1)!;
  const last = allowed.at(-1) ?? rows.at(-1)!;
  const index = (id: string) => rows.findIndex((row) => row.id === id);
  if (y < first.box.top + BETWEEN_PX) return kind === "sound" && y < first.box.top - 30 ? null : { insert: index(first.id), y: first.box.top };
  if (y > last.box.bottom - BETWEEN_PX) return kind === "graphics" && y > last.box.bottom + 30 ? null : { insert: index(last.id) + 1, y: last.box.bottom };
  for (const row of allowed) {
    if (y < row.box.top || y >= row.box.bottom) continue;
    if (y - row.box.top < BETWEEN_PX) return { insert: index(row.id), y: row.box.top };
    if (row.box.bottom - y < BETWEEN_PX) return { insert: index(row.id) + 1, y: row.box.bottom };
    if (row.kind === kind) return { layer: row.id };
    // Over the video or the captions: nearer the top means in front of them, nearer the bottom behind.
    return y < (row.box.top + row.box.bottom) / 2 ? { insert: index(row.id), y: row.box.top } : { insert: index(row.id) + 1, y: row.box.bottom };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Dragging blocks                                                     */
/* ------------------------------------------------------------------ */

type Apply = (delta: number, row: RowTarget | null) => TimelineProject;

/** The edit for a drag of `delta` frames, always computed from the project as it was at the start. */
function editFor(ref: edit.BlockRef, group: edit.BlockRef[], mode: DragMode, from: TimelineProject, bounds: Bounds): Apply {
  const { track, id } = ref;
  if (mode === "move" && group.length > 1) return (delta) => edit.moveBlocks(from, group, delta);
  const edge = (delta: number) => (mode === "start" ? bounds.start : bounds.end) + delta;
  if (track === "overlay" || track === "audio") {
    const [move, trim] = track === "audio" ? [edit.moveAudio, edit.trimAudio] : [edit.moveOverlay, edit.trimOverlay];
    if (mode === "move") return (delta, row) => move(from, id, Math.max(0, bounds.start + delta), row && "layer" in row ? row.layer : undefined);
    return (delta) => trim(from, id, mode, edge(delta));
  }
  if (track === "caption") return mode === "move" ? (delta) => edit.moveCaption(from, id, Math.max(0, bounds.start + delta)) : (delta) => edit.trimCaption(from, id, mode, edge(delta));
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
    return (delta) => edit.updateTransition(from, id, { durationInFrames: clamp(2 * Math.round(length / 2 + (mode === "end" ? delta : -delta)), MIN_TRANSITION_FRAMES, MAX_TRANSITION_FRAMES) });
  }
  const cut = (bounds.start + bounds.end) / 2;
  const taken = new Set(from.transitions.filter((t) => t.id !== id).map((t) => t.toSegmentId));
  const cuts = from.aRollSegments.filter((s) => !taken.has(s.id) && edit.canTransitionInto(from, s.id));
  return (delta) => {
    if (cuts.length === 0) return from;
    const nearest = cuts.reduce((best, s) => (Math.abs(s.startFrame - cut - delta) < Math.abs(best.startFrame - cut - delta) ? s : best));
    return edit.updateTransition(from, id, { toSegmentId: nearest.id });
  };
}

let dragCount = 0;

/** Splits whatever is under the razor, at the pointer. */
export function cutAt({ track, id }: edit.BlockRef, frame: number): void {
  editProject((p) => {
    if (track === "overlay") return edit.splitOverlay(p, id, frame, newId("overlay"));
    if (track === "caption") return edit.splitCaption(p, id, frame, newId("cap"));
    if (track === "audio") return edit.splitAudio(p, id, frame, newId("audio"));
    return edit.splitAt(p, frame);
  });
}

/** Copies the blocks where they stand, for a drag with Alt held. Returns the project and the copies. */
function copied(project: TimelineProject, group: edit.BlockRef[]): { project: TimelineProject; ids: Map<string, string> } {
  const ids = new Map(group.filter((r) => r.track === "overlay" || r.track === "audio").map((r) => [r.id, newId(r.track)]));
  const copy = <T extends { id: string }>(blocks: T[]) => blocks.filter((b) => ids.has(b.id)).map((b) => ({ ...b, id: ids.get(b.id)! }));
  // The originals are moved off to the copies' ids, and the copies take their place, so nothing overlaps meanwhile.
  return { ids, project: { ...project, overlays: [...project.overlays, ...copy(project.overlays)], ...(project.audio && { audio: [...project.audio, ...copy(project.audio)] }) } };
}

export function beginDrag(event: ReactPointerEvent<HTMLElement>, { ref, mode, ppf, surface }: { ref: edit.BlockRef; mode: DragMode; ppf: number; surface: DragSurface }): void {
  if (event.button !== 0) return;
  const { tool, snapping } = useUiStore.getState();
  event.stopPropagation();
  const start = useProjectStore.getState().project;
  const bounds = start && boundsOf(start, ref);
  if (!start || !bounds) return;

  const { scroller, bench, origin, guide, insert, tip } = surface;
  if (tool === "razor") {
    const at = (event.clientX - origin.getBoundingClientRect().left) / ppf;
    const snapped = snapping && !event.altKey ? snap([at], snapPoints(start).filter((p) => p > bounds.start && p < bounds.end), SNAP_PX / ppf) : null;
    cutAt(ref, Math.round(snapped?.at ?? at));
    return;
  }
  if (event.shiftKey || event.metaKey || event.ctrlKey) {
    if (ref.track !== "transition") toggleSelected(ref);
    return;
  }

  const selected = selectedRefs();
  const inGroup = selected.length > 1 && selected.some((r) => sameRef(r, ref));
  const movable = selected.filter((r) => r.track !== "aroll" && r.track !== "transition" && !edit.isBlockLocked(start, r));
  const group = inGroup && mode === "move" && ref.track !== "aroll" && ref.track !== "transition" ? movable : [ref];
  const duplicating = event.altKey && mode === "move" && (ref.track === "overlay" || ref.track === "audio");

  const { pointerId } = event;
  const from = start;
  const apply = editFor(ref, group, mode, from, bounds);
  const points = snapPoints(start, new Set(group.map((r) => r.id)));
  // Only free blocks and trimmed edges line up with things. Clips and transitions live on cuts.
  const snaps = snapping && ref.track !== "transition" && !(ref.track === "aroll" && mode === "move");
  const kind = ref.track === "audio" ? ("sound" as const) : ("graphics" as const);
  const changesRow = mode === "move" && group.length === 1 && (ref.track === "overlay" || ref.track === "audio");
  const mergeKey = `drag:${++dragCount}`;
  const originX = event.clientX;
  const originScroll = scroller.scrollLeft;
  let pointer = { x: event.clientX, y: event.clientY, alt: event.altKey };
  let moved = false;
  let row: RowTarget | null = null;
  let delta = 0;
  let raf = 0;
  let copy: ReturnType<typeof copied> | null = null;

  const run = () => {
    delta = (pointer.x - originX + scroller.scrollLeft - originScroll) / ppf;
    const edges = mode === "move" ? [bounds.start, bounds.end] : [mode === "start" ? bounds.start : bounds.end];
    const snapped = snaps && (!pointer.alt || duplicating) ? snap(edges.map((e) => e + delta), points, SNAP_PX / ppf) : null;
    if (snapped) {
      delta += snapped.offset;
      guide.style.transform = `translateX(${snapped.at * ppf}px)`;
    }
    guide.style.opacity = snapped ? "1" : "0";

    row = changesRow ? rowAt(pointer.y, kind, bench) : null;
    const between = row && "insert" in row;
    insert.style.opacity = between ? "1" : "0";
    if (row && "insert" in row) insert.style.transform = `translateY(${row.y - bench.getBoundingClientRect().top}px)`;

    editProject(() => apply(delta, row), { mergeKey, mergeWindow: Infinity });

    const project = useProjectStore.getState().project!;
    const now = boundsOf(project, ref);
    if (now) {
      const { fps } = project;
      const layer = layerById(project, edit.layerIdOf(project, ref) ?? "");
      const where = between ? "New layer" : changesRow ? layer?.name : null;
      const time = mode === "move" ? clock(now.start, fps) : `${((now.end - now.start) / fps).toFixed(1)} s`;
      tip.textContent = [duplicating ? "Copy" : null, time, where].filter(Boolean).join("  ·  ");
      tip.style.opacity = "1";
      tip.style.transform = `translate(${pointer.x + 14}px, ${pointer.y + 18}px)`;
    }
    if (ref.track !== "aroll" || mode === "move") return;
    // The video closes its own gaps. Shifting the rows keeps the dragged edge under the pointer.
    if (mode === "start") {
      bench.style.setProperty("--ripple", `${(from.durationInFrames - project.durationInFrames) * ppf}px`);
      guide.style.opacity = "0";
    }
    if (now) seekTo(mode === "start" ? now.start : now.end - 1);
  };

  const scrollAtEdges = () => {
    const box = scroller.getBoundingClientRect();
    const left = box.left + surface.headers() + EDGE_PX;
    const past = pointer.x > box.right - EDGE_PX ? pointer.x - (box.right - EDGE_PX) : pointer.x < left ? pointer.x - left : 0;
    const before = scroller.scrollLeft;
    if (past !== 0) scroller.scrollLeft += clamp(past / 3, -16, 16);
    if (changesRow) {
      const above = pointer.y - (box.top + 40);
      const below = pointer.y - (box.bottom - 24);
      if (above < 0) scroller.scrollTop += clamp(above / 4, -8, 0);
      if (below > 0) scroller.scrollTop += clamp(below / 4, 0, 8);
    }
    if (scroller.scrollLeft !== before) run();
    raf = requestAnimationFrame(scrollAtEdges);
  };

  const move = (e: PointerEvent) => {
    pointer = { x: e.clientX, y: e.clientY, alt: e.altKey };
    if (!moved) {
      if (Math.hypot(e.clientX - originX, changesRow ? e.clientY - event.clientY : 0) < CLICK_SLOP_PX) return;
      moved = true;
      // Held by the scroller, not by the block: the block is made anew when it changes rows or
      // passes a neighbour, and would drop the drag half way.
      scroller.setPointerCapture(pointerId);
      pausePlayback();
      if (!inGroup) select(ref);
      useUiStore.setState({ dragPxPerSecond: ppf * from.fps });
      raf = requestAnimationFrame(scrollAtEdges);
    }
    run();
  };

  const finish = (e: PointerEvent) => {
    cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", finish);
    for (const element of [guide, insert, tip]) element.style.opacity = "0";
    bench.style.setProperty("--ripple", "0px");
    if (!moved) {
      if (e.type === "pointerup") reveal(ref);
      return;
    }
    useUiStore.setState({ dragPxPerSecond: null });
    if (e.type === "pointercancel") {
      editProject(() => from, { mergeKey, mergeWindow: Infinity });
      return;
    }
    if (row && "insert" in row) {
      const { insert: index } = row;
      const layer = newId("layer");
      const move_ = ref.track === "audio" ? edit.moveAudio : edit.moveOverlay;
      editProject(() => move_(addLayer(from, kind, layer, { index }), ref.id, Math.max(0, bounds.start + delta), layer), { mergeKey, mergeWindow: Infinity });
    }
    if (duplicating) {
      // The dragged blocks become the copies. The originals go back to where they were.
      const now = useProjectStore.getState().project!;
      copy = copied({ ...from, layers: now.layers }, group);
      const { ids } = copy;
      const settle = <T extends { id: string }>(old: T[], next: T[]) => [...old, ...next.filter((b) => ids.has(b.id)).map((b) => ({ ...b, id: ids.get(b.id)! }))];
      const merged: TimelineProject = { ...from, layers: now.layers, overlays: settle(from.overlays, now.overlays), ...(from.audio && { audio: settle(from.audio, now.audio ?? []) }) };
      const clean = tidy(merged, [...ids.values()]);
      editProject(() => clean, { mergeKey, mergeWindow: Infinity });
      const [first, ...others] = group.flatMap((r) => (ids.has(r.id) ? [{ ...r, id: ids.get(r.id)! }] : []));
      if (first) select(first, others);
    }
  };

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", finish);
}

/** Slides copies that landed on their own originals to the nearest free spot. */
function tidy(project: TimelineProject, ids: string[]): TimelineProject {
  const sorted = { ...project, overlays: [...project.overlays].sort((a, b) => a.startFrame - b.startFrame), ...(project.audio && { audio: [...project.audio].sort((a, b) => a.startFrame - b.startFrame) }) };
  return ids.reduce((next, id) => {
    const overlay = next.overlays.find((o) => o.id === id);
    const sound = next.audio?.find((a) => a.id === id);
    if (overlay) {
      const rest = { ...next, overlays: next.overlays.filter((o) => o.id !== id) };
      return edit.duplicateOverlay(rest, overlay, overlay.startFrame, id) ?? rest;
    }
    if (sound) {
      const rest = { ...next, audio: next.audio!.filter((a) => a.id !== id) };
      return edit.duplicateAudio(rest, sound, sound.startFrame, id) ?? rest;
    }
    return next;
  }, sorted as TimelineProject);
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
