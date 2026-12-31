import type { ARollSegment, FramingKey, Keyframe, OverlayBlock, OverlayProps, OverlayType, Param, TimelineProject, Transform, TransformKey } from "../../types/timeline";
import { clipKeys, removeKey, setKey, shiftKeys, valueAt } from "./animate";
import { byStart, MIN_BLOCK_FRAMES, nearestRoom, nearestStart, overlaps, trimBounds, type Edge } from "./blocks";
import { addLayer, depthOf, DIRECTOR_LAYER, isBrandLayer, isLayerOn, isLocked, layerById, layersOf, roleOfType, videoLayer } from "./layers";
import { clamp } from "./time";
import { coversByItself, isTalkedOver } from "./visibility";

/**
 * Manual edits to graphics, as pure functions from project to project. Unlike the AI sanitizer
 * these do not enforce the four-second gap: a person may place graphics as close as they like,
 * but blocks on one layer can never overlap or leave the video.
 */

export const DEFAULT_PROPS: { [T in OverlayType]: OverlayProps<T> } = {
  stat_counter: { value: 100, suffix: "%", label: "What this measures" },
  bar_chart: {
    title: "Compare values",
    items: [
      { label: "First", value: 24 },
      { label: "Second", value: 48 },
      { label: "Third", value: 72 },
    ],
  },
  donut_chart: { title: "Share of total", percentage: 50, label: "What this is a share of" },
  lower_third: { heading: "Full name", subheading: "Role, company" },
  progress_steps: { title: "How it works", steps: ["First step", "Second step", "Third step"], activeIndex: 2 },
  kinetic_quote: { quote: "The one line people should remember", accentWord: "remember" },
  broll_card: { title: "Supporting visual", caption: "Add an image or keep the title" },
  title_card: { eyebrow: "Chapter one", title: "Your title here", subtitle: "A short line that sets it up" },
  text: { text: "Your text", size: 84, align: "center", font: "heading", background: "none", shadow: true },
  line_chart: {
    title: "Growth over time",
    points: [
      { label: "Q1", value: 12 },
      { label: "Q2", value: 19 },
      { label: "Q3", value: 31 },
      { label: "Q4", value: 48 },
    ],
  },
  comparison: { title: "Before and after", before: { label: "Before", value: 14 }, after: { label: "After", value: 3 } },
  checklist: { title: "What you need", items: ["First thing", "Second thing", "Third thing"], mark: "check" },
  callout: { text: "Look here", arrow: "down" },
  social: { platform: "Instagram", handle: "@yourname", action: "Follow" },
  message: { name: "Alex", text: "This changed how our whole team works.", side: "left" },
  countdown: { from: 3 },
  typewriter: { text: "Typed out, one letter at a time" },
  media: { kind: "image", fit: "card", width: 0.36 },
  annotation: { shape: "circle", width: 360, height: 220, thickness: 10 },
  motion: { kind: "text_reveal", params: {} },
  adjustment: { area: "frame", width: 520, height: 520, feather: 40, fadeInFrames: 0, fadeOutFrames: 0 },
};

export type NewOverlay = {
  [T in OverlayType]: { type: T; props: OverlayProps<T> } & Partial<Pick<OverlayBlock, "name" | "placement" | "motion" | "transform" | "style" | "keyframes" | "stage" | "effects" | "template">>;
}[OverlayType];

const onLayer = (project: TimelineProject, layer: string) => project.overlays.filter((o) => o.layer === layer);
const BESIDE = new Set<OverlayType>(["stat_counter", "bar_chart", "line_chart", "donut_chart", "progress_steps", "broll_card", "comparison", "checklist", "message", "social"]);
const defaultPlacement = (type: OverlayType) => (type === "lower_third" ? "left" : BESIDE.has(type) ? "right" : "center");

/**
 * The layer a new graphic goes on so that it can be seen: in front of everything on screen at
 * that time, but no further forward than needed. Null when that takes a new layer, at `index` if it matters.
 *
 * A logo or a bar that a template keeps on is not in the way: a graphic goes behind it, so that it stays
 * in sight. Only what fills the whole picture goes in front, or the logo would be on it as well.
 *
 * A map or a 360° view stands in for the footage while the talk goes on, so it goes under the captions.
 */
function layerInFront(project: TimelineProject, block: NewOverlay, from: number, to: number): { layer: string | null; index?: number } {
  const role = roleOfType(block.type);
  const covers = coversByItself(block);
  const captions = project.layers.findIndex((layer) => layer.kind === "captions");
  const under = isTalkedOver(block) && captions !== -1;
  const inFrontOfVideo = layersOf(project, "graphics").filter((layer) => depthOf(project, layer.id) < depthOf(project, videoLayer(project).id) && (!under || depthOf(project, layer.id) > captions));
  // Effects hide nothing, so what is added goes behind them and they work on it as well.
  const frontmost = inFrontOfVideo.findIndex((layer) => onLayer(project, layer.id).some((o) => o.type !== "adjustment" && (covers || !(o.lasts && o.template)) && overlaps(o, from, to)));
  const open = inFrontOfVideo
    .slice(0, frontmost === -1 ? undefined : frontmost)
    // The director's layer is replaced when it directs again, so hand-placed work stays off it.
    .filter((layer) => !layer.locked && isLayerOn(project, layer) && layer.id !== DIRECTOR_LAYER && !isBrandLayer(layer) && layer.name !== (covers ? undefined : FULL_SCREEN) && (!layer.role || layer.role === role));
  const layer = (open.findLast((l) => role && l.role === role) ?? open.at(-1))?.id ?? null;
  if (under) return { layer, index: captions + 1 };
  const branded = inFrontOfVideo.slice(0, Math.max(0, frontmost)).some(isBrandLayer);
  return { layer, index: branded && !covers ? depthOf(project, inFrontOfVideo[frontmost].id) : undefined };
}
/** Where graphics that fill the picture go when a template keeps a logo in front of all the others. */
const FULL_SCREEN = "Full screen";

export interface AddOptions {
  durationInFrames?: number;
  /** Puts it on this layer, sliding to the nearest gap if the spot is taken. */
  layer?: string;
  /** Id for the layer that is made when nothing in front is free. */
  newLayer?: string;
}

/** Adds a graphic. Null means there is no room for it, which only happens on a layer that was asked for. */
export function addOverlay(project: TimelineProject, block: NewOverlay | OverlayType, atFrame: number, id: string, options: AddOptions = {}): TimelineProject | null {
  const template = typeof block === "string" ? ({ type: block, props: DEFAULT_PROPS[block] } as NewOverlay) : block;
  const { durationInFrames: total, fps } = project;
  const wanted = Math.min(total, options.durationInFrames ?? 4 * fps);
  const least = Math.min(fps, wanted);
  const place = (to: TimelineProject, layer: string, spot: { startFrame: number; durationInFrames: number }): TimelineProject => ({
    ...to,
    overlays: [...to.overlays, { placement: defaultPlacement(template.type), ...template, id, layer, ...spot } as OverlayBlock].sort(byStart),
  });

  if (options.layer !== undefined) {
    const spot = nearestRoom(onLayer(project, options.layer), atFrame, wanted, least, total);
    return spot && place(project, options.layer, spot);
  }
  const startFrame = clamp(Math.round(atFrame), 0, total - least);
  const spot = { startFrame, durationInFrames: Math.min(wanted, total - startFrame) };
  const { layer: open, index } = layerInFront(project, template, startFrame, startFrame + spot.durationInFrames);
  if (open) return place(project, open, spot);

  const newLayer = options.newLayer ?? `layer-${id}`;
  const grown = addLayer(project, "graphics", newLayer, { index, ...(isTalkedOver(template) ? { name: "Maps" } : project.layers.some(isBrandLayer) && coversByItself(template) && { name: FULL_SCREEN }) });
  if (grown !== project) return place(grown, newLayer, spot);
  // Out of layers. Better a little early or late than not at all.
  for (const layer of layersOf(project, "graphics")) {
    const room = nearestRoom(onLayer(project, layer.id), atFrame, wanted, least, total);
    if (room) return place(project, layer.id, room);
  }
  return null;
}

export function updateOverlay(project: TimelineProject, id: string, update: (overlay: OverlayBlock) => OverlayBlock): TimelineProject {
  return { ...project, overlays: project.overlays.map((o) => (o.id === id ? update(o) : o)) };
}

export function moveOverlay(project: TimelineProject, id: string, startFrame: number, layer?: string): TimelineProject {
  const overlay = project.overlays.find((o) => o.id === id);
  if (!overlay) return project;
  const usable = layer !== undefined && layerById(project, layer)?.kind === "graphics" && !isLocked(project, layer);
  const target = usable ? layer : overlay.layer;
  const start = nearestStart(onLayer(project, target), id, Math.round(startFrame), overlay.durationInFrames, project.durationInFrames);
  if (start === null || (start === overlay.startFrame && target === overlay.layer)) return project;
  return { ...project, overlays: project.overlays.map((o) => (o.id === id ? { ...o, startFrame: start, layer: target } : o)).sort(byStart) };
}

export function trimOverlay(project: TimelineProject, id: string, edge: Edge, frame: number): TimelineProject {
  return updateOverlay(project, id, (overlay) => {
    const bounds = trimBounds(onLayer(project, overlay.layer), overlay, edge, frame, project.durationInFrames);
    const keyframes = clipKeys(shiftKeys(overlay.keyframes, bounds.startFrame - overlay.startFrame), bounds.durationInFrames);
    // Given an end by hand, it no longer lasts from one end of the video to the other.
    return { ...overlay, ...bounds, lasts: undefined, ...(overlay.keyframes && { keyframes }) };
  });
}

/** Copies a graphic with all its settings, on its own layer when there is room at that time. */
export function duplicateOverlay(project: TimelineProject, source: OverlayBlock, atFrame: number, id: string): TimelineProject | null {
  const { id: _id, startFrame: _start, lasts: _lasts, template: _template, durationInFrames, layer, ...rest } = source;
  const from = Math.round(atFrame);
  const free = layerById(project, layer) && !isLocked(project, layer) && from + durationInFrames <= project.durationInFrames && !onLayer(project, layer).some((o) => overlaps(o, from, from + durationInFrames));
  return addOverlay(project, rest as NewOverlay, atFrame, id, { durationInFrames, ...(free && { layer }) });
}

/** Swaps what a graphic is, keeping when it plays, where it sits and what it is called. */
export function replaceOverlay(project: TimelineProject, id: string, block: NewOverlay): TimelineProject {
  return updateOverlay(project, id, ({ startFrame, durationInFrames, layer, name, transform, keyframes }) => ({
    placement: defaultPlacement(block.type), ...block, id, startFrame, durationInFrames, layer, name, ...(transform && { transform }), ...(keyframes && { keyframes }),
  }) as OverlayBlock);
}

/** Cuts a graphic in two that play on without a second entrance. */
export function splitOverlay(project: TimelineProject, id: string, frame: number, newId: string): TimelineProject {
  const overlay = project.overlays.find((o) => o.id === id);
  if (!overlay) return project;
  const offset = Math.round(frame) - overlay.startFrame;
  if (offset < MIN_BLOCK_FRAMES || overlay.durationInFrames - offset < MIN_BLOCK_FRAMES) return project;
  const still = { kind: "none" as const, durationInFrames: 1, ease: "linear" as const };
  const first = { ...overlay, lasts: undefined, durationInFrames: offset, motion: { ...overlay.motion, out: still }, keyframes: clipKeys(overlay.keyframes, offset) };
  const second = { ...overlay, lasts: undefined, id: newId, startFrame: overlay.startFrame + offset, durationInFrames: overlay.durationInFrames - offset, motion: { ...overlay.motion, in: still }, keyframes: shiftKeys(overlay.keyframes, offset) };
  return { ...project, overlays: project.overlays.flatMap((o) => (o.id === id ? [first, second] : [o])).sort(byStart) };
}

/** Changes one control of a motion graphic. */
export const setParam = (project: TimelineProject, id: string, key: string, value: Param): TimelineProject =>
  updateOverlay(project, id, (o) => (o.type === "motion" ? { ...o, props: { ...o.props, params: { ...o.props.params, [key]: value } } } : o));

/* ------------------------------------------------------------------ */
/* Position and keyframes                                              */
/* ------------------------------------------------------------------ */

export const IDENTITY: Transform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

export const transformAt = (overlay: OverlayBlock, frame: number): Transform => {
  const base = overlay.transform ?? IDENTITY;
  const { keyframes } = overlay;
  if (!keyframes) return base;
  return {
    x: valueAt(base.x, keyframes.x, frame),
    y: valueAt(base.y, keyframes.y, frame),
    scale: valueAt(base.scale, keyframes.scale, frame),
    rotation: valueAt(base.rotation, keyframes.rotation, frame),
    opacity: valueAt(base.opacity, keyframes.opacity, frame),
  };
};

export type Framing = Record<FramingKey, number>;
export const framingAt = (segment: ARollSegment, frame: number): Framing => ({
  zoom: valueAt(segment.zoom, segment.keyframes?.zoom, frame),
  focusX: valueAt(segment.focusX, segment.keyframes?.focusX, frame),
  focusY: valueAt(segment.focusY, segment.keyframes?.focusY, frame),
  rotation: valueAt(segment.rotation ?? 0, segment.keyframes?.rotation, frame),
});

const withKeys = <K extends string>(map: Partial<Record<K, Keyframe[]>> | undefined, key: K, keys: Keyframe[] | null) => {
  const { [key]: _old, ...others } = (map ?? {}) as Record<K, Keyframe[]>;
  const next = keys && keys.length > 0 ? { ...others, [key]: keys } : others;
  return Object.keys(next).length > 0 ? (next as Partial<Record<K, Keyframe[]>>) : undefined;
};

/** Sets a value the way Premiere does: a keyed property gets a key on this frame, others just change. */
export function setTransform(project: TimelineProject, id: string, patch: Partial<Transform>, frame: number): TimelineProject {
  return updateOverlay(project, id, (overlay) => {
    let { keyframes } = overlay;
    const transform = { ...(overlay.transform ?? IDENTITY) };
    for (const [key, value] of Object.entries(patch) as [TransformKey, number][]) {
      if (keyframes?.[key]) keyframes = withKeys(keyframes, key, setKey(keyframes[key], clamp(frame, 0, overlay.durationInFrames - 1), value));
      else transform[key] = value;
    }
    return { ...overlay, transform, keyframes };
  });
}

/** Turns animation on for a property (first key at this frame) or off (keeping the current value). */
export function toggleTransformKeys(project: TimelineProject, id: string, key: TransformKey, frame: number): TimelineProject {
  return updateOverlay(project, id, (overlay) => {
    const at = clamp(frame, 0, overlay.durationInFrames - 1);
    const value = transformAt(overlay, at)[key];
    const keyed = overlay.keyframes?.[key];
    return {
      ...overlay,
      transform: { ...(overlay.transform ?? IDENTITY), [key]: value },
      keyframes: withKeys(overlay.keyframes, key, keyed ? null : setKey(undefined, at, value)),
    };
  });
}

/** Replaces one property's keys. Used to add, remove, drag and re-ease them. */
export const setTransformKeys = (project: TimelineProject, id: string, key: TransformKey, keys: Keyframe[]): TimelineProject =>
  updateOverlay(project, id, (overlay) => ({ ...overlay, keyframes: withKeys(overlay.keyframes, key, keys) }));

export function resetTransform(project: TimelineProject, id: string): TimelineProject {
  return updateOverlay(project, id, ({ transform: _t, keyframes: _k, ...overlay }) => overlay as OverlayBlock);
}

export const patchSegment = (project: TimelineProject, id: string, update: (segment: ARollSegment) => ARollSegment): TimelineProject => ({
  ...project,
  aRollSegments: project.aRollSegments.map((s) => (s.id === id ? update(s) : s)),
});

export function setFraming(project: TimelineProject, id: string, patch: Partial<Framing>, frame: number): TimelineProject {
  return patchSegment(project, id, (segment) => {
    let { keyframes } = segment;
    const base: Partial<Framing> = {};
    for (const [key, value] of Object.entries(patch) as [FramingKey, number][]) {
      if (keyframes?.[key]) keyframes = withKeys(keyframes, key, setKey(keyframes[key], clamp(frame, 0, segment.durationInFrames - 1), value));
      else base[key] = value;
    }
    return { ...segment, ...base, keyframes };
  });
}

export function toggleFramingKeys(project: TimelineProject, id: string, key: FramingKey, frame: number): TimelineProject {
  return patchSegment(project, id, (segment) => {
    const at = clamp(frame, 0, segment.durationInFrames - 1);
    const value = framingAt(segment, at)[key];
    const keyed = segment.keyframes?.[key];
    return { ...segment, [key]: value, keyframes: withKeys(segment.keyframes, key, keyed ? null : setKey(undefined, at, value)) };
  });
}

export const setFramingKeys = (project: TimelineProject, id: string, key: FramingKey, keys: Keyframe[]): TimelineProject =>
  patchSegment(project, id, (segment) => ({ ...segment, keyframes: withKeys(segment.keyframes, key, keys) }));

type Animated = "overlay" | "aroll";

/** Frames of a block that hold a keyframe for any property. */
export const keyframeFrames = (block: { keyframes?: Partial<Record<string, Keyframe[]>> }): number[] =>
  [...new Set(Object.values(block.keyframes ?? {}).flatMap((keys) => keys?.map((key) => key.frame) ?? []))].sort((a, b) => a - b);

const mapAllKeys = <B extends { keyframes?: Partial<Record<string, Keyframe[]>> }>(block: B, change: (keys: Keyframe[]) => Keyframe[]): B => {
  const entries = Object.entries(block.keyframes ?? {}).map(([key, keys]) => [key, change(keys ?? [])] as const).filter(([, keys]) => keys.length > 0);
  return { ...block, keyframes: entries.length > 0 ? Object.fromEntries(entries) : undefined };
};
const onAnimated = (project: TimelineProject, track: Animated, id: string, change: (keys: Keyframe[]) => Keyframe[]): TimelineProject =>
  track === "overlay" ? updateOverlay(project, id, (o) => mapAllKeys(o, change)) : patchSegment(project, id, (s) => mapAllKeys(s, change));

/** Slides every keyframe on one frame to another. It stops short of the next one instead of replacing it. */
export function moveKeyframes(project: TimelineProject, track: Animated, id: string, from: number, to: number): TimelineProject {
  const block = (track === "overlay" ? project.overlays : project.aRollSegments).find((b) => b.id === id);
  if (!block) return project;
  const others = keyframeFrames(block).filter((frame) => frame !== from);
  const low = (others.findLast((frame) => frame < from) ?? -1) + 1;
  const high = (others.find((frame) => frame > from) ?? block.durationInFrames) - 1;
  const target = clamp(Math.round(to), low, high);
  return target === from ? project : onAnimated(project, track, id, (keys) => keys.map((key) => (key.frame === from ? { ...key, frame: target } : key)));
}

export const deleteKeyframes = (project: TimelineProject, track: Animated, id: string, frame: number): TimelineProject =>
  onAnimated(project, track, id, (keys) => removeKey(keys, frame));

export const easeKeyframes = (project: TimelineProject, track: Animated, id: string, frame: number, ease: Keyframe["ease"]): TimelineProject =>
  onAnimated(project, track, id, (keys) => keys.map((key) => (key.frame === frame ? { ...key, ease } : key)));

export { removeKey, setKey };
