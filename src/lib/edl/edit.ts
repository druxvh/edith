import type {
  ARollSegment,
  CaptionBlock,
  OverlayBlock,
  OverlayProps,
  OverlayType,
  TimelineProject,
  TransitionBlock,
} from "../../types/timeline";
import { splitSegments } from "./applyPlan";
import {
  packSegments,
  sourceEnd,
  sourceToTimeline,
  sourceToTimelineExact,
  timelineToSource,
  totalDuration,
} from "./segments";
import { clamp } from "./time";
import { DEFAULT_TRANSITION_FRAMES, maxTransitionFrames, MIN_TRANSITION_FRAMES } from "./transitions";

/**
 * Manual edits, as pure functions from project to project. Unlike the AI sanitizer these
 * do not enforce the four-second gap: a person may place graphics as close as they like,
 * but blocks on one track can never overlap or leave the video.
 */
export const MIN_BLOCK_FRAMES = 15;
export const MIN_SEGMENT_FRAMES = 8;

export type Edge = "start" | "end";
interface Timed {
  id: string;
  startFrame: number;
  durationInFrames: number;
}
const endOf = (block: Timed) => block.startFrame + block.durationInFrames;
const byStart = (a: Timed, b: Timed) => a.startFrame - b.startFrame;

/** Free stretches of a track, ignoring one block. */
function gaps(blocks: Timed[], ignoreId: string | null, total: number) {
  const free: { from: number; to: number }[] = [];
  let cursor = 0;
  for (const block of [...blocks].sort(byStart)) {
    if (block.id === ignoreId) continue;
    if (block.startFrame > cursor) free.push({ from: cursor, to: block.startFrame });
    cursor = Math.max(cursor, endOf(block));
  }
  if (cursor < total) free.push({ from: cursor, to: total });
  return free;
}

/** Closest start to `wanted` where a block of this length fits, jumping over neighbours. */
function nearestStart(blocks: Timed[], id: string | null, wanted: number, length: number, total: number): number | null {
  const options = gaps(blocks, id, total)
    .filter((gap) => gap.to - gap.from >= length)
    .map((gap) => clamp(wanted, gap.from, gap.to - length));
  if (options.length === 0) return null;
  return options.reduce((best, start) => (Math.abs(start - wanted) < Math.abs(best - wanted) ? start : best));
}

function moveBlock<T extends Timed>(blocks: T[], id: string, startFrame: number, total: number): T[] {
  const block = blocks.find((b) => b.id === id);
  if (!block) return blocks;
  const start = nearestStart(blocks, id, Math.round(startFrame), block.durationInFrames, total);
  if (start === null || start === block.startFrame) return blocks;
  return blocks.map((b) => (b.id === id ? { ...b, startFrame: start } : b)).sort(byStart);
}

/** New bounds after dragging one edge to `frame`, stopped by neighbours and a minimum length. */
function trimBounds(blocks: Timed[], block: Timed, edge: Edge, frame: number, total: number) {
  const others = blocks.filter((b) => b.id !== block.id);
  const end = endOf(block);
  if (edge === "start") {
    const floor = Math.max(0, ...others.filter((b) => b.startFrame < block.startFrame).map(endOf));
    const startFrame = clamp(Math.round(frame), floor, end - MIN_BLOCK_FRAMES);
    return { startFrame, durationInFrames: end - startFrame };
  }
  const ceiling = Math.min(total, ...others.filter((b) => b.startFrame > block.startFrame).map((b) => b.startFrame));
  const nextEnd = clamp(Math.round(frame), block.startFrame + MIN_BLOCK_FRAMES, ceiling);
  return { startFrame: block.startFrame, durationInFrames: nextEnd - block.startFrame };
}

/* ------------------------------------------------------------------ */
/* Overlays                                                            */
/* ------------------------------------------------------------------ */

const DEFAULT_PROPS: { [T in OverlayType]: OverlayProps<T> } = {
  stat_counter: { value: 100, suffix: "%", label: "What this measures" },
  bar_chart: {
    title: "Compare values",
    items: [
      { label: "First", value: 24 },
      { label: "Second", value: 48 },
      { label: "Third", value: 72 },
    ],
  },
  donut_chart: { title: "Share of total", percentage: 50, label: "What this is a share of" },
  lower_third: { heading: "Full name", subheading: "Role, company" },
  progress_steps: { title: "How it works", steps: ["First step", "Second step", "Third step"], activeIndex: 2 },
  kinetic_quote: { quote: "The one line people should remember", accentWord: "remember" },
  broll_card: { title: "Supporting visual", caption: "Add an image or keep the title" },
};

export function addOverlay(
  project: TimelineProject,
  type: OverlayType,
  atFrame: number,
  id: string,
): TimelineProject | null {
  const { overlays, durationInFrames: total, fps } = project;
  const wanted = 4 * fps;
  const rooms = gaps(overlays, null, total).filter((gap) => gap.to - gap.from >= fps);
  if (rooms.length === 0) return null;
  const distance = (gap: { from: number; to: number }) =>
    atFrame < gap.from ? gap.from - atFrame : atFrame > gap.to - fps ? atFrame - (gap.to - fps) : 0;
  const room = rooms.reduce((best, gap) => (distance(gap) < distance(best) ? gap : best));
  const startFrame = clamp(Math.round(atFrame), room.from, room.to - fps);
  const overlay = {
    id,
    type,
    startFrame,
    durationInFrames: Math.min(wanted, room.to - startFrame),
    placement: type === "kinetic_quote" ? "center" : type === "lower_third" ? "left" : "right",
    props: DEFAULT_PROPS[type],
  } as OverlayBlock;
  return { ...project, overlays: [...overlays, overlay].sort(byStart) };
}

export function updateOverlay(
  project: TimelineProject,
  id: string,
  update: (overlay: OverlayBlock) => OverlayBlock,
): TimelineProject {
  return { ...project, overlays: project.overlays.map((o) => (o.id === id ? update(o) : o)) };
}

export const moveOverlay = (project: TimelineProject, id: string, startFrame: number): TimelineProject => {
  const overlays = moveBlock(project.overlays, id, startFrame, project.durationInFrames);
  return overlays === project.overlays ? project : { ...project, overlays };
};

export function trimOverlay(project: TimelineProject, id: string, edge: Edge, frame: number): TimelineProject {
  return updateOverlay(project, id, (overlay) => ({
    ...overlay,
    ...trimBounds(project.overlays, overlay, edge, frame, project.durationInFrames),
  }));
}

/* ------------------------------------------------------------------ */
/* Captions                                                            */
/* ------------------------------------------------------------------ */

export function updateCaption(
  project: TimelineProject,
  id: string,
  update: (caption: CaptionBlock) => CaptionBlock,
): TimelineProject {
  return { ...project, captions: project.captions.map((c) => (c.id === id ? update(c) : c)) };
}

export const moveCaption = (project: TimelineProject, id: string, startFrame: number): TimelineProject => {
  const captions = moveBlock(project.captions, id, startFrame, project.durationInFrames);
  return captions === project.captions ? project : { ...project, captions };
};

/** Words keep their absolute moment when an edge moves; ones left outside stick to the edge. */
export function trimCaption(project: TimelineProject, id: string, edge: Edge, frame: number): TimelineProject {
  return updateCaption(project, id, (caption) => {
    const bounds = trimBounds(project.captions, caption, edge, frame, project.durationInFrames);
    const shift = bounds.startFrame - caption.startFrame;
    return {
      ...caption,
      ...bounds,
      words: caption.words.map((word) => {
        const from = clamp(word.from - shift, 0, bounds.durationInFrames - 1);
        return { ...word, from, to: clamp(word.to - shift, from + 1, bounds.durationInFrames) };
      }),
    };
  });
}

/* ------------------------------------------------------------------ */
/* A-roll                                                              */
/* ------------------------------------------------------------------ */

/** Lays blocks out again after the video changed length, dropping what no longer fits. */
function settle<T extends Timed>(blocks: T[], total: number): T[] {
  let cursor = 0;
  return [...blocks].sort(byStart).flatMap((block) => {
    const startFrame = Math.max(block.startFrame, cursor);
    const durationInFrames = Math.min(block.durationInFrames, total - startFrame);
    if (durationInFrames < MIN_BLOCK_FRAMES) return [];
    cursor = startFrame + durationInFrames;
    return [{ ...block, startFrame, durationInFrames }];
  });
}

/**
 * Replaces the A-roll and carries everything else along. Each graphic and caption word is
 * followed through the *source* footage, so it stays on the words it belongs to no matter
 * what was cut before it.
 */
export function withSegments(project: TimelineProject, changed: ARollSegment[]): TimelineProject {
  const before = project.aRollSegments;
  const segments = packSegments(changed);
  const total = totalDuration(segments);
  if (segments.length === 0) return project;

  const overlays = project.overlays.map((overlay) => ({
    ...overlay,
    startFrame: sourceToTimeline(segments, timelineToSource(before, overlay.startFrame)),
  }));

  const captions = project.captions.flatMap((caption): CaptionBlock[] => {
    const words = caption.words.flatMap((word) => {
      const at = sourceToTimelineExact(segments, timelineToSource(before, caption.startFrame + word.from));
      return at === null ? [] : [{ text: word.text, at, length: word.to - word.from }];
    });
    if (words.length === 0) return [];
    const startFrame = words[0].at;
    const linger = caption.durationInFrames - caption.words.at(-1)!.to;
    const last = words.at(-1)!;
    const endFrame = Math.min(total, last.at + last.length + linger);
    return [
      {
        ...caption,
        startFrame,
        durationInFrames: Math.max(1, endFrame - startFrame),
        words: words.map((word) => {
          const from = Math.max(0, word.at - startFrame);
          return { text: word.text, from, to: Math.max(from + 1, Math.min(from + word.length, endFrame - startFrame)) };
        }),
      },
    ];
  });
  captions.sort(byStart);
  const trimmedCaptions = captions.flatMap((caption, i) => {
    const ceiling = captions[i + 1]?.startFrame ?? total;
    const durationInFrames = Math.min(caption.durationInFrames, ceiling - caption.startFrame);
    return durationInFrames > 0 ? [{ ...caption, durationInFrames }] : [];
  });

  return {
    ...project,
    aRollSegments: segments,
    durationInFrames: total,
    overlays: settle(overlays, total),
    captions: trimmedCaptions,
    transitions: project.transitions.filter((transition) => canTransitionInto({ ...project, aRollSegments: segments }, transition.toSegmentId)),
  };
}

export function updateSegment(
  project: TimelineProject,
  id: string,
  patch: Partial<Pick<ARollSegment, "zoom" | "focusX" | "focusY">>,
): TimelineProject {
  return {
    ...project,
    aRollSegments: project.aRollSegments.map((s) => (s.id === id ? { ...s, ...patch } : s)),
  };
}

/** Moves one edge by `delta` frames. An edge can reveal cut footage but never a neighbour's. */
export function trimSegment(project: TimelineProject, id: string, edge: Edge, delta: number): TimelineProject {
  const { aRollSegments: segments, sourceDurationInFrames } = project;
  const index = segments.findIndex((s) => s.id === id);
  if (index === -1) return project;
  const segment = segments[index];
  const end = sourceEnd(segment);
  const others = segments.filter((s) => s.id !== id);
  const step = Math.round(delta);
  let next: ARollSegment;
  if (edge === "start") {
    const floor = Math.max(0, ...others.map(sourceEnd).filter((e) => e <= segment.sourceStartFrame));
    const sourceStartFrame = clamp(segment.sourceStartFrame + step, floor, end - MIN_SEGMENT_FRAMES);
    next = { ...segment, sourceStartFrame, durationInFrames: end - sourceStartFrame };
  } else {
    const ceiling = Math.min(sourceDurationInFrames, ...others.map((s) => s.sourceStartFrame).filter((s) => s >= end));
    const nextEnd = clamp(end + step, segment.sourceStartFrame + MIN_SEGMENT_FRAMES, ceiling);
    next = { ...segment, durationInFrames: nextEnd - segment.sourceStartFrame };
  }
  if (next.durationInFrames === segment.durationInFrames) return project;
  return withSegments(project, segments.map((s) => (s.id === id ? next : s)));
}

export function deleteSegment(project: TimelineProject, id: string): TimelineProject {
  if (project.aRollSegments.length < 2) return project;
  return withSegments(project, project.aRollSegments.filter((s) => s.id !== id));
}

/** Cuts the A-roll at a frame. Returns the same project when the cut would leave a sliver. */
export function splitAt(project: TimelineProject, frame: number): TimelineProject {
  const segments = splitSegments(project.aRollSegments, Math.round(frame), MIN_SEGMENT_FRAMES);
  return segments.length === project.aRollSegments.length ? project : { ...project, aRollSegments: segments };
}

/* ------------------------------------------------------------------ */
/* Transitions                                                         */
/* ------------------------------------------------------------------ */

export function canTransitionInto(project: TimelineProject, segmentId: string): boolean {
  const index = project.aRollSegments.findIndex((s) => s.id === segmentId);
  return maxTransitionFrames(project.aRollSegments, index, project.sourceDurationInFrames) >= MIN_TRANSITION_FRAMES;
}

export function addTransition(project: TimelineProject, toSegmentId: string, id: string): TimelineProject {
  if (!canTransitionInto(project, toSegmentId)) return project;
  if (project.transitions.some((t) => t.toSegmentId === toSegmentId)) return project;
  const block: TransitionBlock = { id, toSegmentId, durationInFrames: DEFAULT_TRANSITION_FRAMES, kind: "preset" };
  return { ...project, transitions: [...project.transitions, block] };
}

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

/* ------------------------------------------------------------------ */
/* Canvas                                                              */
/* ------------------------------------------------------------------ */

export type AspectRatio = "16:9" | "9:16";
export const aspectOf = (project: Pick<TimelineProject, "width" | "height">): AspectRatio =>
  project.height > project.width ? "9:16" : "16:9";

export function setAspect(project: TimelineProject, aspect: AspectRatio): TimelineProject {
  if (aspectOf(project) === aspect) return project;
  return aspect === "9:16" ? { ...project, width: 1080, height: 1920 } : { ...project, width: 1920, height: 1080 };
}

/* ------------------------------------------------------------------ */
/* Removing                                                            */
/* ------------------------------------------------------------------ */

const without = <T extends { id: string }>(blocks: T[], id: string) => blocks.filter((block) => block.id !== id);

export function removeBlock(
  project: TimelineProject,
  track: "aroll" | "overlay" | "caption" | "transition",
  id: string,
): TimelineProject {
  switch (track) {
    case "aroll":
      return deleteSegment(project, id);
    case "overlay":
      return { ...project, overlays: without(project.overlays, id) };
    case "caption":
      return { ...project, captions: without(project.captions, id) };
    case "transition":
      return { ...project, transitions: without(project.transitions, id) };
  }
}
