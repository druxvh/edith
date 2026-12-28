import { GRAPHICS_LAYER, layerById } from "../edl/layers";
import { addAudio, addOverlay, alternateFraming, openCuts, setTransition, transformAt } from "../edl/edit";
import { sourceEnd } from "../edl/segments";
import type { AspectRatio } from "../edl/edit";
import { setAspect } from "../edl/edit";
import type { ARollSegment, CameraMove, CaptionOverride, Look, PresetId, TimelineProject, TransitionKind } from "../../types/timeline";
import { SOUNDS } from "./animations";

/**
 * A finished style in one click: look, captions, colour, camera, transitions and dressing.
 * A recipe only decides how things look. It never cuts, reorders or rewrites what was said.
 */
export interface Recipe {
  id: string;
  name: string;
  description: string;
  /** What it changes, in a few words each, shown before someone commits to it. */
  does: string[];
  /** The shape it is made for, when it only works in one. */
  aspect?: AspectRatio;
  apply: (project: TimelineProject, newId: (prefix: string) => string) => TimelineProject;
}

interface Settings {
  look: PresetId;
  captions?: CaptionOverride;
  colour?: Look;
  /** Camera moves, handed out in turn to clips long enough to show them. */
  moves?: { kinds: CameraMove[]; amount: number };
  /** Transitions, handed out in turn to cuts where the footage really jumps. */
  transitions?: { kinds: TransitionKind[]; frames: number; every: number; intensity?: number };
  aspect?: AspectRatio;
  extras?: (project: TimelineProject, newId: (prefix: string) => string) => TimelineProject;
}

/** Cuts where time was skipped or the angle changed. A transition anywhere else hides nothing. */
function jumps(project: TimelineProject): ARollSegment[] {
  const { aRollSegments: clips } = project;
  return openCuts(project).filter((clip) => {
    const before = clips[clips.indexOf(clip) - 1];
    return before && clip.sourceStartFrame - sourceEnd(before) > project.fps * 0.4;
  });
}

const cook = ({ look, captions, colour, moves, transitions, aspect, extras }: Settings): Recipe["apply"] => (start, newId) => {
  const project: TimelineProject = { ...(aspect ? setAspect(start, aspect) : start), activePresetId: look, captionStyle: captions, transitions: [] };
  const clips = project.aRollSegments.map((clip, i): ARollSegment => {
    const long = clip.durationInFrames > project.fps * 1.2;
    return {
      ...clip,
      ...(colour && { grade: { exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, vignette: colour === "none" ? 0 : 0.22, grain: 0, blur: 0, look: colour, lookAmount: colour === "none" ? 1 : 0.7 } }),
      move: moves && long ? { kind: moves.kinds[i % moves.kinds.length], amount: moves.amount } : undefined,
    };
  });
  let next: TimelineProject = { ...project, aRollSegments: clips };
  if (transitions) {
    jumps(next).filter((_, i) => i % transitions.every === 0).forEach((cut, i) => {
      next = setTransition(next, cut.id, newId("transition"), { kind: transitions.kinds[i % transitions.kinds.length], durationInFrames: transitions.frames, ...(transitions.intensity !== undefined && { intensity: transitions.intensity }) });
    });
  }
  return extras ? extras(next, newId) : next;
};

/** Adds a graphic over the whole video, on a layer of its own that is easy to switch off. */
const throughout = (kind: string, params: Record<string, string | number | boolean | string[]>) => (project: TimelineProject, newId: (prefix: string) => string): TimelineProject => {
  const without = { ...project, overlays: project.overlays.filter((o) => !(o.type === "motion" && o.props.kind === kind)) };
  return addOverlay(without, { type: "motion", placement: "center", props: { kind, params } }, 0, newId("overlay"), { durationInFrames: project.durationInFrames, newLayer: newId("layer") }) ?? project;
};
/** A soft sound under each transition. */
const whooshes = (sound: string) => (project: TimelineProject, newId: (prefix: string) => string): TimelineProject => {
  const file = SOUNDS.find((s) => s.id === sound)!;
  return project.transitions.reduce((next, transition) => {
    const cut = next.aRollSegments.find((s) => s.id === transition.toSegmentId);
    if (!cut || next.audio?.some((a) => a.src === file.src && Math.abs(a.startFrame - cut.startFrame) < 20)) return next;
    return addAudio(next, { name: file.name, src: file.src, sourceDurationInFrames: file.frames, volume: file.volume * 0.7 }, Math.max(0, cut.startFrame - Math.round(file.frames * 0.45)), newId("audio")) ?? next;
  }, project);
};
const all = (...steps: ((project: TimelineProject, newId: (prefix: string) => string) => TimelineProject)[]) => (project: TimelineProject, newId: (prefix: string) => string) => steps.reduce((next, step) => step(next, newId), project);

export const RECIPES: Recipe[] = [
  {
    id: "viral-short",
    name: "Viral short",
    description: "Vertical, loud captions, a punch on every line.",
    aspect: "9:16",
    does: ["9:16 frame", "Yellow pop captions", "Step zooms", "Crash zooms and whips", "Whoosh sounds", "Progress bar"],
    apply: cook({
      look: "high-energy-creator",
      aspect: "9:16",
      captions: { mode: "pop", uppercase: true, maxWords: 3, highlight: "#FFE600", color: "#FFFFFF" },
      colour: "punch",
      moves: { kinds: ["zoom_steps", "push_in", "snap_zoom"], amount: 0.45 },
      transitions: { kinds: ["crash_zoom", "whip", "stretch"], frames: 14, every: 2, intensity: 0.6 },
      extras: all(whooshes("whoosh"), throughout("progress_bar", { place: "top", thickness: 14 })),
    }),
  },
  {
    id: "launch-film",
    name: "Launch film",
    description: "Black, white and calm, like a product reveal.",
    does: ["Keynote look", "Captions that come into focus", "Slow push", "Depth and focus transitions"],
    apply: cook({
      look: "keynote",
      captions: { mode: "blur_in", typeface: "geist", weight: 600, color: "#FFFFFF", maxWords: 6 },
      colour: "clean",
      moves: { kinds: ["push_in", "pull_out"], amount: 0.2 },
      transitions: { kinds: ["depth_push", "focus_pull", "light_edge"], frames: 24, every: 2 },
    }),
  },
  {
    id: "liquid-glass",
    name: "Liquid glass",
    description: "Clear panes over the picture, soft and bright.",
    does: ["Liquid glass look", "Glass captions", "Glass transitions", "Gentle drift"],
    apply: cook({
      look: "liquid-glass",
      captions: { mode: "glass", color: "#FFFFFF", maxWords: 5 },
      colour: "clean",
      moves: { kinds: ["drift", "push_in"], amount: 0.2 },
      transitions: { kinds: ["fluted", "glass_orb", "parallax"], frames: 28, every: 2 },
    }),
  },
  {
    id: "paper-cut",
    name: "Paper cut",
    description: "Ink, tall serifs and torn pages. Feels made by hand.",
    does: ["Paper look", "Serif accent captions", "Torn page and snapshot cuts", "Matte colour"],
    apply: cook({
      look: "paper",
      captions: { mode: "serif_mix", typeface: "geist", weight: 600, color: "#FFFFFF", highlight: "#FFD9A8", maxWords: 5 },
      colour: "matte",
      moves: { kinds: ["push_in", "handheld"], amount: 0.2 },
      transitions: { kinds: ["paper_tear", "snapshot"], frames: 28, every: 2 },
    }),
  },
  {
    id: "podcast",
    name: "Podcast clip",
    description: "Calm, warm and readable. The talk stays in charge.",
    does: ["Editorial look", "Karaoke captions", "Slow drift", "Soft colour", "Dissolves on topic changes"],
    apply: cook({
      look: "editorial-dark",
      captions: { mode: "karaoke", maxWords: 6 },
      colour: "warm_film",
      moves: { kinds: ["push_in", "drift", "pull_out"], amount: 0.22 },
      transitions: { kinds: ["blur_fade", "soft_wipe"], frames: 18, every: 3, intensity: 0.4 },
    }),
  },
  {
    id: "documentary",
    name: "Documentary",
    description: "Cinema bars, film colour, quiet type.",
    does: ["Cinema bars", "Teal and orange", "Slow push", "Subtitle captions", "Dips to black"],
    apply: cook({
      look: "swiss-grid",
      captions: { mode: "plain", color: "#FFFFFF", maxWords: 8, enter: "fade" },
      colour: "teal_orange",
      moves: { kinds: ["push_in", "pull_out"], amount: 0.18 },
      transitions: { kinds: ["dip", "burn"], frames: 24, every: 3 },
      extras: throughout("cinema_bars", { size: 10 }),
    }),
  },
  {
    id: "explainer",
    name: "Explainer",
    description: "Bright, friendly and tidy, for teaching something.",
    does: ["Clean light look", "Highlighter captions", "Key words picked out", "Shape transitions"],
    apply: cook({
      look: "clean-saas-light",
      captions: { mode: "highlighter", highlight: "#FFE600", color: "#FFFFFF", maxWords: 6, emphasis: true },
      colour: "clean",
      moves: { kinds: ["push_in", "none"], amount: 0.2 },
      transitions: { kinds: ["circles", "liquid", "slices"], frames: 24, every: 2 },
    }),
  },
  {
    id: "fast-explainer",
    name: "Fast explainer",
    description: "Cuts that keep going closer, pictures on a pale wall, pages that slide like cards.",
    does: ["Gallery look", "Closer on every other cut", "Bold plain captions", "Card and slit transitions", "Swooshes"],
    apply: cook({
      look: "gallery",
      captions: { mode: "plain", typeface: "inter-tight", weight: 800, color: "#FFFFFF", maxWords: 4, shadow: 0.6, enter: "pop" },
      colour: "clean",
      transitions: { kinds: ["card_slide", "slit", "open_up", "bar_wipe"], frames: 26, every: 3 },
      extras: all((project) => alternateFraming(project, 1.14), whooshes("swoosh-soft")),
    }),
  },
  {
    id: "retro",
    name: "Camcorder",
    description: "A tape from 1994, tracking noise included.",
    does: ["VHS colour", "Camcorder screen", "Typed captions", "Data mosh and TV cuts"],
    apply: cook({
      look: "broadcast",
      captions: { mode: "typed", highlight: "#7CFF6B", color: "#FFFFFF", maxWords: 7 },
      colour: "vhs",
      moves: { kinds: ["handheld"], amount: 0.25 },
      transitions: { kinds: ["datamosh", "tv_off", "scanlines"], frames: 20, every: 2, intensity: 0.6 },
      extras: throughout("camcorder", { lines: 0.35, tracking: 0.4 }),
    }),
  },
  {
    id: "clean",
    name: "Bare",
    description: "Takes every effect off and leaves the cut and the captions.",
    does: ["No transitions", "No camera moves", "Original colour", "The look’s own captions"],
    apply: (project) => ({
      ...project,
      captionStyle: undefined,
      transitions: [],
      aRollSegments: project.aRollSegments.map(({ move: _move, grade: _grade, stage: _stage, ...clip }) => clip),
    }),
  },
];

/** Whether a graphic still sits where it was put, used by tests to prove that recipes respect manual work. */
export const keepsManualWork = (before: TimelineProject, after: TimelineProject): boolean =>
  before.overlays.every((o) => {
    const now = after.overlays.find((n) => n.id === o.id);
    return now !== undefined && now.startFrame === o.startFrame && JSON.stringify(transformAt(now, 0)) === JSON.stringify(transformAt(o, 0));
  }) && Boolean(layerById(after, GRAPHICS_LAYER));
