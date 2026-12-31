import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { Fragment, useMemo } from "react";
import { AbsoluteFill, Freeze, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { arriving, joinsOf, leaving, pushOf, takeAt, type Cover } from "../../lib/edl/flow";
import { unpackLoudness } from "../../lib/edl/loudness";
import { sameRiders } from "../../lib/edl/riders";
import { isStill, speedOf } from "../../lib/edl/segments";
import type { ARollSegment, OverlayBlock, PresetTheme, TimelineProject } from "../../types/timeline";
import type { ResolvedTransition } from "../../lib/edl/transitions";
import { buildClips, type Clip } from "../clips";
import { libraryTransition } from "../fx/LibraryTransition";
import { transitionParams, type TransitionSettings } from "../fx/transitions";
import { exitFrames } from "../motion";
import { useTheme } from "../theme";
import { ARollClip, type ARollClipProps } from "./ARollClip";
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
function Rider({ overlay, clip, leaves = false }: { overlay: OverlayBlock; clip: Clip; /** The card fades away without a transition of its own. */ leaves?: boolean }) {
  const frame = useCurrentFrame();
  const from = clip.head + overlay.startFrame - clip.segments[0].startFrame;
  const length = overlay.durationInFrames;
  const leavesWithCard = (leaves || clip.tail > 0) && from + length >= clip.head + clip.durationInFrames && !overlay.motion?.out;
  const last = from + length - 1 - exitFrames(length);
  const held = from === clip.head && frame < from ? from : leavesWithCard && frame > last ? last : null;
  return (
    <Freeze frame={held ?? 0} active={held !== null}>
      <Sequence from={from} durationInFrames={length} name={overlay.type}><MemoOverlayFrame overlay={overlay} /></Sequence>
    </Freeze>
  );
}

export interface ARollTrackProps {
  project: Pick<TimelineProject, "aRollSegments" | "transitions" | "sourceDurationInFrames" | "aRollSrc" | "fit" | "sourceAspect" | "subject" | "follow" | "backdrop" | "flow" | "loudness">;
  muted: boolean;
  volume?: number;
  /** Graphics to draw on a card instead of above the video, by the id of its clip. */
  riders?: Map<string, OverlayBlock[]>;
}
const NOBODY = new Map<string, OverlayBlock[]>();
/** Editing a graphic makes a new set of riders, which is mostly the same as before. */
export const sameTrack = (a: ARollTrackProps, b: ARollTrackProps) => a.project === b.project && a.muted === b.muted && a.volume === b.volume && sameRiders(a.riders ?? NOBODY, b.riders ?? NOBODY);

/**
 * The shot that has just ended, for the few frames in which it passes into the next one. It is drawn from the
 * same clip, with the same framing and colours, so nothing about it changes but how much of it is left.
 */
function Carried({ cover, segment, riders, ...rest }: { cover: Cover; segment: ARollSegment; riders?: OverlayBlock[]; push: number } & Pick<ARollClipProps, "src" | "muted" | "contain" | "level" | "ground" | "framing">) {
  const { push, ...props } = rest;
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame() + cover.from;
  const now = leaving(cover, frame);
  // Some are shown ahead of their clip, to stand in for a flash.
  const offset = cover.from - segment.startFrame;
  const head = Math.max(0, -offset);
  const clip: Clip = { key: cover.key, segments: [segment], durationInFrames: segment.durationInFrames, sourceStartFrame: segment.sourceStartFrame, head, tail: Math.max(0, cover.to - segment.startFrame - segment.durationInFrames), transitionIn: null, speed: speedOf(segment) };
  return (
    <AbsoluteFill style={{ opacity: now.opacity }}>
      <Sequence from={-(offset + head)}>
        <ARollClip {...props} clip={clip} reach={cover} carried={{ heard: cover.heard }} touch={(at, ownsZoom) => ({ ...now, scale: now.scale * (ownsZoom ? 1 : pushOf(cover.take, at, push, fps)) })} />
        {/* On a clock of its own that starts at 0: what is held still inside of a sequence that began before the video is lost otherwise. */}
        {riders ? <AbsoluteFill>{riders.map((overlay) => <Rider key={overlay.id} overlay={overlay} clip={clip} />)}</AbsoluteFill> : null}
      </Sequence>
    </AbsoluteFill>
  );
}

export function ARollTrack({ project, muted, volume = 1, riders = NOBODY }: ARollTrackProps) {
  const theme = useTheme();
  const { fps, width, height } = useVideoConfig();
  const { aRollSegments, transitions, sourceDurationInFrames, aRollSrc, subject, flow, loudness } = project;
  const clips = useMemo(
    () => buildClips({ aRollSegments, transitions, sourceDurationInFrames }),
    [aRollSegments, transitions, sourceDurationInFrames],
  );
  const levels = useMemo(() => (loudness ? unpackLoudness(loudness) : null), [loudness]);
  const push = flow?.push ?? 0;
  const { covers, touch, handling } = useMemo(() => {
    const joins = joinsOf({ aRollSegments, transitions, sourceDurationInFrames, subject, flow }, fps, levels);
    const still = joins.arrivals.length === 0 && push === 0;
    const index = new Map(aRollSegments.map((s, i) => [s.id, i]));
    const fading = new Set(joins.covers.map((c) => c.clip));
    /** What each clip has to know about its surroundings. A clip here can be several on the timeline. */
    const handling = new Map(clips.map((clip) => {
      const [first, last] = [clip.segments[0], clip.segments.at(-1)!];
      const [i, j] = [index.get(first.id)!, index.get(last.id)!];
      const [a, b] = [joins.reach.get(i), joins.reach.get(j)];
      return [clip.key, { reach: a && b ? { first: a.first, last: b.last + last.startFrame - first.startFrame } : undefined, soundIn: joins.soundIn.get(i), soundOut: joins.soundOut.has(j), /** A card that fades away does so with everything that stands on it. */ fades: fading.has(i) }];
    }));
    const touch: ARollClipProps["touch"] = still ? undefined : (at, ownsZoom, own) => {
      const now = arriving(joins.arrivals, own);
      // Under a transition a shot is seen before it begins and after it ends. It keeps its own slow move there, or its size would jump.
      return { ...now, scale: now.scale * (ownsZoom ? 1 : pushOf(takeAt(joins.takes, own), at, push, fps)) };
    };
    return { covers: joins.covers, touch, handling };
  }, [clips, aRollSegments, transitions, sourceDurationInFrames, subject, flow, fps, levels, push]);
  const contain = project.fit === "fit" ? (project.sourceAspect ?? 0) : null;
  const ground = project.backdrop ?? "look";

  return (
    <>
    <AbsoluteFill style={{ isolation: "isolate" }}><TransitionSeries>
      {clips.map((clip) => {
        const { fades, ...around } = handling.get(clip.key)!;
        return (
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
            <ARollClip clip={clip} src={aRollSrc} muted={muted} contain={contain} level={volume} ground={ground} framing={project} touch={touch} {...around} />
            {riders.get(clip.segments[0].id)?.map((overlay) => <Rider key={overlay.id} overlay={overlay} clip={clip} leaves={fades} />)}
          </TransitionSeries.Sequence>
        </Fragment>
        );
      })}
    </TransitionSeries></AbsoluteFill>
    {covers.map((cover) => {
      const segment = aRollSegments[cover.clip];
      return (
        <Sequence key={cover.key} from={cover.from} durationInFrames={cover.to - cover.from} premountFor={Math.round(fps * 1.2)} name="flow">
          <Carried cover={cover} segment={segment} riders={isStill(segment) ? riders.get(segment.id) : undefined} src={aRollSrc} muted={muted} contain={contain} level={volume} ground={ground} framing={project} push={push} />
        </Sequence>
      );
    })}
    </>
  );
}
