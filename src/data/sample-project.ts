import { buildProject } from "../lib/edl/applyPlan";
import { addAudio, addOverlay, renameBlock, updateOverlay, updateSegment, updateSpeaker, updateTransition, type NewOverlay } from "../lib/edl/edit";
import { addLayer, depthOf, DIRECTOR_LAYER, EFFECTS_LAYER, GRAPHICS_LAYER, VIDEO_LAYER } from "../lib/edl/layers";
import { sourceToTimeline, tightenTranscript } from "../lib/edl/segments";
import { FPS, secondsToFrames } from "../lib/edl/time";
import { SOUNDS } from "../lib/library/animations";
import type { PresetId, TimelineProject, TransitionKind } from "../types/timeline";
import { SAMPLE_CLIP, SAMPLE_LOUDNESS, SAMPLE_SUBJECT, SAMPLE_TRANSCRIPT } from "./sample";
import { at, SAMPLE_PLAN } from "./sample-plan";

const TEXTURE_LAYER = "texture";
const BACKDROP_LAYER = "backdrop";
const motion = (kind: string, params: Record<string, string | number | boolean>, extra: Partial<NewOverlay> = {}): NewOverlay => ({ type: "motion", placement: "center", props: { kind, params }, ...extra }) as NewOverlay;
const spot = (x: number, y: number, scale = 1) => ({ x, y, scale, rotation: 0, opacity: 1 });

interface Touch {
  /** The words it comes in on, and how many seconds before or after them. */
  phrase: string;
  shift?: number;
  seconds: number;
  name: string;
  layer?: string;
  sound?: string;
  block: NewOverlay;
}
/** What a person adds after the director: names, jokes, texture. Each is an ordinary, editable block. */
const TOUCHES: Touch[] = [
  { phrase: "We're gonna go", shift: -0.4, seconds: 4.2, name: "Rewind", layer: TEXTURE_LAYER, sound: "glitch", block: motion("camcorder", { mode: "REW ◀◀", date: "1993", clock: "", lines: 0.5, tracking: 0.9 }) },
  { phrase: "This is 1993.", shift: -0.7, seconds: 3, name: "Back to 1993", sound: "impact", block: motion("rolling_number", { value: "1993", label: "", size: 420, seconds: 1.1 }, { stage: "dim", transform: spot(0, -70) }) },
  { phrase: "well, I was nine.", seconds: 3.4, name: "Jake’s name", sound: "swoosh-soft", block: { type: "lower_third", placement: "right", props: { heading: "Jake Archibald", subheading: "HTTP 203 podcast" } } },
  { phrase: "But I'm gonna say", shift: -0.1, seconds: 2, name: "Confidence", sound: "pop", block: motion("gauge", { title: "Confidence", value: 100, low: "None", high: "Full" }, { placement: "left" }) },
  { phrase: "as if the camera", seconds: 3, name: "Surma’s name", sound: "swoosh-soft", block: { type: "lower_third", placement: "left", props: { heading: "Surma", subheading: "HTTP 203 podcast" } } },
  { phrase: "“Um, well, actually.”", shift: -0.1, seconds: 1.8, name: "Well, actually", sound: "pop", block: motion("sticker_text", { text: "Well, actually…", size: 104, angle: -6 }, { transform: spot(70, -350) }) },
  { phrase: "It can be cross-origin.", shift: -0.2, seconds: 6, name: "Night hills", layer: BACKDROP_LAYER, block: motion("backdrop_dither", {}) },
  { phrase: "entirely stateless before that,", seconds: 2.4, name: "Stateless", sound: "swoosh-soft", block: motion("highlighter", { text: "HTTP is\nstateless", highlight: "stateless", size: 132, delay: 0.25 }, { transform: spot(60, -270) }) },
  { phrase: "your URL at the", shift: -0.2, seconds: 3.4, name: "Old browser", sound: "typing", block: motion("browser", { url: "example.com", title: "Page 12", note: "Still the same address as page 1", width: 1000 }, { stage: "blur", transform: spot(0, -60) }) },
];

/** One for each cut, in order. The tape is switched off, and the dithered hills leave by dither. */
const CUTS: TransitionKind[] = ["tv_off", "film_roll", "whip", "dither", "liquid", "crash_zoom", "mirror"];
const soundById = (id: string) => SOUNDS.find((s) => s.id === id)!;

/** Finishes the sample by hand: names, a few jokes, a different transition on each cut, and sounds. */
export function dressSample(plain: TimelineProject): TimelineProject {
  /** When a phrase is said, on the timeline of the finished edit. */
  const said = (phrase: string) => sourceToTimeline(plain.aRollSegments, secondsToFrames(SAMPLE_TRANSCRIPT[at(phrase)].start, plain.fps));
  let project = addLayer(plain, "graphics", TEXTURE_LAYER, { name: "Texture" });
  project = addLayer(project, "graphics", BACKDROP_LAYER, { name: "Behind the video", index: depthOf(project, VIDEO_LAYER) + 1 });
  const withSound = (current: TimelineProject, sound: string, frame: number, id: string, volume = 1) => {
    const { name, src, frames, volume: usual } = soundById(sound);
    return addAudio(current, { name, src, sourceDurationInFrames: frames, volume: usual * volume }, Math.max(0, frame), id, { layer: EFFECTS_LAYER }) ?? current;
  };

  TOUCHES.forEach(({ phrase, shift = 0, seconds, name, layer = GRAPHICS_LAYER, sound, block }, i) => {
    const id = `touch-${i + 1}`;
    const start = Math.max(0, said(phrase) + secondsToFrames(shift, project.fps));
    const placed = addOverlay(project, block, start, id, { durationInFrames: secondsToFrames(seconds, project.fps), layer });
    if (!placed) return;
    project = renameBlock(placed, { track: "overlay", id }, name);
    if (sound) project = withSound(project, sound, start, `sound-${i + 1}`, 0.6);
  });
  for (const [i, transition] of project.transitions.entries()) {
    project = updateTransition(project, transition.id, { kind: CUTS[i % CUTS.length], durationInFrames: 20, intensity: 0.55 });
    const cut = project.aRollSegments.find((s) => s.id === transition.toSegmentId)!;
    project = withSound(project, "whoosh", cut.startFrame - 9, `whoosh-${i + 1}`, 0.55);
  }
  // The definition makes room for itself, which lets the layer behind the video show.
  const definition = project.overlays.find((o) => o.layer === DIRECTOR_LAYER && o.type === "motion" && o.props.kind === "definition");
  if (definition) project = updateOverlay(project, definition.id, (o) => ({ ...o, stage: "left" }));
  // An old tape for the trip back in time, until the first transition switches it off.
  const tape = project.transitions[0]?.toSegmentId;
  for (const clip of project.aRollSegments.slice(0, project.aRollSegments.findIndex((s) => s.id === tape))) {
    project = updateSegment(project, clip.id, { grade: { look: "vhs", lookAmount: 0.8, exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, vignette: 0.3, grain: 0.2, blur: 0 } });
  }
  project = updateSpeaker(updateSpeaker(project, "speaker-1", { name: "Jake" }), "speaker-2", { name: "Surma" });
  return { ...project, captionStyle: { bySpeaker: true } };
}

/** The finished sample edit, built by the same code path as every other project. */
export function sampleProject(activePresetId: PresetId): TimelineProject {
  const sourceDurationInFrames = Math.floor(SAMPLE_CLIP.durationInSeconds * FPS);
  const { segments } = tightenTranscript(SAMPLE_TRANSCRIPT, { fps: FPS, durationInFrames: sourceDurationInFrames });
  const { project } = buildProject({
    id: "sample",
    plan: SAMPLE_PLAN,
    transcript: SAMPLE_TRANSCRIPT,
    segments,
    fps: FPS,
    sourceDurationInFrames,
    activePresetId,
    aRollSrc: SAMPLE_CLIP.src,
    loudness: SAMPLE_LOUDNESS,
    sourceAspect: 16 / 9,
    subject: SAMPLE_SUBJECT,
  });
  return dressSample(project);
}

/** A moment that shows what an edit looks like, for previews that wait to be played. */
export const SAMPLE_STILL_FRAME: number = (() => {
  const shown = sampleProject("editorial-dark").overlays.find((o) => o.type === "motion" && o.props.kind === "definition");
  return shown ? shown.startFrame + Math.min(90, shown.durationInFrames - 20) : 0;
})();
