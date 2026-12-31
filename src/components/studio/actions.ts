import { toast } from "sonner";
import { readAudioSeconds, uploadFile } from "@/lib/client/api";
import * as edit from "@/lib/edl/edit";
import { addLayer, addLayers, canDeleteLayer, deleteLayer, depthOf, duplicateLayer, isLocked, layerById, layerItems, MAX_LAYERS, mergeLayers, moveLayer, removeEmptyLayers, sendLayer, updateLayer, updateLayers, videoLayer, type LayerMove, type LayerPlace } from "@/lib/edl/layers";
import { DEFAULT_FLOW } from "@/lib/edl/flow";
import { segmentAt } from "@/lib/edl/segments";
import { bestFrame, spanOf, visibilityOf, type VisibilityFix } from "@/lib/edl/visibility";
import type { CaptionTemplate, SoundTemplate } from "@/lib/library/animations";
import type { GraphicTemplate } from "@/lib/library/graphics";
import { shorten } from "@/lib/library/names";
import { RECIPES } from "@/lib/library/recipes";
import type { TransitionTemplate } from "@/lib/library/transitions";
import { newId } from "@/lib/utils";
import { say } from "@/store/announcer";
import { edgeFor } from "@/remotion/fx/motion";
import { showPanel, useLayout, type PanelId } from "@/store/layout-store";
import { currentFrame, playRange, seekTo, usePlaybackStore } from "@/store/playback-store";
import { adjustView, editProject, updateOrigin, useProjectStore } from "@/store/project-store";
import { select, selectedRefs, setUi, useUiStore, type LibrarySection } from "@/store/ui-store";
import type { CameraMove, Lasts, LayerRole, Look, LoopKind, MotionKind, OverlayBlock, PresetId, Stage, TimelineProject } from "@/types/timeline";

/** Commands shared by the library, the timeline, the canvas, the properties panel and the keyboard. */

export { newId };
const project = () => useProjectStore.getState().project;
const selection = () => useUiStore.getState().selection;
const autoPreview = () => useLayout.getState().autoPreview;

export function openLibrary(section: LibrarySection): void {
  setUi({ section });
  showPanel("library");
}
export const openPanel = (panel: PanelId) => showPanel(panel);

/* ------------------------------------------------------------------ */
/* Selection                                                           */
/* ------------------------------------------------------------------ */

/** Selects a block and, when it is off screen, parks the playhead where its content is visible. */
export function reveal(target: edit.BlockRef): void {
  select(target);
  const current = project();
  if (!current || usePlaybackStore.getState().playing || target.track === "audio") return;
  const span = spanOf(current, target);
  const best = bestFrame(current, target);
  if (!span || best === null) return;
  const now = currentFrame();
  // Half way through settling is far enough in for every part to be on screen.
  const settled = target.track === "overlay" ? span[0] + Math.floor((best - span[0]) / 2) : span[0];
  if (now < settled || now >= span[1]) seekTo(best);
}

export function deleteSelection(): void {
  const current = selection();
  const p = project();
  if (!current || !p) return;
  if (current.track === "layer") {
    removeLayer(current.id);
    return;
  }
  const refs = selectedRefs().filter((ref) => !edit.isBlockLocked(p, ref));
  if (refs.length === 0) {
    toast("That layer is locked. Unlock it first.");
    return;
  }
  if (refs.filter((ref) => ref.track === "aroll").length >= p.aRollSegments.length) {
    toast(p.aRollSegments.length === 1 ? "This is the only clip left, so it can’t be deleted." : "At least one clip has to stay.");
    return;
  }
  editProject((q) => edit.removeBlocks(q, refs));
  select(null);
}

export function selectAll(): void {
  const p = project();
  if (!p) return;
  const refs: edit.BlockRef[] = [...p.overlays.map((o) => ({ track: "overlay" as const, id: o.id })), ...(p.audio ?? []).map((a) => ({ track: "audio" as const, id: a.id }))].filter((ref) => !edit.isBlockLocked(p, ref));
  if (refs.length > 0) select(refs[0], refs.slice(1));
}

/** Does the one thing that brings something back into view. */
export function applyFix(fix: VisibilityFix): void {
  switch (fix.kind) {
    case "seek":
      return seekTo(fix.frame);
    case "showLayer":
      return editProject((p) => updateLayer(p, fix.layer, { hidden: undefined }));
    case "unsolo":
      return editProject((p) => ({ ...p, layers: p.layers.map((l) => (l.solo ? { ...l, solo: undefined } : l)) }), { label: "Turned off solo" });
    case "layerOpacity":
      return editProject((p) => updateLayer(p, fix.layer, { opacity: undefined }));
    case "opacity":
      return editProject((p) => edit.updateOverlay(p, fix.id, (o) => ({ ...o, transform: { ...(o.transform ?? edit.IDENTITY), opacity: 1 }, keyframes: o.keyframes ? { ...o.keyframes, opacity: undefined } : undefined })));
    case "recenter":
      return editProject((p) => edit.resetTransform(p, fix.id));
    case "front":
      return bringForward(fix.id, "front");
  }
}

/** Puts a graphic in front of everything that shares the screen with it. */
export function bringForward(id: string, how: "front" | "back"): void {
  editProject((p) => {
    const overlay = p.overlays.find((o) => o.id === id);
    if (!overlay) return p;
    const graphics = p.layers.filter((l) => l.kind === "graphics" && !l.locked);
    const from = overlay.startFrame;
    const to = from + overlay.durationInFrames;
    const free = (layer: string) => !p.overlays.some((o) => o.id !== id && o.layer === layer && o.startFrame < to && o.startFrame + o.durationInFrames > from);
    const here = depthOf(p, overlay.layer);
    if (how === "front") {
      // The furthest layer that beats every other graphic on screen, so it moves no further than it must.
      const busy = Math.min(...p.overlays.filter((o) => o.id !== id && o.startFrame < to && o.startFrame + o.durationInFrames > from).map((o) => depthOf(p, o.layer)), depthOf(p, videoLayer(p).id));
      const target = graphics.filter((l) => depthOf(p, l.id) < Math.max(busy, 0) && free(l.id)).at(-1);
      if (target && depthOf(p, target.id) < here) return edit.moveOverlay(p, id, from, target.id);
      const layer = newId("layer");
      const captions = p.layers.findIndex((l) => l.kind === "captions");
      return edit.moveOverlay(addLayer(p, "graphics", layer, { index: Math.min(captions + 1, Math.max(0, busy)) }), id, from, layer);
    }
    const target = graphics.find((l) => depthOf(p, l.id) > here && free(l.id));
    return target ? edit.moveOverlay(p, id, from, target.id) : p;
  });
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
  const before = project();
  const id = newId(current?.track ?? "clip");
  editProject((p) => {
    if (current?.track === "caption") return edit.splitCaption(p, current.id, frame, id);
    if (current?.track === "overlay") return edit.splitOverlay(p, current.id, frame, id);
    if (current?.track === "audio") return edit.splitAudio(p, current.id, frame, id);
    return edit.splitAt(p, frame);
  });
  if (project() === before) toast("Nothing to split here. Put the playhead inside the clip, away from its ends.");
}

export function rippleTrim(side: "previous" | "next"): void {
  const p = project();
  const segment = p && segmentAt(p.aRollSegments, currentFrame());
  if (!segment) return;
  editProject((q) => edit.rippleTrim(q, side, currentFrame()));
  if (side === "previous") seekTo(segment.startFrame);
}

export function nudgeSelection(frames: number): void {
  const refs = selectedRefs();
  if (refs.length > 0) editProject((p) => edit.moveBlocks(p, refs, frames), { mergeKey: `nudge:${refs.map((r) => r.id).join()}` });
}

/** Moves the selected item, or the selected layer, up or down in the stack. */
export function moveToLayer(by: 1 | -1): void {
  const current = selection();
  const before = project();
  if (!current || !before) return void toast("Select a graphic, a sound or a layer first.");
  if (current.track === "layer") return shiftLayer(current.id, by);
  if (current.track !== "overlay" && current.track !== "audio") return void toast("Only graphics and sounds can change layers.");
  editProject((p) => edit.moveToNextLayer(p, current, by, newId("layer")));
  const after = project()!;
  if (after === before) toast("It cannot move any further that way.");
  else say(`Now on ${layerById(after, edit.layerIdOf(after, current) ?? "")?.name ?? "another layer"}`);
}

/** Starts or ends the selected items at the playhead. */
export function setEdgeHere(edge: edit.Edge): void {
  const refs = selectedRefs();
  const before = project();
  if (refs.length === 0) return void toast("Select something on the timeline first.");
  const frame = currentFrame() + (edge === "end" ? 1 : 0);
  editProject((p) => refs.reduce((next, ref) => (edit.isBlockLocked(next, ref) ? next : edit.trimBlockTo(next, ref, edge, frame)), p));
  if (project() === before) toast("There is no room for that here.");
}

export function resizeSelection(frames: number): void {
  const refs = selectedRefs();
  if (refs.length > 0) editProject((p) => edit.resizeBlocks(p, refs, frames), { mergeKey: `resize:${refs.map((r) => r.id).join()}` });
}

/** Moves the selected graphics on the picture. */
export function nudgeOnCanvas(dx: number, dy: number): boolean {
  const refs = selectedRefs().filter((ref) => ref.track === "overlay");
  const p = project();
  if (!p || refs.length === 0) return false;
  editProject((q) => refs.reduce((next, { id }) => {
    const overlay = next.overlays.find((o) => o.id === id);
    if (!overlay || edit.isBlockLocked(next, { track: "overlay", id })) return next;
    const frame = Math.min(overlay.durationInFrames - 1, Math.max(0, currentFrame() - overlay.startFrame));
    const { x, y } = edit.transformAt(overlay, frame);
    return edit.setTransform(next, id, { x: x + dx, y: y + dy }, frame);
  }, q), { mergeKey: `canvas-nudge:${refs.map((r) => r.id).join()}` });
  return true;
}

/* ------------------------------------------------------------------ */
/* Copying                                                             */
/* ------------------------------------------------------------------ */

export function copySelection(): boolean {
  const p = project();
  if (!p) return false;
  const ids = new Set(selectedRefs().map((ref) => ref.id));
  const clipboard = { overlays: p.overlays.filter((o) => ids.has(o.id)), audio: (p.audio ?? []).filter((a) => ids.has(a.id)) };
  if (clipboard.overlays.length + clipboard.audio.length === 0) return false;
  setUi({ clipboard });
  return true;
}

export function paste(atFrame = currentFrame()): void {
  const { clipboard } = useUiStore.getState();
  if (!clipboard) return;
  const first = Math.min(...[...clipboard.overlays, ...clipboard.audio].map((b) => b.startFrame));
  const placed: edit.BlockRef[] = [];
  editProject((p) => {
    let next = p;
    for (const block of clipboard.overlays) {
      const id = newId("overlay");
      const added = edit.duplicateOverlay(next, block, atFrame + block.startFrame - first, id);
      if (added) placed.push({ track: "overlay", id });
      next = added ?? next;
    }
    for (const block of clipboard.audio) {
      const id = newId("audio");
      const added = edit.duplicateAudio(next, block, atFrame + block.startFrame - first, id);
      if (added) placed.push({ track: "audio", id });
      next = added ?? next;
    }
    return next;
  }, { label: clipboard.overlays.length + clipboard.audio.length === 1 ? "Pasted an item" : `Pasted ${clipboard.overlays.length + clipboard.audio.length} items` });
  if (placed.length === 0) toast("There is no room to paste here.");
  else select(placed[0], placed.slice(1));
}

export function duplicateSelection(): void {
  const current = selection();
  const p = project();
  if (!current || !p) return;
  if (current.track === "layer") {
    editProject((q) => duplicateLayer(q, current.id, newId("layer"), () => newId("copy")));
    return;
  }
  const kept = useUiStore.getState().clipboard;
  if (!copySelection()) return;
  const { overlays, audio } = useUiStore.getState().clipboard!;
  const end = Math.max(...[...overlays, ...audio].map((b) => b.startFrame + b.durationInFrames));
  paste(Math.min(end, p.durationInFrames - 1));
  setUi({ clipboard: kept });
}

/* ------------------------------------------------------------------ */
/* Layers                                                              */
/* ------------------------------------------------------------------ */

/** The selected layer, when it is one that new layers can go next to. */
const selectedLayer = (): string | undefined => {
  const current = selection();
  const p = project();
  if (!p || !current) return undefined;
  return current.track === "layer" ? current.id : edit.layerIdOf(p, current);
};

const full = () => toast(`That is the most layers an edit can hold (${MAX_LAYERS}). Remove an empty one first.`);

/** Adds one or more layers of a sort, and opens the name of a single one for typing. */
export function newLayers(role: LayerRole, { count = 1, place = useLayout.getState().layerPlace }: { count?: number; place?: LayerPlace } = {}): void {
  const p = project();
  if (!p) return;
  const ids = Array.from({ length: count }, () => newId("layer"));
  editProject((q) => addLayers(q, role, ids, place, selectedLayer()), count > 1 ? { label: `Added ${count} layers` } : undefined);
  const last = ids.findLast((id) => layerById(project()!, id));
  if (!last) return void full();
  select({ track: "layer", id: last });
  if (count === 1) setUi({ renaming: last });
}

/** Adds a layer at a place in the stack and opens its name for typing. */
export function newLayer(kind: "graphics" | "sound", index?: number): void {
  const p = project();
  if (!p) return;
  const id = newId("layer");
  editProject((q) => addLayer(q, kind, id, { index }));
  if (!layerById(project()!, id)) return void full();
  select({ track: "layer", id });
  setUi({ renaming: id });
}

export function mergeLayer(from: string, into: string): void {
  const before = project();
  const names = before && [layerById(before, from)?.name, layerById(before, into)?.name];
  if (!before || !names) return;
  editProject((p) => mergeLayers(p, from, into), { label: `Merged “${shorten(names[0] ?? "", 24)}” into “${shorten(names[1] ?? "", 24)}”` });
  const after = project()!;
  if (after === before) toast(`There is no room on “${names[1]}” at the times these items play.`);
  else if (layerById(after, from)) toast(`Some items stayed on “${names[0]}”, because “${names[1]}” has something else at that time.`);
  else select({ track: "layer", id: into });
}

export const foldLayer = (id: string, folded: boolean) => adjustView((p) => updateLayer(p, id, { folded: folded || undefined }));
export const foldEveryLayer = (folded: boolean) => adjustView((p) => updateLayers(p, { folded: folded || undefined }, (layer) => !folded || layer.kind !== "video"));

export function removeEmpty(): void {
  const before = project();
  editProject(removeEmptyLayers, { label: "Removed empty layers" });
  const gone = (before?.layers.length ?? 0) - (project()?.layers.length ?? 0);
  toast(gone === 0 ? "Every layer has something on it." : gone === 1 ? "Removed 1 empty layer" : `Removed ${gone} empty layers`);
}

/** Selects everything a layer holds, to move, copy or delete it together. */
export function selectContents(id: string): void {
  const p = project();
  const layer = p && layerById(p, id);
  if (!p || !layer) return;
  const track = ({ graphics: "overlay", sound: "audio", captions: "caption", video: "aroll" } as const)[layer.kind];
  const refs = layerItems(p, layer).map((item): edit.BlockRef => ({ track, id: item.id }));
  if (refs.length === 0) toast("There is nothing on this layer yet.");
  else select(refs[0], refs.slice(1));
}

export function removeLayer(id: string): void {
  const p = project();
  const layer = p && layerById(p, id);
  if (!layer) return;
  if (!canDeleteLayer(layer)) {
    toast(`The ${layer.kind === "video" ? "video" : "captions"} layer always stays. You can hide it instead.`);
    return;
  }
  editProject((q) => deleteLayer(q, id));
  select(null);
}

export const shiftLayer = (id: string, by: 1 | -1) => editProject((p) => moveLayer(p, id, depthOf(p, id) + by));
export const sendLayerTo = (id: string, where: LayerMove) => editProject((p) => sendLayer(p, id, where));

/* ------------------------------------------------------------------ */
/* Library                                                             */
/* ------------------------------------------------------------------ */

export interface Placing {
  atFrame?: number;
  /** Layer it was dropped on. Without one, the selected layer is used, then the first one that is free in front. */
  layer?: string;
  /** Offset from the middle of the picture, when it was dropped onto the picture. */
  position?: { x: number; y: number };
}

/** Shows what was just added: its entrance once, then a frame where it has settled. */
function present(ref: edit.BlockRef): void {
  const p = project();
  const span = p && spanOf(p, ref);
  const rest = p && bestFrame(p, ref);
  if (!p || !span || rest === null) return;
  if (!autoPreview()) return reveal(ref);
  select(ref);
  if (ref.track === "transition") return playRange(Math.max(0, span[0] - Math.round(p.fps * 0.8)), Math.min(p.durationInFrames - 1, span[1] + Math.round(p.fps * 0.6)), rest);
  playRange(span[0], Math.min(span[1] - 1, span[0] + Math.round(p.fps * 1.6)), rest);
}

export function addGraphic(template: Pick<GraphicTemplate, "block" | "seconds">, { atFrame = currentFrame(), layer, position }: Placing = {}): string | null {
  const p = project();
  if (!p) return null;
  const id = newId("overlay");
  const current = selection();
  const chosen = current?.track === "layer" ? layerById(p, current.id) : undefined;
  const target = layer ?? (chosen?.kind === "graphics" && !chosen.locked && !chosen.hidden ? chosen.id : undefined);
  const block = position ? ({ ...template.block, placement: "center", transform: { ...(template.block.transform ?? edit.IDENTITY), ...position } } as edit.NewOverlay) : edit.refit(template.block, "16:9", edit.aspectOf(p));
  const options = { durationInFrames: Math.round(template.seconds * p.fps), newLayer: newId("layer") };
  const next = (target && edit.addOverlay(p, block, atFrame, id, { ...options, layer: target })) || edit.addOverlay(p, block, atFrame, id, options);
  if (!next) {
    toast("There is no room for another graphic. Shorten or delete something first.");
    return null;
  }
  editProject(() => next);
  present({ track: "overlay", id });
  return id;
}

/** Opens the timeline at the playhead for a clip with nothing of the recording in it. */
export function insertBlank(seconds = 3): void {
  const id = newId("clip");
  editProject((p) => edit.insertStill(p, currentFrame(), { id, seconds }), { label: "Added a blank clip" });
  const clip = project()?.aRollSegments.find((s) => s.id === id);
  if (!clip) return;
  select({ track: "aroll", id });
  seekTo(clip.startFrame);
}

/** Holds the picture under the playhead still for a moment. The sound of the talk waits. */
export function freezeHere(seconds = 2): void {
  const id = newId("clip");
  const before = project();
  editProject((p) => edit.freezeAt(p, currentFrame(), id, seconds), { label: "Held the picture" });
  if (project() === before) return void toast("There is no picture of the recording here to hold.");
  select({ track: "aroll", id });
}

/** Adds a graphic on a clip of its own, so the talk stops for it and goes on afterwards. */
export function addGraphicOnClip(template: Pick<GraphicTemplate, "block" | "seconds"> & { name?: string }): void {
  const p = project();
  if (!p) return;
  const [clip, id] = [newId("clip"), newId("overlay")];
  editProject((q) => {
    const opened = edit.insertStill(q, currentFrame(), { id: clip, seconds: template.seconds, ...(template.name && { name: template.name }) });
    const from = opened.aRollSegments.find((s) => s.id === clip)!.startFrame;
    // The speaker is not in the picture here, so there is nobody to move aside.
    const { stage: _stage, ...block } = edit.refit(template.block, "16:9", edit.aspectOf(q));
    return edit.addOverlay(opened, block as edit.NewOverlay, from, id, { durationInFrames: Math.round(template.seconds * q.fps), newLayer: newId("layer") }) ?? opened;
  }, { label: `Added ${shorten(template.name ?? "a graphic")} on a clip of its own` });
  present({ track: "overlay", id });
}

/** Turns a graphic that covers the talk into one the talk waits for. */
export function giveOwnClip(overlayId: string): void {
  const clip = newId("clip");
  editProject((p) => {
    const overlay = p.overlays.find((o) => o.id === overlayId);
    if (!overlay) return p;
    const { startFrame, durationInFrames, layer } = overlay;
    const without = { ...p, overlays: p.overlays.filter((o) => o.id !== overlayId) };
    const opened = edit.insertStill(without, startFrame, { id: clip, seconds: durationInFrames / p.fps });
    const from = opened.aRollSegments.find((s) => s.id === clip)!.startFrame;
    return { ...opened, overlays: [...opened.overlays, { ...overlay, startFrame: from, layer, stage: undefined }].sort((a, b) => a.startFrame - b.startFrame) };
  }, { label: "Gave a graphic time of its own" });
  present({ track: "overlay", id: overlayId });
}

/** Makes a graphic or a sound reach from one end of the video, or of the talk, to the other. */
export function keepOn(track: "overlay" | "audio", id: string, lasts: Lasts | undefined): void {
  const before = project();
  editProject((p) => edit.setLasts(p, track, id, lasts, newId("layer")), { label: lasts ? `Kept on for ${edit.LASTS_NAMES[lasts].toLowerCase()}` : "Gave it a length of its own" });
  if (project() === before) full();
}

/** What counts as a cut that is not worth making, in seconds: what it saves, and the piece it leaves. */
export const CALM = { saves: 0.6, least: 1.6 };
/** Turns soft passes between shots on or off for the whole video. */
export function setSmooth(on: boolean): void {
  editProject((p) => ({ ...p, flow: on ? DEFAULT_FLOW : undefined }), { label: on ? "Made the cuts smooth" : "Went back to hard cuts" });
}
/** Puts short pauses and lone filler words back, so that people get to finish a breath. */
export function calmDown(): void {
  const before = project();
  if (!before) return;
  const count = edit.needlessCuts(before, CALM).length;
  if (count === 0) return void toast("There are no small cuts to take back.");
  editProject((p) => edit.calmCuts(p, useProjectStore.getState().origin?.words ?? [], CALM), { label: "Took small cuts back out" });
  const after = project()!;
  toast(`Took back ${count} small ${count === 1 ? "cut" : "cuts"}. The video is ${((after.durationInFrames - before.durationInFrames) / after.fps).toFixed(1)} seconds longer.`);
}

/** Closer on one clip, wider on the next, so that cuts in the same shot look meant. */
export function alternateFraming(zoom = 1.14): void {
  editProject((p) => edit.alternateFraming(p, zoom), { label: "Went closer on every other clip" });
}

/** Swaps the selected graphic for another from the library, keeping its place and time. */
export function swapGraphic(template: Pick<GraphicTemplate, "block">, id = selectedOverlay()?.id): void {
  if (!id) return;
  editProject((p) => edit.replaceOverlay(p, id, edit.refit(template.block, "16:9", edit.aspectOf(p))));
  present({ track: "overlay", id });
}

/** Every setting, set or not, so nothing of the transition that was there before stays behind. */
const patchOf = ({ kind, direction, ease, intensity, color, color2, pieces, blur, x, y, image, frames }: Omit<TransitionTemplate, "id" | "name" | "category">) => ({ kind, direction, ease, intensity, color, color2, pieces, blur, x, y, image, durationInFrames: frames });

/** Puts a transition on a cut: the one given, the selected one, or the nearest to the playhead. */
export function applyTransition(template: TransitionTemplate, toSegmentId?: string): void {
  const p = project();
  if (!p) return;
  const current = selection();
  const chosen = current?.track === "transition" ? p.transitions.find((t) => t.id === current.id)?.toSegmentId : current?.track === "aroll" && edit.canTransitionInto(p, current.id) ? current.id : undefined;
  const target = toSegmentId ?? chosen ?? edit.nearestCut(p, currentFrame())?.id;
  if (!target || !edit.canTransitionInto(p, target)) {
    toast(p.aRollSegments.length < 2 ? "Transitions go on a cut. Split the clip first with ⌘K." : "That cut has no spare footage on both sides for a transition. Trim the clips a little.");
    return;
  }
  editProject((q) => edit.setTransition(q, target, newId("transition"), patchOf(template)));
  const placed = project()?.transitions.find((t) => t.toSegmentId === target);
  if (placed) present({ track: "transition", id: placed.id });
}

export function applyTransitionEverywhere(template: Omit<TransitionTemplate, "id" | "name" | "category">): void {
  editProject((p) => edit.transitionEverywhere(p, patchOf(template), () => newId("transition")));
}

/** Plays a transition again, from a moment before it. */
export const replay = present;

/** The look's own transition on the cut that leads into a clip. */
export function addTransitionInto(segmentId: string): void {
  const id = newId("transition");
  editProject((p) => edit.addTransition(p, segmentId, id));
  replay({ track: "transition", id });
}

export function applyRecipe(id: string): void {
  const recipe = RECIPES.find((r) => r.id === id);
  if (!recipe) return;
  editProject((p) => recipe.apply(p, newId), { label: `Applied the recipe “${recipe.name}”` });
  if (autoPreview()) playRange(0, Math.min(project()!.durationInFrames - 1, 150), 45);
}

/** Lays the speaker out differently: for the selected graphic while it shows, or for a clip. */
export function applyStage(stage: Stage, clipId?: string): void {
  const overlay = clipId ? undefined : selectedOverlay();
  if (overlay) {
    editProject((p) => edit.updateOverlay(p, overlay.id, (o) => ({ ...o, stage: o.stage === stage || stage === "full" ? undefined : stage })));
    present({ track: "overlay", id: overlay.id });
    return;
  }
  const ids = clipId ? [clipId] : clipTargets();
  editProject((p) => ids.reduce((next, id) => edit.updateSegment(next, id, { stage: stage === "full" ? undefined : stage }), p));
  if (ids[0]) reveal({ track: "aroll", id: ids[0] });
}

/** Every selected clip, or the one under the playhead. */
function clipTargets(): string[] {
  const chosen = selectedRefs().filter((ref) => ref.track === "aroll").map((ref) => ref.id);
  const under = targetSegment()?.id;
  return chosen.length > 0 ? chosen : under ? [under] : [];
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
  editProject((q) => edit.updateOverlay(q, overlayId, (o) => ({ ...o, motion: { ...o.motion, loop: kind === "none" ? undefined : { ...o.motion?.loop, kind, amount: o.motion?.loop?.amount ?? 0.5 } } }) as OverlayBlock));
  select({ track: "overlay", id: overlayId });
}

/** Plays an entrance or exit once, so a choice can be judged at once. */
export function previewEdge(overlayId: string, edge: "in" | "out"): void {
  const p = project();
  const overlay = p?.overlays.find((o) => o.id === overlayId);
  if (!p || !overlay || usePlaybackStore.getState().playing) return;
  const length = (overlay.motion?.[edge]?.durationInFrames ?? 12) + (overlay.motion?.[edge]?.wait ?? 0) + 8;
  const end = overlay.startFrame + overlay.durationInFrames - 1;
  if (edge === "in") playRange(overlay.startFrame, Math.min(end, overlay.startFrame + length), Math.min(end, overlay.startFrame + length));
  else playRange(Math.max(overlay.startFrame, end - length - 6), end, Math.max(overlay.startFrame, end - length - 6));
}

export function applyLook(look: Look, segmentId?: string): void {
  const ids = segmentId ? [segmentId] : clipTargets();
  if (ids.length === 0) return;
  editProject((p) => ids.reduce((next, id) => edit.setGrade(next, id, { look, lookAmount: 1 }), p));
  if (ids.length === 1) reveal({ track: "aroll", id: ids[0] });
}

export function applyMove(kind: CameraMove, segmentId?: string): void {
  const ids = segmentId ? [segmentId] : clipTargets();
  if (ids.length === 0) return;
  editProject((p) => ids.reduce((next, id) => edit.updateSegment(next, id, { move: kind === "none" ? undefined : { kind, amount: next.aRollSegments.find((s) => s.id === id)?.move?.amount ?? 0.4 } }), p));
  const clip = project()?.aRollSegments.find((s) => s.id === ids[0]);
  if (ids.length > 1 || !clip) return;
  if (!autoPreview() || kind === "none") return reveal({ track: "aroll", id: clip.id });
  select({ track: "aroll", id: clip.id });
  playRange(clip.startFrame, clip.startFrame + Math.min(clip.durationInFrames - 1, 75), clip.startFrame + Math.floor(Math.min(clip.durationInFrames, 75) / 2));
}

export const applyCaptionStyle = (template: CaptionTemplate) =>
  editProject((p) => ({ ...edit.setCaptionStyle(p, null), captionStyle: template.style ?? undefined }));

export const applyPreset = (activePresetId: PresetId) => editProject((p) => ({ ...p, activePresetId }));

export function addSound(sound: SoundTemplate, atFrame = currentFrame(), layer?: string): void {
  place({ name: sound.name, src: sound.src, sourceDurationInFrames: sound.frames, volume: sound.volume }, atFrame, layer);
}

/** Music that starts over, under the whole video. The bed that was there before makes room for it. */
export function addMusic(track: SoundTemplate): void {
  const p = project();
  if (!p) return;
  const id = newId("audio");
  editProject((q) => {
    const without = { ...q, audio: (q.audio ?? []).filter((a) => !(a.lasts === "video" && a.repeat)) };
    const added = edit.addAudio(without, { name: track.name, src: track.src, sourceDurationInFrames: track.frames, volume: track.volume, fadeInFrames: q.fps, fadeOutFrames: q.fps * 2, duck: true }, 0, id, { newLayer: newId("layer") });
    return added ? edit.setLasts(added, "audio", id, "video", newId("layer")) : q;
  }, { label: `Put “${track.name}” under the video` });
  if (project()?.audio?.some((a) => a.id === id)) select({ track: "audio", id });
}

function place(sound: edit.NewSound, atFrame: number, layer?: string): void {
  const p = project();
  if (!p) return;
  const id = newId("audio");
  const current = selection();
  const target = layer ?? (current?.track === "layer" ? current.id : undefined);
  const usable = target !== undefined && layerById(p, target)?.kind === "sound" && !isLocked(p, target);
  const next = (usable && edit.addAudio(p, sound, atFrame, id, { layer: target })) || edit.addAudio(p, sound, atFrame, id, { newLayer: newId("layer") });
  if (!next) {
    toast("There is no room for another sound. Trim or delete one first.");
    return;
  }
  editProject(() => next);
  select({ track: "audio", id });
}

export async function addAudioFile(file: File, music: boolean, atFrame = music ? 0 : currentFrame(), layer?: string): Promise<void> {
  const url = URL.createObjectURL(file);
  const name = file.name.replace(/\.[^.]+$/, "");
  const waiting = toast.loading(`Adding ${shorten(name)}`);
  try {
    const seconds = await readAudioSeconds(url);
    const src = await uploadFile(file);
    const fps = project()?.fps ?? 30;
    place({ name, src, sourceDurationInFrames: Math.max(1, Math.floor(seconds * fps)), volume: music ? 0.35 : 0.8, fadeInFrames: music ? fps : 0, fadeOutFrames: music ? fps * 2 : 0, ...(music && { duck: true }) }, atFrame, layer);
    toast.dismiss(waiting);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "The sound could not be added.", { id: waiting });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Puts a recorded voice on the timeline and says where it went. */
export async function addRecording(file: File, seconds: number, atFrame: number): Promise<string> {
  const before = project();
  if (!before) throw new Error("No edit is open.");
  const taken = new Set((before.audio ?? []).map((a) => a.name));
  let n = 1;
  while (taken.has(`Voice-over ${n}`)) n += 1;
  const src = await uploadFile(file);
  const p = project()!;
  const id = newId("audio");
  const current = selection();
  const next = edit.addVoice(p, { name: `Voice-over ${n}`, src, sourceDurationInFrames: Math.max(1, Math.floor(seconds * p.fps)), volume: 1 }, atFrame, { block: id, layer: newId("layer") }, current?.track === "layer" ? current.id : undefined);
  if (!next) throw new Error("There is no room for another recording here.");
  editProject(() => next);
  select({ track: "audio", id });
  return `Added “Voice-over ${n}” at ${(atFrame / p.fps).toFixed(1)} s. Record again for another take.`;
}

export async function addMediaFile(file: File, placing: Placing = {}): Promise<void> {
  const waiting = toast.loading(`Adding ${shorten(file.name)}`);
  try {
    const src = await uploadFile(file);
    const video = file.type.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(file.name);
    addGraphic({ seconds: 4, block: { type: "media", placement: "right", props: { kind: video ? "video" : "image", fit: placing.position ? "free" : "card", width: placing.position ? 0.3 : 0.38, src } } }, placing);
    toast.dismiss(waiting);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "The file could not be added.", { id: waiting });
  }
}

/** Files dropped anywhere on the timeline or the picture, or added from the library. */
export function addFile(file: File, placing: Placing = {}): void {
  if (file.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg)$/i.test(file.name)) void addAudioFile(file, true, placing.atFrame, placing.layer);
  else if (file.type.startsWith("image/") || file.type.startsWith("video/") || /\.(mov|mp4|webm)$/i.test(file.name)) void addMediaFile(file, placing);
  else toast.error("Use a picture, a video or a sound file.");
}

/* ------------------------------------------------------------------ */
/* Everything else                                                     */
/* ------------------------------------------------------------------ */

export const addMarker = () => editProject((p) => edit.toggleMarker(p, currentFrame(), newId("marker")));

/** Starts a chapter at a frame, and opens it to be given a title. A marker that is there already becomes one. */
export function startChapter(frame: number, title = ""): void {
  const p = project();
  if (!p) return;
  const here = p.markers?.find((m) => Math.abs(m.frame - frame) < 3);
  const id = here?.id ?? newId("marker");
  editProject((q) => edit.updateMarker(here ? q : edit.toggleMarker(q, frame, id), id, { chapter: true, ...(!here?.label && title && { label: title }) }), { label: "Started a chapter" });
  setUi({ marker: id });
}
export const addChapter = () => startChapter(currentFrame());

export function jumpToEdit(direction: 1 | -1): void {
  const p = project();
  if (!p) return;
  const now = currentFrame();
  const stops = [0, ...p.aRollSegments.map((s) => s.startFrame), ...(p.markers ?? []).map((m) => m.frame), p.durationInFrames - 1].sort((a, b) => a - b);
  const next = direction > 0 ? stops.find((s) => s > now) : stops.findLast((s) => s < now);
  if (next !== undefined) seekTo(next);
}

export { updateOrigin, visibilityOf };
