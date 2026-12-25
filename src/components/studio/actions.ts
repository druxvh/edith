import { toast } from "sonner";
import { readAudioSeconds, uploadFile } from "@/lib/client/api";
import * as edit from "@/lib/edl/edit";
import { segmentAt } from "@/lib/edl/segments";
import { resolveTransitions } from "@/lib/edl/transitions";
import type { CaptionTemplate, SoundTemplate } from "@/lib/library/animations";
import type { GraphicTemplate } from "@/lib/library/graphics";
import type { TransitionTemplate } from "@/lib/library/transitions";
import { edgeFor } from "@/remotion/fx/motion";
import { currentFrame, seekTo, usePlaybackStore } from "@/store/playback-store";
import { editProject, updateOrigin, useProjectStore } from "@/store/project-store";
import { select, setUi, useUiStore, type Selection } from "@/store/ui-store";
import type { CameraMove, Look, LoopKind, MotionKind, OverlayBlock, PresetId, TimelineProject } from "@/types/timeline";

/** Commands shared by the library, the timeline, the properties panel and the keyboard. */

export const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
const project = () => useProjectStore.getState().project;
const selection = () => useUiStore.getState().selection;

/* ------------------------------------------------------------------ */
/* Selection                                                           */
/* ------------------------------------------------------------------ */

/** Frames an entrance needs to settle, so a freshly selected graphic is shown complete. */
const SETTLE_FRAMES = 45;

/** Selects a block and, when it is off screen, parks the playhead where its content is visible. */
export function reveal(target: NonNullable<Selection>): void {
  select(target);
  const current = project();
  if (!current || usePlaybackStore.getState().playing || target.track === "audio") return;
  const now = currentFrame();
  if (target.track === "transition") {
    const transition = resolveTransitions(current.aRollSegments, current.transitions, current.sourceDurationInFrames).find((t) => t.id === target.id);
    if (transition && Math.abs(now - transition.cutFrame) > transition.effectiveFrames / 2) seekTo(transition.cutFrame);
    return;
  }
  const blocks = { aroll: current.aRollSegments, overlay: current.overlays, caption: current.captions }[target.track];
  const block = blocks.find((b) => b.id === target.id);
  if (!block) return;
  const last = block.startFrame + block.durationInFrames - 1;
  const settle = target.track === "overlay" ? Math.min(SETTLE_FRAMES, Math.floor(block.durationInFrames / 2)) : 0;
  // Half way through settling is far enough in for every part to be on screen.
  if (now >= block.startFrame + Math.floor(settle / 2) && now <= last) return;
  seekTo(block.startFrame + settle);
}

export function deleteSelection(): void {
  const current = selection();
  const p = project();
  if (!current || !p) return;
  if (current.track === "aroll" && p.aRollSegments.length < 2) {
    toast("This is the only clip left, so it can’t be deleted.");
    return;
  }
  editProject((q) => edit.removeBlock(q, current.track, current.id));
  select(null);
}

const selectedOverlay = (p: TimelineProject | null = project()): OverlayBlock | undefined => {
  const current = selection();
  return current?.track === "overlay" ? p?.overlays.find((o) => o.id === current.id) : undefined;
};

/** The clip that clip effects apply to: the selected one, or the one under the playhead. */
export function targetSegment(p: TimelineProject | null = project()) {
  const current = selection();
  if (!p) return undefined;
  return (current?.track === "aroll" ? p.aRollSegments.find((s) => s.id === current.id) : undefined) ?? segmentAt(p.aRollSegments, currentFrame());
}

/* ------------------------------------------------------------------ */
/* Cutting                                                             */
/* ------------------------------------------------------------------ */

export function splitAtPlayhead(): void {
  const current = selection();
  const frame = currentFrame();
  if (current?.track === "caption") {
    editProject((p) => edit.splitCaption(p, current.id, frame, newId("cap")));
    return;
  }
  const before = project();
  editProject((p) => edit.splitAt(p, frame));
  if (project() === before) toast("Too close to a cut. Move the playhead and try again.");
}

export function rippleTrim(side: "previous" | "next"): void {
  const p = project();
  const segment = p && segmentAt(p.aRollSegments, currentFrame());
  if (!segment) return;
  editProject((q) => edit.rippleTrim(q, side, currentFrame()));
  if (side === "previous") seekTo(segment.startFrame);
}

export function nudgeSelection(frames: number): void {
  const current = selection();
  if (!current) return;
  editProject(
    (p) => {
      const { id } = current;
      const lists = { overlay: p.overlays, caption: p.captions, audio: p.audio ?? [] };
      const mover = { overlay: edit.moveOverlay, caption: edit.moveCaption, audio: edit.moveAudio };
      if (current.track !== "overlay" && current.track !== "caption" && current.track !== "audio") return p;
      const block = lists[current.track].find((b) => b.id === id);
      return block ? mover[current.track](p, id, Math.max(0, block.startFrame + frames)) : p;
    },
    { mergeKey: `nudge:${current.id}` },
  );
}

/* ------------------------------------------------------------------ */
/* Copying                                                             */
/* ------------------------------------------------------------------ */

export function copySelection(): boolean {
  const current = selection();
  const p = project();
  if (!current || !p) return false;
  if (current.track === "overlay") {
    const block = p.overlays.find((o) => o.id === current.id);
    if (block) setUi({ clipboard: { track: "overlay", block } });
    return Boolean(block);
  }
  if (current.track === "audio") {
    const block = p.audio?.find((a) => a.id === current.id);
    if (block) setUi({ clipboard: { track: "audio", block } });
    return Boolean(block);
  }
  return false;
}

export function paste(atFrame = currentFrame()): void {
  const { clipboard } = useUiStore.getState();
  const p = project();
  if (!clipboard || !p) return;
  const id = newId(clipboard.track);
  const next =
    clipboard.track === "overlay"
      ? edit.duplicateOverlay(p, clipboard.block, atFrame, id)
      : edit.addAudio(p, clipboard.block, atFrame, id);
  if (!next) {
    toast("There is no room to paste here.");
    return;
  }
  editProject(() => next);
  select({ track: clipboard.track, id });
}

export function duplicateSelection(): void {
  const current = selection();
  const p = project();
  if (!current || !p || !copySelection()) return;
  const list = current.track === "audio" ? (p.audio ?? []) : p.overlays;
  const block = list.find((b) => b.id === current.id);
  if (block) paste(block.startFrame + block.durationInFrames);
}

/* ------------------------------------------------------------------ */
/* Library                                                             */
/* ------------------------------------------------------------------ */

export function addGraphic(template: Pick<GraphicTemplate, "block" | "seconds">, atFrame = currentFrame(), track?: number): void {
  const p = project();
  if (!p) return;
  const id = newId("overlay");
  const next = edit.addOverlay(p, template.block, atFrame, id, { durationInFrames: Math.round(template.seconds * p.fps), track });
  if (!next) {
    toast("Every graphics track is full. Shorten or delete something first.");
    return;
  }
  editProject(() => next);
  reveal({ track: "overlay", id });
}

/** Puts a transition on a cut: the one given, the selected one, or the nearest to the playhead. */
export function applyTransition(template: TransitionTemplate, toSegmentId?: string): void {
  const p = project();
  if (!p) return;
  const current = selection();
  const chosen = current?.track === "transition" ? p.transitions.find((t) => t.id === current.id)?.toSegmentId : current?.track === "aroll" && edit.canTransitionInto(p, current.id) ? current.id : undefined;
  const target = toSegmentId ?? chosen ?? edit.nearestCut(p, currentFrame())?.id;
  if (!target || !edit.canTransitionInto(p, target)) {
    toast(p.aRollSegments.length < 2 ? "Transitions go on a cut. Split the clip first." : "That cut has no spare footage on both sides for a transition. Trim the clips a little.");
    return;
  }
  const { kind, direction, ease, intensity, color, frames } = template;
  editProject((q) => edit.setTransition(q, target, newId("transition"), { kind, direction, ease, intensity, color, durationInFrames: frames }));
  const placed = project()?.transitions.find((t) => t.toSegmentId === target);
  if (placed) reveal({ track: "transition", id: placed.id });
}

export function applyMotion(edge: "in" | "out", kind: MotionKind, overlayId = selectedOverlay()?.id): void {
  const p = project();
  if (!p || !overlayId) {
    toast("Select a graphic on the timeline first, then choose an animation.");
    return;
  }
  editProject((q) => edit.updateOverlay(q, overlayId, (o) => ({ ...o, motion: { ...o.motion, [edge]: edgeFor(kind, q.fps) } }) as OverlayBlock));
  select({ track: "overlay", id: overlayId });
  previewEdge(overlayId, edge);
}

export function applyLoop(kind: LoopKind, overlayId = selectedOverlay()?.id): void {
  if (!overlayId) {
    toast("Select a graphic on the timeline first, then choose a loop.");
    return;
  }
  editProject((q) => edit.updateOverlay(q, overlayId, (o) => ({ ...o, motion: { ...o.motion, loop: kind === "none" ? undefined : { kind, amount: o.motion?.loop?.amount ?? 0.5 } } }) as OverlayBlock));
  select({ track: "overlay", id: overlayId });
}

let previewing = 0;
/** Runs the playhead through an entrance or exit once, without sound, so a choice can be judged at once. */
export function previewEdge(overlayId: string, edge: "in" | "out"): void {
  cancelAnimationFrame(previewing);
  const p = project();
  const overlay = p?.overlays.find((o) => o.id === overlayId);
  if (!p || !overlay || usePlaybackStore.getState().playing) return;
  const length = overlay.motion?.[edge]?.durationInFrames ?? 12;
  const end = overlay.startFrame + overlay.durationInFrames - 1;
  const [from, to, rest] = edge === "in" ? [overlay.startFrame, Math.min(end, overlay.startFrame + length + 6), Math.min(end, overlay.startFrame + length + 6)] : [Math.max(overlay.startFrame, end - length - 6), end, Math.max(overlay.startFrame, end - length - 6)];
  const started = performance.now();
  let last = from;
  seekTo(from);
  const step = (now: number) => {
    // Anything the person does with the playhead wins over the preview.
    if (usePlaybackStore.getState().playing || currentFrame() !== last) return;
    const frame = Math.min(to, from + Math.floor(((now - started) / 1000) * p.fps));
    if (frame !== last) seekTo((last = frame));
    if (frame < to) previewing = requestAnimationFrame(step);
    else setTimeout(() => currentFrame() === to && seekTo(rest), 350);
  };
  previewing = requestAnimationFrame(step);
}

export function applyLook(look: Look, segmentId = targetSegment()?.id): void {
  if (!segmentId) return;
  editProject((p) => edit.setGrade(p, segmentId, { look, lookAmount: 1 }));
  reveal({ track: "aroll", id: segmentId });
}

export function applyMove(kind: CameraMove, segmentId = targetSegment()?.id): void {
  if (!segmentId) return;
  editProject((p) => edit.updateSegment(p, segmentId, { move: kind === "none" ? undefined : { kind, amount: p.aRollSegments.find((s) => s.id === segmentId)?.move?.amount ?? 0.4 } }));
  reveal({ track: "aroll", id: segmentId });
}

export const applyCaptionStyle = (template: CaptionTemplate) =>
  editProject((p) => ({ ...edit.setCaptionStyle(p, null), captionStyle: template.style ?? undefined }));

export const applyPreset = (activePresetId: PresetId) => editProject((p) => ({ ...p, activePresetId }));

export function addSound(sound: SoundTemplate, atFrame = currentFrame()): void {
  place({ name: sound.name, src: sound.src, track: 1, sourceDurationInFrames: sound.frames, volume: sound.volume }, atFrame);
}

type NewSound = Parameters<typeof edit.addAudio>[1];
function place(sound: NewSound, atFrame: number): void {
  const p = project();
  if (!p) return;
  const id = newId("audio");
  const next = edit.addAudio(p, sound, atFrame, id);
  if (!next) {
    toast("That sound track is full. Trim or delete something on it first.");
    return;
  }
  editProject(() => next);
  select({ track: "audio", id });
}

export async function addAudioFile(file: File, track: 0 | 1, atFrame = track === 0 ? 0 : currentFrame()): Promise<void> {
  const url = URL.createObjectURL(file);
  const name = file.name.replace(/\.[^.]+$/, "");
  const waiting = toast.loading(`Adding ${name}`);
  try {
    const seconds = await readAudioSeconds(url);
    const src = await uploadFile(file);
    const fps = project()?.fps ?? 30;
    const music = track === 0;
    place({ name, src, track, sourceDurationInFrames: Math.max(1, Math.floor(seconds * fps)), volume: music ? 0.35 : 0.8, fadeInFrames: music ? fps : 0, fadeOutFrames: music ? fps * 2 : 0, duck: music }, atFrame);
    toast.dismiss(waiting);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "The sound could not be added.", { id: waiting });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function addMediaFile(file: File, atFrame = currentFrame(), track?: number): Promise<void> {
  const waiting = toast.loading(`Adding ${file.name}`);
  try {
    const src = await uploadFile(file);
    const video = file.type.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(file.name);
    addGraphic({ seconds: 4, block: { type: "media", placement: "right", props: { kind: video ? "video" : "image", fit: "card", width: 0.38, src } } }, atFrame, track);
    toast.dismiss(waiting);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "The file could not be added.", { id: waiting });
  }
}

/** Files dropped anywhere on the timeline or added from the library. */
export function addFile(file: File, atFrame?: number, track?: number): void {
  if (file.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg)$/i.test(file.name)) void addAudioFile(file, 0, atFrame);
  else if (file.type.startsWith("image/") || file.type.startsWith("video/") || /\.(mov|mp4|webm)$/i.test(file.name)) void addMediaFile(file, atFrame, track);
  else toast.error("Use a picture, a video or a sound file.");
}

/* ------------------------------------------------------------------ */
/* Everything else                                                     */
/* ------------------------------------------------------------------ */

export const addMarker = () => editProject((p) => edit.toggleMarker(p, currentFrame(), newId("marker")));

export function jumpToEdit(direction: 1 | -1): void {
  const p = project();
  if (!p) return;
  const now = currentFrame();
  const stops = [0, ...p.aRollSegments.map((s) => s.startFrame), ...(p.markers ?? []).map((m) => m.frame), p.durationInFrames - 1].sort((a, b) => a - b);
  const next = direction > 0 ? stops.find((s) => s > now) : stops.findLast((s) => s < now);
  if (next !== undefined) seekTo(next);
}

export { updateOrigin };
