import { toast } from "sonner";
import { reveal, targetSegment } from "@/components/studio/actions";
import * as edit from "@/lib/edl/edit";
import { layerById, videoLayer } from "@/lib/edl/layers";
import type { EffectTemplate } from "@/lib/library/effects";
import { blockLabel, shorten } from "@/lib/library/names";
import { newId } from "@/lib/utils";
import { useLayout } from "@/store/layout-store";
import { currentFrame, playRange, usePlaybackStore } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, selectedRefs, setUi, useUiStore, type Selection } from "@/store/ui-store";
import type { TimelineProject } from "@/types/timeline";

/** Commands for effects, shared by the library, Properties, the timeline and the picture. */

const project = () => useProjectStore.getState().project;
const effectId = () => newId("fx");

/** Where a click in the library puts an effect. */
export const EFFECT_PLACES = ["selected", "block", "video"] as const;
export type EffectPlace = (typeof EFFECT_PLACES)[number];

/** Whatever is selected that can carry effects. */
export function selectedTargets(selection: Selection = useUiStore.getState().selection): edit.EffectTarget[] {
  if (selection?.track === "layer") {
    const layer = project() && layerById(project()!, selection.id);
    return layer && layer.kind !== "sound" ? [{ on: "layer", id: selection.id }] : [];
  }
  return selectedRefs().flatMap((ref): edit.EffectTarget[] => (ref.track === "aroll" ? [{ on: "clip", id: ref.id }] : ref.track === "overlay" ? [{ on: "graphic", id: ref.id }] : []));
}

export function targetName(p: TimelineProject, target: edit.EffectTarget): string {
  if (target.on === "layer") return `Layer “${shorten(layerById(p, target.id)?.name ?? "", 20)}”`;
  return shorten(blockLabel(p, { track: target.on === "clip" ? "aroll" : "overlay", id: target.id }), 24);
}

const canCarry = (p: TimelineProject, target: edit.EffectTarget, template: EffectTemplate) => {
  const surface = edit.surfaceOf(p, target);
  // A layer of graphics is a picture as far as effects go, but it takes the ones made for graphics too.
  return template.seeds.some((seed) => edit.worksOnSurface(seed.kind, surface));
};

/** Plays the moment around a change once, so an effect is seen moving. */
function show(p: TimelineProject, from: number, to: number): void {
  if (!useLayout.getState().autoPreview || usePlaybackStore.getState().playing) return;
  playRange(from, Math.min(to - 1, from + Math.round(p.fps * 1.6)), Math.min(to - 1, from + Math.round(p.fps * 0.8)));
}

function onTargets(targets: edit.EffectTarget[], template: EffectTemplate): boolean {
  const p = project();
  const usable = p ? targets.filter((t) => canCarry(p, t, template)) : [];
  if (!p || usable.length === 0) return false;
  editProject((q) => usable.reduce((next, target) => edit.addEffects(next, target, template.seeds, effectId), q));
  if (project() === p) {
    toast("That already has as many effects as it can hold. Remove one first.");
    return true;
  }
  const [first] = usable;
  setUi({ freshEffect: edit.effectsOf(project()!, first).at(-1)?.id ?? null });
  if (first.on === "layer") {
    select({ track: "layer", id: first.id });
    show(p, currentFrame(), p.durationInFrames);
  } else {
    const ref = { track: first.on === "clip" ? ("aroll" as const) : ("overlay" as const), id: first.id };
    if (usable.length === 1) reveal(ref);
    const block = edit.blockById(p, ref) as { startFrame: number; durationInFrames: number } | undefined;
    if (block) show(p, Math.max(block.startFrame, Math.min(currentFrame(), block.startFrame + block.durationInFrames - 2)), block.startFrame + block.durationInFrames);
  }
  return true;
}

/** Puts an effect on a block of its own, over everything behind it. */
export function addEffectBlock(template: Pick<EffectTemplate, "seeds" | "area"> & { name?: string }, options: { atFrame?: number; layer?: string; position?: { x: number; y: number }; frames?: number } = {}): boolean {
  const p = project();
  if (!p) return false;
  const at = options.atFrame ?? currentFrame();
  const id = newId("overlay");
  // A shape starts on the speaker's face, where that is known.
  const face = template.area ? edit.speakerOnScreen(p, at) : null;
  const unit = Math.min(p.width, p.height) / 1080;
  const position = options.position ?? (face === null ? undefined : { x: Math.round(((face - 0.5) * p.width) / unit), y: -90 });
  const next = edit.addAdjustment(p, template.seeds, at, { block: id, layer: newId("layer"), effect: effectId }, {
    layer: options.layer,
    durationInFrames: options.frames ?? 4 * p.fps,
    // A mix or a shape is known by its own name. One effect already has a good one.
    block: { ...(template.name && (template.area || template.seeds.length > 1) && { name: template.name }), ...(template.area && { props: { ...edit.DEFAULT_PROPS.adjustment, ...template.area } }), ...(position && { transform: { ...edit.IDENTITY, ...position } }) },
  });
  if (!next) {
    toast("There is no room for another block of effects here.");
    return false;
  }
  editProject(() => next);
  reveal({ track: "overlay", id });
  const block = next.overlays.find((o) => o.id === id)!;
  show(next, block.startFrame, block.startFrame + block.durationInFrames);
  return true;
}

const selectedEffectsLayer = (p: TimelineProject): string | undefined => {
  const { selection } = useUiStore.getState();
  const layer = selection?.track === "layer" ? layerById(p, selection.id) : undefined;
  return layer?.role === "effects" && !layer.locked ? layer.id : undefined;
};

/** Uses an effect from the library. Without a place it goes on what is selected, and otherwise on a block of its own. */
export function applyEffect(template: EffectTemplate, place: EffectPlace = useUiStore.getState().effectPlace, targets?: edit.EffectTarget[]): void {
  const p = project();
  if (!p) return;
  if (template.area) return void addEffectBlock(template, { layer: selectedEffectsLayer(p) });
  if (targets && onTargets(targets, template)) return;
  if (place === "video") {
    if (!onTargets([{ on: "layer", id: videoLayer(p).id }], template)) toast("That effect is made for graphics. Select one first.");
    return;
  }
  // A layer made for effects takes blocks of them, and not an effect on the layer itself.
  const holder = place === "selected" ? selectedEffectsLayer(p) : undefined;
  if (holder && template.on.includes("area")) return void addEffectBlock(template, { layer: holder });
  if (place === "selected" && onTargets(selectedTargets(), template)) return;
  if (template.on.includes("area")) return void addEffectBlock(template);
  // Movement cannot be put behind a block, so it goes on the clip that is showing.
  const clip = targetSegment(p);
  if (template.on.includes("picture") && clip) return void onTargets([{ on: "clip", id: clip.id }], template);
  toast("Select a graphic on the timeline first, then choose this effect.");
}

export function copyEffects(target: edit.EffectTarget): void {
  const p = project();
  if (!p) return;
  const effects = edit.effectsOf(p, target).map(({ id: _id, ...seed }) => seed);
  if (effects.length === 0) return;
  setUi({ effectClipboard: effects });
  toast(effects.length === 1 ? "Copied 1 effect" : `Copied ${effects.length} effects`);
}

export function pasteEffects(targets: edit.EffectTarget[] = selectedTargets()): void {
  const { effectClipboard } = useUiStore.getState();
  if (!effectClipboard || targets.length === 0) return;
  editProject((p) => targets.reduce((next, target) => edit.addEffects(next, target, effectClipboard, effectId), p), { label: targets.length === 1 ? "Pasted effects" : `Pasted effects on ${targets.length} items` });
}

export const everyClipLike = (id: string) => editProject((p) => edit.effectsOnEveryClip(p, id, effectId), { label: "Used the same effects on every clip" });
