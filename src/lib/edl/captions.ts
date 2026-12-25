import type { ARollSegment, CaptionBlock, CaptionWord, TranscriptWord } from "../../types/timeline";
import { sourceToTimelineExact, totalDuration } from "./segments";
import { secondsToFrames } from "./time";

const MAX_WORDS_PER_CAPTION = 8;
const MAX_GAP_SECONDS = 0.6;
/** How long a caption lingers after its last word when nothing follows it. */
const TAIL_FRAMES = 8;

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
  const placed = transcript.flatMap((word) => {
    if (word.isFiller) return [];
    const from = sourceToTimelineExact(segments, secondsToFrames(word.start, fps));
    if (from === null) return [];
    const length = Math.max(2, secondsToFrames(word.end - word.start, fps));
    return [{ text: word.word, from, to: Math.min(end, from + length) }];
  });

  const groups: (typeof placed)[] = [];
  for (const word of placed) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    const startsNew =
      !group ||
      !last ||
      group.length >= MAX_WORDS_PER_CAPTION ||
      /[.?!]["')\]]?$/.test(last.text) ||
      word.from - last.to > MAX_GAP_SECONDS * fps;
    if (startsNew) groups.push([word]);
    else group.push(word);
  }

  return groups.map((group, index) => {
    const startFrame = group[0].from;
    const nextStart = groups[index + 1]?.[0].from ?? end;
    const endFrame = Math.max(startFrame + 1, Math.min(nextStart, group.at(-1)!.to + TAIL_FRAMES));
    return {
      id: `cap-${index + 1}`,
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
