import type { ARollSegment, AudioBlock, CaptionBlock, Grade, TimelineProject, TranscriptWord } from "../../types/timeline";
import { MAX_SPEED, MIN_SPEED } from "../../types/timeline";
import { clipKeys, scaleKeys, shiftKeys } from "./animate";
import { splitSegments } from "./applyPlan";
import { byStart, settleLayers, type Edge } from "./blocks";
import { buildCaptions } from "./captions";
import { patchSegment } from "./overlays";
import { DEFAULT_FOCUS, packSegments, segmentAt, segmentEnd, sourceEnd, sourceSpan, sourceToTimeline, sourceToTimelineExact, speedOf, timelineToSource, totalDuration } from "./segments";
import { clamp, secondsToFrames } from "./time";
import { canTransitionInto } from "./transition-edit";

/** Manual edits to the recording itself: trims, cuts, order and speed. */
export const MIN_SEGMENT_FRAMES = 4;

/** Whether a sound plays under the video rather than marking one moment in it. */
export const isBed = (sound: AudioBlock, fps: number): boolean => sound.sourceDurationInFrames > 15 * fps;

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
    overlays: settleLayers(project.overlays.map((o) => ({ ...o, startFrame: follow(o.startFrame) })), total),
    captions: trimmedCaptions,
  };
  if (project.audio) {
    // Long pieces are music or room tone: they belong to the video, not to a word in it.
    next.audio = settleLayers(project.audio.map((a) => (isBed(a, project.fps) ? a : { ...a, startFrame: follow(a.startFrame) })), total);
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
  patch: Partial<Pick<ARollSegment, "name" | "zoom" | "focusX" | "focusY" | "rotation" | "mirrored" | "volume" | "grade" | "move" | "stage">>,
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
