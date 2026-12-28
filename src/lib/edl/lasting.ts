import type { ARollSegment, Lasts, TimelineProject } from "../../types/timeline";
import { overlaps } from "./blocks";
import { addLayer, depthOf, layerById } from "./layers";
import { talkSpan, totalDuration } from "./segments";

/**
 * Graphics and sounds that last: a logo in the corner, a progress bar, music. They have no length
 * of their own but always reach from one end to the other, whatever is cut or added.
 */
export const LASTS_NAMES: Record<Lasts, string> = { video: "The whole video", talk: "The whole talk" };

export function lastingSpan(segments: ARollSegment[], lasts: Lasts): { startFrame: number; durationInFrames: number } {
  const { from, to } = lasts === "talk" ? talkSpan(segments) : { from: 0, to: totalDuration(segments) };
  return { startFrame: from, durationInFrames: Math.max(1, to - from) };
}

/** Pulls everything that lasts out to its full length again. */
export const keepLasting = <T extends { lasts?: Lasts; startFrame: number; durationInFrames: number }>(segments: ARollSegment[], blocks: T[]): T[] =>
  blocks.map((block) => {
    if (!block.lasts) return block;
    const span = lastingSpan(segments, block.lasts);
    return span.startFrame === block.startFrame && span.durationInFrames === block.durationInFrames ? block : { ...block, ...span };
  });

/**
 * Makes a graphic or a sound last, or gives it back a length of its own. It needs its layer to
 * itself for that, so when something else is on it, it moves to a new one right in front.
 */
export function setLasts(project: TimelineProject, track: "overlay" | "audio", id: string, lasts: Lasts | undefined, newLayer: string): TimelineProject {
  const list: { id: string; layer: string; startFrame: number; durationInFrames: number; lasts?: Lasts }[] = track === "overlay" ? project.overlays : (project.audio ?? []);
  const block = list.find((b) => b.id === id);
  if (!block || block.lasts === lasts) return project;
  const span = lasts ? lastingSpan(project.aRollSegments, lasts) : { startFrame: block.startFrame, durationInFrames: Math.min(block.durationInFrames, project.fps * 6) };
  const crowded = list.some((b) => b.id !== id && b.layer === block.layer && overlaps(b, span.startFrame, span.startFrame + span.durationInFrames));
  const home = layerById(project, block.layer);
  const roomy = crowded ? addLayer(project, track === "overlay" ? "graphics" : "sound", newLayer, { index: depthOf(project, block.layer), role: home?.role, name: home?.name }) : project;
  if (crowded && roomy === project) return project;
  const change = <T extends { id: string }>(b: T): T => (b.id === id ? { ...b, ...span, lasts, ...(crowded && { layer: newLayer }) } : b);
  return track === "overlay" ? { ...roomy, overlays: roomy.overlays.map(change) } : { ...roomy, audio: roomy.audio?.map((a) => ({ ...change(a), ...(a.id === id && lasts && { repeat: true }) })) };
}
