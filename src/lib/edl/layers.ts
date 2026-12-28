import type { Label, Layer, LayerKind, LayerRole, OverlayType, TimelineProject } from "../../types/timeline";
import { clamp } from "./time";

/**
 * Layers, front to back, then sound. Exactly one captions layer and one video layer always
 * exist; graphics may sit in front of the video or behind it, sound always comes last.
 */
export const CAPTIONS_LAYER = "captions";
export const VIDEO_LAYER = "video";
/** Where generated graphics go. Directing again replaces what is here and nothing else. */
export const DIRECTOR_LAYER = "director";
export const GRAPHICS_LAYER = "graphics";
export const MUSIC_LAYER = "music";
export const EFFECTS_LAYER = "effects";

export const MAX_LAYERS = 80;

export const defaultLayers = (): Layer[] => [
  { id: CAPTIONS_LAYER, kind: "captions", name: "Captions" },
  { id: GRAPHICS_LAYER, kind: "graphics", name: "Graphics" },
  { id: DIRECTOR_LAYER, kind: "graphics", name: "AI graphics", label: "blue" },
  { id: VIDEO_LAYER, kind: "video", name: "Video" },
  { id: MUSIC_LAYER, kind: "sound", name: "Music" },
  { id: EFFECTS_LAYER, kind: "sound", name: "Sound effects" },
];

/** What a layer is tinted with until someone picks a colour for it. */
export const DEFAULT_LABEL: Record<LayerKind, Label> = { graphics: "violet", captions: "amber", video: "cyan", sound: "green" };
const ROLE_LABEL: Partial<Record<LayerRole, Label>> = { text: "blue", media: "orange", effects: "rose", voice: "grey" };
export const labelOf = (layer: Layer): Label => layer.label ?? (layer.role && ROLE_LABEL[layer.role]) ?? DEFAULT_LABEL[layer.kind];

export const ROLE_NAMES: Record<LayerRole, string> = { graphics: "Graphics", text: "Text", media: "Pictures and video", effects: "Effects", music: "Music", voice: "Voice-over", sound: "Sound" };
/** Sound sits at the bottom of the timeline, everything else is drawn. */
export const kindOfRole = (role: LayerRole): "graphics" | "sound" => (role === "music" || role === "voice" || role === "sound" ? "sound" : "graphics");

const TEXT_TYPES = new Set<OverlayType>(["text", "typewriter", "kinetic_quote", "title_card", "lower_third", "callout"]);
/** The kind of layer a graphic belongs on. Anything may be put anywhere by hand. */
export const roleOfType = (type: OverlayType): LayerRole | undefined => (type === "adjustment" ? "effects" : type === "media" || type === "broll_card" ? "media" : TEXT_TYPES.has(type) ? "text" : undefined);

type WithLayers = Pick<TimelineProject, "layers">;
export const layerById = (project: WithLayers, id: string): Layer | undefined => project.layers.find((layer) => layer.id === id);
export const layersOf = (project: WithLayers, kind: LayerKind): Layer[] => project.layers.filter((layer) => layer.kind === kind);
export const videoLayer = (project: WithLayers): Layer => project.layers.find((layer) => layer.kind === "video")!;
/** What the layers of a brand template are called inside. They are made anew with the template, so work done by hand stays off them. */
export const BRAND_PREFIX = "tpl-";
export const isBrandLayer = (layer: Pick<Layer, "id">): boolean => layer.id.startsWith(BRAND_PREFIX);
export const isLocked = (project: WithLayers, id: string): boolean => layerById(project, id)?.locked ?? false;
/** Position from the front. Used to tell what covers what. */
export const depthOf = (project: WithLayers, id: string): number => project.layers.findIndex((layer) => layer.id === id);

/** Whether a layer reaches the screen or the speakers, taking solo into account. */
export function isLayerOn(project: WithLayers, layer: Layer): boolean {
  if (layer.hidden) return false;
  const sound = layer.kind === "sound";
  const soloed = project.layers.some((other) => other.solo && (other.kind === "sound") === sound);
  // The footage stays put while a graphic is soloed, or there would be nothing to place it on.
  return !soloed || Boolean(layer.solo) || layer.kind === "video";
}

/** Whether the recorded voice is heard. */
export const isVoiceOn = (project: WithLayers): boolean => !videoLayer(project).muted && !project.layers.some((layer) => layer.kind === "sound" && layer.solo);

/** "Graphics", then "Graphics 2", "Graphics 3"… */
export function freshName(project: WithLayers, base: string): string {
  const taken = new Set(project.layers.map((layer) => layer.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}

const withLayers = (project: TimelineProject, layers: Layer[]): TimelineProject => ({ ...project, layers });

/** Where new layers go: in front of the other graphics, right above the selected layer, or behind the video. */
export const LAYER_PLACES = ["front", "above", "behind"] as const;
export type LayerPlace = (typeof LAYER_PLACES)[number];

/** The front of what is drawn: behind the captions and behind blocks of effects, which should cover what is added later. */
function homeOf(project: WithLayers, kind: "graphics" | "sound", role?: LayerRole): number {
  if (kind === "sound") return project.layers.length;
  const video = project.layers.findIndex((l) => l.kind === "video");
  const first = project.layers.findIndex((l, i) => i < video && l.kind === "graphics" && (role === "effects" || l.role !== "effects"));
  return first === -1 ? video : first;
}

/**
 * Adds an empty layer: graphics in front of the other graphics but behind the captions, sound
 * at the end. `index` puts it somewhere else.
 */
export function addLayer(project: TimelineProject, kind: "graphics" | "sound", id: string, options: { name?: string; index?: number; role?: LayerRole; label?: Label } = {}): TimelineProject {
  if (project.layers.length >= MAX_LAYERS || layerById(project, id)) return project;
  const role = options.role;
  const layer: Layer = { id, kind, name: freshName(project, options.name ?? (role ? ROLE_NAMES[role] : kind === "sound" ? "Sound" : "Graphics")), ...(role && role !== "graphics" && role !== "sound" && { role }), ...(options.label && { label: options.label }) };
  const next = [...project.layers];
  next.splice(clampIndex(project, kind, options.index ?? homeOf(project, kind, role), true), 0, layer);
  return withLayers(project, next);
}

/** Adds empty layers of one sort. The first of several is the furthest back, so they count upwards. */
export function addLayers(project: TimelineProject, role: LayerRole, ids: string[], place: LayerPlace = "front", selected?: string): TimelineProject {
  const kind = kindOfRole(role);
  return ids.reduce((next, id) => {
    const chosen = selected === undefined ? undefined : layerById(next, selected);
    const above = place === "above" && chosen && (chosen.kind === "sound") === (kind === "sound") ? depthOf(next, chosen.id) : undefined;
    return addLayer(next, kind, id, { role, index: place === "behind" && kind === "graphics" ? depthOf(next, videoLayer(next).id) + 1 : above });
  }, project);
}

/** Keeps sound after everything that is drawn. */
function clampIndex(project: WithLayers, kind: LayerKind, index: number, inserting: boolean): number {
  const visual = project.layers.filter((layer) => layer.kind !== "sound").length;
  const last = project.layers.length - (inserting ? 0 : 1);
  return kind === "sound" ? clamp(index, visual, last) : clamp(index, 0, visual - (inserting ? 0 : 1));
}

export function updateLayer(project: TimelineProject, id: string, patch: Partial<Omit<Layer, "id" | "kind">>): TimelineProject {
  const layer = layerById(project, id);
  if (!layer || Object.entries(patch).every(([key, value]) => layer[key as keyof Layer] === value)) return project;
  return withLayers(project, project.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)));
}

export function renameLayer(project: TimelineProject, id: string, name: string): TimelineProject {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 60);
  return clean ? updateLayer(project, id, { name: clean }) : project;
}

/** Moves a layer to a position in the list. Lower numbers are closer to the viewer. */
export function moveLayer(project: TimelineProject, id: string, toIndex: number): TimelineProject {
  const from = depthOf(project, id);
  if (from === -1) return project;
  const to = clampIndex(project, project.layers[from].kind, toIndex, false);
  if (to === from) return project;
  const next = [...project.layers];
  next.splice(to, 0, ...next.splice(from, 1));
  return withLayers(project, next);
}

export type LayerMove = "front" | "back" | "behind" | "ahead";
/** Where a layer would land. `behind` and `ahead` cross the video, the other two go all the way. */
export function layerTarget(project: WithLayers, id: string, where: LayerMove): number {
  const layer = layerById(project, id);
  const video = depthOf(project, videoLayer(project).id);
  const sound = layer?.kind === "sound";
  if (where === "front") return sound ? video + 1 : 0;
  if (where === "back") return project.layers.length - 1;
  // Leaving its old place first moves everything after it up by one.
  return where === "behind" ? video : depthOf(project, id) > video ? video : video - 1;
}
export const sendLayer = (project: TimelineProject, id: string, where: LayerMove): TimelineProject => moveLayer(project, id, layerTarget(project, id, where));

/** Layers whose contents another could take over. */
export const mergeTargets = (project: WithLayers, id: string): Layer[] => {
  const layer = layerById(project, id);
  return layer && canDeleteLayer(layer) && !layer.locked ? project.layers.filter((l) => l.id !== id && l.kind === layer.kind && !l.locked) : [];
};

/**
 * Moves what is on one layer to another, at the times it already has. Whatever would overlap
 * stays where it is, and a layer that ends up empty is removed.
 */
export function mergeLayers(project: TimelineProject, from: string, into: string): TimelineProject {
  if (!mergeTargets(project, from).some((l) => l.id === into)) return project;
  const move = <T extends { layer: string; startFrame: number; durationInFrames: number }>(items: T[]): T[] => {
    const there = items.filter((item) => item.layer === into);
    return items.map((item) => (item.layer !== from || there.some((o) => o.startFrame < item.startFrame + item.durationInFrames && item.startFrame < o.startFrame + o.durationInFrames) ? item : { ...item, layer: into }));
  };
  const next = { ...project, overlays: move(project.overlays), ...(project.audio && { audio: move(project.audio) }) };
  const left = [...next.overlays, ...(next.audio ?? [])].filter((item) => item.layer === from).length;
  const before = [...project.overlays, ...(project.audio ?? [])].filter((item) => item.layer === from).length;
  if (left === 0) return withLayers(next, next.layers.filter((l) => l.id !== from));
  return left === before ? project : next;
}

/** Removes layers with nothing on them. */
export function removeEmptyLayers(project: TimelineProject): TimelineProject {
  const layers = project.layers.filter((layer) => !canDeleteLayer(layer) || layerItems(project, layer).length > 0);
  return layers.length === project.layers.length ? project : withLayers(project, layers);
}

/** The same change on every layer it makes sense for, such as folding or unlocking all of them. */
export function updateLayers(project: TimelineProject, patch: Partial<Pick<Layer, "folded" | "hidden" | "locked" | "solo" | "height">>, only: (layer: Layer) => boolean = () => true): TimelineProject {
  const layers = project.layers.map((layer) => (only(layer) && Object.entries(patch).some(([key, value]) => layer[key as keyof Layer] !== value) ? { ...layer, ...patch } : layer));
  return layers.every((layer, i) => layer === project.layers[i]) ? project : withLayers(project, layers);
}

export const canDeleteLayer = (layer: Layer): boolean => layer.kind === "graphics" || layer.kind === "sound";

/** Removes a layer and everything on it. Captions and video always stay. */
export function deleteLayer(project: TimelineProject, id: string): TimelineProject {
  const layer = layerById(project, id);
  if (!layer || !canDeleteLayer(layer)) return project;
  return {
    ...project,
    layers: project.layers.filter((l) => l.id !== id),
    overlays: project.overlays.filter((o) => o.layer !== id),
    ...(project.audio && { audio: project.audio.filter((a) => a.layer !== id) }),
  };
}

/** Copies a layer with its content, and puts the copy directly in front. */
export function duplicateLayer(project: TimelineProject, id: string, newId: string, newItemId: () => string): TimelineProject {
  const layer = layerById(project, id);
  if (!layer || !canDeleteLayer(layer) || project.layers.length >= MAX_LAYERS) return project;
  const at = depthOf(project, id);
  const copy: Layer = { ...layer, id: newId, name: freshName(project, `${layer.name} copy`), solo: undefined };
  return {
    ...project,
    layers: project.layers.toSpliced(layer.kind === "sound" ? at + 1 : at, 0, copy),
    overlays: [...project.overlays, ...project.overlays.filter((o) => o.layer === id).map((o) => ({ ...o, id: newItemId(), layer: newId }))].sort((a, b) => a.startFrame - b.startFrame),
    ...(project.audio && { audio: [...project.audio, ...project.audio.filter((a) => a.layer === id).map((a) => ({ ...a, id: newItemId(), layer: newId }))].sort((a, b) => a.startFrame - b.startFrame) }),
  };
}

export const layerItems = (project: Pick<TimelineProject, "overlays" | "audio" | "captions" | "aRollSegments">, layer: Layer) => {
  switch (layer.kind) {
    case "graphics":
      return project.overlays.filter((o) => o.layer === layer.id);
    case "sound":
      return (project.audio ?? []).filter((a) => a.layer === layer.id);
    case "captions":
      return project.captions;
    case "video":
      return project.aRollSegments;
  }
};

/**
 * Makes the layer list sound: one captions and one video layer, unique ids, sound last, and a
 * layer for every item that names one. Returns the same project when nothing was wrong.
 */
export function normalizeLayers<P extends Pick<TimelineProject, "layers" | "overlays" | "audio">>(project: P): P {
  const seen = new Set<string>();
  const singles = new Set<LayerKind>();
  const kept = project.layers.filter((layer) => {
    if (seen.has(layer.id) || ((layer.kind === "captions" || layer.kind === "video") && singles.has(layer.kind))) return false;
    seen.add(layer.id);
    singles.add(layer.kind);
    return true;
  });
  const graphicsIds = new Set(kept.filter((l) => l.kind === "graphics").map((l) => l.id));
  const soundIds = new Set(kept.filter((l) => l.kind === "sound").map((l) => l.id));
  const missing = (ids: Iterable<string>, known: Set<string>) => [...new Set(ids)].filter((id) => !known.has(id) && !seen.has(id));

  const layers = [...kept];
  if (!singles.has("captions")) layers.unshift({ id: CAPTIONS_LAYER, kind: "captions", name: "Captions" });
  if (!singles.has("video")) {
    const firstSound = layers.findIndex((l) => l.kind === "sound");
    layers.splice(firstSound === -1 ? layers.length : firstSound, 0, { id: VIDEO_LAYER, kind: "video", name: "Video" });
  }
  const captionsAt = layers.findIndex((l) => l.kind === "captions");
  const lostGraphics = missing(project.overlays.map((o) => o.layer), graphicsIds);
  layers.splice(captionsAt + 1, 0, ...lostGraphics.map((id, i): Layer => ({ id, kind: "graphics", name: freshName({ layers }, i === 0 ? "Graphics" : `Graphics ${i + 1}`) })));
  const lostSound = missing((project.audio ?? []).map((a) => a.layer), soundIds);
  layers.push(...lostSound.map((id): Layer => ({ id, kind: "sound", name: freshName({ layers }, "Sound") })));

  const ordered = [...layers.filter((l) => l.kind !== "sound"), ...layers.filter((l) => l.kind === "sound")];
  const same = ordered.length === project.layers.length && ordered.every((layer, i) => layer === project.layers[i]);
  return same ? project : { ...project, layers: ordered };
}
