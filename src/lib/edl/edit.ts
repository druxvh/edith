import type { Keyframe, Marker, OverlayBlock, TimelineProject } from "../../types/timeline";
import { deleteSegment } from "./segment-edit";
import { layerById } from "./layers";

/**
 * Every manual edit, as a pure function from project to project. This file holds what belongs
 * to the whole video; the rest is grouped by what it changes and gathered here.
 */
export * from "./caption-edit";
export * from "./effects-edit";
export * from "./overlays";
export * from "./segment-edit";
export * from "./sound-edit";
export * from "./transition-edit";
export { MIN_BLOCK_FRAMES, type Edge } from "./blocks";

/* ------------------------------------------------------------------ */
/* Markers                                                             */
/* ------------------------------------------------------------------ */

export function toggleMarker(project: TimelineProject, frame: number, id: string): TimelineProject {
  const markers = project.markers ?? [];
  const existing = markers.find((m) => m.frame === frame);
  if (existing) return { ...project, markers: markers.filter((m) => m !== existing) };
  return { ...project, markers: [...markers, { id, frame, label: "" }].sort((a, b) => a.frame - b.frame) };
}

export const updateMarker = (project: TimelineProject, id: string, patch: Partial<Omit<Marker, "id">>): TimelineProject => ({
  ...project,
  markers: project.markers?.map((m) => (m.id === id ? { ...m, ...patch } : m)).sort((a, b) => a.frame - b.frame),
});

/* ------------------------------------------------------------------ */
/* Canvas                                                              */
/* ------------------------------------------------------------------ */

export type AspectRatio = "16:9" | "9:16" | "1:1" | "4:5";
export const ASPECTS: Record<AspectRatio, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
};
export function aspectOf({ width, height }: Pick<TimelineProject, "width" | "height">): AspectRatio {
  const ratio = width / height;
  return (Object.keys(ASPECTS) as AspectRatio[]).reduce((best, name) => {
    const distance = (key: AspectRatio) => Math.abs(ASPECTS[key].width / ASPECTS[key].height - ratio);
    return distance(name) < distance(best) ? name : best;
  });
}

/** How far from the middle things may sit in each shape, next to 16:9. Narrow frames leave little room at the sides. */
const REACH: Record<AspectRatio, { x: number; y: number }> = { "16:9": { x: 1, y: 1 }, "1:1": { x: 0.26, y: 1 }, "4:5": { x: 0.26, y: 1.2 }, "9:16": { x: 0.26, y: 1.45 } };

type Placed = Pick<OverlayBlock, "transform" | "keyframes">;
/** Moves a graphic that was placed in one shape of frame to where it belongs in another, so it stays in the picture. */
export function refit<T extends Placed>(block: T, from: AspectRatio, to: AspectRatio): T {
  const [x, y] = [REACH[to].x / REACH[from].x, REACH[to].y / REACH[from].y];
  if ((x === 1 && y === 1) || (!block.transform && !block.keyframes)) return block;
  const keys = (list: Keyframe[] | undefined, share: number) => list?.map((key) => ({ ...key, value: Math.round(key.value * share) }));
  const { transform, keyframes } = block;
  return {
    ...block,
    ...(transform && { transform: { ...transform, x: Math.round(transform.x * x), y: Math.round(transform.y * y) } }),
    ...(keyframes && { keyframes: { ...keyframes, ...(keyframes.x && { x: keys(keyframes.x, x) }), ...(keyframes.y && { y: keys(keyframes.y, y) }) } }),
  };
}

export function setAspect(project: TimelineProject, aspect: AspectRatio): TimelineProject {
  const from = aspectOf(project);
  if (from === aspect) return project;
  return { ...project, ...ASPECTS[aspect], overlays: project.overlays.map((overlay) => refit(overlay, from, aspect)) };
}

/* ------------------------------------------------------------------ */
/* Blocks of any sort                                                  */
/* ------------------------------------------------------------------ */

export type BlockTrack = "aroll" | "overlay" | "caption" | "transition" | "audio";
export interface BlockRef {
  track: BlockTrack;
  id: string;
}
const without = <T extends { id: string }>(blocks: T[], id: string) => blocks.filter((block) => block.id !== id);

export function removeBlock(project: TimelineProject, track: BlockTrack, id: string): TimelineProject {
  switch (track) {
    case "aroll":
      return deleteSegment(project, id);
    case "overlay":
      return { ...project, overlays: without(project.overlays, id) };
    case "caption":
      return { ...project, captions: without(project.captions, id) };
    case "transition":
      return { ...project, transitions: without(project.transitions, id) };
    case "audio":
      return { ...project, audio: without(project.audio ?? [], id) };
  }
}

/** Removes several blocks at once. Clips go last, because removing one moves everything else. */
export const removeBlocks = (project: TimelineProject, refs: BlockRef[]): TimelineProject =>
  [...refs].sort((a, b) => Number(a.track === "aroll") - Number(b.track === "aroll")).reduce((next, ref) => removeBlock(next, ref.track, ref.id), project);

/**
 * Slides graphics, captions and sounds together, keeping their distances. The group stops as
 * one when any of them would leave the video or run into something that is not moving.
 */
export function moveBlocks(project: TimelineProject, refs: BlockRef[], delta: number): TimelineProject {
  const ids = new Set(refs.filter((ref) => ref.track === "overlay" || ref.track === "caption" || ref.track === "audio").map((ref) => ref.id));
  if (ids.size === 0 || delta === 0) return project;
  const rows = [
    ...new Set(project.overlays.map((o) => o.layer)),
  ].map((layer) => project.overlays.filter((o) => o.layer === layer) as { id: string; startFrame: number; durationInFrames: number }[])
    .concat([...new Set((project.audio ?? []).map((a) => a.layer))].map((layer) => project.audio!.filter((a) => a.layer === layer)))
    .concat([project.captions]);
  let low = -Infinity;
  let high = Infinity;
  for (const row of rows) {
    for (const block of row) {
      if (!ids.has(block.id)) continue;
      const end = block.startFrame + block.durationInFrames;
      const before = row.filter((b) => !ids.has(b.id) && b.startFrame + b.durationInFrames <= block.startFrame).map((b) => b.startFrame + b.durationInFrames);
      const after = row.filter((b) => !ids.has(b.id) && b.startFrame >= end).map((b) => b.startFrame);
      low = Math.max(low, Math.max(0, ...before) - block.startFrame);
      high = Math.min(high, Math.min(project.durationInFrames, ...after) - end);
    }
  }
  const step = Math.min(high, Math.max(low, Math.round(delta)));
  if (step === 0) return project;
  const slide = <T extends { id: string; startFrame: number }>(blocks: T[]) =>
    blocks.map((b) => (ids.has(b.id) ? { ...b, startFrame: b.startFrame + step } : b)).sort((a, b) => a.startFrame - b.startFrame);
  return { ...project, overlays: slide(project.overlays), captions: slide(project.captions), ...(project.audio && { audio: slide(project.audio) }) };
}

const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, 60) || undefined;

/** Gives a clip, a graphic or a sound a name of its own. An empty name goes back to the automatic one. */
export function renameBlock(project: TimelineProject, { track, id }: BlockRef, name: string): TimelineProject {
  const clean = cleanName(name);
  if (track === "overlay") return { ...project, overlays: project.overlays.map((o) => (o.id === id ? { ...o, name: clean } : o)) };
  if (track === "aroll") return { ...project, aRollSegments: project.aRollSegments.map((s) => (s.id === id ? { ...s, name: clean } : s)) };
  if (track === "audio" && clean) return { ...project, audio: project.audio?.map((a) => (a.id === id ? { ...a, name: clean } : a)) };
  return project;
}

/** Id of the layer a block sits on. Clips and their transitions share the video layer. */
export function layerIdOf(project: TimelineProject, { track, id }: BlockRef): string | undefined {
  if (track === "overlay") return project.overlays.find((o) => o.id === id)?.layer;
  if (track === "audio") return project.audio?.find((a) => a.id === id)?.layer;
  return project.layers.find((layer) => layer.kind === (track === "caption" ? "captions" : "video"))?.id;
}

export const isBlockLocked = (project: TimelineProject, ref: BlockRef): boolean => layerById(project, layerIdOf(project, ref) ?? "")?.locked ?? false;

export function blockById(project: TimelineProject, { track, id }: BlockRef) {
  switch (track) {
    case "aroll":
      return project.aRollSegments.find((b) => b.id === id);
    case "overlay":
      return project.overlays.find((b) => b.id === id);
    case "caption":
      return project.captions.find((b) => b.id === id);
    case "audio":
      return project.audio?.find((b) => b.id === id);
    case "transition":
      return project.transitions.find((b) => b.id === id);
  }
}
