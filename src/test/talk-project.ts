import { buildProject } from "../lib/edl/applyPlan";
import { tightenTranscript } from "../lib/edl/segments";
import { FPS } from "../lib/edl/time";
import type { PresetId, TimelineProject } from "../types/timeline";
import { TALK, TALK_SECONDS } from "./talk";
import { TALK_PLAN } from "./talk-plan";

export function talkProject(activePresetId: PresetId): TimelineProject {
  const sourceDurationInFrames = Math.floor(TALK_SECONDS * FPS);
  const { segments } = tightenTranscript(TALK, { fps: FPS, durationInFrames: sourceDurationInFrames });
  return buildProject({ id: "talk", plan: TALK_PLAN, transcript: TALK, segments, fps: FPS, sourceDurationInFrames, activePresetId, aRollSrc: "/talk.mp4" }).project;
}
