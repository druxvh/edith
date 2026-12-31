import type { ARollSegment, Pace, Still, TranscriptWord } from "../../types/timeline";
import { clamp, secondsToFrames } from "./time";

export const DEFAULT_FOCUS = { focusX: 0.5, focusY: 0.4 } as const;

/** All in seconds. */
interface Rhythm {
  /** Pauses longer than this are cut. Shorter ones are natural rhythm. */
  pause: number;
  /** Air left around speech at each cut, so words never sound clipped and people still breathe. */
  before: number;
  after: number;
  /** A cut that saves less than this is not worth a jump. */
  saves: number;
  /** A piece shorter than this has no time to settle, so the smaller of the cuts beside it is not made. */
  least: number;
}
export const RHYTHMS: Record<Pace, Rhythm> = {
  calm: { pause: 1.1, before: 0.2, after: 0.4, saves: 0.7, least: 3 },
  natural: { pause: 0.75, before: 0.14, after: 0.28, saves: 0.3, least: 1.6 },
  tight: { pause: 0.5, before: 0.08, after: 0.18, saves: 4 / 30, least: 0 },
};
/** Longest pause that is left in to spare a short piece from standing alone. */
const MOST_LEFT_IN = 1.4;

export interface TightenResult {
  segments: ARollSegment[];
  stats: { fillersRemoved: number; silencesRemoved: number; secondsRemoved: number };
}

const makeSegment = (
  index: number,
  startFrame: number,
  sourceStartFrame: number,
  durationInFrames: number,
): ARollSegment => ({
  id: `seg-${index + 1}`,
  startFrame,
  durationInFrames,
  sourceStartFrame,
  zoom: 1,
  ...DEFAULT_FOCUS,
});

/** Turns a word-timed transcript into the list of source ranges worth keeping. */
export function tightenTranscript(
  transcript: TranscriptWord[],
  options: { fps: number; durationInFrames: number; trim?: boolean; cut?: { pauses: boolean; fillers: boolean; pace?: Pace } },
): TightenResult {
  const { fps, durationInFrames, cut = { pauses: true, fillers: true } } = options;
  const rhythm = RHYTHMS[cut.pace ?? "tight"];
  const trim = (options.trim ?? true) && (cut.pauses || cut.fillers);
  const untouched: TightenResult = {
    segments: [makeSegment(0, 0, 0, durationInFrames)],
    stats: { fillersRemoved: 0, silencesRemoved: 0, secondsRemoved: 0 },
  };
  const limit = durationInFrames / fps;
  const words = transcript
    .filter((word) => word.start < limit)
    .map((word) => (cut.fillers ? word : { ...word, isFiller: false }))
    .sort((a, b) => a.start - b.start);
  if (!trim || !words.some((word) => !word.isFiller)) return untouched;

  const ranges: { from: number; to: number }[] = [];
  let silencesRemoved = 0;
  let current: { from: number; to: number } | null = null;
  let previousKept: TranscriptWord | null = null;
  let fillerSince = null as { start: number; end: number } | null;

  for (const word of words) {
    if (word.isFiller) {
      fillerSince = { start: fillerSince?.start ?? word.start, end: word.end };
      continue;
    }
    const gap = previousKept ? word.start - previousKept.end : word.start;
    const mustCut = !previousKept || fillerSince !== null || (cut.pauses && gap > rhythm.pause);

    if (mustCut) {
      if (current && previousKept) {
        const ceiling = fillerSince?.start ?? word.start;
        current.to = Math.max(previousKept.end, Math.min(previousKept.end + rhythm.after, ceiling));
        ranges.push(current);
        if (!fillerSince) silencesRemoved += 1;
      }
      const floor = Math.max(fillerSince?.end ?? 0, current?.to ?? 0);
      current = { from: Math.min(word.start, Math.max(word.start - rhythm.before, floor)), to: word.end };
    }
    previousKept = word;
    fillerSince = null;
  }
  if (current && previousKept) {
    current.to = Math.min(limit, previousKept.end + rhythm.after * 2);
    ranges.push(current);
  }

  const frames: { from: number; to: number }[] = [];
  for (const range of ranges) {
    const from = clamp(secondsToFrames(range.from, fps), 0, durationInFrames - 1);
    const to = clamp(secondsToFrames(range.to, fps), from + 1, durationInFrames);
    const last = frames.at(-1);
    if (last && from - last.to < rhythm.saves * fps - 0.01) last.to = Math.max(last.to, to);
    else frames.push({ from, to });
  }
  const shortest = rhythm.least * fps;
  for (;;) {
    // The shortest piece first. It joins whichever neighbour is nearer in the recording.
    const at = frames.reduce((best, range, i) => (range.to - range.from < shortest && (best === -1 || range.to - range.from < frames[best].to - frames[best].from) && nearest(frames, i) !== null ? i : best), -1);
    if (at === -1 || frames.length === 1) break;
    const first = nearest(frames, at)!;
    frames.splice(first, 2, { from: frames[first].from, to: frames[first + 1].to });
  }
  function nearest(ranges: { from: number; to: number }[], i: number): number | null {
    const gap = (k: number) => (ranges[k] && ranges[k + 1] ? ranges[k + 1].from - ranges[k].to : Infinity);
    const k = gap(i - 1) <= gap(i) ? i - 1 : i;
    return gap(k) <= MOST_LEFT_IN * fps ? k : null;
  }

  let cursor = 0;
  const segments = frames.map(({ from, to }, index) => {
    const segment = makeSegment(index, cursor, from, to - from);
    cursor += to - from;
    return segment;
  });

  return {
    segments,
    stats: {
      // Those that a gentle rhythm left in do not count.
      fillersRemoved: words.filter((word) => word.isFiller && !frames.some((r) => (word.start + word.end) / 2 >= r.from / fps && (word.start + word.end) / 2 < r.to / fps)).length,
      silencesRemoved: rhythm.least > 0 ? Math.min(silencesRemoved, Math.max(0, frames.length - 1)) : silencesRemoved,
      secondsRemoved: Math.max(0, (durationInFrames - cursor) / fps),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Clips that hold still                                               */
/* ------------------------------------------------------------------ */

/**
 * A clip that plays nothing has a place in the source all the same: far behind its end, and each
 * one to itself. Whatever follows the footage through a cut can then follow these clips as well.
 */
const STILLS_FROM = 1_000_000_000;
const STILL_ROOM = 10_000_000;
export const isStill = (segment: Pick<ARollSegment, "still">): boolean => segment.still !== undefined;

export function makeStill(segments: ARollSegment[], id: string, durationInFrames: number, still: Still = {}): ARollSegment {
  const last = segments.filter(isStill).reduce((most, s) => Math.max(most, s.sourceStartFrame), STILLS_FROM - STILL_ROOM);
  return { id, startFrame: 0, durationInFrames, sourceStartFrame: (Math.floor(last / STILL_ROOM) + 1) * STILL_ROOM, zoom: 1, ...DEFAULT_FOCUS, still };
}

/** Where the talk runs, from the first clip of footage to the last, leaving out a taste of it, an intro and an outro. */
export function talkSpan(segments: ARollSegment[]): { from: number; to: number } {
  const first = segments.find((s) => !isStill(s) && !s.teaser) ?? segments.find((s) => !isStill(s));
  const last = segments.findLast((s) => !isStill(s));
  return first && last ? { from: first.startFrame, to: segmentEnd(last) } : { from: 0, to: totalDuration(segments) };
}

/* ------------------------------------------------------------------ */
/* Source <-> timeline mapping                                         */
/* ------------------------------------------------------------------ */

export const speedOf = (segment: Pick<ARollSegment, "speed">) => segment.speed ?? 1;
export const segmentEnd = (segment: ARollSegment) => segment.startFrame + segment.durationInFrames;
/** Source frames a segment uses up. More than its length when sped up, fewer when slowed. */
export const sourceSpan = (segment: ARollSegment) => Math.max(1, Math.round(segment.durationInFrames * speedOf(segment)));
export const sourceEnd = (segment: ARollSegment) => segment.sourceStartFrame + sourceSpan(segment);

export const totalDuration = (segments: ARollSegment[]) =>
  segments.reduce((sum, segment) => sum + segment.durationInFrames, 0);

/** Recomputes `startFrame` so segments sit back to back. */
export function packSegments(segments: ARollSegment[]): ARollSegment[] {
  let cursor = 0;
  return segments.map((segment) => {
    const packed = segment.startFrame === cursor ? segment : { ...segment, startFrame: cursor };
    cursor += segment.durationInFrames;
    return packed;
  });
}

/**
 * Finds the clips that play a frame of the recording, in the order of the video. For whoever asks about many of them:
 * a long talk has tens of thousands of words and thousands of clips.
 */
export function playsAt(segments: ARollSegment[]): (sourceFrame: number) => ARollSegment[] {
  const sorted = segments.map((clip, order) => ({ clip, order, end: sourceEnd(clip) })).sort((a, b) => a.clip.sourceStartFrame - b.clip.sourceStartFrame);
  /** How far any clip up to this one reaches, which says when there is nothing left to find. */
  const reach: number[] = [];
  sorted.forEach(({ end }, i) => reach.push(Math.max(end, reach[i - 1] ?? -Infinity)));
  return (sourceFrame) => {
    let [low, high] = [0, sorted.length];
    while (low < high) { const middle = (low + high) >> 1; if (sorted[middle].clip.sourceStartFrame <= sourceFrame) low = middle + 1; else high = middle; }
    const found: typeof sorted = [];
    for (let i = low - 1; i >= 0 && reach[i] > sourceFrame; i--) if (sorted[i].end > sourceFrame) found.push(sorted[i]);
    return found.sort((a, b) => a.order - b.order).map(({ clip }) => clip);
  };
}

/** Exact timeline frame for a source frame, or null when that frame was cut. The talk itself comes before a taste of it. */
export function sourceToTimelineExact(segments: ARollSegment[], sourceFrame: number): number | null {
  const plays = (segment: ARollSegment) => sourceFrame >= segment.sourceStartFrame && sourceFrame < sourceEnd(segment);
  const segment = segments.find((s) => !s.teaser && plays(s)) ?? segments.find(plays);
  return segment ? placeIn(segment, sourceFrame) : null;
}

/** The same, for whoever asks about many moments. */
export function exactIn(segments: ARollSegment[]): (sourceFrame: number) => number | null {
  const plays = playsAt(segments);
  return (sourceFrame) => { const on = plays(sourceFrame); const clip = on.find((s) => !s.teaser) ?? on[0]; return clip ? placeIn(clip, sourceFrame) : null; };
}

/** Every place a source frame plays. The same words can be heard twice, as a taste at the start and in full later. */
export const sourceToTimelineAll = (segments: ARollSegment[], sourceFrame: number): number[] =>
  segments.flatMap((segment) => (sourceFrame >= segment.sourceStartFrame && sourceFrame < sourceEnd(segment) ? [placeIn(segment, sourceFrame)] : []));

export const placeIn = (segment: ARollSegment, sourceFrame: number) => segment.startFrame + Math.min(Math.round((sourceFrame - segment.sourceStartFrame) / speedOf(segment)), segment.durationInFrames - 1);

/**
 * Follows moments from one cut of the video to another. A moment stays in its own clip while that
 * clip still plays it, and otherwise goes to where its footage plays now: the place nearest to
 * where it was, or null when it is gone.
 */
export function follower(before: ARollSegment[], after: ARollSegment[]): (frame: number) => number | null {
  const now = new Map(after.map((s) => [s.id, s]));
  const plays = playsAt(after);
  return (frame) => {
    const was = segmentAt(before, frame) ?? before.at(-1);
    if (!was) return null;
    const source = was.sourceStartFrame + Math.round((frame - was.startFrame) * speedOf(was));
    const same = now.get(was.id);
    if (same && source >= same.sourceStartFrame && source < sourceEnd(same)) return placeIn(same, source);
    const places = plays(source).map((clip) => placeIn(clip, source));
    return places.length === 0 ? null : places.reduce((best, place) => (Math.abs(place - frame) < Math.abs(best - frame) ? place : best));
  };
}

/** Like `sourceToTimelineExact`, but a cut frame resolves to the next kept moment. */
export function sourceToTimeline(segments: ARollSegment[], sourceFrame: number): number {
  const exact = sourceToTimelineExact(segments, sourceFrame);
  if (exact !== null) return exact;
  const next = segments
    .filter((segment) => !isStill(segment) && segment.sourceStartFrame > sourceFrame)
    .sort((a, b) => a.sourceStartFrame - b.sourceStartFrame)[0];
  return next ? next.startFrame : Math.max(0, totalDuration(segments) - 1);
}

/** The clip that is on at a frame. Clips lie back to back, so it is found by halving. */
export function segmentAt(segments: ARollSegment[], timelineFrame: number): ARollSegment | undefined {
  let [low, high] = [0, segments.length];
  while (low < high) { const middle = (low + high) >> 1; if (segments[middle].startFrame <= timelineFrame) low = middle + 1; else high = middle; }
  const found = segments[low - 1];
  return found && timelineFrame < segmentEnd(found) ? found : undefined;
}

export function timelineToSource(segments: ARollSegment[], timelineFrame: number): number {
  const segment = segmentAt(segments, timelineFrame) ?? segments.at(-1);
  if (!segment) return timelineFrame;
  return segment.sourceStartFrame + Math.round((timelineFrame - segment.startFrame) * speedOf(segment));
}
