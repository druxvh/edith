import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { Fragment, useMemo } from "react";
import { useVideoConfig } from "remotion";
import type { PresetTheme, TimelineProject } from "../../types/timeline";
import type { ResolvedTransition } from "../../lib/edl/transitions";
import { buildClips } from "../clips";
import { libraryTransition } from "../fx/LibraryTransition";
import { DEFAULT_INTENSITY, defaultColor, defaultDirection, type TransitionParams } from "../fx/transitions";
import { useTheme } from "../theme";
import { ARollClip } from "./ARollClip";

/** Fills in whatever the timeline leaves to the look or to the transition's own defaults. */
export function transitionSettings(transition: Pick<ResolvedTransition, "kind" | "direction" | "ease" | "color" | "intensity">, theme: PresetTheme, size: { width: number; height: number }) {
  const kind = transition.kind === "preset" ? theme.defaultTransition : transition.kind;
  const params: TransitionParams = {
    direction: transition.direction ?? defaultDirection(kind),
    ease: transition.ease ?? "smooth",
    intensity: transition.intensity ?? DEFAULT_INTENSITY,
    color: transition.color ?? defaultColor(kind),
    accents: [theme.palette.accent, theme.palette.text, theme.palette.background],
    ...size,
  };
  return { kind, params };
}

export function ARollTrack({
  project,
  muted,
  volume = 1,
}: {
  project: Pick<TimelineProject, "aRollSegments" | "transitions" | "sourceDurationInFrames" | "aRollSrc" | "fit" | "sourceAspect" | "subject" | "follow">;
  muted: boolean;
  volume?: number;
}) {
  const theme = useTheme();
  const { fps, width, height } = useVideoConfig();
  const { aRollSegments, transitions, sourceDurationInFrames, aRollSrc } = project;
  const clips = useMemo(
    () => buildClips({ aRollSegments, transitions, sourceDurationInFrames }),
    [aRollSegments, transitions, sourceDurationInFrames],
  );

  return (
    <TransitionSeries>
      {clips.map((clip) => (
        <Fragment key={clip.key}>
          {clip.transitionIn ? (
            <TransitionSeries.Transition
              presentation={libraryTransition(transitionSettings(clip.transitionIn, theme, { width, height }))}
              // Each transition eases itself, because some hide a hard cut in the exact middle.
              timing={linearTiming({ durationInFrames: clip.transitionIn.effectiveFrames })}
            />
          ) : null}
          <TransitionSeries.Sequence
            durationInFrames={clip.head + clip.durationInFrames + clip.tail}
            // Mount early so the next clip has already seeked when the cut arrives.
            premountFor={Math.round(fps * 1.5)}
          >
            <ARollClip clip={clip} src={aRollSrc} muted={muted} contain={project.fit === "fit" ? (project.sourceAspect ?? 0) : null} level={volume} framing={project} />
          </TransitionSeries.Sequence>
        </Fragment>
      ))}
    </TransitionSeries>
  );
}
