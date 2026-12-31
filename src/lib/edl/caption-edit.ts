import type { CaptionBlock, CaptionOverride, Speaker, TimelineProject, TranscriptWord } from "../../types/timeline";
import { byStart, nearestStart, trimBounds, type Edge } from "./blocks";
import { buildCaptions, newSpeaker } from "./captions";
import { isFillerWord } from "../fillers";
import { sourceEnd, timelineToSource } from "./segments";
import { clamp } from "./time";

/** Manual edits to captions. */

export function updateCaption(project: TimelineProject, id: string, update: (caption: CaptionBlock) => CaptionBlock): TimelineProject {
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

/** Makes a word stand out, or stops it standing out. */
export const toggleStrong = (project: TimelineProject, id: string, index: number): TimelineProject =>
  updateCaption(project, id, (caption) => ({ ...caption, words: caption.words.map((w, i) => (i === index ? { ...w, strong: w.strong ? undefined : true } : w)) }));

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
/* Speakers                                                            */
/* ------------------------------------------------------------------ */

export function addSpeaker(project: TimelineProject, id: string, name?: string): TimelineProject {
  const speakers = project.speakers ?? [];
  if (speakers.some((s) => s.id === id)) return project;
  return { ...project, speakers: [...speakers, newSpeaker(id, speakers.length, name)] };
}

export const updateSpeaker = (project: TimelineProject, id: string, patch: Partial<Omit<Speaker, "id">>): TimelineProject => ({
  ...project,
  speakers: project.speakers?.map((s) => (s.id === id ? { ...s, ...patch } : s)),
});

export const removeSpeaker = (project: TimelineProject, id: string): TimelineProject => ({
  ...project,
  speakers: project.speakers?.filter((s) => s.id !== id),
  captions: project.captions.map((c) => (c.speaker === id ? { ...c, speaker: undefined } : c)),
});

/** Says who is talking in every caption that touches a stretch of the timeline. */
export const setSpeaker = (project: TimelineProject, from: number, to: number, speaker: string | undefined): TimelineProject => ({
  ...project,
  captions: project.captions.map((c) => (c.startFrame < to && c.startFrame + c.durationInFrames > from ? { ...c, speaker } : c)),
});

/**
 * Gives every caption to whoever says it, and splits the ones two people share. `who` names the
 * speaker of each word of the transcript, by speaker id.
 */
export function captionsBySpeaker(project: TimelineProject, words: TranscriptWord[], who: (string | undefined)[]): TimelineProject {
  const { fps, aRollSegments } = project;
  const speakerAt = (frame: number) => {
    const seconds = timelineToSource(aRollSegments, frame) / fps;
    const i = words.findLastIndex((w) => w.start <= seconds + 0.02);
    return who[Math.max(0, i)];
  };
  const captions = project.captions.flatMap((caption): CaptionBlock[] => {
    const runs: { speaker: string | undefined; words: CaptionBlock["words"] }[] = [];
    for (const word of caption.words) {
      const speaker = speakerAt(caption.startFrame + Math.floor((word.from + word.to) / 2));
      if (runs.length > 0 && runs.at(-1)!.speaker === speaker) runs.at(-1)!.words.push(word);
      else runs.push({ speaker, words: [word] });
    }
    if (runs.length === 1) return [caption.speaker === runs[0].speaker ? caption : { ...caption, speaker: runs[0].speaker }];
    return runs.map((run, i) => {
      const from = i === 0 ? 0 : run.words[0].from;
      const until = runs[i + 1]?.words[0].from ?? caption.durationInFrames;
      return { ...caption, id: i === 0 ? caption.id : `${caption.id}~v${i}`, speaker: run.speaker, startFrame: caption.startFrame + from, durationInFrames: Math.max(1, until - from), words: run.words.map((w) => ({ ...w, from: w.from - from, to: Math.min(w.to, until) - from })) };
    });
  });
  return joinScraps({ ...project, captions });
}

/** Longest a line may get when a word or two that stood alone come back to it. */
const ROOMY = 12;
/** Words that were said further apart than this do not belong to one line, however close a cut puts them. */
const APART_SECONDS = 6;
/**
 * Puts a word or two that stand alone back to the line they belong to. A first word is easily taken for
 * the last one of whoever spoke before, and would flash by as a line of its own once that is put right.
 */
export function joinScraps(project: TimelineProject): TimelineProject {
  const { fps, aRollSegments } = project;
  const said = (frame: number) => timelineToSource(aRollSegments, frame) / fps;
  const captions: CaptionBlock[] = [];
  for (const caption of project.captions) {
    const last = captions.at(-1);
    const tail = last?.words.at(-1);
    const belongs = last && tail && last.speaker === caption.speaker
      && (last.words.length <= 2 || caption.words.length <= 2)
      && last.words.length + caption.words.length <= ROOMY
      && !/[.?!…]["')\]]?$/.test(tail.text)
      && caption.startFrame - (last.startFrame + tail.to) <= 0.6 * fps
      && Math.abs(said(caption.startFrame) - said(last.startFrame + tail.from)) <= APART_SECONDS;
    if (!belongs) { captions.push(caption); continue; }
    const shift = caption.startFrame - last.startFrame;
    captions[captions.length - 1] = { ...last, durationInFrames: shift + caption.durationInFrames, words: [...last.words, ...caption.words.map((word) => ({ ...word, from: word.from + shift, to: word.to + shift }))] };
  }
  return captions.length === project.captions.length ? project : { ...project, captions };
}

/** Shares the time some words took out among the words that replace them, by how long each is to say. */
function retimed(old: TranscriptWord[], said: string[]): TranscriptWord[] {
  if (said.length === old.length) return old.map((word, i) => ({ ...word, word: said[i], isFiller: isFillerWord(said[i]) }));
  const [start, end] = [old[0].start, old.at(-1)!.end];
  const letters = said.map((word) => word.length + 2);
  const all = letters.reduce((a, b) => a + b, 0);
  let before = 0;
  return said.map((word, i) => {
    const from = start + ((end - start) * before) / all;
    before += letters[i];
    return { ...old[Math.min(i, old.length - 1)], word, start: from, end: start + ((end - start) * before) / all, isFiller: isFillerWord(word) };
  });
}

/**
 * Puts right what was misheard: in the transcript, and in the captions wherever those words are
 * heard. Returns nothing when the new text is empty, because taking words out is what cutting is for.
 */
export const correctWords = (project: TimelineProject, words: TranscriptWord[], first: number, last: number, text: string) => correctPlaces(project, words, [[first, last]], text);

/** The same in every one of these places, given in order as the first and the last word of each. */
export function correctPlaces(project: TimelineProject, words: TranscriptWord[], places: [number, number][], text: string): { project: TimelineProject; words: TranscriptWord[] } | null {
  const said = text.trim().split(/\s+/).filter(Boolean);
  const real = places.filter(([first, last]) => first >= 0 && first <= last && last < words.length);
  if (said.length === 0 || real.length === 0) return null;
  const { fps, aRollSegments } = project;
  const placeOf = new Map(real.flatMap(([first, last], place) => Array.from({ length: last - first + 1 }, (_, k): [number, number] => [first + k, place])));
  /** The place a word on screen belongs to: the word of the recording that starts nearest to it says so. */
  const placeAt = (caption: CaptionBlock, word: CaptionBlock["words"][number]) => {
    const seconds = timelineToSource(aRollSegments, caption.startFrame + word.from) / fps;
    let [low, high] = [0, words.length];
    while (low < high) { const middle = (low + high) >> 1; if (words[middle].start > seconds) high = middle; else low = middle + 1; }
    const next = Math.min(low, words.length - 1);
    return placeOf.get(next > 0 && seconds - words[next - 1].start <= Math.abs(words[next].start - seconds) ? next - 1 : next);
  };

  // Words next to each other that are replaced together. The same ones can be heard in two places.
  const runs: { caption: number; words: number[] }[][] = [];
  let going: number | undefined;
  project.captions.forEach((caption, c) => {
    caption.words.forEach((word, w) => {
      const place = placeAt(caption, word);
      if (place !== undefined && place !== going) runs.push([]);
      going = place;
      if (place === undefined) return;
      const run = runs.at(-1)!;
      if (run.at(-1)?.caption === c) run.at(-1)!.words.push(w);
      else run.push({ caption: c, words: [w] });
    });
  });

  const captions = [...project.captions];
  // From the back, so that a different number of words does not move the ones still to come.
  for (const run of runs.reverse()) {
    // Shared out over the captions they were in: as many to each as it had, and what is left to the last.
    let given = 0;
    const count = run.reduce((sum, part) => sum + part.words.length, 0);
    run.forEach((part, k) => {
      const caption = captions[part.caption];
      const until = k === run.length - 1 ? said.length : Math.round((said.length * run.slice(0, k + 1).reduce((sum, p) => sum + p.words.length, 0)) / count);
      const mine = said.slice(given, until);
      given = until;
      const [start, end] = [caption.words[part.words[0]].from, caption.words[part.words.at(-1)!].to];
      const model = caption.words[part.words[0]];
      const letters = mine.map((word) => word.length + 2);
      const all = letters.reduce((a, b) => a + b, 0) || 1;
      const same = mine.length === part.words.length;
      const placed = mine.map((word, i) => {
        if (same) return { ...caption.words[part.words[i]], text: word };
        const at = Math.round(start + ((end - start) * letters.slice(0, i).reduce((a, b) => a + b, 0)) / all);
        return { ...model, text: word, from: at, to: Math.max(at + 1, Math.round(start + ((end - start) * letters.slice(0, i + 1).reduce((a, b) => a + b, 0)) / all)) };
      });
      captions[part.caption] = { ...caption, words: caption.words.toSpliced(part.words[0], part.words.length, ...placed) };
    });
  }
  const starts = new Map(real.map((place) => [place[0], place]));
  const fresh: TranscriptWord[] = [];
  for (let i = 0; i < words.length; i++) {
    const place = starts.get(i);
    if (!place) { fresh.push(words[i]); continue; }
    fresh.push(...retimed(words.slice(place[0], place[1] + 1), said));
    i = place[1];
  }
  return { project: { ...project, captions: captions.filter((c) => c.words.length > 0) }, words: fresh };
}

/** Capitals that say nothing about where a sentence begins. */
const CAN_START_SMALL = /^(i|i'm|i’m|i've|i’ve|i'll|i’ll|i'd|i’d)$/i;
/** Nobody ends a sentence on one of these. */
const LEADS_ON = /^(a|an|and|as|at|because|but|by|for|from|i|if|in|is|my|of|on|or|our|so|than|that|the|their|this|to|was|we|when|where|which|with|you|your)$/i;
/**
 * Where a cut left a sentence without its beginning or its end: the next word gets its capital, or
 * the last one its full stop. Only at cuts, so what somebody typed anywhere else stays as it is.
 */
export function looseEnds(project: Pick<TimelineProject, "aRollSegments" | "captions" | "fps">): { caption: string; word: number; text: string }[] {
  const { aRollSegments: clips, captions, fps } = project;
  const jumps = clips.flatMap((clip, i) => (i > 0 && Math.abs(clip.sourceStartFrame - sourceEnd(clips[i - 1])) > fps * 0.12 ? [clip.startFrame] : []));
  let passed = 0;
  /** Words are asked about in the order of the video, so the search goes on where it stood. */
  const jump = (from: number, to: number) => { while (passed < jumps.length && jumps[passed] <= from) passed += 1; return passed < jumps.length && jumps[passed] <= to; };
  const all = captions.flatMap((c) => c.words.map((word, i) => ({ caption: c.id, word: i, text: word.text, at: c.startFrame + word.from })));
  const fixes: { caption: string; word: number; text: string }[] = [];
  all.forEach((now, i) => {
    const before = all[i - 1];
    const small = /^[^\p{L}\p{N}]*\p{Ll}/u.test(now.text);
    if (!before) return void (small && fixes.push({ ...now, text: capital(now.text) }));
    if (!jump(before.at, now.at)) return;
    const ended = /[.?!…]["”’)]*$/.test(before.text);
    if (ended && small) fixes.push({ ...now, text: capital(now.text) });
    else if (!ended && !small && !CAN_START_SMALL.test(now.text) && !LEADS_ON.test(before.text) && /^\p{Lu}/u.test(now.text)) fixes.push({ ...before, text: `${before.text.replace(/[,;:–-]+$/, "")}.` });
  });
  return fixes.map(({ caption, word, text }) => ({ caption, word, text }));
}
const capital = (text: string) => text.replace(/\p{L}/u, (letter) => letter.toUpperCase());

export function tidyLooseEnds(project: TimelineProject): TimelineProject {
  const fixes = looseEnds(project);
  if (fixes.length === 0) return project;
  return { ...project, captions: project.captions.map((c) => { const mine = fixes.filter((f) => f.caption === c.id); return mine.length === 0 ? c : { ...c, words: c.words.map((word, i) => { const fix = mine.find((f) => f.word === i); return fix ? { ...word, text: fix.text } : word; }) }; }) };
}
