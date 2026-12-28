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

/**
 * Groups kept words into phrases. Phrases are theme-neutral: each preset splits them
 * further at render time (`captionStyle.maxWords`), so switching looks never edits data.
 */
export function buildCaptions(
  transcript: TranscriptWord[],
  segments: ARollSegment[],
  fps: number,
): CaptionBlock[] {
  const end = totalDuration(segments);
  const several = speakersIn(transcript).length > 0;
  const placed = transcript
    .flatMap((word, i) => {
      if (word.isFiller) return [];
      const length = Math.max(2, secondsToFrames(word.end - word.start, fps));
      return sourceToTimelineAll(segments, secondsToFrames(word.start, fps)).map((from) => ({ text: withoutOrphanComma(word, transcript[i + 1]), from, to: Math.min(end, from + length), said: word.start, clip: segmentAt(segments, from), speaker: several ? word.speaker : undefined }));
    })
    // Clips need not be in the order in which things were said.
    .sort((a, b) => a.from - b.from);

  // Sentences first, then an even split, so no caption is left holding one stray word.
  const sentences: (typeof placed)[] = [];
  for (const word of placed) {
    const group = sentences.at(-1);
    const last = group?.at(-1);
    const startsNew =
      !group ||
      !last ||
      word.speaker !== last.speaker ||
      // Two pieces of talk that were never next to each other do not share a caption.
      (word.clip !== last.clip && Math.abs(word.said - last.said) > FAR_APART_SECONDS) ||
      /[.?!]["')\]]?$/.test(last.text) ||
      word.from - last.to > MAX_GAP_SECONDS * fps;
    if (startsNew) sentences.push([word]);
    else group.push(word);
  }
  const groups = sentences.flatMap((sentence) => splitEvenly(sentence, MAX_WORDS_PER_CAPTION));

  return groups.map((group, index) => {
    const startFrame = group[0].from;
    const nextStart = groups[index + 1]?.[0].from ?? end;
    const endFrame = Math.max(startFrame + 1, Math.min(nextStart, group.at(-1)!.to + TAIL_FRAMES));
    return {
      id: `cap-${index + 1}`,
      ...(group[0].speaker !== undefined && { speaker: speakerId(group[0].speaker) }),
      startFrame,
      durationInFrames: endFrame - startFrame,
      words: group.map((word) => ({
        text: word.text,
        from: word.from - startFrame,
        to: Math.max(word.from - startFrame + 1, Math.min(word.to, endFrame) - startFrame),
      })),
    };
  });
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
