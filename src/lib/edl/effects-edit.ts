import { worksOn } from "../../remotion/effects";
import type { Surface } from "../../remotion/effects/define";
import { MAX_EFFECTS, type Effect, type Layer, type OverlayBlock, type Param, type TimelineProject } from "../../types/timeline";
import { layerById, layersOf, addLayer, isLayerOn, moveLayer, depthOf } from "./layers";
import { addOverlay, DEFAULT_PROPS, framingAt, patchSegment, updateOverlay, type NewOverlay } from "./overlays";
import { speedOf } from "./segments";
import { stageAt } from "./stage";
import { centreOn, followsSpeaker, subjectAt } from "./subject";
import { clamp } from "./time";

/** Edits to effects, wherever they sit. Pure functions from project to project, like every other edit. */

export interface EffectTarget {
  on: "clip" | "graphic" | "layer";
  id: string;
}
/** An effect without its id, as the library and the clipboard hold it. */
export type EffectSeed = Omit<Effect, "id" | "amount" | "params"> & { amount?: number; params?: Record<string, Param> };

/** One and the same empty list, so that asking twice gives the same answer and nothing draws again for it. */
const NONE: Effect[] = [];
export function effectsOf(project: TimelineProject, { on, id }: EffectTarget): Effect[] {
  if (on === "clip") return project.aRollSegments.find((s) => s.id === id)?.effects ?? NONE;
  if (on === "graphic") return project.overlays.find((o) => o.id === id)?.effects ?? NONE;
  return layerById(project, id)?.effects ?? NONE;
}

/** What the target counts as when asking whether an effect works on it. */
export function surfaceOf(project: TimelineProject, { on, id }: EffectTarget): Surface {
  if (on !== "graphic") return "picture";
  return project.overlays.find((o) => o.id === id)?.type === "adjustment" ? "area" : "graphic";
}

function setEffects(project: TimelineProject, target: EffectTarget, change: (effects: Effect[]) => Effect[]): TimelineProject {
  const before = effectsOf(project, target);
  const next = change(before);
  if (next === before) return project;
  const effects = next.length > 0 ? next : undefined;
  if (target.on === "clip") return patchSegment(project, target.id, (s) => ({ ...s, effects }));
  if (target.on === "graphic") return updateOverlay(project, target.id, (o) => ({ ...o, effects }) as OverlayBlock);
  return { ...project, layers: project.layers.map((l) => (l.id === target.id ? { ...l, effects } : l)) };
}

export const seedEffect = ({ amount = 1, params = {}, ...seed }: EffectSeed, id: string): Effect => ({ ...seed, id, amount, params });

/** Adds effects after the ones already there. Any that cannot work on the target are left out. */
export function addEffects(project: TimelineProject, target: EffectTarget, seeds: EffectSeed[], newId: () => string): TimelineProject {
  const surface = surfaceOf(project, target);
  const fits = seeds.filter((seed) => worksOn(seed.kind, surface));
  return setEffects(project, target, (effects) => (fits.length === 0 || effects.length >= MAX_EFFECTS ? effects : [...effects, ...fits.map((seed) => seedEffect(seed, newId()))].slice(0, MAX_EFFECTS)));
}

export const updateEffect = (project: TimelineProject, target: EffectTarget, id: string, patch: Partial<Omit<Effect, "id" | "params">>): TimelineProject =>
  setEffects(project, target, (effects) => effects.map((e) => (e.id === id ? { ...e, ...patch } : e)));

/** Changes one effect with a function, settings and all. */
export const changeEffect = (project: TimelineProject, target: EffectTarget, id: string, change: (effect: Effect) => Effect): TimelineProject => setEffects(project, target, (effects) => effects.map((e) => (e.id === id ? change(e) : e)));

export const setEffectParam = (project: TimelineProject, target: EffectTarget, id: string, key: string, value: Param): TimelineProject =>
  setEffects(project, target, (effects) => effects.map((e) => (e.id === id ? { ...e, params: { ...e.params, [key]: value } } : e)));

/** Every setting back to how the effect comes, keeping its place in the stack. */
export const resetEffect = (project: TimelineProject, target: EffectTarget, id: string): TimelineProject =>
  setEffects(project, target, (effects) => effects.map((e) => (e.id === id ? { id, kind: e.kind, amount: 1, params: {} } : e)));

export const removeEffect = (project: TimelineProject, target: EffectTarget, id: string): TimelineProject => setEffects(project, target, (effects) => effects.filter((e) => e.id !== id));
export const clearEffects = (project: TimelineProject, target: EffectTarget): TimelineProject => setEffects(project, target, (effects) => (effects.length > 0 ? [] : effects));

/** Effects run from top to bottom, so their order changes the result. */
export const moveEffect = (project: TimelineProject, target: EffectTarget, id: string, by: number): TimelineProject =>
  setEffects(project, target, (effects) => {
    const from = effects.findIndex((e) => e.id === id);
    const to = clamp(from + by, 0, effects.length - 1);
    if (from === -1 || from === to) return effects;
    const next = [...effects];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  });

/** Gives every clip the same effects as this one. */
export function effectsOnEveryClip(project: TimelineProject, id: string, newId: () => string): TimelineProject {
  const effects = effectsOf(project, { on: "clip", id });
  return { ...project, aRollSegments: project.aRollSegments.map((s) => (s.id === id ? s : { ...s, effects: effects.length > 0 ? effects.map((e) => ({ ...e, id: newId() })) : undefined })) };
}

/** Where the speaker is on screen at a frame of the video, from 0 to 1 across, or null when nobody was found. */
export function speakerOnScreen(project: TimelineProject, frame: number): number | null {
  const segment = project.aRollSegments.find((s) => frame >= s.startFrame && frame < s.startFrame + s.durationInFrames);
  if (!segment || stageAt(project, frame) !== "full") return null;
  const at = frame - segment.startFrame;
  const x = subjectAt(project.subject, (segment.sourceStartFrame + at * speedOf(segment)) / project.fps);
  if (x === null) return null;
  const frameAspect = project.width / project.height;
  const sourceAspect = project.sourceAspect ?? 16 / 9;
  const { zoom, focusX } = framingAt(segment, at);
  // Shown whole, the picture may be narrower than the frame. Cropped, only a part of it is there.
  const wide = project.fit === "fit" ? Math.min(1, sourceAspect / frameAspect) : 1;
  const shown = project.fit === "fit" ? 1 : Math.min(1, frameAspect / sourceAspect);
  const follows = followsSpeaker(project, segment);
  const slide = follows ? centreOn(x, shown * sourceAspect, sourceAspect) : focusX;
  const inBox = (x - slide * (1 - shown)) / shown;
  const zoomed = follows ? inBox : focusX + (inBox - focusX) * zoom;
  return clamp(0.5 + ((segment.mirrored ? 1 - zoomed : zoomed) - 0.5) * wide, 0, 1);
}

/** Layers that blocks of effects go on, in front of the other graphics and behind the captions. */
const effectsLayers = (project: TimelineProject): Layer[] => layersOf(project, "graphics").filter((layer) => layer.role === "effects" && !layer.locked && isLayerOn(project, layer));

/**
 * Puts effects on a block of their own, which changes everything behind it while it lasts. It
 * goes on an effects layer with room at exactly that time, and one is made when there is none.
 */
export function addAdjustment(
  project: TimelineProject,
  seeds: EffectSeed[],
  atFrame: number,
  ids: { block: string; layer: string; effect: () => string },
  options: { durationInFrames?: number; layer?: string; block?: Partial<Omit<Extract<NewOverlay, { type: "adjustment" }>, "type">> } = {},
): TimelineProject | null {
  const effects = seeds.filter((seed) => worksOn(seed.kind, "area")).map((seed) => seedEffect(seed, ids.effect()));
  if (effects.length === 0) return null;
  const from = clamp(Math.round(atFrame), 0, project.durationInFrames - project.fps);
  const length = Math.min(options.durationInFrames ?? 4 * project.fps, project.durationInFrames - from);
  const free = (id: string) => !project.overlays.some((o) => o.layer === id && o.startFrame < from + length && from < o.startFrame + o.durationInFrames);
  const template = { type: "adjustment", ...options.block, props: { ...DEFAULT_PROPS.adjustment, ...options.block?.props }, effects } as NewOverlay;
  const layers = effectsLayers(project);
  const layer = options.layer ?? layers.findLast(({ id }) => free(id))?.id;
  if (layer !== undefined) return addOverlay(project, template, from, ids.block, { durationInFrames: length, layer });

  let next = addLayer(project, "graphics", ids.layer, { role: "effects" });
  if (next === project) return null;
  // In front of the effects there already, or else right behind the captions, so that words stay readable.
  const front = layers[0] ? depthOf(next, layers[0].id) : next.layers.findIndex((l) => l.kind === "captions") + 1;
  next = moveLayer(next, ids.layer, front > depthOf(next, ids.layer) ? front - 1 : front);
  return addOverlay(next, template, from, ids.block, { durationInFrames: length, layer: ids.layer });
}

export { worksOn as worksOnSurface };
