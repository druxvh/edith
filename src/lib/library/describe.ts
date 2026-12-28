import { aspectOf, type BlockRef, type BlockTrack } from "../edl/edit";
import { effectName } from "../../remotion/effects";
import type { Effect, TimelineProject } from "../../types/timeline";
import { TRANSITION_NAMES } from "./transitions";
import { blockLabel, overlayKindName, shorten } from "./names";

/**
 * Says in words what an edit did, by comparing the project before and after. Working it out
 * here means every step in the history has a true name, whichever button or key caused it.
 */
export interface ChangeSummary {
  label: string;
  /** The blocks it touched, so the editor can point at them. */
  refs: BlockRef[];
}

type Block = { id: string };
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
const quoted = (text: string) => `“${shorten(text)}”`;

function compare<T extends Block>(before: readonly T[] | undefined = [], after: readonly T[] | undefined = []) {
  const old = new Map(before.map((b) => [b.id, b]));
  const now = new Set(after.map((b) => b.id));
  return {
    added: after.filter((b) => !old.has(b.id)),
    removed: before.filter((b) => !now.has(b.id)),
    changed: after.flatMap((b) => {
      const was = old.get(b.id);
      return was && was !== b && !same(was, b) ? [{ was, now: b }] : [];
    }),
  };
}
const keysOf = <T extends object>(was: T, now: T) => new Set([...Object.keys(was), ...Object.keys(now)].filter((key) => !same(was[key as keyof T], now[key as keyof T])));

/** What happened to a stack of effects, in words. */
function effectWords(before: Effect[] | undefined, after: Effect[] | undefined, target: string): string {
  const { added, removed, changed } = compare(before, after);
  if (added.length === 1 && removed.length === 0) return `Added ${effectName(added[0].kind).toLowerCase()} to ${target}`;
  if (added.length > 1) return `Added ${added.length} effects to ${target}`;
  if (removed.length === 1) return `Removed ${effectName(removed[0].kind).toLowerCase()} from ${target}`;
  if (removed.length > 1) return `Removed the effects from ${target}`;
  if (changed.length === 1) {
    const { was, now } = changed[0];
    const name = effectName(now.kind).toLowerCase();
    return was.off !== now.off ? `Switched ${name} ${now.off ? "off" : "on"} on ${target}` : `Changed ${name} on ${target}`;
  }
  return `Reordered the effects of ${target}`;
}

function describeLayers(before: TimelineProject, after: TimelineProject): ChangeSummary | null {
  const { added, removed, changed } = compare(before.layers, after.layers);
  if (added.length === 1 && removed.length === 0 && after.overlays.length <= before.overlays.length && (after.audio?.length ?? 0) <= (before.audio?.length ?? 0)) return { label: `Added layer ${quoted(added[0].name)}`, refs: [] };
  if (added.length === 1 && removed.length === 0 && added[0].name.includes(" copy")) return { label: `Duplicated layer ${quoted(before.layers.find((l) => added[0].name.startsWith(l.name))?.name ?? added[0].name)}`, refs: [] };
  if (removed.length === 1) return { label: `Deleted layer ${quoted(removed[0].name)}`, refs: [] };
  if (changed.length === 1) {
    const { was, now } = changed[0];
    const name = quoted(now.name);
    const [key] = keysOf(was, now);
    const say: Record<string, string> = {
      name: `Renamed layer ${quoted(was.name)} to ${name}`,
      hidden: now.kind === "sound" ? (now.hidden ? `Muted layer ${name}` : `Unmuted layer ${name}`) : now.hidden ? `Hid layer ${name}` : `Showed layer ${name}`,
      muted: now.muted ? "Muted the voice" : "Unmuted the voice",
      locked: now.locked ? `Locked layer ${name}` : `Unlocked layer ${name}`,
      solo: now.solo ? `Soloed layer ${name}` : `Turned off solo on ${name}`,
      label: `Changed the colour of layer ${name}`,
      opacity: `Changed the opacity of layer ${name}`,
      blend: `Changed how layer ${name} blends`,
      volume: `Changed the volume of layer ${name}`,
      height: `Resized layer ${name}`,
      folded: now.folded ? `Folded layer ${name}` : `Unfolded layer ${name}`,
      role: `Changed what layer ${name} is for`,
    };
    if (key === "effects") return { label: effectWords(was.effects, now.effects, `layer ${name}`), refs: [] };
    return { label: say[key] ?? `Changed layer ${name}`, refs: [] };
  }
  if (changed.length > 1) return { label: "Changed layers", refs: [] };
  if (added.length === 0 && before.layers !== after.layers && !same(before.layers.map((l) => l.id), after.layers.map((l) => l.id))) {
    const moved = after.layers.find((layer, i) => before.layers[i]?.id !== layer.id);
    return { label: moved ? `Moved layer ${quoted(moved.name)}` : "Moved a layer", refs: [] };
  }
  return null;
}

function describeClips(before: TimelineProject, after: TimelineProject): ChangeSummary | null {
  if (before.aRollSegments === after.aRollSegments) return null;
  const old = before.aRollSegments;
  const now = after.aRollSegments;
  const { added, removed, changed } = compare(old, now);
  const seconds = (after.durationInFrames - before.durationInFrames) / after.fps;
  const ref = (id: string): BlockRef => ({ track: "aroll", id });
  const cut = `${Math.abs(seconds).toFixed(1)} s`;
  const stills = added.filter((s) => s.still);
  if (stills.length === 1 && seconds > 0) return { label: stills[0].still!.frame === undefined ? "Added a blank clip" : "Held the picture", refs: [ref(stills[0].id)] };
  if (added.length > 0 && after.durationInFrames === before.durationInFrames) return { label: added.length === 1 ? "Split a clip" : `Split into ${plural(added.length + 1, "clip")}`, refs: added.map((s) => ref(s.id)) };
  if (seconds < 0 && (added.length > 0 || removed.length > 1)) return { label: `Cut ${cut}`, refs: [] };
  if (removed.length === 1 && added.length === 0 && seconds < 0) return { label: `Deleted ${quoted(blockLabel(before, ref(removed[0].id)))}`, refs: [] };
  if (seconds > 0 && (added.length > 0 || removed.length > 0 || changed.length > 1)) return { label: `Brought back ${cut}`, refs: [] };
  if (!same(old.map((s) => s.id), now.map((s) => s.id)) && added.length === 0 && removed.length === 0) {
    const moved = now.find((s, i) => old[i]?.id !== s.id)!;
    return { label: `Moved ${quoted(blockLabel(before, ref(moved.id)))}`, refs: [ref(moved.id)] };
  }
  const real = changed.filter(({ was, now: is }) => [...keysOf(was, is)].some((key) => key !== "startFrame"));
  if (real.length === 0) return null;
  const refs = real.map(({ now: is }) => ref(is.id));
  const target = real.length === 1 ? quoted(blockLabel(after, refs[0])) : real.length === now.length ? "every clip" : plural(real.length, "clip");
  const keys = new Set(real.flatMap(({ was, now: is }) => [...keysOf(was, is)]));
  if (keys.has("speed")) return { label: `Changed the speed of ${target}`, refs };
  if (keys.has("durationInFrames") || keys.has("sourceStartFrame")) return { label: `Trimmed ${target}`, refs };
  if (keys.has("name")) return { label: `Renamed a clip to ${target}`, refs };
  if (keys.has("effects")) return { label: effectWords(real[0].was.effects, real[0].now.effects, target), refs };
  if (keys.has("still")) return { label: `Changed the ground of ${target}`, refs };
  if (keys.has("grade")) return { label: `Changed the colour of ${target}`, refs };
  if (keys.has("move")) return { label: `Changed the camera move of ${target}`, refs };
  if (keys.has("stage")) return { label: `Changed the layout of ${target}`, refs };
  if (keys.has("volume")) return { label: `Changed the volume of ${target}`, refs };
  if (keys.has("mirrored")) return { label: `Flipped ${target}`, refs };
  if (keys.has("keyframes")) return { label: `Animated ${target}`, refs };
  return { label: `Reframed ${target}`, refs };
}

function describeOverlays(before: TimelineProject, after: TimelineProject): ChangeSummary | null {
  const { added, removed, changed } = compare(before.overlays, after.overlays);
  const ref = (id: string): BlockRef => ({ track: "overlay", id });
  if (added.length > 0 && removed.length > 0) return { label: `Replaced ${plural(removed.length, "graphic")} with ${added.length}`, refs: added.map((o) => ref(o.id)) };
  if (added.length === 1) {
    if (changed.length === 1 && changed[0].now.durationInFrames < changed[0].was.durationInFrames) return { label: `Split ${quoted(blockLabel(before, ref(changed[0].was.id)))}`, refs: [ref(added[0].id)] };
    return { label: `Added ${overlayKindName(added[0]).toLowerCase()} ${quoted(blockLabel(after, ref(added[0].id)))}`, refs: [ref(added[0].id)] };
  }
  if (added.length > 1) return { label: `Added ${plural(added.length, "graphic")}`, refs: added.map((o) => ref(o.id)) };
  if (removed.length > 0) return { label: removed.length === 1 ? `Deleted ${quoted(blockLabel(before, ref(removed[0].id)))}` : `Deleted ${plural(removed.length, "graphic")}`, refs: [] };
  if (changed.length === 0) return null;
  const refs = changed.map(({ now }) => ref(now.id));
  const target = changed.length === 1 ? quoted(blockLabel(after, refs[0])) : plural(changed.length, "graphic");
  const keys = new Set(changed.flatMap(({ was, now }) => [...keysOf(was, now)]));
  const { was, now } = changed[0];
  if (keys.has("type") || (now.type === "motion" && was.type === "motion" && now.props.kind !== was.props.kind)) return { label: `Changed ${quoted(blockLabel(before, refs[0]))} to ${overlayKindName(now).toLowerCase()}`, refs };
  if (keys.has("name")) return { label: `Renamed a graphic to ${target}`, refs };
  if (keys.has("layer")) return { label: `Moved ${target} to layer ${quoted(after.layers.find((l) => l.id === now.layer)?.name ?? "")}`, refs };
  if (keys.has("durationInFrames")) return { label: `Trimmed ${target}`, refs };
  if (keys.has("startFrame")) return { label: `Moved ${target}`, refs };
  if (keys.has("effects")) return { label: effectWords(was.effects, now.effects, target), refs };
  if (keys.has("motion")) return { label: `Changed the animation of ${target}`, refs };
  if (keys.has("keyframes")) return { label: `Animated ${target}`, refs };
  if (keys.has("transform")) return { label: `Placed ${target}`, refs };
  if (keys.has("stage")) return { label: `Changed the speaker layout for ${target}`, refs };
  if (keys.has("style")) return { label: `Recoloured ${target}`, refs };
  return { label: `Edited ${target}`, refs };
}

function describeSound(before: TimelineProject, after: TimelineProject): ChangeSummary | null {
  const { added, removed, changed } = compare(before.audio, after.audio);
  const ref = (id: string): BlockRef => ({ track: "audio", id });
  if (added.length > 0) return { label: added.length === 1 ? (changed.length === 1 ? `Split ${quoted(added[0].name)}` : `Added sound ${quoted(added[0].name)}`) : `Added ${plural(added.length, "sound")}`, refs: added.map((a) => ref(a.id)) };
  if (removed.length > 0) return { label: removed.length === 1 ? `Deleted ${quoted(removed[0].name)}` : `Deleted ${plural(removed.length, "sound")}`, refs: [] };
  if (changed.length === 0) return null;
  const refs = changed.map(({ now }) => ref(now.id));
  const target = changed.length === 1 ? quoted(changed[0].now.name) : plural(changed.length, "sound");
  const keys = new Set(changed.flatMap(({ was, now }) => [...keysOf(was, now)]));
  if (keys.has("name")) return { label: `Renamed a sound to ${target}`, refs };
  if (keys.has("layer")) return { label: `Moved ${target} to another layer`, refs };
  if (keys.has("durationInFrames")) return { label: `Trimmed ${target}`, refs };
  if (keys.has("startFrame")) return { label: `Moved ${target}`, refs };
  if (keys.has("volume")) return { label: `Changed the volume of ${target}`, refs };
  return { label: `Changed ${target}`, refs };
}

function describeCaptions(before: TimelineProject, after: TimelineProject): ChangeSummary | null {
  const { added, removed, changed } = compare(before.captions, after.captions);
  const ref = (id: string): BlockRef => ({ track: "caption", id });
  if (added.length === 1 && changed.length === 1) return { label: "Split a caption", refs: [ref(added[0].id)] };
  if (removed.length === 1 && changed.length === 1) return { label: "Joined two captions", refs: [ref(changed[0].now.id)] };
  if (added.length > 0) return { label: "Wrote the captions again", refs: [] };
  if (removed.length > 0) return { label: removed.length === 1 ? "Deleted a caption" : `Deleted ${plural(removed.length, "caption")}`, refs: [] };
  if (changed.length === 0) return null;
  const keys = new Set(changed.flatMap(({ was, now }) => [...keysOf(was, now)]));
  const refs = changed.map(({ now }) => ref(now.id));
  if (keys.has("speaker")) return { label: `Set who is speaking in ${plural(changed.length, "caption")}`, refs: [] };
  if (keys.has("startFrame") || keys.has("durationInFrames")) return { label: changed.length === 1 ? "Retimed a caption" : `Moved ${plural(changed.length, "caption")}`, refs };
  const strong = changed.length === 1 && changed[0].was.words.length === changed[0].now.words.length && changed[0].now.words.some((w, i) => w.strong !== changed[0].was.words[i].strong);
  return { label: strong ? "Emphasised a word" : "Edited a caption", refs };
}

function describeTransitions(before: TimelineProject, after: TimelineProject): ChangeSummary | null {
  const { added, removed, changed } = compare(before.transitions, after.transitions);
  const ref = (id: string): BlockRef => ({ track: "transition", id });
  const name = (p: TimelineProject, id: string) => blockLabel(p, ref(id));
  if (added.length + changed.length > 1) return { label: `Set ${plural(added.length + changed.length, "transition")}`, refs: [...added, ...changed.map((c) => c.now)].map((t) => ref(t.id)) };
  if (added.length === 1) return { label: `Added transition ${quoted(name(after, added[0].id))}`, refs: [ref(added[0].id)] };
  if (removed.length > 0) return { label: removed.length === 1 ? `Removed transition ${quoted(name(before, removed[0].id))}` : `Removed ${plural(removed.length, "transition")}`, refs: [] };
  if (changed.length === 0) return null;
  const { was, now } = changed[0];
  if (was.kind !== now.kind) return { label: `Changed a transition to ${quoted(now.kind === "preset" ? "The look’s own" : TRANSITION_NAMES[now.kind])}`, refs: [ref(now.id)] };
  return { label: `Changed ${quoted(name(after, now.id))}`, refs: [ref(now.id)] };
}

export function describeChange(before: TimelineProject, after: TimelineProject, lookName: (id: TimelineProject["activePresetId"]) => string = (id) => id): ChangeSummary {
  const plain = (label: string): ChangeSummary => ({ label, refs: [] });
  // Clips first: changing them carries everything else along, and that is not the news.
  const found =
    describeClips(before, after) ??
    (before.overlays !== after.overlays ? describeOverlays(before, after) : null) ??
    describeLayers(before, after) ??
    describeSound(before, after) ??
    (before.transitions !== after.transitions ? describeTransitions(before, after) : null) ??
    (before.captions !== after.captions ? describeCaptions(before, after) : null);
  if (found) return found;
  if (before.title !== after.title) return plain("Renamed the project");
  if (before.activePresetId !== after.activePresetId) return plain(`Switched the look to ${lookName(after.activePresetId)}`);
  if (before.width !== after.width || before.height !== after.height) return plain(`Changed the shape to ${aspectOf(after)}`);
  if (!same(before.captionStyle, after.captionStyle)) return plain("Changed the caption style");
  if (!same(before.speakers, after.speakers)) return plain("Changed the speakers");
  if (before.backdrop !== after.backdrop) return plain("Changed the backdrop");
  if (before.follow !== after.follow) return plain(after.follow === false ? "Stopped following the speaker" : "Followed the speaker");
  if (before.fit !== after.fit) return plain(after.fit === "fit" ? "Showed the whole picture" : "Filled the frame");
  if (!same(before.markers, after.markers)) {
    const change = (after.markers?.length ?? 0) - (before.markers?.length ?? 0);
    const chapter = [...(before.markers ?? []), ...(after.markers ?? [])].some((m) => m.chapter && !same((before.markers ?? []).find((o) => o.id === m.id), (after.markers ?? []).find((o) => o.id === m.id)));
    const what = chapter ? "chapter" : "marker";
    return plain(change > 0 ? `Added a ${what}` : change < 0 ? `Removed a ${what}` : `Changed a ${what}`);
  }
  return plain("Changed the project");
}

export const TRACK_NAMES: Record<BlockTrack, string> = { aroll: "Clip", overlay: "Graphic", caption: "Caption", transition: "Transition", audio: "Sound" };
