import "server-only";
import { z } from "zod";
import type { TranscriptWord } from "../../types/timeline";
import { isFillerWord } from "../fillers";
import { compressed, WAIT_MS } from "./cloud-listen";
import { patientFetch } from "./patient";

const ENDPOINT = "https://api.deepgram.com/v1/listen";
/**
 * `numerals` writes "68" instead of "sixty eight", which the stat and chart beats rely on.
 * `diarize_model` tells voices apart, so captions break when someone else starts talking.
 */
const QUERY = "model=nova-3&filler_words=true&punctuate=true&numerals=true&diarize_model=latest";

const ResponseSchema = z.object({
  results: z.object({
    channels: z.array(
      z.object({
        alternatives: z.array(
          z.object({
            words: z
              .array(
                z.object({
                  word: z.string(),
                  punctuated_word: z.string().optional(),
                  start: z.number(),
                  end: z.number(),
                  confidence: z.number(),
                  speaker: z.number().int().nonnegative().optional(),
                }),
              )
              .default([]),
          }),
        ),
      }),
    ),
  }),
});

export class DeepgramError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Takes the sound of a recording, and sends it in a tenth of the space. */
export async function transcribeFile(wav: string, apiKey: string, signal?: AbortSignal): Promise<TranscriptWord[]> {
  const response = await patientFetch(`${ENDPOINT}?${QUERY}`, {
    method: "POST",
    headers: { Authorization: `Token ${apiKey}`, "Content-Type": "audio/mp4" },
    body: new Uint8Array(await compressed(wav, signal)),
    signal: AbortSignal.any([AbortSignal.timeout(WAIT_MS), ...(signal ? [signal] : [])]),
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error;
    throw new DeepgramError("Could not reach Deepgram. Check your connection and try again.", 502);
  });

  if (!response.ok) {
    console.error("Deepgram answered", response.status);
    throw new DeepgramError(
      response.status === 401 || response.status === 403
        ? "Deepgram rejected the key. Check it in Settings."
        : "Deepgram could not transcribe this clip. Try again in a moment.",
      502,
    );
  }
  const parsed = ResponseSchema.safeParse(await response.json());
  if (!parsed.success) throw new DeepgramError("Deepgram returned an unexpected response.", 502);

  const words = parsed.data.results.channels[0]?.alternatives[0]?.words ?? [];
  return words.map((word) => ({
    word: word.punctuated_word ?? word.word,
    start: word.start,
    end: Math.max(word.end, word.start),
    confidence: Math.min(1, Math.max(0, word.confidence)),
    isFiller: isFillerWord(word.word),
    ...(word.speaker !== undefined && { speaker: word.speaker }),
  }));
}
