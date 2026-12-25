import "server-only";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { z } from "zod";
import type { TranscriptWord } from "../../types/timeline";
import { isFillerWord } from "../fillers";

const ENDPOINT = "https://api.deepgram.com/v1/listen";
/**
 * `numerals` writes "68" instead of "sixty eight", which the stat and chart beats rely on.
 * `diarize` tells voices apart, so captions break when someone else starts talking.
 */
const QUERY = "model=nova-3&filler_words=true&punctuate=true&numerals=true&diarize=true";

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

export async function transcribeFile(file: string, contentType: string, apiKey: string): Promise<TranscriptWord[]> {
  const response = await fetch(`${ENDPOINT}?${QUERY}`, {
    method: "POST",
    headers: { Authorization: `Token ${apiKey}`, "Content-Type": contentType },
    body: Readable.toWeb(createReadStream(file)) as unknown as ReadableStream,
    // Required by fetch when the body is a stream; missing from the DOM types.
    duplex: "half",
    signal: AbortSignal.timeout(180_000),
  } as RequestInit);

  if (!response.ok) {
    console.error("Deepgram error", response.status, await response.text().catch(() => ""));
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
