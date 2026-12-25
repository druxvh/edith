import type {
  AiBeat,
  AiEditPlan,
  ARollSegment,
  OverlayBlock,
  PresetId,
  TimelineProject,
  TranscriptWord,
  TransitionBlock,
} from "../../types/timeline";
import { buildCaptions } from "./captions";
import { sanitizeTimelineWithReport, type SanitizeReport } from "./sanitizeTimeline";
import {
  packSegments,
  sourceToTimeline,
  sourceToTimelineExact,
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
    return [
      { ...segment, durationInFrames: offset },
      {
        ...segment,
        id: `${segment.id}-${segment.sourceStartFrame + offset}`,
        startFrame: segment.startFrame + offset,
        sourceStartFrame: segment.sourceStartFrame + offset,
        durationInFrames: segment.durationInFrames - offset,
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
}

/** Turns a director's plan into a complete, sanitized project. No model output gets past this. */
export function buildProject(input: BuildProjectInput): SanitizeReport {
  const { plan, transcript, fps, sourceDurationInFrames } = input;
  const beatsOf = <T extends AiBeat["type"]>(type: T) =>
    plan.beats.filter((beat): beat is Extract<AiBeat, { type: T }> => beat.type === type);

  const segments = packSegments(applyZooms(input.segments, transcript, beatsOf("punch_zoom"), fps));

  const overlays = plan.beats.flatMap((beat, i): OverlayBlock[] => {
    if (beat.type === "punch_zoom" || beat.type === "transition") return [];
    const word = spokenWord(transcript, beat.anchorWord);
    if (!word) return [];
    const { anchorWord: _anchor, durationSeconds, ...block } = beat;
    const startFrame =
      sourceToTimelineExact(segments, secondsToFrames(word.start, fps)) ??
      sourceToTimeline(segments, secondsToFrames(word.start, fps));
    return [
      {
        ...block,
        id: `beat-${i + 1}`,
        startFrame,
        durationInFrames: Math.max(1, secondsToFrames(durationSeconds, fps)),
      } as OverlayBlock,
    ];
  });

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
    overlays,
    transitions: placeTransitions(segments, transcript, beatsOf("transition"), fps),
    captions: buildCaptions(transcript, segments, fps),
  });
}

