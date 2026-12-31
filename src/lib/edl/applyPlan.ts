import type {
  AiBeat,
  AiEditPlan,
  ARollSegment,
  MapStop,
  OverlayBlock,
  Param,
  PresetId,
  Subject,
  TimelineProject,
  TranscriptWord,
  TransitionBlock,
} from "../../types/timeline";
import { flightSeconds, lengthOf } from "../../remotion/maps/camera";
import { CLOSENESS, makeStop } from "../map/stops";
import { clipKeys, shiftKeys } from "./animate";
import { buildCaptions, speakersIn } from "./captions";
import { DEFAULT_FLOW } from "./flow";
import { defaultLayers, DIRECTOR_LAYER, layerById, videoLayer } from "./layers";
import { sanitizeTimelineWithReport, type SanitizeReport } from "./sanitizeTimeline";
import {
  packSegments,
  sourceToTimeline,
  sourceToTimelineExact,
  speedOf,
  totalDuration,
} from "./segments";
import { clamp, secondsToFrames } from "./time";
import { DEFAULT_TRANSITION_FRAMES } from "./transitions";

/** A zoom edge this close to an existing cut moves onto it, so no sliver snaps back early. */
const SNAP_SECONDS = 0.5;

/** Splits the segment under `frame` in two. Returns the input when `frame` is already a cut. */
export function splitSegments(
  segments: ARollSegment[],
  frame: number,
  minPiece = 1,
): ARollSegment[] {
  return segments.flatMap((segment) => {
    const offset = frame - segment.startFrame;
    if (offset < minPiece || segment.durationInFrames - offset < minPiece) return [segment];
    const sourceStartFrame = segment.sourceStartFrame + Math.round(offset * speedOf(segment));
    return [
      { ...segment, durationInFrames: offset, ...(segment.keyframes && { keyframes: clipKeys(segment.keyframes, offset) }) },
      {
        ...segment,
        id: `${segment.id}-${sourceStartFrame}`,
        startFrame: segment.startFrame + offset,
        sourceStartFrame,
        durationInFrames: segment.durationInFrames - offset,
        ...(segment.keyframes && { keyframes: shiftKeys(segment.keyframes, offset) }),
      },
    ];
  });
}

/** Resolves a word index to a spoken word, skipping forward past fillers. */
function spokenWord(transcript: TranscriptWord[], index: number): TranscriptWord | undefined {
  const start = clamp(Math.round(index), 0, transcript.length - 1);
  return (
    transcript.slice(start).find((word) => !word.isFiller) ??
    transcript.slice(0, start).findLast((word) => !word.isFiller)
  );
}

function snapToCut(segments: ARollSegment[], frame: number, fps: number): number {
  const cuts = [...segments.map((segment) => segment.startFrame), totalDuration(segments)];
  const nearest = cuts.reduce((best, cut) => (Math.abs(cut - frame) < Math.abs(best - frame) ? cut : best));
  return Math.abs(nearest - frame) <= SNAP_SECONDS * fps ? nearest : frame;
}

function applyZooms(
  segments: ARollSegment[],
  transcript: TranscriptWord[],
  zooms: Extract<AiBeat, { type: "punch_zoom" }>[],
  fps: number,
): ARollSegment[] {
  return zooms.reduce((current, zoom) => {
    const first = spokenWord(transcript, zoom.anchorWord);
    const last = spokenWord(transcript, Math.max(zoom.anchorWord, zoom.endWord));
    if (!first || !last) return current;
    const from = snapToCut(current, sourceToTimeline(current, secondsToFrames(first.start, fps)), fps);
    const to = snapToCut(current, sourceToTimeline(current, secondsToFrames(last.end, fps)), fps);
    if (to - from < fps / 2) return current;
    const split = splitSegments(splitSegments(current, from), to);
    return split.map((segment) => {
      const middle = segment.startFrame + segment.durationInFrames / 2;
      return middle >= from && middle < to ? { ...segment, zoom: clamp(zoom.scale, 1, 1.5) } : segment;
    });
  }, segments);
}

/** Puts each transition on the cut nearest to its anchor word, if one is close enough. */
function placeTransitions(
  segments: ARollSegment[],
  transcript: TranscriptWord[],
  beats: Extract<AiBeat, { type: "transition" }>[],
  fps: number,
): TransitionBlock[] {
  return beats.flatMap((beat, i) => {
    const word = spokenWord(transcript, beat.anchorWord);
    if (!word) return [];
    const at = sourceToTimeline(segments, secondsToFrames(word.start, fps));
    const cuts = segments
      .slice(1)
      // Cuts made only for a zoom play continuous footage; a transition there would be noise.
      .filter((segment, index) => segments[index].sourceStartFrame + segments[index].durationInFrames !== segment.sourceStartFrame);
    const nearest = cuts.sort((a, b) => Math.abs(a.startFrame - at) - Math.abs(b.startFrame - at))[0];
    if (!nearest || Math.abs(nearest.startFrame - at) > fps) return [];
    return [
      {
        id: `trans-${i + 1}`,
        toSegmentId: nearest.id,
        durationInFrames: DEFAULT_TRANSITION_FRAMES,
        kind: "preset" as const,
      },
    ];
  });
}

const beatsOf = <T extends AiBeat["type"]>(plan: AiEditPlan, type: T) =>
  plan.beats.filter((beat): beat is Extract<AiBeat, { type: T }> => beat.type === type);

const short = (text: string, max: number) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
};
type GraphicBeat = Exclude<AiBeat, { type: "punch_zoom" | "transition" }>;
type Drawn = Pick<OverlayBlock, "type" | "props"> & Partial<Pick<OverlayBlock, "transform" | "stage" | "placement">>;

/**
 * The content of a beat as something the timeline can hold. Beats with no graphic of their own
 * are drawn by a motion graphic. Null when there is not enough in one to show.
 */
function drawBeat(beat: GraphicBeat): Drawn | null {
  const motion = (kind: string, params: Record<string, Param>, extra: Partial<Drawn> = {}): Drawn => ({ type: "motion", props: { kind, params }, ...extra }) as Drawn;
  switch (beat.type) {
    case "stat_counter": {
      const { value, prefix, suffix, label } = beat.props;
      // "1,993" is a quantity. A year is written without the comma, and rolls into place.
      const year = !prefix && !suffix && Number.isInteger(value) && value >= 1800 && value <= 2100;
      return year ? motion("rolling_number", { value: String(value), label: short(label, 48), size: 300 }, { placement: "center", transform: { x: 0, y: -60, scale: 1, rotation: 0, opacity: 1 }, stage: "dim" }) : { type: beat.type, props: beat.props };
    }
    case "key_phrase": {
      const text = short(beat.props.text, 60);
      return text ? motion("highlighter", { text, highlight: short(beat.props.highlight ?? "", 40), size: 96 }, { placement: "center", transform: { x: 0, y: 236, scale: 1, rotation: 0, opacity: 1 } }) : null;
    }
    case "timeline": {
      const events = beat.props.events.filter((e) => e.when.trim() && e.what.trim()).slice(0, 5).map((e) => `${short(e.when.replace(/:/g, "."), 12)}: ${short(e.what, 44)}`);
      return events.length < 2 ? null : motion("timeline", { title: short(beat.props.title, 48), events, active: clamp(Math.round(beat.props.active), 0, events.length) }, { placement: "center", transform: { x: 0, y: 236, scale: 0.94, rotation: 0, opacity: 1 } });
    }
    case "definition":
      return beat.props.term.trim() && beat.props.meaning.trim() ? motion("definition", { term: short(beat.props.term, 28), kind: "", meaning: short(beat.props.meaning, 170) }) : null;
    case "versus": {
      const { left, right, leftNote = "", rightNote = "" } = beat.props;
      return left.trim() && right.trim() ? motion("versus", { left: short(left, 24), right: short(right, 24), leftNote: short(leftNote, 48), rightNote: short(rightNote, 48), cover: false }, { placement: "center", stage: "dim" }) : null;
    }
    case "code":
      return beat.props.code.trim() ? motion("code", { file: short(beat.props.file || "index.html", 32), code: beat.props.code.split("\n").slice(0, 8).join("\n").slice(0, 600) }, { placement: "center", stage: "blur" }) : null;
    case "flow": {
      const steps = beat.props.steps.filter((step) => step.trim()).slice(0, 4).map((step) => short(step, 18));
      return steps.length < 2 ? null : motion("flow", { title: short(beat.props.title, 40), steps }, { placement: "center", transform: { x: 0, y: 214, scale: 1, rotation: 0, opacity: 1 } });
    }
    case "map": {
      const places = beat.props.places.filter((p) => p.name.trim() && Math.abs(p.lat) <= 85 && Math.abs(p.lng) <= 180).slice(0, 4).map((p, i) => makeStop({ name: short(p.name, 40), lng: p.lng, lat: p.lat, zoom: CLOSENESS[p.close ?? "city"], hold: 2 }, i));
      const stops = places.map((stop, i) => (i === 0 ? stop : { ...stop, travel: flightSeconds(places[i - 1], stop) }));
      return stops.length === 0 ? null : motion("map_journey", { stops, ...(stops.length > 1 && { ending: "whole", ride: "plane" }) }, { placement: "center" });
    }
    case "checklist": {
      const items = beat.props.items.filter((item) => item.trim()).slice(0, 6).map((item) => short(item, 48));
      return items.length === 0 ? null : { type: "checklist", props: { ...beat.props, title: short(beat.props.title, 60), items } };
    }
    case "title_card":
      return beat.props.title.trim() ? { type: "title_card", props: { ...beat.props, title: short(beat.props.title, 60) } } : null;
    default:
      return { type: beat.type, props: beat.props } as Drawn;
  }
}

const mapSeconds = (drawn: Drawn): number => { const { params } = drawn.props as { params: Record<string, Param> }; const stops = params.stops as MapStop[]; return lengthOf({ stops, opening: "space", ending: stops.length > 1 ? "whole" : "stay" }); };

function overlaysFor(plan: AiEditPlan, transcript: TranscriptWord[], segments: ARollSegment[], fps: number, idPrefix: string) {
  return plan.beats.flatMap((beat, i): OverlayBlock[] => {
    if (beat.type === "punch_zoom" || beat.type === "transition") return [];
    const word = spokenWord(transcript, beat.anchorWord);
    if (!word) return [];
    const drawn = drawBeat(beat);
    if (!drawn) return [];
    const startFrame =
      sourceToTimelineExact(segments, secondsToFrames(word.start, fps)) ??
      sourceToTimeline(segments, secondsToFrames(word.start, fps));
    return [
      {
        placement: beat.placement,
        ...drawn,
        id: `${idPrefix}-${i + 1}`,
        layer: DIRECTOR_LAYER,
        startFrame,
        // A journey takes as long as it has places to show.
        durationInFrames: Math.max(1, secondsToFrames(beat.type === "map" ? mapSeconds(drawn) : beat.durationSeconds, fps)),
      } as OverlayBlock,
    ];
  });
}

export interface BuildProjectInput {
  plan: AiEditPlan;
  transcript: TranscriptWord[];
  segments: ARollSegment[];
  fps: number;
  sourceDurationInFrames: number;
  activePresetId: PresetId;
  aRollSrc: string;
  id: string;
  title?: string;
  /** Loudness of the recording, for sound-reactive graphics. */
  loudness?: string;
  sourceAspect?: number;
  subject?: Subject[];
}

/** Turns a director's plan into a complete, sanitized project. No model output gets past this. */
export function buildProject(input: BuildProjectInput): SanitizeReport {
  const { plan, transcript, fps, sourceDurationInFrames } = input;
  const speakers = speakersIn(transcript);
  const segments = packSegments(applyZooms(input.segments, transcript, beatsOf(plan, "punch_zoom"), fps));
  return sanitizeTimelineWithReport({
    id: input.id,
    title: input.title?.trim() || plan.title,
    fps,
    width: 1920,
    height: 1080,
    durationInFrames: totalDuration(segments),
    activePresetId: input.activePresetId,
    aRollSrc: input.aRollSrc,
    sourceDurationInFrames,
    aRollSegments: segments,
    overlays: overlaysFor(plan, transcript, segments, fps, "beat"),
    transitions: placeTransitions(segments, transcript, beatsOf(plan, "transition"), fps),
    captions: buildCaptions(transcript, segments, fps),
    layers: defaultLayers(),
    flow: DEFAULT_FLOW,
    ...(speakers.length > 0 && { speakers }),
    ...(input.loudness && { loudness: input.loudness }),
    ...(input.sourceAspect && { sourceAspect: input.sourceAspect }),
    ...(input.subject && input.subject.length > 0 && { subject: input.subject }),
  });
}

/**
 * Directs an edit that already exists. The plan replaces what is on the director's layer and,
 * if asked, the transitions. Cuts, captions, sound and every other layer stay as they are.
 */
export function redirectProject(
  project: TimelineProject,
  plan: AiEditPlan,
  transcript: TranscriptWord[],
  options: { transitions: boolean; idPrefix: string },
): SanitizeReport {
  const { aRollSegments: segments, fps } = project;
  // Someone may have deleted the layer. It comes back in front of the video, behind their own work.
  const layers = layerById(project, DIRECTOR_LAYER)
    ? project.layers
    : project.layers.toSpliced(project.layers.indexOf(videoLayer(project)), 0, defaultLayers().find((layer) => layer.id === DIRECTOR_LAYER)!);
  const proposed = sanitizeTimelineWithReport({
    ...project,
    overlays: overlaysFor(plan, transcript, segments, fps, options.idPrefix),
    transitions: placeTransitions(segments, transcript, beatsOf(plan, "transition"), fps).map((t) => ({ ...t, id: `${options.idPrefix}-${t.id}` })),
  });
  const kept = project.overlays.filter((overlay) => overlay.layer !== DIRECTOR_LAYER);
  return {
    notes: proposed.notes,
    project: {
      ...project,
      layers,
      overlays: [...proposed.project.overlays, ...kept].sort((a, b) => a.startFrame - b.startFrame),
      transitions: options.transitions ? proposed.project.transitions : project.transitions,
    },
  };
}
