import { chaptersOf } from "../edl/chapters";
import { follower, segmentEnd, sourceToTimeline, sourceToTimelineExact, timelineToSource } from "../edl/segments";
import { clamp, secondsToFrames } from "../edl/time";
import { resolveTransitions } from "../edl/transitions";
import type { BlockRef } from "../edl/edit";
import type { TimelineProject, TranscriptWord } from "../../types/timeline";

/**
 * Finds the moments people and models talk about. "1:23.4" is a time. Words in quotes are the moment
 * they are said, which is the better answer: it stays right when something before it is cut.
 */

/** Short names for what is in the video, handed out once for each request so that they hold while things change. */
export type Names = Map<string, BlockRef | { track: "person" | "chapter"; id: string }>;

export function namesOf(project: TimelineProject): Names {
  const names: Names = new Map();
  const byStart = <T extends { startFrame: number }>(blocks: T[]) => [...blocks].sort((a, b) => a.startFrame - b.startFrame);
  byStart(project.overlays).forEach((o, i) => names.set(`g${i + 1}`, { track: "overlay", id: o.id }));
  byStart(project.audio ?? []).forEach((a, i) => names.set(`s${i + 1}`, { track: "audio", id: a.id }));
  resolveTransitions(project.aRollSegments, project.transitions, project.sourceDurationInFrames).forEach((t, i) => names.set(`t${i + 1}`, { track: "transition", id: t.id }));
  (project.speakers ?? []).forEach((s, i) => names.set(`p${i + 1}`, { track: "person", id: s.id }));
  chaptersOf(project).forEach((c, i) => names.set(`h${i + 1}`, { track: "chapter", id: c.id }));
  return names;
}
/** The short name of something, for writing about it. */
export const nameOf = (names: Names, track: string, id: string): string | undefined => [...names].find(([, ref]) => ref.track === track && ref.id === id)?.[0];

export interface Ground {
  project: TimelineProject;
  /**
   * The video as it was when somebody spoke about it. Times are on its clock, also when an earlier change
   * of the same answer has made the video shorter since. Left out, nothing has changed.
   */
  base?: TimelineProject;
  words: TranscriptWord[];
  /** Where the playhead is, in frames. */
  now: number;
  /** Where the person points, in frames of the video that was described. */
  focus?: number;
  names: Names;
}

const bare = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}%$€£₹']+/gu, "");
export const wordsIn = (text: string): string[] => text.split(/[\s\u2013\u2014-]+/).map(bare).filter(Boolean);

/** Every word that is heard, as it stands in the captions, with its frames on the timeline. */
export function heard(project: TimelineProject): { text: string; from: number; to: number }[] {
  return project.captions.flatMap((caption) => caption.words.flatMap((word) => {
    const parts = wordsIn(word.text);
    return parts.map((text) => ({ text, from: caption.startFrame + word.from, to: caption.startFrame + word.to }));
  }));
}

/** Where a phrase is said. Fillers and small slips in between do not hide it. */
export function phraseIn<T extends { text: string }>(said: T[], phrase: string, near?: (word: T) => number): [T, T] | null {
  const wanted = wordsIn(phrase);
  if (wanted.length === 0) return null;
  let best: { at: number; end: number; distance: number; missed: number } | null = null;
  /** Long phrases are often remembered a little wrong. */
  const forgives = Math.floor(wanted.length / 6);
  for (let i = 0; i < said.length; i++) {
    if (said[i].text !== wanted[0]) continue;
    let k = 1;
    let j = i + 1;
    let missed = 0;
    while (k < wanted.length && j < said.length && missed <= forgives) {
      if (said[j].text === wanted[k]) { k += 1; j += 1; }
      else if (said[j + 1]?.text === wanted[k]) { missed += 1; j += 1; }
      else if (said[j].text === wanted[k + 1]) { missed += 1; k += 1; }
      else { missed += 1; k += 1; j += 1; }
    }
    if (k < wanted.length || missed > forgives) continue;
    const distance = near ? Math.abs(near(said[i])) : i;
    if (!best || missed < best.missed || (missed === best.missed && distance < best.distance)) best = { at: i, end: j - 1, distance, missed };
  }
  return best ? [said[best.at], said[best.end]] : null;
}

const CLOCK = /^(?:(\d+):)?(\d{1,3}):(\d{1,2}(?:[.,]\d+)?)$/;
/** Seconds for "1:23.4", "1:02:03", "83.4" or "83.4s", or null for anything else. */
export function secondsOf(text: string): number | null {
  const clean = text.trim().replace(/^at\s+/i, "");
  const clock = CLOCK.exec(clean);
  if (clock) return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3].replace(",", "."));
  const plain = /^(\d+(?:[.,]\d+)?)\s*(?:s|sec|secs|seconds?)?$/i.exec(clean);
  if (plain) return Number(plain[1].replace(",", "."));
  const long = /^(?:(\d+)\s*(?:m|min|mins|minutes?))\s*(?:(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?))?$/i.exec(clean);
  return long ? Number(long[1]) * 60 + Number(long[2] ?? 0) : null;
}
const QUOTED = /^["“”'‘’«]([\s\S]+)["“”'‘’»]$/;

export class NotFound extends Error {}

/** Follows a time on the clock of the video as it was described to where that moment is now. */
function carried({ project, base }: Ground, frame: number, edge: "from" | "to"): number {
  if (!base || base.aRollSegments === project.aRollSegments) return clamp(frame, 0, project.durationInFrames);
  if (frame >= base.durationInFrames) return project.durationInFrames;
  // The end of a stretch belongs to the picture before it, not to whatever comes next.
  const last = edge === "to" && frame > 0 ? 1 : 0;
  const now = follower(base.aRollSegments, project.aRollSegments)(frame - last);
  return now !== null ? now + last : sourceToTimeline(project.aRollSegments, timelineToSource(base.aRollSegments, frame));
}

/**
 * The frame somebody means. `edge` says whether a stretch begins or ends there, which matters for words
 * and for things that last. Of words said more than once, the ones closest to `near` are meant.
 */
export function momentOf(ground: Ground, when: string, edge: "from" | "to" = "from", near?: number): number {
  const { project, words, now, names } = ground;
  const { fps, durationInFrames: total } = project;
  const length = (ground.base ?? project).durationInFrames;
  const text = when.trim();
  const plain = text.toLowerCase();
  if (plain === "start" || plain === "the start" || plain === "beginning") return 0;
  if (plain === "end" || plain === "the end") return total;
  if (plain === "now" || plain === "here" || plain === "playhead") return carried(ground, clamp(now, 0, length), edge);
  const seconds = secondsOf(text);
  if (seconds !== null) {
    // Slightly past the end is a rounding matter. Far past it is a mistake worth saying.
    if (seconds * fps > length + 2 * fps) throw new NotFound(`The video is only ${(length / fps).toFixed(1)} seconds long.`);
    return carried(ground, clamp(secondsToFrames(seconds, fps), 0, length), edge);
  }
  const ref = names.get(plain) ?? [...names.values()].find((n) => n.id === text);
  if (ref) {
    const span = spanOfNamed(project, ref);
    if (span) return edge === "from" ? span[0] : span[1];
  }
  const phrase = QUOTED.exec(text)?.[1] ?? text;
  const close = near ?? (ground.focus === undefined ? undefined : carried(ground, ground.focus, "from"));
  const found = phraseIn(heard(project), phrase, close === undefined ? undefined : (word) => word.from - close);
  if (found) return edge === "from" ? found[0].from : found[1].to;
  const said = phraseIn(words.map((w) => ({ text: bare(w.word), word: w })), phrase);
  if (said && sourceToTimelineExact(project.aRollSegments, secondsToFrames(said[0].word.start, fps)) === null) throw new NotFound(`“${phrase.slice(0, 60)}” was cut out of this video.`);
  if (said) return sourceToTimelineExact(project.aRollSegments, secondsToFrames(edge === "from" ? said[0].word.start : said[1].word.end, fps)) ?? 0;
  throw new NotFound(`“${phrase.slice(0, 60)}” is not said in this video.`);
}

export function spanOfNamed(project: TimelineProject, ref: { track: string; id: string }): [number, number] | null {
  switch (ref.track) {
    case "chapter": {
      const chapter = chaptersOf(project).find((c) => c.id === ref.id);
      return chapter ? [chapter.from, chapter.to] : null;
    }
    case "person": {
      const theirs = project.captions.filter((c) => c.speaker === ref.id);
      return theirs.length > 0 ? [theirs[0].startFrame, theirs[0].startFrame + theirs[0].durationInFrames] : null;
    }
    case "transition": {
      const found = resolveTransitions(project.aRollSegments, project.transitions, project.sourceDurationInFrames).find((t) => t.id === ref.id);
      return found ? [found.cutFrame - found.effectiveFrames / 2, found.cutFrame + found.effectiveFrames / 2] : null;
    }
    case "aroll": {
      const clip = project.aRollSegments.find((s) => s.id === ref.id);
      return clip ? [clip.startFrame, segmentEnd(clip)] : null;
    }
    default: {
      const block = [...project.overlays, ...(project.audio ?? [])].find((b) => b.id === ref.id);
      return block ? [block.startFrame, block.startFrame + block.durationInFrames] : null;
    }
  }
}

/** A stretch of the video, in frames, with its ends the right way round. */
export function rangeOf(ground: Ground, from: string, to: string): [number, number] {
  const a = momentOf(ground, from, "from");
  const b = momentOf(ground, to, "to", a);
  if (a === b) throw new NotFound("That stretch has no length.");
  return a < b ? [a, b] : [momentOf(ground, to, "from"), momentOf(ground, from, "to")];
}

/** Moves a point out of the middle of a word, to the nearer side of it, so that nobody is cut off half way. */
export function besideWords(project: TimelineProject, frame: number): number {
  const word = heard(project).find((w) => frame > w.from + 1 && frame < w.to - 1);
  if (!word) return frame;
  return frame - word.from < word.to - frame ? word.from : word.to;
}
