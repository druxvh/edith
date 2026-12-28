import type { AudioBlock, Layer, TimelineProject } from "../../types/timeline";
import { byStart, MIN_BLOCK_FRAMES, nearestRoom, nearestStart, overlaps, trimBounds, type Edge } from "./blocks";
import { addLayer, EFFECTS_LAYER, isBrandLayer, isLayerOn, isLocked, layerById, layersOf, MUSIC_LAYER } from "./layers";
import { chaptersOf } from "./chapters";
import { turnsOf } from "./rounds";
import { clamp } from "./time";

/** Manual edits to music and sound effects. */

const onLayer = (project: TimelineProject, layer: string) => (project.audio ?? []).filter((a) => a.layer === layer);

export type NewSound = Pick<AudioBlock, "name" | "src" | "sourceDurationInFrames"> &
  Partial<Pick<AudioBlock, "volume" | "fadeInFrames" | "fadeOutFrames" | "duck" | "sourceStartFrame" | "repeat" | "turns" | "template">> & { durationInFrames?: number };

/** Music and effects have a layer of their own to start with; when it is busy or gone, any free one does. */
function layerFor(project: TimelineProject, kind: "music" | "effect", from: number, to: number): Layer | undefined {
  const free = (layer: Layer) => !layer.locked && isLayerOn(project, layer) && !onLayer(project, layer.id).some((a) => overlaps(a, from, to));
  const home = layerById(project, kind === "music" ? MUSIC_LAYER : EFFECTS_LAYER);
  if (home && free(home)) return home;
  const wanted = kind === "music" ? "music" : "sound";
  const others = layersOf(project, "sound").filter((layer) => layer.id !== MUSIC_LAYER && layer.id !== EFFECTS_LAYER && !isBrandLayer(layer) && free(layer));
  return others.find((layer) => layer.role === wanted) ?? others.find((layer) => layer.role === undefined);
}

export interface AddSoundOptions {
  layer?: string;
  /** Id for the layer that is made when every other one is busy. */
  newLayer?: string;
}

export function addAudio(project: TimelineProject, sound: NewSound, atFrame: number, id: string, options: AddSoundOptions = {}): TimelineProject | null {
  const total = project.durationInFrames;
  const { durationInFrames: asked, sourceStartFrame = 0, ...rest } = sound;
  const length = Math.min(asked ?? sound.sourceDurationInFrames - sourceStartFrame, total);
  const least = Math.min(length, MIN_BLOCK_FRAMES);
  const place = (to: TimelineProject, layer: string, spot: { startFrame: number; durationInFrames: number }): TimelineProject => ({
    ...to,
    audio: [...(to.audio ?? []), { volume: 1, fadeInFrames: 0, fadeOutFrames: 0, ...rest, sourceStartFrame, id, layer, ...spot }].sort(byStart),
  });
  if (options.layer !== undefined) {
    const spot = nearestRoom(onLayer(project, options.layer), atFrame, length, least, total);
    return spot && place(project, options.layer, spot);
  }
  const startFrame = clamp(Math.round(atFrame), 0, total - least);
  const spot = { startFrame, durationInFrames: Math.min(length, total - startFrame) };
  const music = sound.duck !== undefined || length > 15 * project.fps;
  const open = layerFor(project, music ? "music" : "effect", startFrame, startFrame + spot.durationInFrames);
  if (open) return place(project, open.id, spot);
  const newLayer = options.newLayer ?? `layer-${id}`;
  const grown = addLayer(project, "sound", newLayer, { name: undefined });
  return grown === project ? null : place(grown, newLayer, spot);
}

/** Puts a recorded voice on a voice-over layer with room at exactly that time, and makes one when there is none. */
export function addVoice(project: TimelineProject, sound: NewSound, atFrame: number, ids: { block: string; layer: string }, preferred?: string): TimelineProject | null {
  const end = atFrame + (sound.durationInFrames ?? sound.sourceDurationInFrames);
  const voices = layersOf(project, "sound").filter((layer) => layer.role === "voice" && !layer.locked && isLayerOn(project, layer) && !onLayer(project, layer.id).some((a) => overlaps(a, atFrame, end)));
  const home = voices.find((layer) => layer.id === preferred) ?? voices[0];
  if (home) return addAudio(project, sound, atFrame, ids.block, { layer: home.id });
  const grown = addLayer(project, "sound", ids.layer, { role: "voice" });
  return grown === project ? null : addAudio(grown, sound, atFrame, ids.block, { layer: ids.layer });
}

export const updateAudio = (project: TimelineProject, id: string, patch: Partial<Pick<AudioBlock, "volume" | "fadeInFrames" | "fadeOutFrames" | "duck" | "name" | "turns">>): TimelineProject => ({
  ...project,
  audio: project.audio?.map((a) => (a.id === id ? { ...a, ...patch } : a)),
});

export function moveAudio(project: TimelineProject, id: string, startFrame: number, layer?: string): TimelineProject {
  const block = project.audio?.find((a) => a.id === id);
  if (!block) return project;
  const usable = layer !== undefined && layerById(project, layer)?.kind === "sound" && !isLocked(project, layer);
  const target = usable ? layer : block.layer;
  const start = nearestStart(onLayer(project, target), id, Math.round(startFrame), block.durationInFrames, project.durationInFrames);
  if (start === null || (start === block.startFrame && target === block.layer)) return project;
  return { ...project, audio: project.audio!.map((a) => (a.id === id ? { ...a, startFrame: start, layer: target } : a)).sort(byStart) };
}

export function trimAudio(project: TimelineProject, id: string, edge: Edge, frame: number): TimelineProject {
  const block = project.audio?.find((a) => a.id === id);
  if (!block) return project;
  // A sound that starts over is as long as it needs to be.
  const earliest = block.repeat ? 0 : block.startFrame - block.sourceStartFrame;
  const latest = block.repeat ? project.durationInFrames : earliest + block.sourceDurationInFrames;
  const bounds = trimBounds(onLayer(project, block.layer), block, edge, clamp(frame, earliest, latest), project.durationInFrames);
  const moved = block.sourceStartFrame + bounds.startFrame - block.startFrame;
  const sourceStartFrame = block.repeat ? ((moved % block.sourceDurationInFrames) + block.sourceDurationInFrames) % block.sourceDurationInFrames : moved;
  return { ...project, audio: project.audio!.map((a) => (a.id === id ? { ...a, ...bounds, sourceStartFrame, lasts: undefined } : a)) };
}

/** Cuts a sound in two that play on without a gap. */
export function splitAudio(project: TimelineProject, id: string, frame: number, newId: string): TimelineProject {
  const block = project.audio?.find((a) => a.id === id);
  if (!block) return project;
  const offset = Math.round(frame) - block.startFrame;
  if (offset < MIN_BLOCK_FRAMES || block.durationInFrames - offset < MIN_BLOCK_FRAMES) return project;
  const into = block.sourceStartFrame + offset;
  const first = { ...block, lasts: undefined, durationInFrames: offset, fadeOutFrames: 0 };
  const second = { ...block, lasts: undefined, id: newId, startFrame: block.startFrame + offset, durationInFrames: block.durationInFrames - offset, sourceStartFrame: block.repeat ? into % block.sourceDurationInFrames : into, fadeInFrames: 0 };
  return { ...project, audio: project.audio!.flatMap((a) => (a.id === id ? [first, block.turns ? takenOver(project, block, second, offset) : second] : [a])) };
}

/** The second half of music that changes with the chapters goes on with the track that was playing there. */
function takenOver(project: TimelineProject, block: AudioBlock, second: AudioBlock, offset: number): AudioBlock {
  const turns = turnsOf(block, chaptersOf(project).map((c) => c.from));
  const i = turns.findLastIndex((turn) => turn.from <= offset);
  const own = { name: block.name, src: block.src, sourceDurationInFrames: block.sourceDurationInFrames, level: 1 };
  const all = [own, ...block.turns!];
  const [now, ...next] = all.map((_, k) => all[(i + k) % all.length]);
  const level = now.level ?? 1;
  const into = turns[i].trim + offset - turns[i].from;
  return { ...second, name: now.name, src: now.src, sourceDurationInFrames: now.sourceDurationInFrames, sourceStartFrame: block.repeat ? into % now.sourceDurationInFrames : into, volume: clamp(block.volume * level, 0, 2), turns: next.map((t) => ({ ...t, level: clamp((t.level ?? 1) / (level || 1), 0, 4) })) };
}

/** Copies a sound with its settings, on its own layer when there is room at that time. */
export function duplicateAudio(project: TimelineProject, source: AudioBlock, atFrame: number, id: string): TimelineProject | null {
  const { id: _id, startFrame: _start, lasts: _lasts, template: _template, layer, ...rest } = source;
  const from = Math.round(atFrame);
  const free = layerById(project, layer) && !isLocked(project, layer) && from + source.durationInFrames <= project.durationInFrames && !onLayer(project, layer).some((a) => overlaps(a, from, from + source.durationInFrames));
  return addAudio(project, rest, atFrame, id, free ? { layer } : {});
}

/** Lets a sound start over when it ends, or stops it from doing so and cuts it to what it has. */
export function setRepeat(project: TimelineProject, id: string, repeat: boolean): TimelineProject {
  return {
    ...project,
    audio: project.audio?.map((a) => (a.id !== id ? a : repeat ? { ...a, repeat: true } : { ...a, repeat: undefined, turns: undefined, lasts: undefined, durationInFrames: Math.min(a.durationInFrames, a.sourceDurationInFrames - a.sourceStartFrame) })),
  };
}
