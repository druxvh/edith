import type { ARollSegment, CaptionBlock, CaptionWord, Speaker, TranscriptWord } from "../../types/timeline";
import { segmentAt, sourceToTimelineAll, totalDuration } from "./segments";
import { secondsToFrames } from "./time";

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

/**
 * Groups kept words into phrases. Phrases are theme-neutral: each preset splits them
 * further at render time (`captionStyle.maxWords`), so switching looks never edits data.
 */
export function buildCaptions(
  transcript: TranscriptWord[],
  segments: ARollSegment[],
  fps: number,
  /** Whether more than one person talks, for when only a part of the words is given. */
  several = speakersIn(transcript).length > 0,
): CaptionBlock[] {
  const end = totalDuration(segments);
  const placed = transcript
    .flatMap((word, i) => {
      if (word.isFiller) return [];
      const length = Math.max(2, secondsToFrames(word.end - word.start, fps));
      return sourceToTimelineAll(segments, secondsToFrames(word.start, fps)).map((from) => ({ text: withoutOrphanComma(word, transcript[i + 1]), from, to: Math.min(end, from + length), said: word.start, clip: segmentAt(segments, from), ...(several && word.speaker !== undefined && { speaker: speakerId(word.speaker) }) }));
    })
    // Clips need not be in the order in which things were said.
    .sort((a, b) => a.from - b.from);
  // Two pieces of talk that were never next to each other do not share a caption.
  return blocksOf(phrasesOf(placed, fps, (word, last) => word.clip !== last.clip && Math.abs(word.said - last.said) > FAR_APART_SECONDS), end, (index) => `cap-${index + 1}`);
}

/**
 * Puts words that came back between the captions that are there. Where they belong into the middle of one, or run on
 * from it, it is made anew together with them, out of its own words, so that corrections stay and no word gets lost.
 */
export function weaveCaptions(captions: CaptionBlock[], back: CaptionBlock[], fps: number, end: number): CaptionBlock[] {
  if (back.length === 0) return captions;
  const spanOf = (c: CaptionBlock) => ({ from: c.startFrame + c.words[0].from, to: c.startFrame + c.words.at(-1)!.to });
  const [from, to] = [Math.min(...back.map((c) => spanOf(c).from)), Math.max(...back.map((c) => spanOf(c).to))];
  const [first, last] = [back[0], back.at(-1)!];
  const near = MAX_GAP_SECONDS * fps;
  const touched = new Set(captions.filter((c) => {
    const span = spanOf(c);
    if (span.from < to && span.to > from) return true;
    if (span.to <= from) return from - span.to < near && c.speaker === first.speaker && !endsSentence(c.words.at(-1)!.text);
    return span.from - to < near && c.speaker === last.speaker && !endsSentence(last.words.at(-1)!.text);
  }));
  const words = [...touched, ...back].flatMap((c) => c.words.map((w): Placed => ({ ...w, from: c.startFrame + w.from, to: c.startFrame + w.to, ...(c.speaker !== undefined && { speaker: c.speaker }) }))).sort((a, b) => a.from - b.from);
  const others = captions.filter((c) => !touched.has(c));
  const follows = Math.min(end, ...others.map((c) => c.startFrame).filter((start) => start >= words.at(-1)!.from));
  // The same stretch can be cut and put back more than once.
  const used = new Set(others.map((c) => c.id));
  const idOf = (index: number) => { let id = `${first.id}-${index}`; while (used.has(id)) id += "+"; used.add(id); return id; };
  return [...others, ...blocksOf(phrasesOf(words, fps), follows, idOf)].sort((a, b) => a.startFrame - b.startFrame);
}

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
