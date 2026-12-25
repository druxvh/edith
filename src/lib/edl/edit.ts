import type {
  ARollSegment,
  AudioBlock,
  CaptionBlock,
  CaptionOverride,
  FramingKey,
  Grade,
  Keyframe,
  Lane,
  Marker,
  OverlayBlock,
  OverlayProps,
  OverlayType,
  TimelineProject,
  TranscriptWord,
  Transform,
  TransformKey,
  TransitionBlock,
} from "../../types/timeline";
import { FRAMING_KEYS, MAX_SPEED, MIN_SPEED, OVERLAY_TRACKS } from "../../types/timeline";
import { clipKeys, removeKey, scaleKeys, setKey, shiftKeys, valueAt } from "./animate";
import { splitSegments } from "./applyPlan";
import { buildCaptions } from "./captions";
import {
  DEFAULT_FOCUS,
  packSegments,
  segmentAt,
  segmentEnd,
  sourceEnd,
  sourceSpan,
  sourceToTimeline,
  sourceToTimelineExact,
  speedOf,
  timelineToSource,
  totalDuration,
} from "./segments";
import { clamp, secondsToFrames } from "./time";
import { DEFAULT_TRANSITION_FRAMES, maxTransitionFrames, MIN_TRANSITION_FRAMES } from "./transitions";

/**
 * Manual edits, as pure functions from project to project. Unlike the AI sanitizer these
 * do not enforce the four-second gap: a person may place graphics as close as they like,
 * but blocks on one track can never overlap or leave the video.
 */
export const MIN_BLOCK_FRAMES = 6;
export const MIN_SEGMENT_FRAMES = 4;

export type Edge = "start" | "end";
interface Timed {
  id: string;
  startFrame: number;
  durationInFrames: number;
}
const endOf = (block: Timed) => block.startFrame + block.durationInFrames;
const byStart = (a: Timed, b: Timed) => a.startFrame - b.startFrame;
export const trackOf = (block: { track?: number }) => block.track ?? 0;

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

export const DEFAULT_PROPS: { [T in OverlayType]: OverlayProps<T> } = {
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
  title_card: { eyebrow: "Chapter one", title: "Your title here", subtitle: "A short line that sets it up" },
  text: { text: "Your text", size: 84, align: "center", font: "heading", background: "none", shadow: true },
  line_chart: {
    title: "Growth over time",
    points: [
      { label: "Q1", value: 12 },
      { label: "Q2", value: 19 },
      { label: "Q3", value: 31 },
      { label: "Q4", value: 48 },
    ],
  },
  comparison: { title: "Before and after", before: { label: "Before", value: 14 }, after: { label: "After", value: 3 } },
  checklist: { title: "What you need", items: ["First thing", "Second thing", "Third thing"], mark: "check" },
  callout: { text: "Look here", arrow: "down" },
  social: { platform: "Instagram", handle: "@yourname", action: "Follow" },
  message: { name: "Alex", text: "This changed how our whole team works.", side: "left" },
  countdown: { from: 3 },
  typewriter: { text: "Typed out, one letter at a time" },
  media: { kind: "image", fit: "card", width: 0.36 },
  annotation: { shape: "circle", width: 360, height: 220, thickness: 10 },
};

export type NewOverlay = {
  [T in OverlayType]: { type: T; props: OverlayProps<T> } & Partial<Pick<OverlayBlock, "placement" | "motion" | "transform" | "style" | "keyframes">>;
}[OverlayType];

const onTrack = (overlays: OverlayBlock[], track: number) => overlays.filter((o) => trackOf(o) === track);
const defaultPlacement = (type: OverlayType) =>
  type === "lower_third" ? "left" : type === "stat_counter" || type.endsWith("chart") || ["progress_steps", "broll_card", "comparison", "checklist", "message", "social"].includes(type) ? "right" : "center";

/**
 * Places a graphic exactly at `atFrame`, on the lowest track that is free there. Only when all
 * tracks are busy does it slide to the nearest gap. Null means there is no room left at all.
 */
export function addOverlay(
  project: TimelineProject,
  block: NewOverlay | OverlayType,
  atFrame: number,
  id: string,
  options: { durationInFrames?: number; track?: number } = {},
): TimelineProject | null {
  const template = typeof block === "string" ? ({ type: block, props: DEFAULT_PROPS[block] } as NewOverlay) : block;
  const { overlays, durationInFrames: total, fps } = project;
  const wanted = options.durationInFrames ?? 4 * fps;
  const least = Math.min(fps, wanted);
  const tracks = options.track === undefined ? Array.from({ length: OVERLAY_TRACKS }, (_, i) => i) : [options.track];

  const rooms = tracks.flatMap((track) =>
    gaps(onTrack(overlays, track), null, total)
      .filter((gap) => gap.to - gap.from >= least)
      .map((gap) => {
        const startFrame = clamp(Math.round(atFrame), gap.from, gap.to - least);
        return { track, startFrame, durationInFrames: Math.min(wanted, gap.to - startFrame) };
      }),
  );
  if (rooms.length === 0) return null;
  const cost = (room: (typeof rooms)[number]) => Math.abs(room.startFrame - atFrame) * 10 + (wanted - room.durationInFrames) * 2 + room.track;
  const room = rooms.reduce((best, candidate) => (cost(candidate) < cost(best) ? candidate : best));

  const overlay = {
    placement: defaultPlacement(template.type),
    ...template,
    id,
    startFrame: room.startFrame,
    durationInFrames: room.durationInFrames,
    ...(room.track > 0 && { track: room.track }),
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

export function moveOverlay(project: TimelineProject, id: string, startFrame: number, track?: number): TimelineProject {
  const overlay = project.overlays.find((o) => o.id === id);
  if (!overlay) return project;
  const lane = clamp(track ?? trackOf(overlay), 0, OVERLAY_TRACKS - 1);
  const start = nearestStart(onTrack(project.overlays, lane), id, Math.round(startFrame), overlay.durationInFrames, project.durationInFrames);
  if (start === null || (start === overlay.startFrame && lane === trackOf(overlay))) return project;
  return {
    ...project,
    overlays: project.overlays.map((o) => (o.id === id ? { ...o, startFrame: start, track: lane } : o)).sort(byStart),
  };
}

export function trimOverlay(project: TimelineProject, id: string, edge: Edge, frame: number): TimelineProject {
  return updateOverlay(project, id, (overlay) => {
    const bounds = trimBounds(onTrack(project.overlays, trackOf(overlay)), overlay, edge, frame, project.durationInFrames);
    const keyframes = clipKeys(shiftKeys(overlay.keyframes, bounds.startFrame - overlay.startFrame), bounds.durationInFrames);
    return { ...overlay, ...bounds, ...(overlay.keyframes && { keyframes }) };
  });
}

export function duplicateOverlay(project: TimelineProject, source: OverlayBlock, atFrame: number, id: string): TimelineProject | null {
  const { id: _id, startFrame: _start, durationInFrames, track: _track, ...rest } = source;
  return addOverlay(project, rest as NewOverlay, atFrame, id, { durationInFrames });
}

/** Cuts a graphic in two that play on without a second entrance. */
export function splitOverlay(project: TimelineProject, id: string, frame: number, newId: string): TimelineProject {
  const overlay = project.overlays.find((o) => o.id === id);
  if (!overlay) return project;
  const offset = Math.round(frame) - overlay.startFrame;
  if (offset < MIN_BLOCK_FRAMES || overlay.durationInFrames - offset < MIN_BLOCK_FRAMES) return project;
  const still = { kind: "none" as const, durationInFrames: 1, ease: "linear" as const };
  const first = { ...overlay, durationInFrames: offset, motion: { ...overlay.motion, out: still }, keyframes: clipKeys(overlay.keyframes, offset) };
  const second = { ...overlay, id: newId, startFrame: overlay.startFrame + offset, durationInFrames: overlay.durationInFrames - offset, motion: { ...overlay.motion, in: still }, keyframes: shiftKeys(overlay.keyframes, offset) };
  return { ...project, overlays: project.overlays.flatMap((o) => (o.id === id ? [first, second] : [o])).sort(byStart) };
}

/* ------------------------------------------------------------------ */
/* Keyframes                                                           */
/* ------------------------------------------------------------------ */

export const IDENTITY: Transform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

export const transformAt = (overlay: OverlayBlock, frame: number): Transform => {
  const base = overlay.transform ?? IDENTITY;
  const { keyframes } = overlay;
  if (!keyframes) return base;
  return {
    x: valueAt(base.x, keyframes.x, frame),
    y: valueAt(base.y, keyframes.y, frame),
    scale: valueAt(base.scale, keyframes.scale, frame),
    rotation: valueAt(base.rotation, keyframes.rotation, frame),
    opacity: valueAt(base.opacity, keyframes.opacity, frame),
  };
};

export type Framing = Record<FramingKey, number>;
export const framingAt = (segment: ARollSegment, frame: number): Framing => ({
  zoom: valueAt(segment.zoom, segment.keyframes?.zoom, frame),
  focusX: valueAt(segment.focusX, segment.keyframes?.focusX, frame),
  focusY: valueAt(segment.focusY, segment.keyframes?.focusY, frame),
  rotation: valueAt(segment.rotation ?? 0, segment.keyframes?.rotation, frame),
});

const withKeys = <K extends string>(map: Partial<Record<K, Keyframe[]>> | undefined, key: K, keys: Keyframe[] | null) => {
  const { [key]: _old, ...others } = (map ?? {}) as Record<K, Keyframe[]>;
  const next = keys && keys.length > 0 ? { ...others, [key]: keys } : others;
  return Object.keys(next).length > 0 ? (next as Partial<Record<K, Keyframe[]>>) : undefined;
};

/** Sets a value the way Premiere does: a keyed property gets a key on this frame, others just change. */
export function setTransform(project: TimelineProject, id: string, patch: Partial<Transform>, frame: number): TimelineProject {
  return updateOverlay(project, id, (overlay) => {
    let { keyframes } = overlay;
    const transform = { ...(overlay.transform ?? IDENTITY) };
    for (const [key, value] of Object.entries(patch) as [TransformKey, number][]) {
      if (keyframes?.[key]) keyframes = withKeys(keyframes, key, setKey(keyframes[key], clamp(frame, 0, overlay.durationInFrames - 1), value));
      else transform[key] = value;
    }
    return { ...overlay, transform, keyframes };
  });
}

/** Turns animation on for a property (first key at this frame) or off (keeping the current value). */
export function toggleTransformKeys(project: TimelineProject, id: string, key: TransformKey, frame: number): TimelineProject {
  return updateOverlay(project, id, (overlay) => {
    const at = clamp(frame, 0, overlay.durationInFrames - 1);
    const value = transformAt(overlay, at)[key];
    const keyed = overlay.keyframes?.[key];
    return {
      ...overlay,
      transform: { ...(overlay.transform ?? IDENTITY), [key]: value },
      keyframes: withKeys(overlay.keyframes, key, keyed ? null : setKey(undefined, at, value)),
    };
  });
}

/** Replaces one property's keys. Used to add, remove, drag and re-ease them. */
export const setTransformKeys = (project: TimelineProject, id: string, key: TransformKey, keys: Keyframe[]): TimelineProject =>
  updateOverlay(project, id, (overlay) => ({ ...overlay, keyframes: withKeys(overlay.keyframes, key, keys) }));

export function resetTransform(project: TimelineProject, id: string): TimelineProject {
  return updateOverlay(project, id, ({ transform: _t, keyframes: _k, ...overlay }) => overlay as OverlayBlock);
}

export function setFraming(project: TimelineProject, id: string, patch: Partial<Framing>, frame: number): TimelineProject {
  return patchSegment(project, id, (segment) => {
    let { keyframes } = segment;
    const base: Partial<Framing> = {};
    for (const [key, value] of Object.entries(patch) as [FramingKey, number][]) {
      if (keyframes?.[key]) keyframes = withKeys(keyframes, key, setKey(keyframes[key], clamp(frame, 0, segment.durationInFrames - 1), value));
      else base[key] = value;
    }
    return { ...segment, ...base, keyframes };
  });
}

export function toggleFramingKeys(project: TimelineProject, id: string, key: FramingKey, frame: number): TimelineProject {
  return patchSegment(project, id, (segment) => {
    const at = clamp(frame, 0, segment.durationInFrames - 1);
    const value = framingAt(segment, at)[key];
    const keyed = segment.keyframes?.[key];
    return { ...segment, [key]: value, keyframes: withKeys(segment.keyframes, key, keyed ? null : setKey(undefined, at, value)) };
  });
}

export const setFramingKeys = (project: TimelineProject, id: string, key: FramingKey, keys: Keyframe[]): TimelineProject =>
  patchSegment(project, id, (segment) => ({ ...segment, keyframes: withKeys(segment.keyframes, key, keys) }));

/** Frames of a block that hold a keyframe for any property. */
export const keyframeFrames = (block: { keyframes?: Partial<Record<string, Keyframe[]>> }): number[] =>
  [...new Set(Object.values(block.keyframes ?? {}).flatMap((keys) => keys?.map((key) => key.frame) ?? []))].sort((a, b) => a - b);

const mapAllKeys = <B extends { keyframes?: Partial<Record<string, Keyframe[]>> }>(block: B, change: (keys: Keyframe[]) => Keyframe[]): B => {
  const entries = Object.entries(block.keyframes ?? {}).map(([key, keys]) => [key, change(keys ?? [])] as const).filter(([, keys]) => keys.length > 0);
  return { ...block, keyframes: entries.length > 0 ? Object.fromEntries(entries) : undefined };
};
const onAnimated = (project: TimelineProject, track: "overlay" | "aroll", id: string, change: (keys: Keyframe[]) => Keyframe[]): TimelineProject =>
  track === "overlay" ? updateOverlay(project, id, (o) => mapAllKeys(o, change)) : patchSegment(project, id, (s) => mapAllKeys(s, change));

/** Slides every keyframe on one frame to another. It stops short of the next one instead of replacing it. */
export function moveKeyframes(project: TimelineProject, track: "overlay" | "aroll", id: string, from: number, to: number): TimelineProject {
  const block = (track === "overlay" ? project.overlays : project.aRollSegments).find((b) => b.id === id);
  if (!block) return project;
  const others = keyframeFrames(block).filter((frame) => frame !== from);
  const low = (others.findLast((frame) => frame < from) ?? -1) + 1;
  const high = (others.find((frame) => frame > from) ?? block.durationInFrames) - 1;
  const target = clamp(Math.round(to), low, high);
  return target === from ? project : onAnimated(project, track, id, (keys) => keys.map((key) => (key.frame === from ? { ...key, frame: target } : key)));
}

export const deleteKeyframes = (project: TimelineProject, track: "overlay" | "aroll", id: string, frame: number): TimelineProject =>
  onAnimated(project, track, id, (keys) => removeKey(keys, frame));

export const easeKeyframes = (project: TimelineProject, track: "overlay" | "aroll", id: string, frame: number, ease: Keyframe["ease"]): TimelineProject =>
  onAnimated(project, track, id, (keys) => keys.map((key) => (key.frame === frame ? { ...key, ease } : key)));

export { removeKey, setKey };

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

export function moveCaption(project: TimelineProject, id: string, startFrame: number): TimelineProject {
  const caption = project.captions.find((c) => c.id === id);
  if (!caption) return project;
  const start = nearestStart(project.captions, id, Math.round(startFrame), caption.durationInFrames, project.durationInFrames);
  if (start === null || start === caption.startFrame) return project;
  return { ...project, captions: project.captions.map((c) => (c.id === id ? { ...c, startFrame: start } : c)).sort(byStart) };
}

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

/** Cuts a caption in two at a frame, between words. */
export function splitCaption(project: TimelineProject, id: string, frame: number, newId: string): TimelineProject {
  const caption = project.captions.find((c) => c.id === id);
  if (!caption) return project;
  const offset = frame - caption.startFrame;
  const before = caption.words.filter((w) => w.from < offset);
  const after = caption.words.filter((w) => w.from >= offset);
  if (before.length === 0 || after.length === 0) return project;
  const at = after[0].from;
  const first = { ...caption, durationInFrames: at, words: before.map((w) => ({ ...w, to: Math.min(w.to, at) })) };
  const second = {
    ...caption,
    id: newId,
    startFrame: caption.startFrame + at,
    durationInFrames: caption.durationInFrames - at,
    words: after.map((w) => ({ ...w, from: w.from - at, to: w.to - at })),
  };
  return { ...project, captions: project.captions.flatMap((c) => (c.id === id ? [first, second] : [c])) };
}

/** Joins a caption with the one after it. */
export function mergeCaption(project: TimelineProject, id: string): TimelineProject {
  const index = project.captions.findIndex((c) => c.id === id);
  const first = project.captions[index];
  const second = project.captions[index + 1];
  if (!first || !second) return project;
  const shift = second.startFrame - first.startFrame;
  const merged: CaptionBlock = {
    ...first,
    durationInFrames: shift + second.durationInFrames,
    words: [...first.words, ...second.words.map((w) => ({ ...w, from: w.from + shift, to: w.to + shift }))],
  };
  return { ...project, captions: project.captions.flatMap((c, i) => (i === index ? [merged] : i === index + 1 ? [] : [c])) };
}

export function setCaptionStyle(project: TimelineProject, patch: CaptionOverride | null): TimelineProject {
  if (patch === null) return { ...project, captionStyle: undefined };
  return { ...project, captionStyle: { ...project.captionStyle, ...patch } };
}

/** Writes captions again from the transcript, discarding hand edits to their text. */
export const rebuildCaptions = (project: TimelineProject, words: TranscriptWord[]): TimelineProject => ({
  ...project,
  captions: buildCaptions(words, project.aRollSegments, project.fps),
});

/* ------------------------------------------------------------------ */
/* A-roll                                                              */
/* ------------------------------------------------------------------ */

/** Lays blocks out again after the video changed length, dropping what no longer fits. */
function settle<T extends Timed>(blocks: T[], total: number): T[] {
  let cursor = 0;
  return [...blocks].sort(byStart).flatMap((block) => {
    const startFrame = Math.max(block.startFrame, cursor);
    const durationInFrames = Math.min(block.durationInFrames, total - startFrame);
    if (durationInFrames < Math.min(MIN_BLOCK_FRAMES, block.durationInFrames)) return [];
    cursor = startFrame + durationInFrames;
    return [{ ...block, startFrame, durationInFrames }];
  });
}

const settleTracks = <T extends Timed & { track?: number }>(blocks: T[], total: number): T[] =>
  [...new Set(blocks.map(trackOf))].flatMap((track) => settle(blocks.filter((b) => trackOf(b) === track), total)).sort(byStart);

/**
 * Replaces the A-roll and carries everything else along. Each graphic, sound effect, marker
 * and caption word is followed through the *source* footage, so it stays on the words it
 * belongs to no matter what was cut before it. Music keeps its place on the timeline.
 */
export function withSegments(project: TimelineProject, changed: ARollSegment[]): TimelineProject {
  const before = project.aRollSegments;
  const segments = packSegments(changed);
  const total = totalDuration(segments);
  if (segments.length === 0) return project;
  const follow = (frame: number) => sourceToTimeline(segments, timelineToSource(before, frame));

  const captions = project.captions.flatMap((caption): CaptionBlock[] => {
    const linger = caption.durationInFrames - caption.words.at(-1)!.to;
    const placed = caption.words.flatMap((word) => {
      const at = sourceToTimelineExact(segments, timelineToSource(before, caption.startFrame + word.from));
      if (at === null) return [];
      const end = sourceToTimelineExact(segments, timelineToSource(before, caption.startFrame + word.to - 1));
      return [{ text: word.text, was: word.from, at, length: end !== null && end >= at ? end - at + 1 : word.to - word.from }];
    });
    // Words that no longer follow one another, because a clip between them moved, part ways.
    const runs: (typeof placed)[] = [];
    for (const word of placed) {
      const last = runs.at(-1)?.at(-1);
      const together = last && word.at > last.at && word.at - last.at <= (word.was - last.was) / MIN_SPEED + 8;
      if (together) runs.at(-1)!.push(word);
      else runs.push([word]);
    }
    return runs.map((words, run) => {
      const startFrame = words[0].at;
      const last = words.at(-1)!;
      const endFrame = Math.min(total, last.at + last.length + linger);
      return {
        ...caption,
        id: run === 0 ? caption.id : `${caption.id}~${run}`,
        startFrame,
        durationInFrames: Math.max(1, endFrame - startFrame),
        words: words.map((word) => {
          const from = word.at - startFrame;
          return { text: word.text, from, to: Math.max(from + 1, Math.min(from + word.length, endFrame - startFrame)) };
        }),
      };
    });
  });
  captions.sort(byStart);
  const trimmedCaptions = captions.flatMap((caption, i) => {
    const ceiling = captions[i + 1]?.startFrame ?? total;
    const durationInFrames = Math.min(caption.durationInFrames, ceiling - caption.startFrame);
    const words = caption.words.filter((word) => word.from < durationInFrames).map((word) => ({ ...word, to: Math.min(word.to, durationInFrames) }));
    return words.length > 0 ? [{ ...caption, durationInFrames, words }] : [];
  });

  const next: TimelineProject = {
    ...project,
    aRollSegments: segments,
    durationInFrames: total,
    overlays: settleTracks(project.overlays.map((o) => ({ ...o, startFrame: follow(o.startFrame) })), total),
    captions: trimmedCaptions,
  };
  if (project.audio) {
    next.audio = settleTracks(project.audio.map((a) => (a.track === 0 ? a : { ...a, startFrame: follow(a.startFrame) })), total);
  }
  if (project.markers) {
    next.markers = project.markers.map((m) => ({ ...m, frame: follow(m.frame) })).sort((a, b) => a.frame - b.frame);
  }
  next.transitions = project.transitions.filter((transition) => canTransitionInto(next, transition.toSegmentId));
  return next;
}

const patchSegment = (project: TimelineProject, id: string, update: (segment: ARollSegment) => ARollSegment): TimelineProject => ({
  ...project,
  aRollSegments: project.aRollSegments.map((s) => (s.id === id ? update(s) : s)),
});

/** Settings that do not change what footage plays or for how long. */
export function updateSegment(
  project: TimelineProject,
  id: string,
  patch: Partial<Pick<ARollSegment, "zoom" | "focusX" | "focusY" | "rotation" | "mirrored" | "volume" | "grade" | "move">>,
): TimelineProject {
  return patchSegment(project, id, (segment) => ({ ...segment, ...patch }));
}

export const NEUTRAL_GRADE: Grade = {
  look: "none",
  lookAmount: 1,
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  vignette: 0,
  grain: 0,
  blur: 0,
};

export const setGrade = (project: TimelineProject, id: string, patch: Partial<Grade>): TimelineProject =>
  patchSegment(project, id, (segment) => ({ ...segment, grade: { ...(segment.grade ?? NEUTRAL_GRADE), ...patch } }));

/** Copies one clip's colour or camera move to every clip. */
export function applyToAllSegments(project: TimelineProject, id: string, what: "grade" | "move" | "volume"): TimelineProject {
  const source = project.aRollSegments.find((s) => s.id === id);
  if (!source) return project;
  return { ...project, aRollSegments: project.aRollSegments.map((s) => ({ ...s, [what]: source[what] })) };
}

/** Plays the same footage faster or slower. Everything after it moves to match. */
export function setSpeed(project: TimelineProject, id: string, speed: number): TimelineProject {
  const segment = project.aRollSegments.find((s) => s.id === id);
  if (!segment) return project;
  const span = sourceSpan(segment);
  const next = clamp(speed, MIN_SPEED, Math.min(MAX_SPEED, span / MIN_SEGMENT_FRAMES));
  // Rounded down so the clip never asks for a source frame that belongs to its neighbour.
  const durationInFrames = Math.max(MIN_SEGMENT_FRAMES, Math.floor(span / next));
  if (next === speedOf(segment)) return project;
  return withSegments(
    project,
    project.aRollSegments.map((s) =>
      s.id === id
        ? { ...s, speed: next === 1 ? undefined : next, durationInFrames, keyframes: scaleKeys(s.keyframes, durationInFrames / s.durationInFrames) }
        : s,
    ),
  );
}

/** Moves one edge by `delta` frames. An edge can reveal cut footage but never a neighbour's. */
export function trimSegment(project: TimelineProject, id: string, edge: Edge, delta: number): TimelineProject {
  const { aRollSegments: segments, sourceDurationInFrames } = project;
  const segment = segments.find((s) => s.id === id);
  if (!segment) return project;
  const speed = speedOf(segment);
  const end = sourceEnd(segment);
  const others = segments.filter((s) => s.id !== id);
  const step = Math.round(delta * speed);
  const shortest = Math.ceil(MIN_SEGMENT_FRAMES * speed);
  let next: ARollSegment;
  if (edge === "start") {
    const floor = Math.max(0, ...others.map(sourceEnd).filter((e) => e <= segment.sourceStartFrame));
    const sourceStartFrame = clamp(segment.sourceStartFrame + step, floor, end - shortest);
    const durationInFrames = Math.max(MIN_SEGMENT_FRAMES, Math.floor((end - sourceStartFrame) / speed));
    next = { ...segment, sourceStartFrame, durationInFrames, keyframes: shiftKeys(segment.keyframes, segment.durationInFrames - durationInFrames) };
  } else {
    const ceiling = Math.min(sourceDurationInFrames, ...others.map((s) => s.sourceStartFrame).filter((s) => s >= end));
    const nextEnd = clamp(end + step, segment.sourceStartFrame + shortest, ceiling);
    const durationInFrames = Math.max(MIN_SEGMENT_FRAMES, Math.floor((nextEnd - segment.sourceStartFrame) / speed));
    next = { ...segment, durationInFrames, keyframes: clipKeys(segment.keyframes, durationInFrames) };
  }
  if (next.durationInFrames === segment.durationInFrames) return project;
  return withSegments(project, segments.map((s) => (s.id === id ? next : s)));
}

/** Cuts everything between the playhead and the previous or next cut, and closes the gap. */
export function rippleTrim(project: TimelineProject, side: "previous" | "next", frame: number): TimelineProject {
  const segment = segmentAt(project.aRollSegments, frame);
  if (!segment) return project;
  return side === "previous"
    ? trimSegment(project, segment.id, "start", frame - segment.startFrame)
    : trimSegment(project, segment.id, "end", frame - segmentEnd(segment));
}

export function deleteSegment(project: TimelineProject, id: string): TimelineProject {
  if (project.aRollSegments.length < 2) return project;
  return withSegments(project, project.aRollSegments.filter((s) => s.id !== id));
}

/** Puts a clip somewhere else in the order. Its words and graphics travel with it. */
export function moveSegment(project: TimelineProject, id: string, toIndex: number): TimelineProject {
  const from = project.aRollSegments.findIndex((s) => s.id === id);
  const to = clamp(Math.round(toIndex), 0, project.aRollSegments.length - 1);
  if (from === -1 || from === to) return project;
  const next = [...project.aRollSegments];
  next.splice(to, 0, ...next.splice(from, 1));
  return withSegments(project, next);
}

/** Cuts the A-roll at a frame. Returns the same project when the cut would leave a sliver. */
export function splitAt(project: TimelineProject, frame: number): TimelineProject {
  const segments = splitSegments(project.aRollSegments, Math.round(frame), MIN_SEGMENT_FRAMES);
  return segments.length === project.aRollSegments.length ? project : { ...project, aRollSegments: segments };
}

/* ------------------------------------------------------------------ */
/* Editing by transcript                                               */
/* ------------------------------------------------------------------ */

/** Removes a stretch of the original recording, wherever it plays. */
export function cutSource(project: TimelineProject, from: number, to: number): TimelineProject {
  const segments = project.aRollSegments.flatMap((segment): ARollSegment[] => {
    const start = segment.sourceStartFrame;
    const end = sourceEnd(segment);
    if (to <= start || from >= end) return [segment];
    const speed = speedOf(segment);
    const pieces: ARollSegment[] = [];
    const lead = Math.floor((from - start) / speed);
    if (lead >= MIN_SEGMENT_FRAMES) {
      pieces.push({ ...segment, durationInFrames: lead, keyframes: clipKeys(segment.keyframes, lead) });
    }
    const rest = Math.floor((end - to) / speed);
    if (rest >= MIN_SEGMENT_FRAMES) {
      pieces.push({
        ...segment,
        id: pieces.length === 0 ? segment.id : `${segment.id}-${to}`,
        sourceStartFrame: to,
        durationInFrames: rest,
        keyframes: shiftKeys(segment.keyframes, segment.durationInFrames - rest),
      });
    }
    return pieces;
  });
  return segments.length === 0 ? project : withSegments(project, segments);
}

/** Joins clips that meet at a restored edge again, when nothing but the old cut told them apart. */
function healed(project: TimelineProject, segments: ARollSegment[], seams: Set<number>): ARollSegment[] {
  const settings = ({ id: _id, startFrame: _start, durationInFrames: _length, sourceStartFrame: _source, ...rest }: ARollSegment) => JSON.stringify(rest);
  return segments.reduce<ARollSegment[]>((list, segment) => {
    const previous = list.at(-1);
    const joins =
      previous !== undefined &&
      seams.has(segment.sourceStartFrame) &&
      sourceEnd(previous) === segment.sourceStartFrame &&
      !previous.keyframes &&
      settings(previous) === settings(segment) &&
      !project.transitions.some((t) => t.toSegmentId === segment.id);
    if (joins) list[list.length - 1] = { ...previous, durationInFrames: previous.durationInFrames + segment.durationInFrames };
    else list.push(segment);
    return list;
  }, []);
}

/** Brings back a stretch of the recording that was cut, in its original place, with its captions. */
export function restoreSource(project: TimelineProject, words: TranscriptWord[], from: number, to: number): TimelineProject {
  const { fps, sourceDurationInFrames } = project;
  let holes = [{ from: Math.max(0, from), to: Math.min(to, sourceDurationInFrames) }];
  for (const segment of project.aRollSegments) {
    holes = holes.flatMap((hole) => {
      const start = segment.sourceStartFrame;
      const end = sourceEnd(segment);
      if (end <= hole.from || start >= hole.to) return [hole];
      return [{ from: hole.from, to: start }, { from: end, to: hole.to }].filter((piece) => piece.to - piece.from > 0);
    });
  }
  if (holes.length === 0) return project;

  let segments = [...project.aRollSegments];
  for (const hole of holes) {
    const index = segments.findLastIndex((s) => s.sourceStartFrame < hole.from);
    const previous = segments[index];
    const next = segments[index + 1];
    const length = hole.to - hole.from;
    // Growing a neighbour avoids leaving a cut that no longer hides anything.
    if (previous && sourceEnd(previous) === hole.from && speedOf(previous) === 1) {
      segments[index] = { ...previous, durationInFrames: previous.durationInFrames + length };
    } else if (next && next.sourceStartFrame === hole.to && speedOf(next) === 1) {
      segments[index + 1] = { ...next, sourceStartFrame: hole.from, durationInFrames: next.durationInFrames + length };
    } else if (length >= MIN_SEGMENT_FRAMES) {
      segments = segments.toSpliced(index + 1, 0, {
        id: `seg-r${hole.from}`,
        startFrame: 0,
        durationInFrames: length,
        sourceStartFrame: hole.from,
        zoom: 1,
        ...DEFAULT_FOCUS,
      });
    }
  }

  const seams = new Set(holes.flatMap((hole) => [hole.from, hole.to]));
  const next = withSegments(project, healed(project, segments, seams));
  const revived = words.filter((word) => {
    const at = secondsToFrames(word.start, fps);
    return !word.isFiller && holes.some((hole) => at >= hole.from && at < hole.to);
  });
  if (revived.length === 0) return next;
  const taken = new Set(next.captions.map((c) => c.id));
  const added = buildCaptions(revived, next.aRollSegments, fps)
    .map((caption) => ({ ...caption, id: `cap-r${from}-${caption.id}` }))
    .filter((caption) => !taken.has(caption.id));
  const captions = [...next.captions, ...added].sort(byStart);
  return {
    ...next,
    captions: captions.flatMap((caption, i) => {
      const ceiling = captions[i + 1]?.startFrame ?? next.durationInFrames;
      const durationInFrames = Math.min(caption.durationInFrames, ceiling - caption.startFrame);
      return durationInFrames > 0 ? [{ ...caption, durationInFrames, words: caption.words.map((w) => ({ ...w, to: Math.max(w.from + 1, Math.min(w.to, durationInFrames)) })) }] : [];
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Transitions                                                         */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* Sound                                                               */
/* ------------------------------------------------------------------ */

const audioOn = (project: TimelineProject, track: number) => (project.audio ?? []).filter((a) => a.track === track);

export function addAudio(
  project: TimelineProject,
  sound: Pick<AudioBlock, "name" | "src" | "track" | "sourceDurationInFrames"> & Partial<Pick<AudioBlock, "volume" | "fadeInFrames" | "fadeOutFrames" | "duck">>,
  atFrame: number,
  id: string,
): TimelineProject | null {
  const total = project.durationInFrames;
  const least = Math.min(sound.sourceDurationInFrames, MIN_BLOCK_FRAMES);
  const rooms = gaps(audioOn(project, sound.track), null, total).filter((gap) => gap.to - gap.from >= least);
  if (rooms.length === 0) return null;
  const starts = rooms.map((gap) => {
    const startFrame = clamp(Math.round(atFrame), gap.from, gap.to - least);
    return { startFrame, durationInFrames: Math.min(sound.sourceDurationInFrames, gap.to - startFrame) };
  });
  const spot = starts.reduce((best, s) => (Math.abs(s.startFrame - atFrame) < Math.abs(best.startFrame - atFrame) ? s : best));
  const block: AudioBlock = { volume: 1, fadeInFrames: 0, fadeOutFrames: 0, ...sound, ...spot, id, sourceStartFrame: 0 };
  return { ...project, audio: [...(project.audio ?? []), block].sort(byStart) };
}

export const updateAudio = (project: TimelineProject, id: string, patch: Partial<Pick<AudioBlock, "volume" | "fadeInFrames" | "fadeOutFrames" | "duck" | "name">>): TimelineProject => ({
  ...project,
  audio: project.audio?.map((a) => (a.id === id ? { ...a, ...patch } : a)),
});

export function moveAudio(project: TimelineProject, id: string, startFrame: number): TimelineProject {
  const block = project.audio?.find((a) => a.id === id);
  if (!block) return project;
  const start = nearestStart(audioOn(project, block.track), id, Math.round(startFrame), block.durationInFrames, project.durationInFrames);
  if (start === null || start === block.startFrame) return project;
  return { ...project, audio: project.audio!.map((a) => (a.id === id ? { ...a, startFrame: start } : a)).sort(byStart) };
}

export function trimAudio(project: TimelineProject, id: string, edge: Edge, frame: number): TimelineProject {
  const block = project.audio?.find((a) => a.id === id);
  if (!block) return project;
  const earliest = block.startFrame - block.sourceStartFrame;
  const latest = earliest + block.sourceDurationInFrames;
  const bounds = trimBounds(audioOn(project, block.track), block, edge, clamp(frame, earliest, latest), project.durationInFrames);
  const sourceStartFrame = block.sourceStartFrame + bounds.startFrame - block.startFrame;
  return { ...project, audio: project.audio!.map((a) => (a.id === id ? { ...a, ...bounds, sourceStartFrame } : a)) };
}

/* ------------------------------------------------------------------ */
/* Markers and lanes                                                   */
/* ------------------------------------------------------------------ */

export function toggleMarker(project: TimelineProject, frame: number, id: string): TimelineProject {
  const markers = project.markers ?? [];
  const existing = markers.find((m) => m.frame === frame);
  if (existing) return { ...project, markers: markers.filter((m) => m !== existing) };
  return { ...project, markers: [...markers, { id, frame, label: "" }].sort((a, b) => a.frame - b.frame) };
}

export const updateMarker = (project: TimelineProject, id: string, patch: Partial<Omit<Marker, "id">>): TimelineProject => ({
  ...project,
  markers: project.markers?.map((m) => (m.id === id ? { ...m, ...patch } : m)).sort((a, b) => a.frame - b.frame),
});

const toggled = (lanes: Lane[] | undefined, lane: Lane) =>
  lanes?.includes(lane) ? lanes.filter((l) => l !== lane) : [...(lanes ?? []), lane];
export const toggleHidden = (project: TimelineProject, lane: Lane): TimelineProject => ({ ...project, hiddenLanes: toggled(project.hiddenLanes, lane) });
export const toggleLocked = (project: TimelineProject, lane: Lane): TimelineProject => ({ ...project, lockedLanes: toggled(project.lockedLanes, lane) });
export const isHidden = (project: Pick<TimelineProject, "hiddenLanes">, lane: Lane) => project.hiddenLanes?.includes(lane) ?? false;
export const isLocked = (project: Pick<TimelineProject, "lockedLanes">, lane: Lane) => project.lockedLanes?.includes(lane) ?? false;

/* ------------------------------------------------------------------ */
/* Canvas                                                              */
/* ------------------------------------------------------------------ */

export type AspectRatio = "16:9" | "9:16" | "1:1" | "4:5";
export const ASPECTS: Record<AspectRatio, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
};
export function aspectOf({ width, height }: Pick<TimelineProject, "width" | "height">): AspectRatio {
  const ratio = width / height;
  return (Object.keys(ASPECTS) as AspectRatio[]).reduce((best, name) => {
    const distance = (key: AspectRatio) => Math.abs(ASPECTS[key].width / ASPECTS[key].height - ratio);
    return distance(name) < distance(best) ? name : best;
  });
}

export function setAspect(project: TimelineProject, aspect: AspectRatio): TimelineProject {
  return aspectOf(project) === aspect ? project : { ...project, ...ASPECTS[aspect] };
}

/* ------------------------------------------------------------------ */
/* Removing                                                            */
/* ------------------------------------------------------------------ */

export type BlockTrack = "aroll" | "overlay" | "caption" | "transition" | "audio";
const without = <T extends { id: string }>(blocks: T[], id: string) => blocks.filter((block) => block.id !== id);

export function removeBlock(project: TimelineProject, track: BlockTrack, id: string): TimelineProject {
  switch (track) {
    case "aroll":
      return deleteSegment(project, id);
    case "overlay":
      return { ...project, overlays: without(project.overlays, id) };
    case "caption":
      return { ...project, captions: without(project.captions, id) };
    case "transition":
      return { ...project, transitions: without(project.transitions, id) };
    case "audio":
      return { ...project, audio: without(project.audio ?? [], id) };
  }
}

export { FRAMING_KEYS };
