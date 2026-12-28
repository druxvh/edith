import { toast } from "sonner";
import { requestVoices } from "@/lib/client/api";
import { captionsBySpeaker } from "@/lib/edl/caption-edit";
import { voiceNumber } from "@/lib/edl/captions";
import { LEAST_EXAMPLE_SECONDS, type VoiceExample } from "@/lib/voices";
import { editProject, updateOrigin, useProjectStore } from "@/store/project-store";
import type { TranscriptWord } from "@/types/timeline";

/** Someone answers in the middle of a sentence, but hardly ever without a breath or a full stop before it. */
const BREATH_SECONDS = 0.5;
/** Below this a line could be either of two people, so it follows its neighbours when they agree. */
const UNSURE = 0.3;

interface Line {
  first: number;
  last: number;
}
function linesOf(words: TranscriptWord[]): Line[] {
  const lines: Line[] = [];
  let first = 0;
  words.forEach((word, i) => {
    const next = words[i + 1];
    if (next && !/[.?!]$/.test(word.word) && next.start - word.end <= BREATH_SECONDS) return;
    lines.push({ first, last: i });
    first = i + 1;
  });
  return lines;
}

/** Remembers who someone said is talking, in place of what was said about the same moment before. */
export function giveExample(words: TranscriptWord[], first: number, last: number, speaker: string | undefined): void {
  const [from, to] = [words[first].start, words[last].end];
  const others = (useProjectStore.getState().origin?.voices ?? []).filter((v) => v.to <= from || v.from >= to);
  updateOrigin({ voices: speaker ? [...others, { speaker, from, to }] : others });
}

/** The people there is enough of to know their voice by. */
export function knownVoices(examples: VoiceExample[]): Set<string> {
  const seconds = new Map<string, number>();
  for (const { speaker, from, to } of examples) seconds.set(speaker, (seconds.get(speaker) ?? 0) + to - from);
  return new Set([...seconds].filter(([, s]) => s >= LEAST_EXAMPLE_SECONDS).map(([speaker]) => speaker));
}

/** Finds who says every other line, by the voices in the examples. What was said by hand stays. */
export async function findVoices(signal: AbortSignal): Promise<void> {
  const { project, origin } = useProjectStore.getState();
  if (!project?.aRollSrc || !origin?.voices) return;
  const { words, voices } = origin;
  const known = knownVoices(voices);
  const examples = voices.filter((v) => known.has(v.speaker) && project.speakers?.some((s) => s.id === v.speaker));
  const lines = linesOf(words);
  const { matches, subject } = await requestVoices({ src: project.aRollSrc, durationInSeconds: project.sourceDurationInFrames / project.fps, examples, stretches: lines.map(({ first, last }) => ({ from: words[first].start, to: words[last].end })) }, signal);
  const settled = matches.map((match, i) => {
    const [before, after] = [matches[i - 1], matches[i + 1]];
    return match.sure < UNSURE && before && after && before.speaker === after.speaker ? before.speaker : match.speaker;
  });
  const who = words.map((): string | undefined => undefined);
  lines.forEach(({ first, last }, i) => who.fill(settled[i], first, last + 1));
  for (const { speaker, from, to } of voices) words.forEach((word, i) => { if (word.start >= from - 0.01 && word.end <= to + 0.01) who[i] = speaker; });

  updateOrigin({ words: words.map((word, i) => ({ ...word, speaker: voiceNumber(who[i]) })) });
  editProject((p) => ({ ...captionsBySpeaker(p, words, who), ...(subject.length > 0 && { subject }) }), { label: "Found who says what" });
  const unsure = matches.filter((m) => m.sure < UNSURE).length;
  toast.success(`Found who says what in ${lines.length} lines`, { description: unsure > 0 ? `${unsure} of them were short or unclear. Read through, and correct a line by selecting it.` : "Read through once, and correct a line by selecting it." });
}
