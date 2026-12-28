import { z } from "zod";
import { upgradeProject } from "../lib/edl/upgrade";
import { TimelineProjectSchema, TranscriptWordSchema, type PresetId, type TimelineProject, type TranscriptWord } from "../types/timeline";
import { SAMPLE_CLIP, SAMPLE_CREDIT, SAMPLE_TRANSCRIPT } from "./sample";
import { SAMPLE_STILL_FRAME, sampleProject } from "./sample-project";

/**
 * Finished videos to look at and to take apart, made in Edith from real recordings. Each one
 * opens in the editor like any other, as a copy.
 */
export interface Demo {
  id: string;
  name: string;
  about: string;
  seconds: number;
  thumb: string;
  /** A frame that shows what the edit looks like while nobody has pressed play. */
  still: number;
  credit: { short: string; url: string };
  load: (look: PresetId) => Promise<{ project: TimelineProject; words: TranscriptWord[] }>;
}

const FileSchema = z.object({ project: z.preprocess(upgradeProject, TimelineProjectSchema), words: z.array(TranscriptWordSchema), still: z.number() });
export const readDemo = (raw: unknown) => FileSchema.parse(raw);

export const FIRST_CUT: Demo = {
  id: "first-cut",
  name: "One pass",
  about: "Two minutes of a podcast, cut, captioned and dressed.",
  seconds: Math.round(SAMPLE_CLIP.durationInSeconds),
  thumb: "/sample/podcast-wide.jpg",
  still: SAMPLE_STILL_FRAME,
  credit: { short: SAMPLE_CREDIT.short, url: SAMPLE_CREDIT.url },
  load: async (look) => ({ project: sampleProject(look), words: SAMPLE_TRANSCRIPT }),
};
export const DEMOS: Demo[] = [FIRST_CUT];
