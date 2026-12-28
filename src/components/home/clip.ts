import { SAMPLE_CLIP } from "@/data/sample";
import { readVideoInfo } from "@/lib/client/api";

export interface Clip {
  kind: "sample" | "upload";
  title: string;
  previewUrl: string;
  durationInSeconds: number;
  width: number;
  height: number;
  file?: File;
}

export const sampleClip: Clip = {
  kind: "sample",
  title: SAMPLE_CLIP.title,
  previewUrl: SAMPLE_CLIP.src,
  durationInSeconds: SAMPLE_CLIP.durationInSeconds,
  width: 1920,
  height: 1080,
};

/** Long enough for the longest podcasts. A long one is best cut down, which the next screen offers. */
export const MAX_SECONDS = 5 * 3600;
const MIN_SECONDS = 3;

/** Checks a chosen file in the browser, so a bad one is caught before any upload. */
export async function readClip(file: File): Promise<Clip> {
  if (!/\.(mp4|mov|webm)$/i.test(file.name) && !file.type.startsWith("video/")) throw new Error("That is not a video. Use an MP4, MOV or WebM file.");
  const previewUrl = URL.createObjectURL(file);
  try {
    const info = await readVideoInfo(previewUrl);
    if (info.durationInSeconds > MAX_SECONDS) throw new Error("Recordings can be up to five hours long. Trim this one and try again.");
    if (info.durationInSeconds < MIN_SECONDS) throw new Error("That clip is too short to edit. Use at least 3 seconds.");
    return { kind: "upload", title: file.name.replace(/\.[^.]+$/, ""), previewUrl, file, ...info };
  } catch (error) {
    URL.revokeObjectURL(previewUrl);
    throw error;
  }
}
