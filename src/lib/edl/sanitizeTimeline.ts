import {
  MAX_ZOOM,
  MIN_ZOOM,
  TimelineProjectSchema,
  type ARollSegment,
  type CaptionBlock,
  type OverlayBlock,
  type TimelineProject,
  type TransitionBlock,
} from "../../types/timeline";
import { normalizeLayers } from "./layers";
import { isStill, packSegments, speedOf, totalDuration } from "./segments";
import { clamp } from "./time";
import { MIN_TRANSITION_FRAMES, maxTransitionFrames } from "./transitions";

/**
 * Deterministic guardrails applied to every generated edit. Pure: same input, same output,
 * and the input is never mutated. A model can propose anything; this decides what ships.
 */
export const PACING = {
  /** Quiet time between two graphics. 120 frames at 30fps. */
  minGapSeconds: 4,
  minOverlaySeconds: 2.5,
  maxOverlaySeconds: 8,
  /** Furthest a graphic may slide from the words it illustrates before it is dropped. */
  maxShiftSeconds: 1.5,
} as const;
/** How much of its time a map needs at least. */
const JOURNEY_SHARE = 0.75;

export interface SanitizeReport {
  project: TimelineProject;
  notes: string[];
}

const trimText = (text: string, max: number) => {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
};
const optionalText = (text: string | undefined, max: number) => {
  const clean = text ? trimText(text, max) : "";
  return clean || undefined;
};
const finite = (value: number, fallback = 0) => (Number.isFinite(value) ? value : fallback);

/** Keeps copy inside what each component is designed to hold. Null means nothing to show. */
function sanitizeProps(overlay: OverlayBlock): OverlayBlock | null {
  switch (overlay.type) {
    case "stat_counter": {
      const { value, prefix, suffix, label, sublabel } = overlay.props;
      if (!Number.isFinite(value)) return null;
      return {
        ...overlay,
        props: {
          value,
          // Spaces matter here (" min"), so prefix and suffix are cut but not trimmed.
          prefix: prefix?.slice(0, 4) || undefined,
          suffix: suffix?.slice(0, 8) || undefined,
          label: trimText(label, 60),
          sublabel: optionalText(sublabel, 80),
        },
      };
    }
    case "bar_chart": {
      const items = overlay.props.items
        .filter((item) => Number.isFinite(item.value) && item.label.trim())
        .slice(0, 6)
        .map((item) => ({ label: trimText(item.label, 16), value: item.value }));
      if (items.length < 2) return null;
      return {
        ...overlay,
        props: {
          title: trimText(overlay.props.title, 60),
          suffix: overlay.props.suffix?.slice(0, 4) || undefined,
          items,
        },
      };
    }
    case "donut_chart":
      return {
        ...overlay,
        props: {
          title: trimText(overlay.props.title, 60),
          percentage: clamp(finite(overlay.props.percentage), 0, 100),
          label: trimText(overlay.props.label, 60),
        },
      };
    case "lower_third":
      return {
        ...overlay,
        props: {
          heading: trimText(overlay.props.heading, 40),
          subheading: trimText(overlay.props.subheading, 60),
        },
      };
    case "progress_steps": {
      const steps = overlay.props.steps
        .map((step) => trimText(step, 48))
        .filter(Boolean)
        .slice(0, 6);
      if (steps.length < 2) return null;
      return {
        ...overlay,
        props: {
          title: trimText(overlay.props.title, 60),
          steps,
          activeIndex: clamp(Math.round(finite(overlay.props.activeIndex)), 0, steps.length - 1),
        },
      };
    }
    case "kinetic_quote": {
      const quote = trimText(overlay.props.quote, 120);
      if (!quote) return null;
      return { ...overlay, props: { quote, accentWord: optionalText(overlay.props.accentWord, 24) } };
    }
    case "broll_card":
      return {
        ...overlay,
        props: {
          title: trimText(overlay.props.title, 60),
          caption: optionalText(overlay.props.caption, 90),
          imageSrc: overlay.props.imageSrc,
        },
      };
    default:
      // Only people place the other types, and the schema has already checked them.
      return overlay;
  }
}

function sanitizeSegments(segments: ARollSegment[], sourceDurationInFrames: number): ARollSegment[] {
  const valid = segments.flatMap((segment) => {
    if (isStill(segment)) return segment.durationInFrames > 0 ? [segment] : [];
    const sourceStartFrame = Math.round(finite(segment.sourceStartFrame));
    const durationInFrames = Math.min(
      Math.round(finite(segment.durationInFrames)),
      Math.floor((sourceDurationInFrames - sourceStartFrame) / speedOf(segment)),
    );
    if (sourceStartFrame < 0 || durationInFrames < 1) return [];
    return [
      {
        ...segment,
        sourceStartFrame,
        durationInFrames,
        zoom: clamp(finite(segment.zoom, 1), MIN_ZOOM, MAX_ZOOM),
        focusX: clamp(finite(segment.focusX, 0.5), 0, 1),
        focusY: clamp(finite(segment.focusY, 0.5), 0, 1),
      },
    ];
  });
  if (valid.length > 0) return packSegments(valid);
  return [
    {
      id: "seg-1",
      startFrame: 0,
      durationInFrames: sourceDurationInFrames,
      sourceStartFrame: 0,
      zoom: 1,
      focusX: 0.5,
      focusY: 0.4,
    },
  ];
}

function sanitizeOverlays(
  overlays: OverlayBlock[],
  total: number,
  fps: number,
): { overlays: OverlayBlock[]; notes: string[] } {
  const notes: string[] = [];
  const minGap = Math.round(PACING.minGapSeconds * fps);
  const minLength = Math.min(total, Math.round(PACING.minOverlaySeconds * fps));
  const maxLength = Math.round(PACING.maxOverlaySeconds * fps);
  const maxShift = Math.round(PACING.maxShiftSeconds * fps);
  // A journey over a map takes as long as it has places to show. Squeezed, its camera would race.
  const isJourney = (overlay: OverlayBlock) => overlay.type === "motion" && overlay.props.kind === "map_journey";
  const leastOf = (overlay: OverlayBlock) => (isJourney(overlay) ? Math.min(total, Math.max(minLength, Math.round(overlay.durationInFrames * JOURNEY_SHARE))) : minLength);
  const least = new Map(overlays.map((overlay) => [overlay.id, leastOf(overlay)]));

  const candidates = overlays
    .flatMap((overlay) => {
      const clean = sanitizeProps(overlay);
      if (!clean) {
        notes.push(`Dropped an empty ${overlay.type.replace("_", " ")}.`);
        return [];
      }
      const startFrame = clamp(Math.round(finite(clean.startFrame)), 0, total - minLength);
      if (isJourney(clean) && total - startFrame < least.get(clean.id)!) {
        notes.push("Dropped a map, because the video ends before it could show its places.");
        return [];
      }
      const durationInFrames = clamp(
        Math.round(finite(clean.durationInFrames, minLength)),
        minLength,
        Math.min(isJourney(clean) ? Infinity : maxLength, total - startFrame),
      );
      return [{ ...clean, startFrame, durationInFrames }];
    })
    .sort((a, b) => a.startFrame - b.startFrame);

  const kept: OverlayBlock[] = [];
  for (const candidate of candidates) {
    const previous = kept.at(-1);
    if (!previous) {
      kept.push(candidate);
      continue;
    }
    let previousEnd = previous.startFrame + previous.durationInFrames;
    let missing = previousEnd + minGap - candidate.startFrame;
    if (missing > 0) {
      // First give back time from the earlier graphic, then nudge this one later.
      const spare = Math.min(missing, Math.max(0, previous.durationInFrames - (least.get(previous.id) ?? minLength)));
      const roomAfterTrim = missing - spare;
      const latestStart = total - minLength;
      if (roomAfterTrim > maxShift || candidate.startFrame + roomAfterTrim > latestStart) {
        notes.push(`Dropped a ${candidate.type.replace("_", " ")} that crowded the one before it.`);
        continue;
      }
      if (spare > 0) {
        kept[kept.length - 1] = {
          ...previous,
          durationInFrames: previous.durationInFrames - spare,
        };
      }
      previousEnd -= spare;
      missing = roomAfterTrim;
    }
    const startFrame = candidate.startFrame + Math.max(0, missing);
    kept.push({
      ...candidate,
      startFrame,
      durationInFrames: Math.min(candidate.durationInFrames, total - startFrame),
    });
  }
  return { overlays: kept, notes };
}

function sanitizeTransitions(
  transitions: TransitionBlock[],
  segments: ARollSegment[],
  sourceDurationInFrames: number,
): TransitionBlock[] {
  const used = new Set<string>();
  return transitions
    .flatMap((transition) => {
      const index = segments.findIndex((segment) => segment.id === transition.toSegmentId);
      if (index < 1 || used.has(transition.toSegmentId)) return [];
      const limit = maxTransitionFrames(segments, index, sourceDurationInFrames);
      if (limit < MIN_TRANSITION_FRAMES) return [];
      used.add(transition.toSegmentId);
      return [
        {
          index,
          block: {
            ...transition,
            durationInFrames: clamp(
              Math.round(finite(transition.durationInFrames, MIN_TRANSITION_FRAMES)),
              MIN_TRANSITION_FRAMES,
              limit,
            ),
          },
        },
      ];
    })
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.block);
}

function sanitizeCaptions(captions: CaptionBlock[], total: number): CaptionBlock[] {
  const sorted = [...captions]
    .filter((caption) => caption.words.length > 0 && caption.startFrame < total)
    .sort((a, b) => a.startFrame - b.startFrame);
  return sorted.flatMap((caption, index) => {
    const startFrame = Math.max(0, Math.round(caption.startFrame));
    const ceiling = Math.min(total, sorted[index + 1]?.startFrame ?? total);
    const durationInFrames = Math.min(Math.round(caption.durationInFrames), ceiling - startFrame);
    if (durationInFrames < 1) return [];
    return [
      {
        ...caption,
        startFrame,
        durationInFrames,
        words: caption.words.map((word) => {
          const from = clamp(Math.round(word.from), 0, durationInFrames - 1);
          return { ...word, from, to: clamp(Math.round(word.to), from + 1, durationInFrames) };
        }),
      },
    ];
  });
}

export function sanitizeTimelineWithReport(project: TimelineProject): SanitizeReport {
  const aRollSegments = sanitizeSegments(project.aRollSegments, project.sourceDurationInFrames);
  const durationInFrames = totalDuration(aRollSegments);
  const { overlays, notes } = sanitizeOverlays(project.overlays, durationInFrames, project.fps);
  return {
    notes,
    project: TimelineProjectSchema.parse(
      normalizeLayers({
        ...project,
        durationInFrames,
        aRollSegments,
        overlays,
        transitions: sanitizeTransitions(project.transitions, aRollSegments, project.sourceDurationInFrames),
        captions: sanitizeCaptions(project.captions, durationInFrames),
      }),
    ),
  };
}

export function sanitizeTimeline(project: TimelineProject): TimelineProject {
  return sanitizeTimelineWithReport(project).project;
}
