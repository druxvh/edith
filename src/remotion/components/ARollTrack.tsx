import { linearTiming, TransitionSeries, type TransitionPresentation } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { pushCut } from "@remotion/transitions/push-cut";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { Fragment, useMemo } from "react";
import { Easing, useVideoConfig } from "remotion";
import type { TimelineProject, TransitionKind } from "../../types/timeline";
import { buildClips } from "../clips";
import { useTheme } from "../theme";
import { ARollClip } from "./ARollClip";

function presentationFor(kind: TransitionKind): TransitionPresentation<Record<string, unknown>> {
  const presentations = {
    fade: () => fade(),
    slide: () => slide({ direction: "from-right" }),
    wipe: () => wipe({ direction: "from-left" }),
    push_cut: () => pushCut({ outgoingScale: 1.25, incomingStartScale: 1.18, flashOpacity: 0.35 }),
  };
  return presentations[kind]() as TransitionPresentation<Record<string, unknown>>;
}

export function ARollTrack({
  project,
}: {
  project: Pick<TimelineProject, "aRollSegments" | "transitions" | "sourceDurationInFrames" | "aRollSrc">;
}) {
  const { defaultTransition } = useTheme();
  const { fps } = useVideoConfig();
  const { aRollSegments, transitions, sourceDurationInFrames, aRollSrc } = project;
  const clips = useMemo(
    () => buildClips({ aRollSegments, transitions, sourceDurationInFrames }),
    [aRollSegments, transitions, sourceDurationInFrames],
  );

  return (
    <TransitionSeries>
      {clips.map((clip) => {
        const { transitionIn } = clip;
        const kind = transitionIn?.kind === "preset" ? defaultTransition : transitionIn?.kind;
        return (
          <Fragment key={clip.key}>
            {transitionIn && kind ? (
              <TransitionSeries.Transition
                presentation={presentationFor(kind)}
                timing={linearTiming({
                  durationInFrames: transitionIn.durationInFrames,
                  // push_cut does its own easing around a hard cut in the middle.
                  easing: kind === "push_cut" ? Easing.linear : Easing.inOut(Easing.cubic),
                })}
              />
            ) : null}
            <TransitionSeries.Sequence
              durationInFrames={clip.head + clip.durationInFrames + clip.tail}
              // Mount early so the next clip has already seeked when the cut arrives.
              premountFor={Math.round(fps * 1.5)}
            >
              <ARollClip clip={clip} src={aRollSrc} />
            </TransitionSeries.Sequence>
          </Fragment>
        );
      })}
    </TransitionSeries>
  );
}
