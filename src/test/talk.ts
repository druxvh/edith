import { z } from "zod";
import { TranscriptWordSchema, type TranscriptWord } from "../types/timeline";
import raw from "./talk.json";

/**
 * A scripted two-minute talk, for tests only. It was written to contain what the editing code
 * has to deal with: fillers in awkward places, long pauses, figures and lists.
 */
export const TALK_SECONDS = 116.6;
export const TALK: TranscriptWord[] = z.array(TranscriptWordSchema).parse(raw);
