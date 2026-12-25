import { z } from "zod";
import { TranscriptWordSchema, type TranscriptWord } from "../types/timeline";
import raw from "./sample-transcript.json";

/** The bundled demo clip. Its transcript is timed to the actual audio in the file. */
export const SAMPLE_CLIP = {
  src: "/sample/maya-raw.mp4",
  title: "Fixing week-one churn",
  durationInSeconds: 116.6,
} as const;

export const SAMPLE_TRANSCRIPT: TranscriptWord[] = z.array(TranscriptWordSchema).parse(raw);

/** Stand-in transcript for uploads when no Deepgram key is set, cut to the clip's length. */
export function mockTranscriptFor(durationInSeconds: number): TranscriptWord[] {
  return SAMPLE_TRANSCRIPT.filter((word) => word.end <= durationInSeconds);
}
