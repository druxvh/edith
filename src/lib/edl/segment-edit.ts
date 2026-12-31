import type { ARollSegment, AudioBlock, CaptionBlock, Grade, OverlayBlock, Still, TimelineProject, TranscriptWord } from "../../types/timeline";
import { MAX_SPEED, MIN_SPEED } from "../../types/timeline";
import { clipKeys, scaleKeys, shiftKeys } from "./animate";
import { splitSegments } from "./applyPlan";
import { byStart, settleLayers, type Edge } from "./blocks";
import { buildCaptions } from "./captions";
import { patchSegment } from "./overlays";
import { keepLasting } from "./lasting";
import { DEFAULT_FOCUS, follower, isStill, makeStill, packSegments, segmentAt, segmentEnd, sourceEnd, sourceSpan, sourceToTimeline, speedOf, timelineToSource, totalDuration } from "./segments";
import { clamp, secondsToFrames } from "./time";
import { canTransitionInto } from "./transition-edit";

/** Manual edits to the recording itself: trims, cuts, order and speed. */
export const MIN_SEGMENT_FRAMES = 4;

/** Whether a sound plays under the video rather than marking one moment in it. */
export const isBed = (sound: AudioBlock, fps: number): boolean => sound.sourceDurationInFrames > 15 * fps;

/**
 * Replaces the A-roll and carries everything else along. Each graphic, sound effect, marker
 * and caption word is followed through the *source* footage, so it stays on the words it
 * belongs to no matter what was cut before it. Music keeps its place on the timeline. What was
 * put on a still clip belongs to that clip, and goes when it goes.
 */
export function withSegments(project: TimelineProject, changed: ARollSegment[]): TimelineProject {
  const before = project.aRollSegments;
  const segments = packSegments(changed);
  const total = totalDuration(segments);
  if (segments.length === 0) return project;
  const exactly = follower(before, segments);
  const follow = (frame: number) => exactly(frame) ?? sourceToTimeline(segments, timelineToSource(before, frame));
  const orphaned = (frame: number) => { const on = segmentAt(before, frame); return on !== undefined && isStill(on) && exactly(frame) === null; };
  const carried = <T extends { startFrame: number; lasts?: unknown }>(blocks: T[]): T[] => blocks.flatMap((block) => (block.lasts ? [block] : orphaned(block.startFrame) ? [] : [{ ...block, startFrame: follow(block.startFrame) }]));

  const captions = project.captions.flatMap((caption): CaptionBlock[] => {
    const linger = caption.durationInFrames - caption.words.at(-1)!.to;
    const placed = caption.words.flatMap((word) => {
      const at = exactly(caption.startFrame + word.from);
      if (at === null) return [];
      const end = exactly(caption.startFrame + word.to - 1);
      return [{ word, was: word.from, at, length: end !== null && end >= at ? end - at + 1 : word.to - word.from }];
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
        words: words.map(({ word, at, length }) => {
          const from = at - startFrame;
          return { ...word, from, to: Math.max(from + 1, Math.min(from + length, endFrame - startFrame)) };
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
    overlays: settleLayers(keepLasting(segments, carried(project.overlays)), total),
    captions: trimmedCaptions,
  };
  if (project.audio) {
    // Long pieces are music or room tone: they belong to the video, not to a word in it.
    const beds = new Set(project.audio.filter((a) => isBed(a, project.fps)).map((a) => a.id));
    next.audio = settleLayers(keepLasting(segments, [...project.audio.filter((a) => beds.has(a.id)), ...carried(project.audio.filter((a) => !beds.has(a.id)))]), total);
  }
  if (project.markers) {
    next.markers = project.markers.map((m) => ({ ...m, frame: follow(m.frame) })).sort((a, b) => a.frame - b.frame);
  }
  next.transitions = project.transitions.filter((transition) => canTransitionInto(next, transition.toSegmentId));
  return next;
}

/** Settings that do not change what footage plays or for how long. */
export function updateSegment(
  project: TimelineProject,
  id: string,
  patch: Partial<Pick<ARollSegment, "name" | "zoom" | "focusX" | "focusY" | "rotation" | "mirrored" | "volume" | "grade" | "move" | "stage" | "join">>,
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

/** Copies one clip's colour, camera move, volume or layout to every clip. */
export function applyToAllSegments(project: TimelineProject, id: string, what: "grade" | "move" | "volume" | "stage"): TimelineProject {
  const source = project.aRollSegments.find((s) => s.id === id);
  if (!source) return project;
  return { ...project, aRollSegments: project.aRollSegments.map((s) => ({ ...s, [what]: source[what] })) };
}

/** Plays the same footage faster or slower. Everything after it moves to match. */
export function setSpeed(project: TimelineProject, id: string, speed: number): TimelineProject {
  const segment = project.aRollSegments.find((s) => s.id === id);
  if (!segment || isStill(segment)) return project;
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
    const ceiling = Math.min(isStill(segment) ? Infinity : sourceDurationInFrames, ...others.map((s) => s.sourceStartFrame).filter((s) => s >= end));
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

/**
 * Goes closer on every other clip of footage. Two pieces of the same shot next to each other then
 * look like two cameras instead of a jump. Clips that were framed or animated by hand stay.
 */
export function alternateFraming(project: TimelineProject, zoom: number): TimelineProject {
  let close = false;
  let last: ARollSegment | undefined;
  const aRollSegments = project.aRollSegments.map((segment) => {
    if (isStill(segment)) { close = false; last = undefined; return segment; }
    // Where the footage simply runs on there is no cut to hide.
    close = last === undefined ? false : sourceEnd(last) === segment.sourceStartFrame ? close : !close;
    last = segment;
    return segment.keyframes?.zoom || (segment.zoom !== 1 && segment.zoom !== zoom) ? segment : { ...segment, zoom: close ? zoom : 1 };
  });
  return { ...project, aRollSegments };
}

/* ------------------------------------------------------------------ */
/* Clips that hold still                                               */
/* ------------------------------------------------------------------ */

/** Shorter than this, a piece of a clip left over by an insertion is not worth keeping apart. */
const LEAST_PIECE_FRAMES = 6;

/**
 * Opens the timeline at a frame and puts a clip there that holds still, for a title, an intro or
 * a held picture. Everything after it moves along. A graphic that was on screen at that moment
 * makes way: it ends there, or if it had only just begun, it waits until the talk goes on.
 */
export function insertStill(project: TimelineProject, frame: number, clip: { id: string; seconds: number; still?: Still; name?: string; template?: string }): TimelineProject {
  const { fps, durationInFrames: total } = project;
  const wanted = clamp(Math.round(frame), 0, total);
  const cuts = [...project.aRollSegments.map((s) => s.startFrame), total];
  const near = cuts.reduce((best, cut) => (Math.abs(cut - wanted) < Math.abs(best - wanted) ? cut : best));
  const at = Math.abs(near - wanted) < LEAST_PIECE_FRAMES ? near : wanted;
  const segments = splitSegments(project.aRollSegments, at, LEAST_PIECE_FRAMES);
  const index = segments.findIndex((s) => s.startFrame >= at);
  const { template, name } = clip;
  const fresh: ARollSegment = { ...makeStill(segments, clip.id, Math.max(MIN_SEGMENT_FRAMES, Math.round(clip.seconds * fps)), clip.still), ...(name && { name }), ...(template && { template }) };
  const makeWay = <T extends Pick<OverlayBlock, "startFrame" | "durationInFrames" | "lasts">>(block: T): T => {
    const inside = !block.lasts && block.startFrame < at && block.startFrame + block.durationInFrames > at;
    if (!inside) return block;
    const shown = at - block.startFrame;
    return shown < fps * 0.6 && block.durationInFrames - shown > fps ? { ...block, startFrame: at, durationInFrames: block.durationInFrames - shown } : { ...block, durationInFrames: shown };
  };
  // Split first, so that what starts exactly at the cut is known to belong to what comes after it.
  const opened: TimelineProject = { ...project, aRollSegments: segments, overlays: project.overlays.map(makeWay) };
  return withSegments(opened, segments.toSpliced(index === -1 ? segments.length : index, 0, fresh));
}

/** Holds the picture at a frame still for a while, and then lets the talk go on. */
export function freezeAt(project: TimelineProject, frame: number, id: string, seconds: number): TimelineProject {
  const segment = segmentAt(project.aRollSegments, frame);
  if (!segment || (isStill(segment) && segment.still?.frame === undefined)) return project;
  const source = segment.still?.frame ?? timelineToSource(project.aRollSegments, frame);
  const { zoom, focusX, focusY, rotation, mirrored, grade, stage } = segment;
  const next = insertStill(project, frame, { id, seconds, still: { frame: source }, name: "Held picture" });
  // It has to look the way the moment looked, or the cut would show.
  return { ...next, aRollSegments: next.aRollSegments.map((s) => (s.id === id ? { ...s, zoom, focusX, focusY, ...(rotation !== undefined && { rotation }), ...(mirrored !== undefined && { mirrored }), ...(grade && { grade }), ...(stage && { stage }) } : s)) };
}

export const updateStill = (project: TimelineProject, id: string, patch: Partial<Still>): TimelineProject =>
  patchSegment(project, id, (segment) => (segment.still ? { ...segment, still: { ...segment.still, ...patch } } : segment));

/** Gives a still clip a length of its own. The rest of the video moves along. */
export function setStillLength(project: TimelineProject, id: string, durationInFrames: number): TimelineProject {
  const segment = project.aRollSegments.find((s) => s.id === id);
  if (!segment || !isStill(segment)) return project;
  const length = Math.max(MIN_SEGMENT_FRAMES, Math.round(durationInFrames));
  if (length === segment.durationInFrames) return project;
  // What fills the clip from its start to its end keeps filling it.
  const [from, to] = [segment.startFrame, segmentEnd(segment)];
  const stretched = { ...project, overlays: project.overlays.map((o) => (!o.lasts && o.startFrame >= from && o.startFrame < to && o.startFrame + o.durationInFrames >= to - 2 ? { ...o, durationInFrames: Math.max(MIN_SEGMENT_FRAMES, from + length - o.startFrame) } : o)) };
  return withSegments(stretched, project.aRollSegments.map((s) => (s.id === id ? { ...s, durationInFrames: length } : s)));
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

/** Cuts, as stretches of the recording, that took out so little or left a piece so short that the video is calmer without them. */
export function needlessCuts(project: TimelineProject, { saves, least }: { saves: number; least: number }): { from: number; to: number }[] {
  const { aRollSegments: clips, fps, transitions } = project;
  /** What a cut took out, or null where there is no cut that could be undone. */
  const gap = (i: number) => {
    const [a, b] = [clips[i - 1], clips[i]];
    if (!a || !b || isStill(a) || isStill(b) || a.teaser !== b.teaser || speedOf(a) !== 1 || speedOf(b) !== 1 || transitions.some((t) => t.toSegmentId === b.id)) return null;
    const length = b.sourceStartFrame - sourceEnd(a);
    return length > 0 ? { from: sourceEnd(a), to: b.sourceStartFrame, length } : null;
  };
  const undone = new Set(clips.flatMap((_, i) => { const g = gap(i); return g && g.length <= saves * fps ? [i] : []; }));
  /** Split without anything being taken out, as for a zoom. */
  const runsOn = (i: number) => i > 0 && !isStill(clips[i]) && !isStill(clips[i - 1]) && sourceEnd(clips[i - 1]) === clips[i].sourceStartFrame;
  // A piece that would still stand alone for a moment joins the neighbour it is nearer to.
  for (;;) {
    const starts = clips.flatMap((_, i) => (i === 0 || !(undone.has(i) || runsOn(i)) ? [i] : []));
    const found = starts.map((start, k) => ({ start, next: starts[k + 1] ?? clips.length })).filter(({ start }) => !isStill(clips[start])).map((piece) => {
      const length = clips.slice(piece.start, piece.next).reduce((sum, s) => sum + s.durationInFrames, 0);
      const beside = [piece.start, piece.next].flatMap((i) => { const g = i > 0 ? gap(i) : null; return g && g.length <= Math.max(saves * 2, 1.2) * fps ? [{ i, length: g.length }] : []; }).sort((a, b) => a.length - b.length)[0];
      return { length, beside };
    }).filter(({ length, beside }) => length < least * fps && beside).sort((a, b) => a.length - b.length)[0];
    if (!found) break;
    undone.add(found.beside.i);
  }
  return [...undone].sort((a, b) => a - b).map((i) => { const { from, to } = gap(i)!; return { from, to }; });
}
/** Puts back the pauses and the “um”s behind those cuts. */
export const calmCuts = (project: TimelineProject, words: TranscriptWord[], rhythm: { saves: number; least: number }): TimelineProject =>
  needlessCuts(project, rhythm).reduce((next, { from, to }) => restoreSource(next, words, from, to), project);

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
