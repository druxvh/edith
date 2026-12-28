import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { Fragment, useMemo } from "react";
import { Freeze, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { sameRiders } from "../../lib/edl/riders";
import type { OverlayBlock, PresetTheme, TimelineProject } from "../../types/timeline";
import type { ResolvedTransition } from "../../lib/edl/transitions";
import { buildClips, type Clip } from "../clips";
import { libraryTransition } from "../fx/LibraryTransition";
import { transitionParams, type TransitionSettings } from "../fx/transitions";
import { exitFrames } from "../motion";
import { useTheme } from "../theme";
import { ARollClip } from "./ARollClip";
import { MemoOverlayFrame } from "./OverlayLayer";

/** The kind and settings of a transition on the timeline, with the look's own where nothing was chosen. */
export function transitionSettings(transition: Pick<ResolvedTransition, "kind"> & TransitionSettings, theme: PresetTheme, size: { width: number; height: number }) {
  const kind = transition.kind === "preset" ? theme.defaultTransition : transition.kind;
  return { kind, params: transitionParams(kind, transition, theme.palette, size) };
}

/**
 * A full-screen graphic on the card it was made for. While a transition brings the card in or takes it
 * away, the graphic holds still and travels with it. Fading out by itself would leave an empty card.
 */
function Rider({ overlay, clip }: { overlay: OverlayBlock; clip: Clip }) {
  const frame = useCurrentFrame();
  const from = clip.head + overlay.startFrame - clip.segments[0].startFrame;
  const length = overlay.durationInFrames;
  const leavesWithCard = clip.tail > 0 && from + length >= clip.head + clip.durationInFrames && !overlay.motion?.out;
  const last = from + length - 1 - exitFrames(length);
  const held = from === clip.head && frame < from ? from : leavesWithCard && frame > last ? last : null;
  return (
    <Freeze frame={held ?? 0} active={held !== null}>
      <Sequence from={from} durationInFrames={length} name={overlay.type}><MemoOverlayFrame overlay={overlay} /></Sequence>
    </Freeze>
  );
}

export interface ARollTrackProps {
  project: Pick<TimelineProject, "aRollSegments" | "transitions" | "sourceDurationInFrames" | "aRollSrc" | "fit" | "sourceAspect" | "subject" | "follow" | "backdrop">;
  muted: boolean;
  volume?: number;
  /** Graphics to draw on a card instead of above the video, by the id of its clip. */
  riders?: Map<string, OverlayBlock[]>;
}
const NOBODY = new Map<string, OverlayBlock[]>();
/** Editing a graphic makes a new set of riders, which is mostly the same as before. */
export const sameTrack = (a: ARollTrackProps, b: ARollTrackProps) => a.project === b.project && a.muted === b.muted && a.volume === b.volume && sameRiders(a.riders ?? NOBODY, b.riders ?? NOBODY);

export function ARollTrack({ project, muted, volume = 1, riders = NOBODY }: ARollTrackProps) {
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
            <ARollClip clip={clip} src={aRollSrc} muted={muted} contain={project.fit === "fit" ? (project.sourceAspect ?? 0) : null} level={volume} ground={project.backdrop ?? "look"} framing={project} />
            {riders.get(clip.segments[0].id)?.map((overlay) => <Rider key={overlay.id} overlay={overlay} clip={clip} />)}
          </TransitionSeries.Sequence>
        </Fragment>
      ))}
    </TransitionSeries>
  );
}
