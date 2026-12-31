import type { Layer, OverlayBlock, TimelineProject } from "../../types/timeline";
import { depthOf, layerById, videoLayer } from "./layers";
import { isStill, segmentEnd } from "./segments";
import { stageCues } from "./stage";
import { coversFrame } from "./visibility";

/** A layer that changes nothing about what is on it. */
const plain = (layer: Layer | undefined) => layer !== undefined && (layer.opacity ?? 1) >= 1 && (layer.blend ?? "normal") === "normal" && !layer.effects?.some((e) => !e.off);

/**
 * Full-screen graphics that have a clip of their own to stand on, such as a title, a chapter or an outro,
 * by the clip they stand on. They belong to it: when a transition takes the card away, they go with it.
 *
 * Only where that looks the same as before in every other frame. A graphic whose layer is see-through stays
 * where it is, and whatever is between it and the video steps aside for it, see `asideFor`.
 */
export function ridersOf(project: Pick<TimelineProject, "aRollSegments" | "layers" | "overlays"> & Partial<Pick<TimelineProject, "flow">>, shown: OverlayBlock[]): Map<string, OverlayBlock[]> {
  const riders = new Map<string, OverlayBlock[]>();
  const video = videoLayer(project);
  if (video.hidden || !plain(video)) return riders;
  const cards = project.aRollSegments.filter(isStill);
  if (cards.length === 0) return riders;
  const ground = depthOf(project, video.id);
  const cues = stageCues(project);
  for (const o of shown) {
    if (o.type === "adjustment" || o.lasts || !coversFrame(o) || !plain(layerById(project, o.layer))) continue;
    const end = o.startFrame + o.durationInFrames;
    const card = cards.find((s) => o.startFrame >= s.startFrame && end <= segmentEnd(s));
    if (!card) continue;
    const depth = depthOf(project, o.layer);
    // Behind the video there is nothing to ride on.
    if (depth >= ground) continue;
    // An effect in between works on the video only, and would now change the graphic too.
    if (shown.some((other) => other.type === "adjustment" && other.startFrame < end && other.startFrame + other.durationInFrames > o.startFrame && depthOf(project, other.layer) > depth && depthOf(project, other.layer) < ground)) continue;
    // A layout that moves or darkens the picture would do the same to the graphic.
    if (cues.some((cue, i) => cue.stage !== "full" && cue.startFrame < end && (cues[i + 1]?.startFrame ?? Infinity) > o.startFrame)) continue;
    riders.set(card.id, [...(riders.get(card.id) ?? []), o]);
  }
  return riders;
}

/** When a layer is covered by a graphic that now rides below it, as [first frame, frame after the last]. */
export function asideFor(project: Pick<TimelineProject, "layers">, riders: Map<string, OverlayBlock[]>, layer: string): [number, number][] {
  const depth = depthOf(project, layer);
  return [...riders.values()].flat().filter((o) => depthOf(project, o.layer) < depth).map((o) => [o.startFrame, o.startFrame + o.durationInFrames]);
}

export const sameRiders = (a: Map<string, OverlayBlock[]>, b: Map<string, OverlayBlock[]>) =>
  a.size === b.size && [...a].every(([id, blocks]) => { const other = b.get(id); return other?.length === blocks.length && blocks.every((block, i) => block === other[i]); });
