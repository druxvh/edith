import type { EditDirection, Part } from "../../types/direction";
import type { ARollSegment, Grade, TimelineProject, TransitionKind } from "../../types/timeline";
import { setMusic } from "../chat/apply";
import { chaptersOf } from "../edl/chapters";
import { addAudio, addOverlay, isBed, NEUTRAL_GRADE, openCuts, removeBlock, setLasts, setParam, setTransition } from "../edl/edit";
import { layersOf, updateLayer } from "../edl/layers";
import { isStill, sourceEnd } from "../edl/segments";
import { MUSIC, SOUNDS } from "../library/animations";
import { TRANSITIONS } from "../library/transitions";
import { matchColour, type Match } from "./match";
import type { Still } from "./stills";

/**
 * Edits a video in a direction, as far as that can be done without knowing what is said in it: look, type,
 * captions, colour, how shots join, camera, transitions and music. What is cut and which graphics there are
 * stays as it is. That part needs someone who understands the talk, and gets the direction in words.
 */
export interface Following {
  newId: (prefix: string) => string;
  /** A few pictures of the footage, to match its colour to the reference. */
  footage?: Still[];
}

/** Black bars of a direction carry this name in their id, so that another direction can take them away again. */
const BARS = "direction-bars";

/** Cuts worth a transition: into chapters, and where the talk jumps to something else. */
function placesFor(project: TimelineProject, often: EditDirection["manual"]["transitions"]["often"]): ARollSegment[] {
  if (often === "never") return [];
  const cuts = openCuts(project);
  const chapters = chaptersOf(project).map((c) => c.from);
  const near = (clip: ARollSegment) => chapters.some((frame) => Math.abs(clip.startFrame - frame) < project.fps * 0.6);
  const all = project.aRollSegments;
  const jumps = cuts.filter((clip) => { const before = all[all.indexOf(clip) - 1]; return before && (isStill(before) || isStill(clip) || clip.sourceStartFrame - sourceEnd(before) > project.fps * 1.2); });
  const wanted = often === "chapters" ? cuts.filter(near) : often === "sometimes" ? [...cuts.filter(near), ...jumps.filter((c) => !near(c)).filter((_, i) => i % 2 === 0)] : [...cuts.filter(near), ...jumps.filter((c) => !near(c))];
  // Two in a row within a few seconds is one too many, however often is asked for.
  const apart = project.fps * (often === "often" ? 4 : 9);
  return wanted.sort((a, b) => a.startFrame - b.startFrame).reduce<ARollSegment[]>((list, clip) => (list.length > 0 && clip.startFrame - list.at(-1)!.startFrame < apart ? list : [...list, clip]), []);
}

const framesOf = (kind: TransitionKind) => TRANSITIONS.find((t) => t.kind === kind)?.frames ?? 20;

export function followDirection(start: TimelineProject, { manual, parts }: Pick<EditDirection, "manual"> & Partial<Pick<EditDirection, "parts">>, { newId, footage = [] }: Following): TimelineProject {
  const { colour, camera, transitions, music, bars } = manual;
  const follows = (part: Part) => !parts || parts.includes(part);
  // A brand comes first: its colours, type and captions belong to the show and not to the reference.
  const branded = start.dressed !== undefined;
  let next: TimelineProject = {
    ...start,
    ...(!branded && follows("feel") && { activePresetId: manual.look, theme: manual.theme }),
    ...(!branded && follows("captions") && { captionStyle: Object.keys(manual.captions.style).length > 0 ? manual.captions.style : undefined }),
    ...(follows("rhythm") && { flow: manual.flow }),
  };
  const captions = layersOf(next, "captions")[0];
  if (follows("captions") && captions && (captions.hidden ?? false) === manual.captions.on) next = updateLayer(next, captions.id, { hidden: manual.captions.on ? undefined : true });

  const match: Match | null = follows("feel") && colour.tone && colour.match > 0 && footage.length > 0 ? matchColour(footage, colour.tone, colour.look === "none" ? colour.match : colour.match * 0.5) : null;
  const plain = colour.look === "none" && colour.grain === 0 && colour.vignette === 0;
  const grade: Grade | null = follows("feel") && (match || !plain) ? { ...NEUTRAL_GRADE, ...match, look: colour.look, lookAmount: colour.look === "none" ? 1 : colour.amount, grain: colour.grain, vignette: colour.vignette } : null;
  let n = 0;
  next = {
    ...next,
    aRollSegments: next.aRollSegments.map((clip): ARollSegment => {
      if (isStill(clip)) return clip;
      const long = clip.durationInFrames > next.fps * 1.2;
      const move = camera.moves.length > 0 && long ? { kind: camera.moves[n++ % camera.moves.length], amount: camera.amount } : undefined;
      return { ...clip, ...(follows("rhythm") && { move }), ...(grade && { grade: { ...clip.grade, ...grade, blur: clip.grade?.blur ?? 0 } }) };
    }),
  };

  if (follows("rhythm")) {
    // Transitions of a brand belong to its intro and outro.
    next = { ...next, transitions: next.transitions.filter((t) => t.template) };
    if (transitions.kinds.length > 0) {
      placesFor(next, transitions.often).forEach((cut, i) => {
        const kind = transitions.kinds[i % transitions.kinds.length];
        next = setTransition(next, cut.id, newId("transition"), { kind, durationInFrames: framesOf(kind) });
      });
    }
    if (transitions.sound) next = whooshes(next, newId);
  }

  if (follows("sound") && music.track !== null && !(next.audio ?? []).some((a) => isBed(a, next.fps))) {
    const track = MUSIC.find((t) => t.id === music.track);
    if (track) next = setMusic(next, track, music.volume, newId);
  }

  if (!follows("feel")) return next;
  const old = next.overlays.find((o) => o.id.startsWith(BARS));
  const size = Math.round(bars * 100);
  if (size < 2) { if (old) next = removeBlock(next, "overlay", old.id); }
  else if (old) next = setParam(next, old.id, "size", size);
  else {
    const id = newId(BARS);
    const added = addOverlay(next, { type: "motion", placement: "center", props: { kind: "cinema_bars", params: { size } } }, 0, id, { durationInFrames: next.durationInFrames, newLayer: newId("layer") });
    if (added) next = setLasts(added, "overlay", id, "video", newId("layer"));
  }
  return next;
}

/** A soft sound under every transition that has none yet. */
function whooshes(project: TimelineProject, newId: Following["newId"]): TimelineProject {
  const file = SOUNDS.find((s) => s.id === "swoosh-soft")!;
  return project.transitions.reduce((next, transition) => {
    const cut = next.aRollSegments.find((s) => s.id === transition.toSegmentId);
    if (!cut || (next.audio ?? []).some((a) => !isBed(a, next.fps) && Math.abs(a.startFrame - cut.startFrame) < 24)) return next;
    return addAudio(next, { name: file.name, src: file.src, sourceDurationInFrames: file.frames, volume: file.volume * 0.6 }, Math.max(0, cut.startFrame - Math.round(file.frames * 0.45)), newId("audio")) ?? next;
  }, project);
}
