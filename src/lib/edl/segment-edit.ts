import type { ARollSegment, AudioBlock, Grade, OverlayBlock, Still, TimelineProject, TranscriptWord } from "../../types/timeline";
import { MAX_SPEED, MIN_SPEED } from "../../types/timeline";
import { clipKeys, scaleKeys, shiftKeys } from "./animate";
import { splitSegments } from "./applyPlan";
import { settleLayers, type Edge } from "./blocks";
import { captionsOf, heardWords, settleCaptions, speakersIn, weaveCaptions, wordsOf, type MovedWord } from "./captions";
import { chaptersOf } from "./chapters";
import { patchSegment } from "./overlays";
import { keepLasting } from "./lasting";
import { layerById } from "./layers";
import { DEFAULT_FOCUS, follower, isStill, makeStill, packSegments, placeIn, playsAt, segmentAt, segmentEnd, sourceEnd, sourceSpan, speedOf, timelineToSource, totalDuration } from "./segments";
import { clamp, secondsToFrames } from "./time";
import { canTransitionInto } from "./transition-edit";

/** Manual edits to the recording itself: trims, cuts, order and speed. */
export const MIN_SEGMENT_FRAMES = 4;

/** Whether a sound plays under the video, like music or the hum of a room, rather than belonging to one moment in it. A voice always does. */
export const isBed = (project: Pick<TimelineProject, "layers" | "fps">, sound: Pick<AudioBlock, "layer" | "sourceDurationInFrames">): boolean =>
  sound.sourceDurationInFrames > 15 * project.fps && layerById(project, sound.layer)?.role !== "voice";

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
  /** Where a moment goes that is cut: on to the next one that is still there. */
  const onwards = (frame: number): number => {
    const found = before.findIndex((s) => frame < segmentEnd(s));
    const first = found === -1 ? before.length - 1 : found;
    for (let i = first; i < before.length; i++) {
      const clip = before[i];
      const from = i === first ? timelineToSource(before, frame) : clip.sourceStartFrame;
      const left = segments.filter((s) => s.sourceStartFrame < sourceEnd(clip) && sourceEnd(s) > from).sort((a, b) => Number(b.id === clip.id) - Number(a.id === clip.id) || a.sourceStartFrame - b.sourceStartFrame)[0];
      if (left) return placeIn(left, Math.max(from, left.sourceStartFrame));
    }
    return total - 1;
  };
  const follow = (frame: number) => exactly(frame) ?? onwards(frame);
  const orphaned = (frame: number) => { const on = segmentAt(before, frame); return on !== undefined && isStill(on) && exactly(frame) === null; };
  const carried = <T extends { startFrame: number; lasts?: unknown }>(blocks: T[]): T[] => blocks.flatMap((block) => (block.lasts ? [block] : orphaned(block.startFrame) ? [] : [{ ...block, startFrame: follow(block.startFrame) }]));

  const was = new Map<MovedWord, number>();
  const words = project.captions.flatMap((caption) => caption.words.flatMap((word) => {
    const at = exactly(caption.startFrame + word.from);
    if (at === null) return [];
    const end = exactly(caption.startFrame + word.to - 1);
    const moved: MovedWord = { caption, word, at, length: end !== null && end >= at ? end - at + 1 : word.to - word.from };
    was.set(moved, word.from);
    return [moved];
  }));
  // Words that no longer follow one another, because a clip between them grew or went, part ways.
  const captions = settleCaptions(words, total, (word, last) => word.at - last.at <= (was.get(word)! - was.get(last)!) / MIN_SPEED + 8);

  const next: TimelineProject = {
    ...project,
    aRollSegments: segments,
    durationInFrames: total,
    overlays: settleLayers(keepLasting(segments, carried(project.overlays)), total),
    captions,
  };
  if (project.audio) {
    const beds = new Set(project.audio.filter((a) => isBed(project, a)).map((a) => a.id));
    next.audio = settleLayers(keepLasting(segments, [...project.audio.filter((a) => beds.has(a.id)), ...carried(project.audio.filter((a) => !beds.has(a.id)))]), total);
  }
  if (project.markers) {
    next.markers = project.markers.map((m) => ({ ...m, frame: follow(m.frame) })).sort((a, b) => a.frame - b.frame);
  }
  next.transitions = project.transitions.filter((transition) => canTransitionInto(next, transition.toSegmentId));
  return next;
}

/** At how many points of a block it is looked up whether it goes. */
const LOOKS = 10;
/** With less than this left, a chapter is not worth its name. */
const LEAST_CHAPTER_SECONDS = 1;
/**
 * Takes away what lies on footage that is about to go: graphics, sounds of the moment, notes, and chapters of which
 * nothing is left. Without this they would all pile up on whatever comes next. What lies mostly beside it stays.
 */
export function withoutWhatGoes(project: TimelineProject, goes: (frame: number) => boolean): TimelineProject {
  const { fps } = project;
  const shareGone = ({ startFrame, durationInFrames }: { startFrame: number; durationInFrames: number }) => Array.from({ length: LOOKS }, (_, i) => goes(startFrame + Math.floor(((i + 0.5) / LOOKS) * durationInFrames))).filter(Boolean).length / LOOKS;
  const stays = (block: { startFrame: number; durationInFrames: number; lasts?: unknown }) => block.lasts !== undefined || shareGone(block) <= 0.6;
  const chapters = new Map(chaptersOf(project).map((c) => [c.id, c]));
  const heard = ({ from, to }: { from: number; to: number }) => { const step = Math.max(1, Math.round(fps / 4)); let left = 0; for (let f = from; f < to; f += step) if (!goes(f)) left += Math.min(step, to - f); return left >= Math.min(LEAST_CHAPTER_SECONDS * fps, to - from); };
  return {
    ...project,
    overlays: project.overlays.filter(stays),
    ...(project.audio && { audio: project.audio.filter((a) => isBed(project, a) || stays(a)) }),
    ...(project.markers && { markers: project.markers.filter((m) => { const chapter = chapters.get(m.id); return chapter ? heard(chapter) : !goes(m.frame); }) }),
  };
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
  const segment = project.aRollSegments.find((s) => s.id === id);
  if (!segment || project.aRollSegments.length < 2) return project;
  const [from, to] = [segment.startFrame, segmentEnd(segment)];
  return withSegments(withoutWhatGoes(project, (frame) => frame >= from && frame < to), project.aRollSegments.filter((s) => s.id !== id));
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

/** Stretches in order, with those that touch made one. */
function merged(ranges: [number, number][]): [number, number][] {
  const list: [number, number][] = [];
  for (const [from, to] of ranges.filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])) {
    const last = list.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else list.push([from, to]);
  }
  return list;
}

/** A stretch this long is more than a slip of the tongue, and what was put on it goes with it. */
const LONG_CUT_SECONDS = 1.5;
/** Removes stretches of the original recording, wherever they play. */
export function cutSources(project: TimelineProject, ranges: [number, number][]): TimelineProject {
  const gone = merged(ranges);
  const { aRollSegments: clips, fps } = project;
  const ids = new Set(clips.map((s) => s.id));
  const idFor = (id: string) => { let own = id; while (ids.has(own)) own += "+"; ids.add(own); return own; };
  let at = 0;
  const segments = clips.flatMap((clip): ARollSegment[] => {
    const [start, end] = [clip.sourceStartFrame, sourceEnd(clip)];
    // Clips are mostly in the order of the recording, and then the search goes on from where it stood.
    if (at > 0 && gone[at - 1][1] > start) at = 0;
    while (at < gone.length && gone[at][1] <= start) at += 1;
    if (at === gone.length || gone[at][0] >= end) return [clip];
    const speed = speedOf(clip);
    const pieces: ARollSegment[] = [];
    let rest: ARollSegment | null = clip;
    for (let i = at; rest && i < gone.length && gone[i][0] < end; i++) {
      const [from, to] = gone[i];
      const lead = Math.floor((from - rest.sourceStartFrame) / speed);
      if (lead >= MIN_SEGMENT_FRAMES) pieces.push({ ...rest, durationInFrames: lead, keyframes: clipKeys(rest.keyframes, lead) });
      const left: number = Math.floor((end - to) / speed);
      rest = left >= MIN_SEGMENT_FRAMES ? { ...rest, id: pieces.length === 0 ? clip.id : `${clip.id}-${to}`, sourceStartFrame: to, durationInFrames: left, keyframes: shiftKeys(rest.keyframes, rest.durationInFrames - left) } : null;
    }
    return [...pieces, ...(rest ? [rest] : [])].map((piece) => (piece.id === clip.id ? piece : { ...piece, id: idFor(piece.id) }));
  });
  if (segments.length === 0) return project;
  if (segments.length === clips.length && segments.every((s, i) => s === clips[i])) return project;
  const long = gone.filter(([from, to]) => to - from >= LONG_CUT_SECONDS * fps);
  const inLong = (frame: number) => { const source = timelineToSource(clips, frame); return long.some(([from, to]) => source >= from && source < to); };
  return withSegments(long.length > 0 ? withoutWhatGoes(project, inLong) : project, segments);
}
/** Removes a stretch of the original recording, wherever it plays. */
export const cutSource = (project: TimelineProject, from: number, to: number): TimelineProject => cutSources(project, [[from, to]]);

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

/** Clips before which there is a cut that took out so little, or left a piece so short, that the video is calmer without it, and what it took out. */
function needless(project: TimelineProject, { saves, least }: { saves: number; least: number }): { index: number; from: number; to: number }[] {
  const { aRollSegments: clips, fps, transitions } = project;
  const changed = new Set(transitions.map((t) => t.toSegmentId));
  /** What a cut took out, or null where there is no cut that could be undone. */
  const gap = (i: number) => {
    const [a, b] = [clips[i - 1], clips[i]];
    if (!a || !b || isStill(a) || isStill(b) || a.teaser !== b.teaser || speedOf(a) !== 1 || speedOf(b) !== 1 || changed.has(b.id)) return null;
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
  return [...undone].sort((a, b) => a - b).map((index) => { const { from, to } = gap(index)!; return { index, from, to }; });
}
export const needlessCuts = (project: TimelineProject, rhythm: { saves: number; least: number }): { from: number; to: number }[] => needless(project, rhythm).map(({ from, to }) => ({ from, to }));

/** Puts back the pauses and the “um”s behind those cuts. */
export function calmCuts(project: TimelineProject, words: TranscriptWord[], rhythm: { saves: number; least: number }): TimelineProject {
  const cuts = new Map(needless(project, rhythm).map((cut) => [cut.index, cut]));
  if (cuts.size === 0) return project;
  const segments = project.aRollSegments.map((clip, i) => { const cut = cuts.get(i + 1); return cut ? { ...clip, durationInFrames: clip.durationInFrames + cut.to - cut.from } : clip; });
  return heardAgain(project, segments, words, [...cuts.values()]);
}

/** Lays out clips that play stretches of the recording again, and writes captions for what is heard again. */
function heardAgain(project: TimelineProject, segments: ARollSegment[], words: TranscriptWord[], back: { from: number; to: number }[]): TimelineProject {
  const { fps } = project;
  const next = withSegments(project, healed(project, segments, new Set(back.flatMap(({ from, to }) => [from, to]))));
  const [plays, played] = [playsAt(next.aRollSegments), playsAt(project.aRollSegments)];
  const follow = follower(project.aRollSegments, next.aRollSegments);
  const several = speakersIn(words).length > 0;
  let { captions } = next;
  for (const { from, to } of back) {
    const revived = words.filter((word) => { const at = secondsToFrames(word.start, fps); return at >= from && at < to; });
    // The same stretch may have been there all along in another place, with captions of its own.
    const fresh = heardWords(revived, plays, fps, next.durationInFrames, several).filter((word) => { const source = secondsToFrames(word.said, fps); return !played(source).some((clip) => follow(placeIn(clip, source)) === word.from); });
    for (const clip of new Set(fresh.map((word) => word.clip))) {
      captions = weaveCaptions(captions, captionsOf(fresh.filter((word) => word.clip === clip), fps, next.durationInFrames, (index) => `cap-r${from}-${index + 1}`), fps, next.durationInFrames);
    }
  }
  return captions === next.captions ? next : { ...next, captions: settleCaptions(wordsOf(captions), next.durationInFrames) };
}

/** Brings back a stretch of the recording that was cut, in its original place, with its captions. */
export function restoreSource(project: TimelineProject, words: TranscriptWord[], from: number, to: number): TimelineProject {
  const { sourceDurationInFrames } = project;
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

  const segments = [...project.aRollSegments];
  const talks = (s: ARollSegment) => !isStill(s) && !s.teaser;
  for (const hole of holes) {
    const length = hole.to - hole.from;
    const before = segments.findIndex((s) => talks(s) && sourceEnd(s) === hole.from);
    const after = segments.findIndex((s) => talks(s) && s.sourceStartFrame === hole.to);
    // Growing a neighbour avoids leaving a cut that no longer hides anything.
    if (before !== -1 && speedOf(segments[before]) === 1) segments[before] = { ...segments[before], durationInFrames: segments[before].durationInFrames + length };
    else if (after !== -1 && speedOf(segments[after]) === 1) segments[after] = { ...segments[after], sourceStartFrame: hole.from, durationInFrames: segments[after].durationInFrames + length };
    else if (length >= MIN_SEGMENT_FRAMES) {
      // Clips may have been put in another order, so what comes back goes beside the clip it was next to.
      const nearest = (list: ARollSegment[], distance: (s: ARollSegment) => number) => list.filter((s) => talks(s) && distance(s) >= 0).reduce<ARollSegment | null>((best, s) => (best && distance(best) <= distance(s) ? best : s), null);
      const [ahead, behind] = [nearest(segments, (s) => hole.from - sourceEnd(s)), nearest(segments, (s) => s.sourceStartFrame - hole.to)];
      const index = ahead ? segments.indexOf(ahead) + 1 : behind ? segments.indexOf(behind) : segments.findLastIndex((s) => !isStill(s)) + 1;
      segments.splice(index, 0, { id: `seg-r${hole.from}`, startFrame: 0, durationInFrames: length, sourceStartFrame: hole.from, zoom: 1, ...DEFAULT_FOCUS });
    }
  }
  return heardAgain(project, segments, words, holes);
}
