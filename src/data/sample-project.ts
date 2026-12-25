import { buildProject } from "../lib/edl/applyPlan";
import { tightenTranscript } from "../lib/edl/segments";
import { FPS } from "../lib/edl/time";
import type { PresetId, TimelineProject } from "../types/timeline";
import { SAMPLE_CLIP, SAMPLE_TRANSCRIPT } from "./sample";
import { SAMPLE_PLAN } from "./sample-plan";

/** The finished sample edit, built by the same code path as every other project. */
export function sampleProject(activePresetId: PresetId): TimelineProject {
  const sourceDurationInFrames = Math.floor(SAMPLE_CLIP.durationInSeconds * FPS);
  const { segments } = tightenTranscript(SAMPLE_TRANSCRIPT, { fps: FPS, durationInFrames: sourceDurationInFrames });
  return buildProject({
    id: "sample",
    plan: SAMPLE_PLAN,
    transcript: SAMPLE_TRANSCRIPT,
    segments,
    fps: FPS,
    sourceDurationInFrames,
    activePresetId,
    aRollSrc: SAMPLE_CLIP.src,
  }).project;
}
