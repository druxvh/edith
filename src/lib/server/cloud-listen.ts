import "server-only";
import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { createElevenLabs, type ElevenLabsTranscriptionModelOptions } from "@ai-sdk/elevenlabs";
import { createXai, type XaiTranscriptionModelOptions } from "@ai-sdk/xai";
import { NoTranscriptGeneratedError, transcribe } from "ai";
import { z } from "zod";
import type { TranscriptWord } from "../../types/timeline";
import { isFillerWord } from "../fillers";
import { spokenNumbers } from "../numbers";
import type { CloudEngine } from "../speech";
import { explained, keyForId, logFailure, ProviderError } from "./connect";
import { DATA_DIR, ensureDir } from "./media";
import { runMediaTool } from "./media-tool";
import { patientFetch } from "./patient";

/** Has a recording listened to over the internet, with the words, their times and who said them. */

export const WAIT_MS = 15 * 60_000;

/** Speech in a tenth of the space, so that an hour is sent within moments. */
export async function compressed(wav: string, signal?: AbortSignal): Promise<Buffer> {
  const folder = path.join(DATA_DIR, "tmp");
  await ensureDir(folder);
  const small = path.join(/* turbopackIgnore: true */ folder, `${randomUUID()}.m4a`);
  try {
    await runMediaTool("ffmpeg", ["-y", "-v", "error", "-i", wav, "-c:a", "aac", "-b:a", "48k", "-f", "mp4", small], signal);
    return await readFile(small);
  } finally {
    await rm(small, { force: true });
  }
}

const ElevenWords = z.object({ elevenlabs: z.object({ words: z.array(z.object({ text: z.string(), type: z.string(), start: z.number().nullish(), end: z.number().nullish(), speaker_id: z.string().nullish(), logprob: z.number().nullish() })) }) });
const XaiWords = z.object({ xai: z.object({ words: z.array(z.object({ text: z.string(), start: z.number(), end: z.number(), speaker: z.number().nullish() })) }) });

interface Heard { text: string; start: number; end: number; who?: string | number | null; sure?: number }

/** Voices counted from 0 in the order they are first heard, whatever a service calls them. */
export function toWords(heard: Heard[]): TranscriptWord[] {
  const voices = new Map<string | number, number>();
  const words = heard.filter((w) => w.text.trim() !== "" && Number.isFinite(w.start)).map(({ text, start, end, who, sure }): TranscriptWord => {
    if (who !== null && who !== undefined && !voices.has(who)) voices.set(who, voices.size);
    return { word: text.trim(), start: Math.max(0, start), end: Math.max(end, start), confidence: Math.min(1, Math.max(0, sure ?? 1)), isFiller: isFillerWord(text), ...(who !== null && who !== undefined && { speaker: voices.get(who) }) };
  });
  words.sort((a, b) => a.start - b.start);
  return spokenNumbers(words);
}

export async function listenOnline(engine: Exclude<CloudEngine, "deepgram">, wav: string, given: string | undefined, signal?: AbortSignal): Promise<TranscriptWord[]> {
  const key = keyForId(engine, given);
  const name = engine === "elevenlabs" ? "ElevenLabs" : "xAI";
  const abortSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(WAIT_MS)]) : AbortSignal.timeout(WAIT_MS);
  try {
    const audio = await compressed(wav, signal);
    if (engine === "elevenlabs") {
      const result = await transcribe({
        model: createElevenLabs({ apiKey: key, fetch: patientFetch }).transcription("scribe_v3"),
        audio,
        abortSignal,
        providerOptions: { elevenlabs: { diarize: true, timestampsGranularity: "word", tagAudioEvents: false, numbersFormat: "digits", fileFormat: "other" } satisfies ElevenLabsTranscriptionModelOptions },
      });
      const own = ElevenWords.safeParse(result.providerMetadata);
      if (own.success) return toWords(own.data.elevenlabs.words.filter((w) => w.type === "word").map((w) => ({ text: w.text, start: w.start ?? NaN, end: w.end ?? w.start ?? NaN, who: w.speaker_id, sure: w.logprob == null ? undefined : Math.exp(w.logprob) })));
      return toWords(result.segments.map((s) => ({ text: s.text, start: s.startSecond, end: s.endSecond })));
    }
    const result = await transcribe({
      model: createXai({ apiKey: key, fetch: patientFetch }).transcription("grok-voice-transcribe-2.0"),
      audio,
      abortSignal,
      providerOptions: { xai: { diarize: true, fillerWords: true } satisfies XaiTranscriptionModelOptions },
    });
    const own = XaiWords.safeParse(result.providerMetadata);
    if (own.success) return toWords(own.data.xai.words.map((w) => ({ text: w.text, start: w.start, end: w.end, who: w.speaker })));
    return toWords((result.words ?? result.segments).map((s) => ({ text: s.text, start: s.startSecond, end: s.endSecond })));
  } catch (error) {
    if (signal?.aborted) throw error;
    // Silence is an answer too.
    if (NoTranscriptGeneratedError.isInstance(error)) return [];
    if (!(error instanceof ProviderError)) logFailure("Listening failed", name, engine, error);
    throw explained(error, name);
  }
}
