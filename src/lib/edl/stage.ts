import type { OverlayBlock, Stage, TimelineProject } from "../../types/timeline";
import { segmentAt } from "./segments";
import { depthOf, isLayerOn, layerById } from "./layers";

/**
 * Where the speaker's picture sits. A graphic can ask for a layout while it is on screen;
 * otherwise the clip decides, and otherwise the picture fills the frame.
 */
export const STAGE_NAMES: Record<Stage, string> = {
  full: "Full frame", dim: "Dimmed", blur: "Blurred", push: "Pushed in", left: "Speaker left", right: "Speaker right", frame: "Framed", corner: "Corner window", circle: "Bubble",
};
/** Layouts that leave part of the frame free, so what is behind the picture shows. */
export const FRAMED_STAGES = new Set<Stage>(["left", "right", "frame", "corner", "circle"]);

type StageSource = Pick<TimelineProject, "overlays" | "aRollSegments" | "layers">;

const asking = (project: StageSource, frame: number): OverlayBlock | undefined =>
  project.overlays
    .filter((o) => o.stage && frame >= o.startFrame && frame < o.startFrame + o.durationInFrames && isLayerOn(project, layerById(project, o.layer)!))
    .sort((a, b) => depthOf(project, a.layer) - depthOf(project, b.layer))[0];

export const stageAt = (project: StageSource, frame: number): Stage => asking(project, frame)?.stage ?? segmentAt(project.aRollSegments, frame)?.stage ?? "full";

export interface StageCue {
  startFrame: number;
  stage: Stage;
}

/** Every change of layout along the video, in order. */
export function stageCues(project: StageSource): StageCue[] {
  const edges = new Set([0]);
  for (const o of project.overlays) {
    if (!o.stage) continue;
    edges.add(o.startFrame);
    edges.add(o.startFrame + o.durationInFrames);
  }
  for (const s of project.aRollSegments) edges.add(s.startFrame);
  const cues: StageCue[] = [];
  for (const startFrame of [...edges].sort((a, b) => a - b)) {
    const stage = stageAt(project, startFrame);
    if (cues.at(-1)?.stage !== stage) cues.push({ startFrame, stage });
  }
  return cues;
}
