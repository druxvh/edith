import type { ARollSegment, CaptionBlock, CaptionWord, Speaker, TranscriptWord } from "../../types/timeline";
import { placeIn, playsAt, totalDuration } from "./segments";
import { clamp, secondsToFrames } from "./time";

const MAX_WORDS_PER_CAPTION = 8;
const MAX_GAP_SECONDS = 0.6;
/** Words said further apart than this were not one sentence, however close a cut puts them. */
const FAR_APART_SECONDS = 6;
/** How long a caption lingers after its last word when nothing follows it. */
const TAIL_FRAMES = 8;

/** Splits a list into the fewest runs of at most `max` items, all of similar size. */
export function splitEvenly<T>(items: T[], max: number): T[][] {
  const count = Math.ceil(items.length / max);
  const runs: T[][] = [];
  let taken = 0;
  for (let i = 0; i < count; i++) {
    const size = Math.ceil((items.length - taken) / (count - i));
    runs.push(items.slice(taken, taken + size));
    taken += size;
  }
  return runs;
}

/** Words nobody would pause after on purpose. A comma here only made room for an "um". */
const JOINING_WORDS = new Set(
  "a an and as at but by for from i if in is it of on or so that the to was we with you".split(" "),
);

/** "to, um, 55%" becomes "to 55%" once the filler is cut, while "In fact, uh, 68%" keeps its comma. */
function withoutOrphanComma(word: TranscriptWord, next: TranscriptWord | undefined): string {
  if (!next?.isFiller || !word.word.endsWith(",")) return word.word;
  const bare = word.word.slice(0, -1);
  return JOINING_WORDS.has(bare.toLowerCase()) ? bare : word.word;
}

/** Colours given to speakers in turn. Bright enough to read over footage. */
export const SPEAKER_COLORS = ["#7CC4FF", "#FFD166", "#9BE7A5", "#FF9AA8", "#C9A7FF", "#7EE3E0"];
export const newSpeaker = (id: string, index: number, name?: string): Speaker => ({ id, name: name ?? `Speaker ${index + 1}`, color: SPEAKER_COLORS[index % SPEAKER_COLORS.length] });
export const speakerId = (voice: number) => `speaker-${voice + 1}`;
/** The other way round. Words of the recording only know their speaker's number. */
export const voiceNumber = (id: string | undefined): number | undefined => { const n = /^speaker-(\d+)$/.exec(id ?? "")?.[1]; return n === undefined ? undefined : Number(n) - 1; };

/** The people in a transcript, in the order they first speak. Empty when there is only one voice. */
export function speakersIn(transcript: TranscriptWord[]): Speaker[] {
  const voices = [...new Set(transcript.flatMap((word) => word.speaker ?? []))];
  return voices.length < 2 ? [] : voices.map((voice, i) => newSpeaker(speakerId(voice), i));
}

/** A word on the timeline, on its way into a caption. */
interface Placed extends CaptionWord { speaker?: string }
/** The same, for a word that comes from the recording. */
interface Heard extends Placed { /** When it is said there, in seconds. */ said: number; clip: ARollSegment }

/** Sentences first, then an even split, so no caption is left holding one stray word. */
function phrasesOf<T extends Placed>(words: T[], fps: number, parted: (word: T, last: T) => boolean = () => false): T[][] {
  const sentences: T[][] = [];
  for (const word of words) {
    const group = sentences.at(-1);
    const last = group?.at(-1);
    const startsNew = !group || !last || word.speaker !== last.speaker || parted(word, last) || endsSentence(last.text) || word.from - last.to > MAX_GAP_SECONDS * fps;
    if (startsNew) sentences.push([word]);
    else group.push(word);
  }
  return sentences.flatMap((sentence) => splitEvenly(sentence, MAX_WORDS_PER_CAPTION));
}
const endsSentence = (text: string) => /[.?!]["')\]]?$/.test(text);

/** Phrases as captions. Each stays until the next one begins, or a moment after its last word. */
function blocksOf(groups: Placed[][], end: number, idOf: (index: number) => string): CaptionBlock[] {
  return groups.map((group, index) => {
    const startFrame = group[0].from;
    const nextStart = groups[index + 1]?.[0].from ?? end;
    const endFrame = Math.max(startFrame + 1, Math.min(nextStart, group.at(-1)!.to + TAIL_FRAMES));
    return {
      id: idOf(index),
      ...(group[0].speaker !== undefined && { speaker: group[0].speaker }),
      startFrame,
      durationInFrames: endFrame - startFrame,
      words: group.map((word) => ({
        text: word.text,
        from: word.from - startFrame,
        to: Math.max(word.from - startFrame + 1, Math.min(word.to, endFrame) - startFrame),
        ...(word.strong && { strong: true }),
      })),
    };
  });
}

/** Every place where words of the recording are heard, in the order of the video. Clips need not be in the order in which things were said. */
export function heardWords(words: TranscriptWord[], plays: ReturnType<typeof playsAt>, fps: number, end: number, several: boolean): Heard[] {
  return words
    .flatMap((word, i): Heard[] => {
      if (word.isFiller) return [];
      const length = Math.max(2, secondsToFrames(word.end - word.start, fps));
      const source = secondsToFrames(word.start, fps);
      return plays(source).map((clip) => { const from = placeIn(clip, source); return { text: withoutOrphanComma(word, words[i + 1]), from, to: Math.min(end, from + length), said: word.start, clip, ...(several && word.speaker !== undefined && { speaker: speakerId(word.speaker) }) }; });
    })
    .sort((a, b) => a.from - b.from);
}

/** Captions for words as they are heard. Two pieces of talk that were never next to each other do not share one. */
export const captionsOf = (heard: Heard[], fps: number, end: number, idOf: (index: number) => string): CaptionBlock[] =>
  blocksOf(phrasesOf(heard, fps, (word, last) => word.clip !== last.clip && Math.abs(word.said - last.said) > FAR_APART_SECONDS), end, idOf);

/**
 * Groups kept words into phrases. Phrases are theme-neutral: each preset splits them
 * further at render time (`captionStyle.maxWords`), so switching looks never edits data.
 */
export function buildCaptions(transcript: TranscriptWord[], segments: ARollSegment[], fps: number): CaptionBlock[] {
  const end = totalDuration(segments);
  return captionsOf(heardWords(transcript, playsAt(segments), fps, end, speakersIn(transcript).length > 0), fps, end, (index) => `cap-${index + 1}`);
}

/**
 * Puts captions of words that came back between the captions that are there. Where the words belong into the middle of
 * one, or run on from its neighbour, that one is made anew together with them, out of its own words, so that
 * corrections stay and no word gets lost. `captions` are in order. Settle them once everything is in its place.
 */
export function weaveCaptions(captions: CaptionBlock[], back: CaptionBlock[], fps: number, end: number): CaptionBlock[] {
  if (back.length === 0) return captions;
  const spanOf = (c: CaptionBlock) => ({ from: c.startFrame + c.words[0].from, to: c.startFrame + c.words.at(-1)!.to });
  const [from, to] = [spanOf(back[0]).from, spanOf(back.at(-1)!).to];
  const near = MAX_GAP_SECONDS * fps;
  const runsOn = (first: CaptionBlock | undefined, second: CaptionBlock | undefined) => first !== undefined && second !== undefined && first.speaker === second.speaker && spanOf(second).from - spanOf(first).to < near && !endsSentence(first.words.at(-1)!.text);
  let low = captions.findIndex((c) => spanOf(c).to > from);
  if (low === -1) low = captions.length;
  let high = low;
  while (high < captions.length && spanOf(captions[high]).from < to) high += 1;
  // Only the very next one on each side: behind it, somebody else may be talking.
  if (runsOn(captions[low - 1], back[0])) low -= 1;
  if (runsOn(back.at(-1), captions[high])) high += 1;
  const words = [...captions.slice(low, high), ...back].flatMap((c) => c.words.map((w): Placed => ({ ...w, from: c.startFrame + w.from, to: c.startFrame + w.to, ...(c.speaker !== undefined && { speaker: c.speaker }) }))).sort((a, b) => a.from - b.from);
  return [...captions.slice(0, low), ...blocksOf(phrasesOf(words, fps), captions[high]?.startFrame ?? end, (index) => `${back[0].id}-${index}`), ...captions.slice(high)];
}

/** A word of a caption on its way to another place. */
export interface MovedWord { caption: CaptionBlock; word: CaptionWord; /** Its first frame in the video. */ at: number; length: number }

/**
 * Lays captions out so that none lies over another and none has the id of another, without losing a word. Where
 * something else is said between two words of a caption now, it goes on after that as a caption of its own.
 */
export function settleCaptions(words: MovedWord[], total: number, together: (word: MovedWord, last: MovedWord) => boolean = () => true): CaptionBlock[] {
  const runs: MovedWord[][] = [];
  for (const word of [...words].sort((a, b) => a.at - b.at)) {
    const last = runs.at(-1)?.at(-1);
    if (last && last.caption === word.caption && together(word, last)) runs.at(-1)!.push(word);
    else runs.push([word]);
  }
  // A caption may have been drawn out to be there before its first word. It is, as far as there is room.
  let after = 0;
  const starts = runs.map((run) => {
    const { caption, word, at } = run[0];
    const start = Math.max(after, at - (word === caption.words[0] ? word.from : 0));
    after = Math.max(start, run.at(-1)!.at) + 1;
    return start;
  });
  // At high speed many words fall on few frames, and at the very end there may be fewer frames left than captions.
  for (let i = starts.length - 1; i >= 0; i--) starts[i] = Math.min(starts[i], (starts[i + 1] ?? total) - 1);
  const taken = new Set(words.map((w) => w.caption.id));
  const used = new Set<string>();
  const idFor = (id: string) => {
    let own = id;
    for (let n = 1; used.has(own) || (own !== id && taken.has(own)); n++) own = `${id}~${n}`;
    used.add(own);
    return own;
  };
  return runs.flatMap((run, i): CaptionBlock[] => {
    const startFrame = starts[i];
    if (startFrame < 0) return [];
    const last = run.at(-1)!;
    const linger = last.caption.durationInFrames - last.caption.words.at(-1)!.to;
    const durationInFrames = Math.max(1, Math.min(starts[i + 1] ?? total, last.at + last.length + linger) - startFrame);
    return [{
      ...last.caption,
      id: idFor(last.caption.id),
      startFrame,
      durationInFrames,
      words: run.map(({ word, at, length }) => { const from = clamp(at - startFrame, 0, durationInFrames - 1); return { ...word, from, to: clamp(from + length, from + 1, durationInFrames) }; }),
    }];
  });
}
/** The words of captions, where they are now. */
export const wordsOf = (captions: CaptionBlock[]): MovedWord[] => captions.flatMap((caption) => caption.words.map((word) => ({ caption, word, at: caption.startFrame + word.from, length: word.to - word.from })));

/** Re-times edited caption text. Unchanged word counts keep their exact timing. */
export function retimeCaptionText(caption: CaptionBlock, text: string): CaptionBlock {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return caption;
  if (tokens.length === caption.words.length) {
    return { ...caption, words: caption.words.map((word, i) => ({ ...word, text: tokens[i] })) };
  }
  const weights = tokens.map((token) => token.length + 1);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let passed = 0;
  const words: CaptionWord[] = tokens.map((token, i) => {
    const from = Math.floor((passed / total) * caption.durationInFrames);
    passed += weights[i];
    const to = Math.max(from + 1, Math.floor((passed / total) * caption.durationInFrames));
    return { text: token, from, to };
  });
  return { ...caption, words };
}
