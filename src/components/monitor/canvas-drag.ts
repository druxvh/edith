import type { PointerEvent as ReactPointerEvent } from "react";
import { isBlockLocked, setCaptionStyle, setTransform, transformAt } from "@/lib/edl/edit";
import { clamp } from "@/lib/edl/time";
import { currentFrame, pausePlayback, usePlaybackStore } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";

/** Centre and size of a drawn graphic on screen, relative to the canvas. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}
export type Gesture = "move" | "scale" | "rotate";
/** Positions of the lines a graphic is lined up with, in canvas pixels. */
export interface Guides {
  x: number[];
  y: number[];
}
export const NO_GUIDES: Guides = { x: [], y: [] };
const SNAP = 7;

export const hitOf = (root: HTMLElement | null, id: string) => root?.querySelector<HTMLElement>(`[data-overlay-id="${CSS.escape(id)}"] [data-hit]`) ?? null;

/** Measured from the drawn graphic, so it fits whatever the look makes of it. */
export function boxOf(root: HTMLElement | null, id: string, scale: number): Box | null {
  const overlay = useProjectStore.getState().project?.overlays.find((o) => o.id === id);
  const element = hitOf(root, id);
  if (!root || !element || !overlay) return null;
  const outer = root.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || element.offsetWidth === 0) return null;
  const { rotation, scale: size } = transformAt(overlay, currentFrame() - overlay.startFrame);
  // The centre survives rotation; the bounding rectangle's size does not, so that comes from layout.
  return { x: rect.left - outer.left + rect.width / 2, y: rect.top - outer.top + rect.height / 2, width: element.offsetWidth * size * scale, height: element.offsetHeight * size * scale, rotation };
}

/** Lines worth lining up with: the middle and margins of the frame, and other graphics on screen. */
function lines(root: HTMLElement, id: string): Guides {
  const box = root.getBoundingClientRect();
  const x = [box.width / 2, box.width * 0.05, box.width * 0.95];
  const y = [box.height / 2, box.height * 0.05, box.height * 0.95];
  for (const element of root.querySelectorAll<HTMLElement>("[data-overlay-id]")) {
    const hit = element.querySelector<HTMLElement>("[data-hit]");
    if (element.dataset.overlayId === id || !hit) continue;
    const r = hit.getBoundingClientRect();
    if (r.width === 0 || r.width > box.width * 0.97) continue;
    x.push(r.left - box.left, r.left - box.left + r.width / 2, r.right - box.left);
    y.push(r.top - box.top, r.top - box.top + r.height / 2, r.bottom - box.top);
  }
  return { x, y };
}

function align(edges: number[], targets: number[]): { offset: number; at: number } | null {
  let best: { offset: number; at: number } | null = null;
  for (const edge of edges) for (const at of targets) if (Math.abs(at - edge) < SNAP && (!best || Math.abs(at - edge) < Math.abs(best.offset))) best = { offset: at - edge, at };
  return best;
}

/**
 * Moves, scales or turns a graphic from a press anywhere on it. `scale` is screen pixels for
 * one pixel of the video. Hold Shift to keep to one direction, Alt to stop it lining up.
 */
export function dragOnCanvas(event: ReactPointerEvent<HTMLElement>, options: { id: string; gesture: Gesture; root: HTMLElement; scale: number; onGuides: (guides: Guides) => void; onMoved?: () => void }): void {
  const { id, gesture, root, scale, onGuides, onMoved } = options;
  const project = useProjectStore.getState().project;
  const overlay = project?.overlays.find((o) => o.id === id);
  const from = boxOf(root, id, scale);
  if (event.button !== 0 || !project || !overlay || !from || isBlockLocked(project, { track: "overlay", id })) return;
  if (usePlaybackStore.getState().playing) pausePlayback();
  const target = event.currentTarget;
  const unit = (Math.min(project.width, project.height) / 1080) * scale;
  const frame = clamp(currentFrame() - overlay.startFrame, 0, overlay.durationInFrames - 1);
  const start = transformAt(overlay, frame);
  const frameBox = root.getBoundingClientRect();
  const at = { x: event.clientX, y: event.clientY };
  const centre = { x: frameBox.left + from.x, y: frameBox.top + from.y };
  const reach = Math.hypot(at.x - centre.x, at.y - centre.y) || 1;
  const angle = Math.atan2(at.y - centre.y, at.x - centre.x);
  const targets = lines(root, id);
  const mergeKey = `${id}:canvas-${gesture}:${event.timeStamp}`;
  let moved = false;

  const commit = (patch: Parameters<typeof setTransform>[2]) => editProject((p) => setTransform(p, id, patch, frame), { mergeKey, mergeWindow: Infinity });
  const move = (e: PointerEvent) => {
    const dx = e.clientX - at.x;
    const dy = e.clientY - at.y;
    if (!moved) {
      if (Math.hypot(dx, dy) < 3) return;
      moved = true;
      target.setPointerCapture(e.pointerId);
      onMoved?.();
    }
    if (gesture === "scale") {
      commit({ scale: clamp(Number((start.scale * (Math.hypot(e.clientX - centre.x, e.clientY - centre.y) / reach)).toFixed(3)), 0.05, 8) });
      return;
    }
    if (gesture === "rotate") {
      let turned = start.rotation + ((Math.atan2(e.clientY - centre.y, e.clientX - centre.x) - angle) * 180) / Math.PI;
      turned = ((turned + 540) % 360) - 180;
      const nearest = Math.round(turned / 45) * 45;
      commit({ rotation: Number((e.shiftKey ? Math.round(turned / 15) * 15 : Math.abs(turned - nearest) < 3 ? nearest : turned).toFixed(1)) });
      return;
    }
    const keepX = e.shiftKey && Math.abs(dx) < Math.abs(dy);
    const keepY = e.shiftKey && Math.abs(dy) <= Math.abs(dx);
    const [w, h] = [from.width / 2, from.height / 2];
    const nearX = e.altKey || keepX ? null : align([from.x + dx, from.x + dx - w, from.x + dx + w], targets.x);
    const nearY = e.altKey || keepY ? null : align([from.y + dy, from.y + dy - h, from.y + dy + h], targets.y);
    onGuides({ x: nearX ? [nearX.at] : [], y: nearY ? [nearY.at] : [] });
    commit({ x: Math.round(start.x + (keepX ? 0 : dx + (nearX?.offset ?? 0)) / unit), y: Math.round(start.y + (keepY ? 0 : dy + (nearY?.offset ?? 0)) / unit) });
  };
  const stop = () => {
    onGuides(NO_GUIDES);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
}

/** Drags the captions to a new place. They are all moved, since they share one style. */
export function dragCaptions(event: ReactPointerEvent<HTMLElement>, options: { root: HTMLElement; onGuides: (guides: Guides) => void; onMoved?: () => void }): void {
  const { root, onGuides, onMoved } = options;
  const project = useProjectStore.getState().project;
  const box = root.querySelector("[data-captions]")?.getBoundingClientRect();
  if (event.button !== 0 || !project || !box) return;
  const layer = project.layers.find((l) => l.kind === "captions");
  if (layer?.locked) return;
  const target = event.currentTarget;
  const frame = root.getBoundingClientRect();
  const at = { x: event.clientX, y: event.clientY };
  const middle = (box.top + box.height / 2 - frame.top) / frame.height;
  const offset = project.captionStyle?.offset ?? 0;
  const mergeKey = `captions:canvas:${event.timeStamp}`;
  let moved = false;
  const move = (e: PointerEvent) => {
    const dx = e.clientX - at.x;
    const dy = e.clientY - at.y;
    if (!moved) {
      if (Math.hypot(dx, dy) < 3) return;
      moved = true;
      if (usePlaybackStore.getState().playing) pausePlayback();
      target.setPointerCapture(e.pointerId);
      onMoved?.();
    }
    const keepX = e.shiftKey && Math.abs(dx) < Math.abs(dy);
    const keepY = e.shiftKey && !keepX;
    let x = keepX ? offset : offset + dx / frame.width;
    let y = keepY ? middle : middle + dy / frame.height;
    const snapX = !e.altKey && Math.abs(x) * frame.width < SNAP;
    const snapY = !e.altKey && Math.abs(y - 0.5) * frame.height < SNAP;
    if (snapX) x = 0;
    if (snapY) y = 0.5;
    onGuides({ x: snapX && !keepX ? [frame.width / 2] : [], y: snapY && !keepY ? [frame.height / 2] : [] });
    const patch = { position: Number(clamp(y, 0.04, 0.96).toFixed(4)), offset: Math.abs(x) < 0.0005 ? undefined : Number(clamp(x, -0.5, 0.5).toFixed(4)) };
    editProject((p) => setCaptionStyle(p, patch), { mergeKey, mergeWindow: Infinity });
  };
  const stop = () => {
    onGuides(NO_GUIDES);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
}
