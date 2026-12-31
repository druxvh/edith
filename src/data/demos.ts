import { z } from "zod";
import { upgradeProject } from "../lib/edl/upgrade";
import { TimelineProjectSchema, TranscriptWordSchema, type PresetId, type TimelineProject, type TranscriptWord } from "../types/timeline";
import { SAMPLE_CREDIT, SAMPLE_TRANSCRIPT } from "./sample";
import { SAMPLE_STILL_FRAME, sampleProject } from "./sample-project";

/**
 * Finished videos to look at and to take apart, made in Edith from real recordings. Each one
 * opens in the editor like any other, as a copy.
 */
export interface Demo {
  id: string;
  name: string;
  about: string;
  /** Length of the finished video. */
  seconds: number;
  /** The still as a picture, exactly as the edit draws it. */
  thumb: string;
  /** A frame that shows what the edit looks like while nobody has pressed play. */
  still: number;
  credit: { short: string; url: string };
  /** Its recording, when that is not part of the repository. Without the file the demo is not offered. */
  footage?: string;
  /** Seconds of the whole recording that are not in the edit. */
  removed: number;
  load: (look: PresetId) => Promise<{ project: TimelineProject; words: TranscriptWord[] }>;
}

const FileSchema = z.object({ project: z.preprocess(upgradeProject, TimelineProjectSchema), words: z.array(TranscriptWordSchema) });
export const readDemo = (raw: unknown) => FileSchema.parse(raw);

export const HOW_INDIA_PAYS: Demo = {
  id: "how-india-pays",
  name: "How India really pays",
  about: "Ten minutes at a dinner table, cut to five, with soft cuts and India at night from above. Intro, chapters, logo and music come from one brand template.",
  seconds: 317,
  thumb: "/demo/how-india-pays.jpg",
  still: 1560,
  credit: { short: "Footage: WTF, Nikhil Kamath.", url: "https://youtu.be/hBvInWQWpZ0" },
  footage: "/demo/how-india-pays.mp4",
  removed: 298,
  load: async () => {
    const response = await fetch("/demo/how-india-pays.json");
    if (!response.ok) throw new Error("That demo is not here.");
    return readDemo(await response.json());
  },
};

export const FIRST_CUT: Demo = {
  id: "first-cut",
  name: "One pass",
  about: "Two minutes of a podcast, cut, captioned and dressed.",
  seconds: 121,
  thumb: "/sample/one-pass.jpg",
  still: SAMPLE_STILL_FRAME,
  credit: { short: SAMPLE_CREDIT.short, url: SAMPLE_CREDIT.url },
  removed: 0,
  load: async (look) => ({ project: sampleProject(look), words: SAMPLE_TRANSCRIPT }),
};
/** The first one is there when Home opens. */
export const DEMOS: Demo[] = [HOW_INDIA_PAYS, FIRST_CUT];
