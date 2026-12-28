import type { ARollSegment, TimelineProject, TranscriptWord } from "../../types/timeline";
import { buildCaptions } from "../edl/captions";
import { setChapters } from "../edl/chapters";
import { withSegments } from "../edl/edit";
import { isStill, packSegments, sourceEnd, sourceSpan, sourceToTimeline, speedOf, tightenTranscript } from "../edl/segments";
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

const framesOf = ({ start, end }: Stretch, fps: number, limit: number) => ({ from: Math.max(0, secondsToFrames(start - BEFORE, fps)), to: Math.min(limit, secondsToFrames(end + AFTER, fps)) });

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
  const take = (stretch: Stretch) => { const { from, to } = framesOf(stretch, options.fps, options.durationInFrames); return inside(segments, from, to); };
  const opening = options.hook ? take(options.hook).map((s): ARollSegment => ({ ...s, id: `hook-${s.id}`, name: TASTE_NAME, teaser: true })) : [];
  return packSegments([...opening, ...stretches.flatMap(take)]);
}

/**
 * Cuts an edit that is already open down to some stretches, or changes which ones it is cut down
 * to. What was cut by hand inside a stretch stays cut. A stretch that is not in the edit at all
 * comes from the recording again.
 */
export function keepStretches(project: TimelineProject, words: TranscriptWord[], stretches: Stretch[], hook: Stretch | null): TimelineProject {
  const { fps, sourceDurationInFrames: limit } = project;
  const own = project.aRollSegments.filter((s) => !s.teaser);
  const model = own.find((s) => !isStill(s));
  if (!model) return project;
  const [opening, ending] = [own.slice(0, own.indexOf(model)), own.slice(own.findLastIndex((s) => !isStill(s)) + 1)];
  const { grade, mirrored, rotation, volume, focusX, focusY } = model;
  const recorded = (stretch: Stretch): ARollSegment[] => clipsFor(words, [stretch], { fps, durationInFrames: limit, cut: { pauses: true, fillers: true } }).map((s) => ({ ...s, id: `part-${s.sourceStartFrame}`, focusX, focusY, ...(grade && { grade }), ...(mirrored && { mirrored }), ...(rotation !== undefined && { rotation }), ...(volume !== undefined && { volume }) }));
  const groups = stretches.map((stretch) => {
    const { from, to } = framesOf(stretch, fps, limit);
    const left = inside(own, from, to);
    const gone = left.reduce((sum, s) => sum + sourceSpan(s), 0) < Math.min((to - from) * 0.15, fps * 2);
    return gone ? { clips: recorded(stretch), fresh: true } : { clips: left, fresh: false };
  }).filter((group) => group.clips.length > 0);
  if (groups.length === 0) return project;

  const taste = hook ? (({ from, to }) => inside(groups.flatMap((g) => g.clips), from, to))(framesOf(hook, fps, limit)).map((s): ARollSegment => ({ ...s, id: `hook-${s.id}`, name: TASTE_NAME, teaser: true, template: undefined })) : [];
  const order = [...(taste.length > 0 ? [{ clips: taste, fresh: true }] : []), { clips: opening, fresh: false }, ...groups, { clips: ending, fresh: false }];
  const next = withSegments(project, order.flatMap((group) => group.clips));
  // Footage that was not in the edit before has no captions yet, and neither has a line that is heard a second time.
  let at = 0;
  const added = order.flatMap(({ clips, fresh }) => {
    const [start, length] = [at, clips.reduce((sum, s) => sum + s.durationInFrames, 0)];
    at += length;
    return fresh ? buildCaptions(words, packSegments(clips), fps).map((c) => ({ ...c, id: `${clips[0].id}-${c.id}`, startFrame: c.startFrame + start, durationInFrames: Math.min(c.durationInFrames, length - c.startFrame), until: start + length, since: start })) : [];
  });
  if (added.length === 0) return next;
  const kept = next.captions.filter((c) => !added.some((a) => c.startFrame >= a.since && c.startFrame < a.until));
  return { ...next, captions: [...kept, ...added.map(({ until: _until, since: _since, ...caption }) => caption)].sort((a, b) => a.startFrame - b.startFrame) };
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
