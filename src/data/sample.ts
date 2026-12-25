import { z } from "zod";
import { SubjectSchema, TranscriptWordSchema, type Subject, type TranscriptWord } from "../types/timeline";
import raw from "./sample-transcript.json";

/** The bundled demo clip: two minutes of a real podcast, shortened from a 24-minute episode. */
export const SAMPLE_CLIP = {
  src: "/sample/podcast.mp4",
  title: "How the web went cross-origin",
  durationInSeconds: 134.2,
} as const;

/** The licence asks for the author, a link, and a note of what was changed. */
export const SAMPLE_CREDIT = {
  short: "Clip from “Cross-origin fetches” by Chrome for Developers, CC BY 3.0, shortened.",
  author: "Chrome for Developers",
  licence: "CC BY 3.0",
  licenceUrl: "https://creativecommons.org/licenses/by/3.0/",
  url: "https://commons.wikimedia.org/wiki/File:Cross-origin_fetches_-_HTTP_203_(vfAHa5GBLio).webm",
} as const;

const data = z.object({ words: z.array(TranscriptWordSchema), loudness: z.string(), subject: z.array(SubjectSchema) }).parse(raw);

/** Heard by the same model people can download, then checked by hand. */
export const SAMPLE_TRANSCRIPT: TranscriptWord[] = data.words;
export const SAMPLE_LOUDNESS: string = data.loudness;
export const SAMPLE_SUBJECT: Subject[] = data.subject;
