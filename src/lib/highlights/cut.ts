import type { ARollSegment, TimelineProject, TranscriptWord } from "../../types/timeline";
import { buildCaptions } from "../edl/captions";
import { setChapters } from "../edl/chapters";
import { withoutWhatGoes, withSegments } from "../edl/edit";
import { follower, isStill, packSegments, sourceEnd, sourceSpan, sourceToTimeline, speedOf, tightenTranscript } from "../edl/segments";
import { secondsToFrames } from "../edl/time";

/** Turns chosen stretches of a talk into a cut of the video. */

/** Seconds of the recording. */
export interface Stretch {
  start: number;
  end: number;
}
/** Air left around a stretch, so that nobody is cut off in the middle of a breath. */
const BEFORE = 0.12;
const AFTER = 0.32;
const LEAST_FRAMES = 8;

/** Frames of the recording for a stretch, with a little air that never reaches into the words around it. */
export function framesOf({ start, end }: Stretch, fps: number, limit: number, words: TranscriptWord[]) {
  const before = words.findLast((w) => w.start < start - 0.01)?.end ?? 0;
  const after = words.find((w) => w.start > end - 0.01)?.start ?? Infinity;
  return { from: Math.max(0, secondsToFrames(Math.min(start, Math.max(start - BEFORE, before + 0.02)), fps)), to: Math.min(limit, secondsToFrames(Math.max(end, Math.min(end + AFTER, after - 0.03)), fps)) };
}

/** The parts of some clips that lie inside a stretch of the source. */
function inside(clips: ARollSegment[], from: number, to: number): ARollSegment[] {
  return clips.flatMap((clip) => {
    if (isStill(clip)) return [];
    const [a, b] = [Math.max(from, clip.sourceStartFrame), Math.min(to, sourceEnd(clip))];
    const durationInFrames = Math.floor((b - a) / speedOf(clip));
    if (durationInFrames < LEAST_FRAMES) return [];
    const whole = a === clip.sourceStartFrame && b === sourceEnd(clip);
    return [whole ? clip : { ...clip, id: a === clip.sourceStartFrame ? clip.id : `${clip.id}-${a}`, sourceStartFrame: a, durationInFrames, keyframes: undefined }];
  });
}

const TASTE_NAME = "Opening line";

/** Clips for a new edit that keeps only some stretches, with pauses and filler words already out. */
export function clipsFor(words: TranscriptWord[], stretches: Stretch[], options: { fps: number; durationInFrames: number; cut: { pauses: boolean; fillers: boolean }; hook?: Stretch | null }): ARollSegment[] {
  const { segments } = tightenTranscript(words, options);
  const take = (stretch: Stretch) => { const { from, to } = framesOf(stretch, options.fps, options.durationInFrames, words); return inside(segments, from, to); };
  const opening = options.hook ? take(options.hook).map((s): ARollSegment => ({ ...s, id: `hook-${s.id}`, name: TASTE_NAME, teaser: true })) : [];
  return packSegments([...opening, ...stretches.flatMap(take)]);
}

/** Footage from the recording for a stretch that is not in the edit, looking the way the rest of it does. */
function recorded(project: TimelineProject, words: TranscriptWord[], stretch: Stretch): ARollSegment[] {
  const { grade, mirrored, rotation, volume, focusX = 0.5, focusY = 0.4 } = project.aRollSegments.find((s) => !isStill(s)) ?? {};
  return clipsFor(words, [stretch], { fps: project.fps, durationInFrames: project.sourceDurationInFrames, cut: { pauses: true, fillers: true } }).map((s) => ({ ...s, id: `part-${s.sourceStartFrame}`, focusX, focusY, ...(grade && { grade }), ...(mirrored && { mirrored }), ...(rotation !== undefined && { rotation }), ...(volume !== undefined && { volume }) }));
}

/** Lays clips out in this order. Those that are `fresh` were not in the edit before, so they get captions of their own. */
function arrange(project: TimelineProject, words: TranscriptWord[], order: { clips: ARollSegment[]; fresh: boolean }[]): TimelineProject {
  const next = withSegments(project, order.flatMap((group) => group.clips));
  let at = 0;
  const added = order.flatMap(({ clips, fresh }) => {
    const [start, length] = [at, clips.reduce((sum, s) => sum + s.durationInFrames, 0)];
    at += length;
    return fresh && clips.length > 0 ? buildCaptions(words, packSegments(clips), project.fps).map((c) => ({ ...c, id: `${clips[0].id}-${c.id}`, startFrame: c.startFrame + start, durationInFrames: Math.min(c.durationInFrames, length - c.startFrame), since: start, until: start + length })) : [];
  });
  if (added.length === 0) return next;
  const kept = next.captions.filter((c) => !added.some((a) => c.startFrame >= a.since && c.startFrame < a.until));
  return { ...next, captions: [...kept, ...added.map(({ until: _until, since: _since, ...caption }) => caption)].sort((a, b) => a.startFrame - b.startFrame) };
}

/** Lets a line of the talk be heard before anything else, in place of the one that was. Null takes it away. */
export function openWith(project: TimelineProject, words: TranscriptWord[], line: Stretch | null): TimelineProject {
  const old = project.aRollSegments.filter((s) => s.teaser);
  const talk = project.aRollSegments.filter((s) => !s.teaser);
  const { from, to } = line ? framesOf(line, project.fps, project.sourceDurationInFrames, words) : { from: 0, to: 0 };
  const still = line ? inside(talk, from, to) : [];
  const taste = (still.length > 0 || !line ? still : recorded(project, words, line)).map((s): ARollSegment => ({ ...s, id: `hook-${s.id}`, name: TASTE_NAME, teaser: true, template: undefined }));
  if (old.length === 0 && taste.length === 0) return project;
  // What was put on the old line belonged to it.
  const onOld = (block: { startFrame: number; lasts?: unknown }) => !block.lasts && old.some((s) => block.startFrame >= s.startFrame && block.startFrame < s.startFrame + s.durationInFrames);
  const cleared: TimelineProject = { ...project, overlays: project.overlays.filter((o) => !onOld(o)), captions: project.captions.filter((c) => !onOld(c)), ...(project.audio && { audio: project.audio.filter((a) => !onOld(a)) }) };
  return arrange(cleared, words, [{ clips: taste, fresh: true }, { clips: talk, fresh: false }]);
}

/**
 * Cuts an edit that is already open down to some stretches, or changes which ones it is cut down
 * to. What was cut by hand inside a stretch stays cut. A stretch that is not in the edit at all
 * comes from the recording again.
 */
export function keepStretches(project: TimelineProject, words: TranscriptWord[], stretches: Stretch[], hook: Stretch | null): TimelineProject {
  const { fps, sourceDurationInFrames: limit } = project;
  const bare = openWith(project, words, null);
  const own = bare.aRollSegments;
  const first = own.findIndex((s) => !isStill(s));
  if (first === -1) return project;
  const [opening, ending] = [own.slice(0, first), own.slice(own.findLastIndex((s) => !isStill(s)) + 1)];
  const groups = stretches.map((stretch) => {
    const { from, to } = framesOf(stretch, fps, limit, words);
    const left = inside(own, from, to);
    const gone = left.reduce((sum, s) => sum + sourceSpan(s), 0) < Math.min((to - from) * 0.15, fps * 2);
    return gone ? { clips: recorded(bare, words, stretch), fresh: true } : { clips: left, fresh: false };
  }).filter((group) => group.clips.length > 0);
  if (groups.length === 0) return project;
  const order = [{ clips: opening, fresh: false }, ...groups, { clips: ending, fresh: false }];
  // What was put on a part that goes does not move on to the next one.
  const kept = follower(own, packSegments(order.flatMap((group) => group.clips)));
  return openWith(arrange(withoutWhatGoes(bare, (frame) => kept(frame) === null), words, order), words, hook);
}

/**
 * Makes a chapter of every part that has a real title. Titles found by built-in rules are often a
 * single word, which is a hint for the list and nothing to put on a video.
 */
export function nameParts(project: TimelineProject, parts: { id: string; start: number; title: string }[], trusted: boolean): TimelineProject {
  const named = parts.filter((p) => p.title.trim() !== "" && (trusted || p.title.trim().includes(" ")));
  const chapters = named.map(({ id, start, title }) => ({ id: `chapter-${id}`, title: title.trim(), frame: sourceToTimeline(project.aRollSegments, Math.max(0, secondsToFrames(start - BEFORE, project.fps))) }));
  // Two parts at the same moment would be one chapter with two names.
  return setChapters(project, chapters.filter((c, i) => i === 0 || c.frame - chapters[i - 1].frame > project.fps * 3));
}
