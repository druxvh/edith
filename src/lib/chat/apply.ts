import { TYPEFACES } from "../../remotion/typefaces";
import { PRESETS } from "../../remotion/presets";
import { TRANSITION_KINDS, TYPEFACE_IDS, type ARollSegment, type Grade, type OverlayBlock, type Stage, type TimelineProject, type TranscriptWord, type TransitionKind, type TypefaceId } from "../../types/timeline";
import type { Change, ChangeName, ChangeOf } from "../../types/chat";
import { chaptersOf, setChapters } from "../edl/chapters";
import * as edit from "../edl/edit";
import { cameraSwitches, DEFAULT_FLOW } from "../edl/flow";
import { layersOf, updateLayer, videoLayer } from "../edl/layers";
import { isStill, segmentAt, segmentEnd, sourceEnd, sourceToTimelineExact, speedOf, timelineToSource } from "../edl/segments";
import { clamp, formatClock, secondsToFrames } from "../edl/time";
import { DEFAULT_TRANSITION_FRAMES } from "../edl/transitions";
import { coversByItself } from "../edl/visibility";
import { keepStretches, openWith } from "../highlights/cut";
import { bestLine, findHighlights } from "../highlights/find";
import { CAPTION_TEMPLATES, LOOK_NAMES, MOVE_NAMES, MUSIC, SOUNDS } from "../library/animations";
import { EFFECT_TEMPLATES } from "../library/effects";
import { overlayLabel, shorten } from "../library/names";
import { RECIPES } from "../library/recipes";
import { TRANSITION_NAMES, TRANSITIONS } from "../library/transitions";
import { STAGE_NAMES } from "../edl/stage";
import { unpackLoudness } from "../edl/loudness";
import { besideWords, momentOf, NotFound, phraseIn, rangeOf, wordsIn, type Names } from "./moments";
import { build, rebuilt, Unusable } from "./settings";

/**
 * Carries out one change to the video. Everything here is a pure function from one project to the next,
 * made of the same edits a person makes by hand, so whatever a conversation does can be undone, looked
 * at on the timeline and changed there.
 */

export interface Env {
  /** The video as it was when the change was asked for. Every time in a change is on its clock. */
  base?: TimelineProject;
  words: TranscriptWord[];
  /** Playhead, in frames. */
  now: number;
  /** Where the person points, in frames. Of words that are said more than once, the ones nearest to it are meant. */
  focus?: number;
  names: Names;
  newId: (prefix: string) => string;
  /** What this person has kept for themselves. */
  templates: { id: string; name: string; apply: (project: TimelineProject) => TimelineProject }[];
  directions: { id: string; name: string; apply: (project: TimelineProject) => TimelineProject }[];
  removeTemplate: (project: TimelineProject) => TimelineProject;
  /** A picture or a voice that was made for this change. */
  made?: { src: string; seconds?: number };
}
export interface Done {
  project: TimelineProject;
  /** Words of the recording, when they were corrected. */
  words?: TranscriptWord[];
  label: string;
  /** Where to look, in frames of the new version. */
  span?: [number, number];
  /** Id of the direction the video follows from now on. */
  follows?: string;
}

const clock = (project: TimelineProject, frame: number) => formatClock(frame / project.fps);
const between = (project: TimelineProject, [from, to]: [number, number]) => `${clock(project, from)} to ${clock(project, to)}`;
const slug = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Finds something by its id or its name, however it was written. */
function pick<T extends { id: string; name: string }>(list: readonly T[], wanted: string, what: string): T {
  const key = slug(wanted);
  const found = list.find((t) => t.id === wanted) ?? list.find((t) => slug(t.id) === key || slug(t.name) === key) ?? list.find((t) => slug(t.name).startsWith(key) || key.startsWith(slug(t.name)));
  if (!found) throw new Unusable(`There is no ${what} called “${wanted}”. There is: ${list.slice(0, 40).map((t) => t.id).join(", ")}.`);
  return found;
}

/* ------------------------------------------------------------------ */
/* Stretches of the video                                              */
/* ------------------------------------------------------------------ */

/** Cuts the clips at both ends of a stretch, so that what is done to it stays inside it. */
function opened(project: TimelineProject, [from, to]: [number, number]): TimelineProject {
  return [from, to].reduce((next, frame) => (next.aRollSegments.some((s) => Math.abs(s.startFrame - frame) < edit.MIN_SEGMENT_FRAMES || Math.abs(segmentEnd(s) - frame) < edit.MIN_SEGMENT_FRAMES) ? next : edit.splitAt(next, frame)), project);
}
const middleOf = (clip: ARollSegment) => clip.startFrame + clip.durationInFrames / 2;
const insideOf = (project: TimelineProject, [from, to]: [number, number]) => project.aRollSegments.filter((s) => middleOf(s) >= from && middleOf(s) < to);

/** Changes the clips of a stretch, or of the whole video. */
function onClips(project: TimelineProject, range: [number, number] | null, change: (project: TimelineProject, id: string) => TimelineProject, { still = false } = {}): TimelineProject {
  const base = range ? opened(project, range) : project;
  const clips = (range ? insideOf(base, range) : base.aRollSegments).filter((s) => still || !isStill(s));
  if (clips.length === 0) throw new Unusable("There is no footage in that stretch.");
  return clips.reduce((next, clip) => change(next, clip.id), base);
}

/** What belongs to a stretch goes with it. What only reaches into it is left with the rest. */
function without(project: TimelineProject, [from, to]: [number, number]): TimelineProject {
  const mostlyInside = (b: { startFrame: number; durationInFrames: number; lasts?: unknown }) => !b.lasts && (Math.min(to, b.startFrame + b.durationInFrames) - Math.max(from, b.startFrame)) / b.durationInFrames > 0.6;
  return {
    ...project,
    overlays: project.overlays.filter((o) => !mostlyInside(o)),
    ...(project.audio && { audio: project.audio.filter((a) => edit.isBed(a, project.fps) || !mostlyInside(a)) }),
    ...(project.markers && { markers: project.markers.filter((m) => m.frame < from || m.frame >= to) }),
  };
}

/** Takes stretches out of the video. Edges that fall into a word move beside it. */
export function cutStretches(project: TimelineProject, ranges: [number, number][]): TimelineProject {
  const clean = ranges.map(([from, to]): [number, number] => [besideWords(project, from), besideWords(project, to)]).filter(([from, to]) => to - from >= edit.MIN_SEGMENT_FRAMES).sort((a, b) => b[0] - a[0]);
  return clean.reduce((next, range) => {
    const bare = without(opened(next, range), range);
    const gone = new Set(insideOf(bare, range).map((s) => s.id));
    const left = bare.aRollSegments.filter((s) => !gone.has(s.id));
    if (left.every(isStill)) throw new Unusable("That would leave nothing of the video.");
    return gone.size > 0 ? edit.withSegments(bare, left) : next;
  }, project);
}

/* ------------------------------------------------------------------ */
/* The changes                                                         */
/* ------------------------------------------------------------------ */

type Handler<K extends ChangeName> = (project: TimelineProject, change: ChangeOf<K>, env: Env) => Done;

const ground = (project: TimelineProject, env: Env) => ({ project, base: env.base, words: env.words, now: env.now, focus: env.focus, names: env.names });
const maybe = (project: TimelineProject, env: Env, { from, to }: { from?: string; to?: string }): [number, number] | null =>
  from === undefined && to === undefined ? null : rangeOf(ground(project, env), from ?? "start", to ?? "end");
/** Says where, or that it was everywhere. */
const across = (project: TimelineProject, range: [number, number] | null) => (range ? `, ${between(project, range)}` : "");

/** The block a short name or an id stands for. */
function refOf(env: Env, project: TimelineProject, id: string): edit.BlockRef | null {
  const known = env.names.get(id.toLowerCase().trim());
  if (known && known.track !== "person" && known.track !== "chapter") {
    const ref: edit.BlockRef = { track: known.track, id: known.id };
    return edit.blockById(project, ref) ? ref : null;
  }
  for (const track of ["overlay", "audio", "transition", "aroll"] as const) if (edit.blockById(project, { track, id })) return { track, id };
  return null;
}
function overlayOf(env: Env, project: TimelineProject, id: string): OverlayBlock {
  const ref = refOf(env, project, id);
  const found = ref?.track === "overlay" ? project.overlays.find((o) => o.id === ref.id) : undefined;
  if (!found) throw new Unusable(`There is no graphic “${id}” in the video.`);
  return found;
}

/** Where a graphic goes and what the speaker does meanwhile. */
function put(block: edit.NewOverlay, { x, y, size, side, layout }: { x?: number; y?: number; size?: number; side?: "left" | "center" | "right"; layout?: Stage }): edit.NewOverlay {
  const moved = x !== undefined || y !== undefined || size !== undefined;
  const base = block.transform ?? edit.IDENTITY;
  return {
    ...block,
    ...(side && { placement: side }),
    ...(moved && { transform: { ...base, x: x ?? base.x, y: y ?? base.y, scale: size ?? base.scale } }),
    ...(layout && { stage: layout === "full" ? undefined : layout }),
  };
}

function lengthOf(project: TimelineProject, env: Env, change: { seconds?: number; until?: string }, from: number, usual: number): number {
  if (change.until !== undefined) {
    const until = momentOf(ground(project, env), change.until, "to", from);
    if (until - from >= edit.MIN_BLOCK_FRAMES) return until - from;
  }
  return Math.max(edit.MIN_BLOCK_FRAMES, Math.round((change.seconds ?? usual) * project.fps));
}

/** Puts one piece of music under everything, in place of the one that was there, or takes it away. */
export function setMusic(project: TimelineProject, track: (typeof MUSIC)[number] | null, volume: number | undefined, newId: Env["newId"]): TimelineProject {
  const bare: TimelineProject = { ...project, audio: (project.audio ?? []).filter((a) => !(edit.isBed(a, project.fps) && (a.repeat || a.lasts || a.duck))) };
  if (!track) return bare;
  const id = newId("audio");
  const added = edit.addAudio(bare, { name: track.name, src: track.src, sourceDurationInFrames: track.frames, volume: volume ?? track.volume, fadeInFrames: project.fps, fadeOutFrames: project.fps * 2, duck: true }, 0, id, { newLayer: newId("layer") });
  return added ? edit.setLasts(added, "audio", id, "video", newId("layer")) : project;
}

/** Cuts the pauses and filler words that are still in the talk, within a stretch or everywhere. */
function tighten(project: TimelineProject, words: TranscriptWord[], { pauses, fillers }: { pauses?: number; fillers?: boolean }, range: [number, number] | null): TimelineProject {
  const { fps } = project;
  const shown = (seconds: number) => sourceToTimelineExact(project.aRollSegments, secondsToFrames(seconds, fps));
  const inside = (frame: number | null) => frame !== null && (!range || (frame >= range[0] && frame < range[1]));
  const spoken = words.filter((w) => !w.isFiller);
  const gone: [number, number][] = [];
  if (pauses !== undefined) {
    spoken.slice(1).forEach((word, i) => {
      const before = spoken[i];
      const gap = word.start - before.end;
      const [a, b] = [shown(before.end), shown(word.start)];
      // Only where the recording really runs on. A pause that was cut already is no pause any more.
      if (gap <= pauses || !inside(a) || b === null || Math.abs(b - a! - gap * fps) > 3) return;
      if (words.some((w) => w.isFiller && w.start >= before.end - 0.02 && w.end <= word.start + 0.02)) return;
      const left = Math.min(pauses, 0.5);
      gone.push([secondsToFrames(before.end + left * 0.62, fps), secondsToFrames(word.start - left * 0.38, fps)]);
    });
  }
  if (fillers) for (const w of words) if (w.isFiller && inside(shown((w.start + w.end) / 2))) gone.push([secondsToFrames(w.start, fps), secondsToFrames(w.end, fps)]);
  return gone.filter(([a, b]) => b - a >= 3).reduce((next, [a, b]) => edit.cutSource(next, a, b), project);
}

const HANDLERS: { [K in ChangeName]: Handler<K> } = {
  cut(project, change, env) {
    const range = rangeOf(ground(project, env), change.from, change.to);
    const next = cutStretches(project, [range]);
    if (next === project) throw new Unusable("That stretch is too short to cut.");
    const at = Math.min(range[0], next.durationInFrames - 1);
    return { project: next, label: `Cut ${between(project, range)}`, span: [Math.max(0, at - project.fps), Math.min(next.durationInFrames, at + project.fps)] };
  },
  keep_only(project, change, env) {
    const parts = change.parts.map((p) => rangeOf(ground(project, env), p.from, p.to)).sort((a, b) => a[0] - b[0]);
    const gaps: [number, number][] = [];
    let at = 0;
    for (const [from, to] of parts) { if (from > at) gaps.push([at, from]); at = Math.max(at, to); }
    if (at < project.durationInFrames) gaps.push([at, project.durationInFrames]);
    // A title, an intro or an outro of its own is not part of the talk that is being shortened.
    const talk = gaps.filter((gap) => insideOf(opened(project, gap), gap).some((s) => !isStill(s)));
    const next = cutStretches(project, talk);
    if (next === project) throw new Unusable("Everything is kept already.");
    return { project: next, label: `Kept ${parts.length} ${parts.length === 1 ? "part" : "parts"}, ${clock(project, project.durationInFrames)} became ${clock(next, next.durationInFrames)}`, span: [0, Math.min(next.durationInFrames, project.fps * 4)] };
  },
  bring_back(project, change, env) {
    const found = phraseIn(env.words.map((w) => ({ text: wordsIn(w.word)[0] ?? "", start: w.start, end: w.end })), change.words);
    if (!found) throw new NotFound(`“${change.words.slice(0, 60)}” is not in the recording.`);
    const { fps } = project;
    const next = edit.restoreSource(project, env.words, secondsToFrames(Math.max(0, found[0].start - 0.12), fps), secondsToFrames(found[1].end + 0.25, fps));
    if (next === project) throw new Unusable("That is in the video already.");
    const at = sourceToTimelineExact(next.aRollSegments, secondsToFrames(found[0].start, fps)) ?? 0;
    return { project: next, label: `Brought back “${shorten(change.words, 40)}”`, span: [at, Math.min(next.durationInFrames, at + secondsToFrames(found[1].end - found[0].start, fps))] };
  },
  move(project, change, env) {
    const [from, to] = rangeOf(ground(project, env), change.from, change.to).map((f) => besideWords(project, f)) as [number, number];
    const target = besideWords(project, momentOf(ground(project, env), change.before));
    if (target > from && target < to) throw new Unusable("It cannot move into itself.");
    const base = edit.splitAt(opened(project, [from, to]), target);
    const moving = insideOf(base, [from, to]);
    const rest = base.aRollSegments.filter((s) => !moving.includes(s));
    const index = rest.findIndex((s) => middleOf(s) >= target);
    const next = edit.withSegments(base, rest.toSpliced(index === -1 ? rest.length : index, 0, ...moving));
    const placed = next.aRollSegments.find((s) => s.id === moving[0]?.id);
    if (!placed) throw new Unusable("There is nothing there to move.");
    return { project: next, label: `Moved ${between(project, [from, to])} to ${clock(next, placed.startFrame)}`, span: [placed.startFrame, placed.startFrame + to - from] };
  },
  open_with(project, change, env) {
    if (change.nothing) return { project: openWith(project, env.words, null), label: "Took the opening line away", span: [0, project.fps * 3] };
    if (change.from === undefined && change.to === undefined) {
      const hook = bestLine(env.words);
      const next = hook ? openWith(project, env.words, hook) : project;
      if (!hook || next === project) throw new Unusable("No line of this talk is strong enough to stand alone. Mark one and ask to open with it.");
      return { project: next, label: `Opens with “${shorten(hook.text, 60)}”`, span: [0, Math.min(next.durationInFrames, Math.round((hook.end - hook.start) * project.fps))] };
    }
    const [from, to] = rangeOf(ground(project, env), change.from ?? "start", change.to ?? change.from ?? "end");
    const seconds = (frame: number) => timelineToSource(project.aRollSegments, frame) / project.fps;
    const next = openWith(project, env.words, { start: seconds(from), end: seconds(to - 1) + 1 / project.fps });
    if (next === project) throw new Unusable("There is no talk in that stretch to open with.");
    return { project: next, label: `Opens with ${between(project, [from, to])}`, span: [0, Math.min(next.durationInFrames, to - from)] };
  },
  tighten(project, change, env) {
    if (env.words.length === 0) throw new Unusable("This video has no transcript, so its pauses are not known.");
    const range = maybe(project, env, change);
    const wants = { pauses: change.pauses ?? (change.fillers ? undefined : 0.75), fillers: change.fillers };
    const next = tighten(project, env.words, wants, range);
    if (next === project) throw new Unusable("There was nothing left to tighten.");
    const saved = (project.durationInFrames - next.durationInFrames) / project.fps;
    return { project: next, label: `Took out ${[wants.pauses !== undefined && "pauses", wants.fillers && "filler words"].filter(Boolean).join(" and ")}, ${saved.toFixed(1)} s shorter` };
  },
  calm(project, _change, env) {
    const count = edit.needlessCuts(project, { saves: 0.6, least: 1.6 }).length;
    const calm = edit.calmCuts(project, env.words, { saves: 0.6, least: 1.6 });
    const next = calm.flow ? calm : { ...calm, flow: DEFAULT_FLOW };
    if (next === project) throw new Unusable("The cuts are calm already.");
    return { project: next, label: count > 0 ? `Took back ${count} small ${count === 1 ? "cut" : "cuts"} and softened the rest` : "Softened the cuts" };
  },
  best_parts(project, change, env) {
    if (env.words.length === 0) throw new Unusable("This video has no transcript to choose from.");
    const { moments, picked, hook } = findHighlights(env.words, { seconds: change.seconds, levels: project.loudness ? unpackLoudness(project.loudness).map(Number) : undefined });
    const chosen = moments.filter((m) => picked.includes(m.id));
    if (chosen.length === 0) throw new Unusable("No parts of the talk fit that length.");
    const next = keepStretches(project, env.words, chosen, hook);
    return { project: next, label: `Kept the best parts, ${clock(project, project.durationInFrames)} became ${clock(next, next.durationInFrames)}`, span: [0, Math.min(next.durationInFrames, project.fps * 4)] };
  },
  speed(project, change, env) {
    const range = rangeOf(ground(project, env), change.from, change.to);
    const base = opened(project, range);
    const ids = insideOf(base, range).filter((s) => !isStill(s)).map((s) => s.id);
    if (ids.length === 0) throw new Unusable("There is no footage in that stretch.");
    const next = ids.reduce((p, id) => edit.setSpeed(p, id, change.speed), base);
    const first = next.aRollSegments.find((s) => s.id === ids[0])!;
    const last = next.aRollSegments.find((s) => s.id === ids.at(-1))!;
    return { project: next, label: `Played ${between(project, range)} at ${change.speed}×`, span: [first.startFrame, segmentEnd(last)] };
  },
  freeze(project, change, env) {
    const at = momentOf(ground(project, env), change.at);
    const id = env.newId("clip");
    const next = edit.freezeAt(project, clamp(at, 0, project.durationInFrames - 1), id, change.seconds);
    const clip = next.aRollSegments.find((s) => s.id === id);
    if (!clip) throw new Unusable("There is no picture there to hold.");
    return { project: next, label: `Held the picture for ${change.seconds} s`, span: [clip.startFrame, segmentEnd(clip)] };
  },
  camera(project, change, env) {
    const range = maybe(project, env, change);
    const { move, zoom } = change;
    if (move === undefined && zoom === undefined) throw new Unusable("Say which move, or how far to zoom in.");
    const next = onClips(project, range, (p, id) => {
      const clip = p.aRollSegments.find((s) => s.id === id)!;
      return edit.updateSegment(p, id, { ...(zoom !== undefined && { zoom }), ...(move !== undefined && { move: move === "none" ? undefined : { kind: move, amount: change.amount ?? clip.move?.amount ?? 0.4 } }) });
    });
    const what = [zoom !== undefined && (zoom > 1 ? `Zoomed to ${Math.round(zoom * 100)}%` : "Zoomed back out"), move !== undefined && MOVE_NAMES[move]].filter(Boolean).join(", ");
    return { project: next, label: `${what}${across(project, range)}`, ...(range && { span: range }) };
  },
  layout(project, change, env) {
    const range = maybe(project, env, change);
    const next = onClips(project, range, (p, id) => edit.updateSegment(p, id, { stage: change.layout === "full" ? undefined : change.layout }));
    return { project: next, label: `${STAGE_NAMES[change.layout]}${across(project, range)}`, ...(range && { span: range }) };
  },
  colour(project, change, env) {
    const range = maybe(project, env, change);
    const { look, amount, exposure, contrast, saturation, temperature, tint, vignette, grain } = change;
    const patch: Partial<Grade> = Object.fromEntries(Object.entries({ look, lookAmount: amount ?? (look && look !== "none" ? 0.8 : undefined), exposure, contrast, saturation, temperature, tint, vignette, grain }).filter(([, v]) => v !== undefined));
    if (Object.keys(patch).length === 0) throw new Unusable("Say what should change about the colour.");
    const next = onClips(project, range, (p, id) => edit.setGrade(p, id, patch), { still: false });
    return { project: next, label: `${look ? `${LOOK_NAMES[look]} colour` : "Changed the colour"}${across(project, range)}`, ...(range && { span: range }) };
  },
  effect(project, change, env) {
    const template = pick(EFFECT_TEMPLATES.filter((t) => t.on.includes("area") || t.on.includes("picture")).map((t) => ({ ...t, id: slug(t.name) })), change.effect, "effect");
    const range = maybe(project, env, change);
    const seeds = template.seeds.map((seed) => ({ ...seed, ...(change.amount !== undefined && { amount: change.amount }) }));
    if (!range && !template.area) return { project: edit.addEffects(project, { on: "layer", id: videoLayer(project).id }, seeds, () => env.newId("effect")), label: `“${template.name}” on the whole video` };
    const [from, to] = range ?? [0, project.durationInFrames];
    const id = env.newId("overlay");
    const next = edit.addAdjustment(project, seeds, from, { block: id, layer: env.newId("layer"), effect: () => env.newId("effect") }, { durationInFrames: to - from, ...(template.area && { block: { placement: "center", props: { ...edit.DEFAULT_PROPS.adjustment, ...template.area } } }) });
    if (!next) throw new Unusable("There is no room for that effect there.");
    return { project: next, label: `“${template.name}”${across(project, [from, to])}`, span: [from, to] };
  },
  smooth(project, change) {
    if (!change.on) return { project: { ...project, flow: undefined }, label: "Went back to hard cuts" };
    const flow = { ...(project.flow ?? DEFAULT_FLOW), ...(change.cuts && { jump: change.cuts }), ...(change.shots && { change: change.shots }), ...(change.push !== undefined && { push: change.push }) };
    return { project: { ...project, flow }, label: "Made the cuts smooth" };
  },
  transition(project, change, env) {
    const none = ["none", "cut", "hard_cut"].includes(change.kind);
    const kind = none ? null : ((TRANSITION_KINDS as readonly string[]).includes(change.kind) ? (change.kind as TransitionKind) : (pick([...TRANSITION_KINDS.map((id) => ({ id: id as string, name: TRANSITION_NAMES[id] })), ...TRANSITIONS.map((t) => ({ id: t.kind as string, name: t.name }))], change.kind, "transition").id as TransitionKind));
    const patch = kind && { kind, durationInFrames: change.seconds ? Math.max(6, Math.round(change.seconds * project.fps)) : (TRANSITIONS.find((t) => t.kind === kind)?.frames ?? DEFAULT_TRANSITION_FRAMES), ...(change.direction && { direction: change.direction }) };
    const name = kind ? TRANSITION_NAMES[kind] : "";
    if (change.at === "every") {
      if (!patch) return { project: { ...project, transitions: [] }, label: "Took every transition off" };
      const next = edit.transitionEverywhere(project, patch, () => env.newId("transition"));
      if (next === project) throw new Unusable("No cut has room for a transition.");
      return { project: next, label: `“${name}” on every cut` };
    }
    const frames = change.at === "chapters" ? chaptersOf(project).map((c) => c.from) : [momentOf(ground(project, env), change.at)];
    if (frames.length === 0) throw new Unusable("This video has no chapters yet.");
    let next = project;
    let placed = 0;
    let span: [number, number] | undefined;
    for (const frame of frames) {
      const found = cutNear(next, frame);
      if (!found) continue;
      next = found.project;
      const existing = next.transitions.find((t) => t.toSegmentId === found.id);
      next = patch ? edit.setTransition(next, found.id, env.newId("transition"), { direction: undefined, ...patch }) : existing ? { ...next, transitions: next.transitions.filter((t) => t !== existing) } : next;
      const at = next.aRollSegments.find((s) => s.id === found.id)!.startFrame;
      span ??= [Math.max(0, at - project.fps), Math.min(next.durationInFrames, at + project.fps)];
      placed += 1;
    }
    if (placed === 0) throw new Unusable("There is no cut near that moment, or it has no room for a transition.");
    return { project: next, label: patch ? `“${name}” ${change.at === "chapters" ? `into ${placed} chapters` : `at ${clock(next, span![0] + project.fps)}`}` : "Took a transition off", span };
  },
  add(project, change, env) {
    const at = clamp(momentOf(ground(project, env), change.at), 0, project.durationInFrames - edit.MIN_BLOCK_FRAMES);
    const { block, seconds } = build(change.what, change.settings);
    const fitted = put(edit.refit(block, "16:9", edit.aspectOf(project)), change);
    const id = env.newId("overlay");
    const durationInFrames = lengthOf(project, env, change, at, seconds);
    if (change.pause_talk) {
      const clip = env.newId("clip");
      const opening = edit.insertStill(project, at, { id: clip, seconds: durationInFrames / project.fps });
      const from = opening.aRollSegments.find((s) => s.id === clip)!.startFrame;
      const next = edit.addOverlay(opening, { ...fitted, stage: undefined } as edit.NewOverlay, from, id, { durationInFrames, newLayer: env.newId("layer") });
      if (!next) throw new Unusable("There is no room for another graphic.");
      return named(next, id, change.name, `Added “${shorten(labelOf(next, id))}” with time of its own`, [from, from + durationInFrames]);
    }
    const next = edit.addOverlay(project, fitted, at, id, { durationInFrames, newLayer: env.newId("layer") });
    const placed = next?.overlays.find((o) => o.id === id);
    if (!next || !placed) throw new Unusable("There is no room for another graphic.");
    return named(next, id, change.name, `Added “${shorten(labelOf(next, id))}”`, [placed.startFrame, placed.startFrame + placed.durationInFrames]);
  },
  change(project, change, env) {
    const before = overlayOf(env, project, change.id);
    let next = change.settings && Object.keys(change.settings).length > 0 ? edit.updateOverlay(project, before.id, (o) => rebuilt(o, change.settings!)) : project;
    const { x, y, size, side, layout } = change;
    if ([x, y, size, side, layout].some((v) => v !== undefined)) next = edit.updateOverlay(next, before.id, (o) => ({ ...o, ...put(o as unknown as edit.NewOverlay, { x, y, size, side, layout }) }) as OverlayBlock);
    if (change.at !== undefined) next = edit.moveOverlay(next, before.id, momentOf(ground(next, env), change.at));
    if (change.seconds !== undefined || change.until !== undefined) {
      const now = next.overlays.find((o) => o.id === before.id)!;
      next = edit.trimOverlay(next, before.id, "end", now.startFrame + lengthOf(next, env, change, now.startFrame, now.durationInFrames / next.fps));
    }
    if (next === project && change.name === undefined) throw new Unusable("Nothing about it would change.");
    const now = next.overlays.find((o) => o.id === before.id)!;
    return named(next, before.id, change.name, `Changed “${shorten(labelOf(next, before.id))}”`, [now.startFrame, now.startFrame + now.durationInFrames]);
  },
  remove(project, change, env) {
    const refs = change.ids.flatMap((id) => refOf(env, project, id) ?? []);
    if (refs.length === 0) throw new Unusable(`${change.ids.join(", ")} is not in the video.`);
    const [first] = refs;
    const label = refs.length === 1 && first.track === "overlay" ? `Removed “${shorten(labelOf(project, first.id))}”` : `Removed ${refs.length} ${refs.length === 1 ? "item" : "items"}`;
    const at = refs.length === 1 ? (edit.blockById(project, first) as { startFrame?: number }).startFrame : undefined;
    const next = edit.removeBlocks(project, refs);
    return { project: next, label, ...(at !== undefined && { span: [Math.min(at, next.durationInFrames - 1), Math.min(at + project.fps * 2, next.durationInFrames)] as [number, number] }) };
  },
  clear(project, change, env) {
    const range = maybe(project, env, change);
    const hit = (b: { startFrame: number; durationInFrames: number }) => !range || (b.startFrame < range[1] && b.startFrame + b.durationInFrames > range[0]);
    const overlays = (which: (o: OverlayBlock) => boolean) => ({ ...project, overlays: project.overlays.filter((o) => !(which(o) && hit(o))) });
    const clips = (change: (s: ARollSegment) => ARollSegment) => ({ ...project, aRollSegments: project.aRollSegments.map((s) => (hit(s) ? change(s) : s)) });
    const music = (a: { sourceDurationInFrames: number }) => a.sourceDurationInFrames > 15 * project.fps;
    const next: TimelineProject = ((): TimelineProject => {
      switch (change.what) {
        case "graphics": return overlays((o) => o.type !== "adjustment" && !o.template);
        case "effects": return { ...overlays((o) => o.type === "adjustment"), layers: project.layers.map((l) => (range ? l : { ...l, effects: undefined })), aRollSegments: project.aRollSegments.map((s) => (hit(s) ? { ...s, effects: undefined } : s)) };
        case "transitions": return { ...project, transitions: project.transitions.filter((t) => { const to = project.aRollSegments.find((s) => s.id === t.toSegmentId); return to !== undefined && !hit({ startFrame: to.startFrame - 1, durationInFrames: 2 }); }) };
        case "music": return { ...project, audio: (project.audio ?? []).filter((a) => !(music(a) && hit(a))) };
        case "sounds": return { ...project, audio: (project.audio ?? []).filter((a) => !(!music(a) && hit(a))) };
        case "camera": return clips((s) => ({ ...s, move: undefined, zoom: 1, keyframes: undefined }));
        case "colour": return clips((s) => ({ ...s, grade: undefined }));
        case "layouts": return { ...clips((s) => ({ ...s, stage: undefined })), overlays: project.overlays.map((o) => (hit(o) ? { ...o, stage: undefined } : o)) };
        case "chapters": return { ...project, markers: (project.markers ?? []).filter((m) => !(m.chapter && hit({ startFrame: m.frame, durationInFrames: 1 }))) };
      }
    })();
    const count = project.overlays.length - next.overlays.length;
    if (JSON.stringify(next) === JSON.stringify(project)) throw new Unusable(`There are no ${change.what} there.`);
    return { project: next, label: `Took away ${change.what === "graphics" && count > 0 ? `${count} ${count === 1 ? "graphic" : "graphics"}` : `the ${change.what}`}${across(project, range)}` };
  },
  captions(project, change) {
    const layer = layersOf(project, "captions")[0];
    let next = project;
    const done: string[] = [];
    if (change.on !== undefined && (layer.hidden ?? false) === change.on) { next = updateLayer(next, layer.id, { hidden: change.on ? undefined : true }); done.push(change.on ? "Captions on" : "Captions off"); }
    if (change.style) {
      const template = pick(CAPTION_TEMPLATES, change.style, "caption style");
      next = { ...edit.setCaptionStyle(next, null), captionStyle: template.style ?? undefined };
      done.push(`Captions in “${template.name}”`);
    }
    const patch = Object.fromEntries(Object.entries({ scale: change.size, position: change.height, color: change.color, highlight: change.highlight, uppercase: change.uppercase, maxWords: change.words }).filter(([, v]) => v !== undefined));
    if (Object.keys(patch).length > 0) { next = edit.setCaptionStyle(next, patch); if (done.length === 0 || change.style === undefined) done.push("Changed the captions"); }
    if (next === project) throw new Unusable(change.on === undefined ? "Say what should change about the captions." : "They are that way already.");
    return { project: next, label: done.join(", ") };
  },
  fix_words(project, change, env) {
    const said = env.words.map((w, i) => ({ text: wordsIn(w.word)[0] ?? "", i }));
    let { words } = env;
    let next = project;
    let count = 0;
    // From the back, so that a different number of words does not move the ones still to come.
    const places: [number, number][] = [];
    for (let from = 0; from < said.length; ) {
      const found = phraseIn(said.slice(from), change.heard);
      if (!found) break;
      places.push([found[0].i, found[1].i]);
      from = found[1].i + 1;
    }
    for (const [a, b] of places.reverse()) {
      const done = edit.correctWords(next, words, a, b, change.right);
      if (done) { next = done.project; words = done.words; count += 1; }
    }
    if (count === 0) {
      // Captions can say something else than the transcript, when somebody typed over them.
      const wanted = wordsIn(change.heard);
      const captions = project.captions.map((c) => {
        const at = c.words.findIndex((_, i) => wanted.every((w, k) => wordsIn(c.words[i + k]?.text ?? "")[0] === w));
        if (at === -1) return c;
        count += 1;
        const fresh = change.right.trim().split(/\s+/);
        const text = [...c.words.slice(0, at).map((w) => w.text), ...fresh, ...c.words.slice(at + wanted.length).map((w) => w.text)];
        return text.length === c.words.length ? { ...c, words: c.words.map((w, i) => ({ ...w, text: text[i] })) } : { ...c, words: c.words.toSpliced(at, wanted.length, { ...c.words[at], text: change.right.trim(), to: c.words[at + wanted.length - 1].to }) };
      });
      next = { ...project, captions };
    }
    if (count === 0) throw new NotFound(`“${change.heard}” is not in the transcript.`);
    return { project: next, words, label: `Corrected “${shorten(change.heard, 30)}” to “${shorten(change.right, 30)}”${count > 1 ? `, ${count} times` : ""}` };
  },
  look(project, change) {
    const preset = pick(PRESETS, change.look, "look");
    return { project: { ...project, activePresetId: preset.id }, label: `Look “${preset.name}”` };
  },
  colours(project, change) {
    const { accent, second, background, surface, text, corners, headings, body } = change;
    const face = (name: string | undefined): TypefaceId | undefined => (name === undefined ? undefined : (pick(TYPEFACE_IDS.map((id) => ({ id: id as string, name: TYPEFACES[id].name })), name, "typeface").id as TypefaceId));
    const patch = Object.fromEntries(Object.entries({ accent, second, background, surface, text, corners, heading: face(headings), body: face(body) }).filter(([, v]) => v !== undefined));
    if (Object.keys(patch).length === 0) throw new Unusable("Say which colour or typeface should change.");
    return { project: { ...project, theme: { ...project.theme, ...patch } }, label: headings || body ? "Changed the colours and type" : "Changed the colours" };
  },
  music(project, change, env) {
    if (change.track === null) {
      const next = setMusic(project, null, undefined, env.newId);
      if ((next.audio ?? []).length === (project.audio ?? []).length) throw new Unusable("There is no music in this video.");
      return { project: next, label: "Took the music away" };
    }
    if (change.track === undefined) {
      if (change.volume === undefined) throw new Unusable("Say which music, or how loud.");
      const beds = (project.audio ?? []).filter((a) => edit.isBed(a, project.fps));
      if (beds.length === 0) throw new Unusable("There is no music in this video.");
      return { project: beds.reduce((next, a) => edit.updateAudio(next, a.id, { volume: change.volume }), project), label: `Music at ${Math.round(change.volume * 100)}%` };
    }
    const track = pick(MUSIC, change.track, "music");
    return { project: setMusic(project, track, change.volume, env.newId), label: `Put “${track.name}” under the video` };
  },
  sound(project, change, env) {
    const sound = pick(SOUNDS, change.sound, "sound");
    const at = momentOf(ground(project, env), change.at);
    const next = edit.addAudio(project, { name: sound.name, src: sound.src, sourceDurationInFrames: sound.frames, volume: change.volume ?? sound.volume }, at, env.newId("audio"), { newLayer: env.newId("layer") });
    if (!next) throw new Unusable("There is no room for another sound there.");
    return { project: next, label: `Sound “${sound.name}”`, span: [Math.max(0, at - 15), Math.min(project.durationInFrames, at + sound.frames + 15)] };
  },
  voice(project, change, env) {
    const range = maybe(project, env, change);
    if (!range) return { project: updateLayer(project, videoLayer(project).id, { volume: change.volume }), label: `Voices at ${Math.round(change.volume * 100)}%` };
    return { project: onClips(project, range, (p, id) => edit.updateSegment(p, id, { volume: change.volume })), label: `Voices at ${Math.round(change.volume * 100)}%, ${between(project, range)}`, span: range };
  },
  chapters(project, change, env) {
    const fresh = change.chapters.map(({ at, title }) => ({ id: env.newId("marker"), frame: momentOf(ground(project, env), at), title: title.trim() }));
    const old = change.keep_others ? chaptersOf(project).filter((c) => !fresh.some((f) => Math.abs(f.frame - c.from) < project.fps)).map((c) => ({ id: c.id, frame: c.from, title: c.title })) : [];
    const all = [...old, ...fresh].sort((a, b) => a.frame - b.frame).filter((c, i, list) => i === 0 || c.frame - list[i - 1].frame >= project.fps);
    const next = setChapters(project, all);
    return { project: next, label: fresh.length === 1 ? `Chapter “${shorten(fresh[0].title)}” at ${clock(project, fresh[0].frame)}` : `Made ${fresh.length} chapters`, ...(fresh.length === 1 && { span: [fresh[0].frame, Math.min(project.durationInFrames, fresh[0].frame + project.fps * 2)] as [number, number] }) };
  },
  person(project, change, env) {
    const known = env.names.get(change.id.toLowerCase());
    const person = (project.speakers ?? []).find((s) => s.id === (known?.track === "person" ? known.id : change.id) || slug(s.name) === slug(change.id));
    if (!person) throw new Unusable(`There is nobody called “${change.id}” in this video.`);
    let next = change.name !== undefined || change.role !== undefined ? edit.updateSpeaker(project, person.id, { ...(change.name && { name: change.name }), ...(change.role !== undefined && { role: change.role }) }) : project;
    const now = next.speakers!.find((s) => s.id === person.id)!;
    if (!change.show_name) return { project: next, label: `${now.name}${now.role ? `, ${now.role}` : ""}` };
    const strap = next.overlays.find((o) => o.type === "lower_third" && (o.props.heading === person.name || o.props.heading === now.name));
    if (strap) {
      next = edit.updateOverlay(next, strap.id, (o) => ({ ...o, props: { ...o.props, heading: now.name, subheading: now.role ?? "" } }) as OverlayBlock);
      return { project: next, label: `Name strap for ${now.name}`, span: [strap.startFrame, strap.startFrame + strap.durationInFrames] };
    }
    const first = next.captions.find((c) => c.speaker === person.id && c.words.length > 2);
    if (!first) throw new Unusable(`${now.name} is not heard in this video.`);
    const id = env.newId("overlay");
    const { block } = build("lower_third", { heading: now.name, subheading: now.role ?? "" });
    const placed = edit.addOverlay(next, block, first.startFrame + 6, id, { durationInFrames: Math.round(next.fps * 4), newLayer: env.newId("layer") });
    if (!placed) throw new Unusable("There is no room for a name there.");
    const at = placed.overlays.find((o) => o.id === id)!;
    return { project: placed, label: `Name strap for ${now.name}`, span: [at.startFrame, at.startFrame + at.durationInFrames] };
  },
  shape(project, change) {
    const next = edit.setAspect(project, change.shape);
    if (next === project) throw new Unusable(`It is ${change.shape} already.`);
    return { project: next, label: `Made it ${change.shape}` };
  },
  title: (project, change) => ({ project: { ...project, title: change.title.trim() }, label: `Named it “${shorten(change.title.trim(), 40)}”` }),
  recipe(project, change, env) {
    const recipe = pick(RECIPES, change.recipe, "recipe");
    return { project: recipe.apply(project, env.newId), label: `Recipe “${recipe.name}”`, span: [0, Math.min(project.durationInFrames, project.fps * 5)] };
  },
  template(project, change, env) {
    if (change.template === null) return { project: env.removeTemplate(project), label: "Took the brand template off" };
    const template = pick(env.templates, change.template, "brand template");
    return { project: template.apply(project), label: `Brand template “${template.name}”`, span: [0, project.fps * 4] };
  },
  direction(project, change, env) {
    const direction = pick(env.directions, change.direction, "direction");
    return { project: direction.apply(project), label: `In the direction of “${direction.name}”`, span: [0, Math.min(project.durationInFrames, project.fps * 5)], follows: direction.id };
  },
  picture(project, change, env) {
    if (!env.made) throw new Unusable("No model for pictures is connected.");
    const at = clamp(momentOf(ground(project, env), change.at), 0, project.durationInFrames - edit.MIN_BLOCK_FRAMES);
    const id = env.newId("overlay");
    const next = edit.addOverlay(project, { type: "media", placement: "right", props: { kind: "image", fit: change.full ? "full" : "card", width: 0.4, src: env.made.src }, ...(!change.full && { stage: "left" as const }) } as edit.NewOverlay, at, id, { durationInFrames: Math.round((change.seconds ?? 4) * project.fps), newLayer: env.newId("layer") });
    if (!next) throw new Unusable("There is no room for a picture there.");
    const placed = next.overlays.find((o) => o.id === id)!;
    return named(next, id, change.name ?? shorten(change.prompt, 40), "Added a picture", [placed.startFrame, placed.startFrame + placed.durationInFrames]);
  },
  say(project, change, env) {
    if (!env.made?.seconds) throw new Unusable("No voice is connected.");
    const at = momentOf(ground(project, env), change.at);
    const next = edit.addVoice(project, { name: shorten(change.text, 40), src: env.made.src, sourceDurationInFrames: Math.max(1, Math.floor(env.made.seconds * project.fps)), volume: 1 }, at, { block: env.newId("audio"), layer: env.newId("layer") });
    if (!next) throw new Unusable("There is no room for another voice there.");
    return { project: next, label: `Said “${shorten(change.text, 40)}”`, span: [at, Math.min(next.durationInFrames, at + Math.round(env.made.seconds * project.fps))] };
  },
};

const labelOf = (project: TimelineProject, id: string) => { const o = project.overlays.find((x) => x.id === id); return o ? overlayLabel(o) : "Graphic"; };
const named = (project: TimelineProject, id: string, name: string | undefined, label: string, span: [number, number]): Done => ({ project: name ? edit.renameBlock(project, { track: "overlay", id }, name) : project, label, span });

/** The cut a transition is meant for: one within a second and a half, or a switch of camera that is in the recording itself. */
function cutNear(project: TimelineProject, frame: number): { project: TimelineProject; id: string } | null {
  const reach = project.fps * 1.5;
  const cut = edit.nearestCut(project, frame);
  if (cut && Math.abs(cut.startFrame - frame) <= reach) return { project, id: cut.id };
  const on = segmentAt(project.aRollSegments, clamp(frame, 0, project.durationInFrames - 1));
  if (!on || isStill(on)) return null;
  const switches = cameraSwitches(project.subject, project.fps).filter((s) => s.frame > on.sourceStartFrame && s.frame < sourceEnd(on)).map((s) => on.startFrame + Math.ceil((s.frame - on.sourceStartFrame) / speedOf(on)));
  const at = switches.sort((a, b) => Math.abs(a - frame) - Math.abs(b - frame))[0];
  if (at === undefined || Math.abs(at - frame) > reach) return null;
  const split = edit.splitAt(project, at);
  const clip = split.aRollSegments.find((s) => s.startFrame === at);
  return clip && edit.canTransitionInto(split, clip.id) ? { project: split, id: clip.id } : null;
}

/** Whether something would hide the speaker while they go on talking, which is worth saying. */
export const hidesSpeaker = (what: string, settings: Record<string, unknown>): boolean => { try { return coversByItself(build(what, settings).block); } catch { return false; } };

/** Carries out one change, or says in plain words why it cannot be done. */
export function applyChange(project: TimelineProject, change: Change, env: Env): Done {
  const handler = HANDLERS[change.do] as Handler<ChangeName>;
  const done = handler(project, change as never, env);
  // Whatever went on: a video must have a length, and nothing may lie outside it.
  if (done.project.durationInFrames < 1 || done.project.aRollSegments.length === 0) throw new Unusable("That would leave nothing of the video.");
  return done;
}
export const isRefusal = (error: unknown): error is Error => error instanceof NotFound || error instanceof Unusable;
