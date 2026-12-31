import { use, useCallback, useState, type CSSProperties } from "react";
import { AbsoluteFill, Freeze, OffthreadVideo, Sequence, spring, useCurrentFrame, useRemotionEnvironment, useVideoConfig } from "remotion";
import { framingAt } from "../../lib/edl/edit";
import type { Reach, Touch } from "../../lib/edl/flow";
import { speedOf } from "../../lib/edl/segments";
import { centreOn, followsSpeaker, subjectAt } from "../../lib/edl/subject";
import type { ARollSegment, Backdrop as BackdropKind, TimelineProject } from "../../types/timeline";
import type { Clip } from "../clips";
import { EffectStack } from "../effects/stack";
import { cameraPose, coverScale } from "../fx/camera";
import { gradeLook } from "../fx/grade";
import { useCanvas, useTheme } from "../theme";
import { WindowAspect } from "./ARollStage";
import { Backdrop } from "./Backdrop";

/** Short ramps so a cut in the middle of room tone does not click. */
const AUDIO_RAMP_FRAMES = 2;

/** The segment playing on a frame of the clip, counted without its transition handles. */
function indexAt(segments: ARollSegment[], local: number): number {
  const origin = segments[0].startFrame;
  let index = 0;
  while (index + 1 < segments.length && segments[index + 1].startFrame - origin <= local) index += 1;
  return index;
}

export interface ARollClipProps {
  clip: Clip;
  src: string;
  muted: boolean;
  /** The footage's own width over height when all of it should show, with the backdrop around it, or null to crop it to the frame. */
  contain: number | null;
  level: number;
  /** What a clip without any picture stands on. */
  ground: BackdropKind;
  framing: Pick<TimelineProject, "subject" | "follow" | "sourceAspect">;
  /** The frames of the clip on which the right camera is on. */
  reach?: Reach;
  /** What the flow of the video does to the picture on a frame of the timeline. `own` is the nearest frame on which this very clip is on. */
  touch?: (timelineFrame: number, ownsZoom: boolean, own: number) => Pick<Touch, "scale" | "blur" | "x">;
  /** Frames over which the sound comes in, in step with the clip before, and whether it goes on past the end. */
  soundIn?: number;
  soundOut?: boolean;
  /** Drawn over the video for a moment to carry a shot into the next one. Its sound goes on for this many frames after the clip. */
  carried?: { heard: number };
}

export function ARollClip({ clip, src, muted, contain, level, ground, framing: how, reach, touch, soundIn = 0, soundOut = false, carried }: ARollClipProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { palette, spring: config } = useTheme();
  const { unit, width, height } = useCanvas();
  const [failed, setFailed] = useState(false);
  const { isRendering } = useRemotionEnvironment();
  // While editing, the graphics can still be seen without the footage. An export has to say that something is wrong, and at once.
  const onError = isRendering ? undefined : () => setFailed(true);

  const { head, durationInFrames, segments, speed } = clip;
  const local = frame - head;
  const index = indexAt(segments, local);
  const segment = segments[index];
  const before = segments[index - 1];
  const at = local - (segment.startFrame - segments[0].startFrame);
  let framing = framingAt(segment, at);
  if (before && !segment.keyframes) {
    // A zoom that starts mid-sentence glides in with the look's spring instead of jumping.
    const from = framingAt(before, before.durationInFrames - 1);
    const progress = spring({ frame: at, fps, config: { ...config, overshootClamping: true } });
    const mix = (key: keyof typeof framing) => from[key] + (framing[key] - from[key]) * progress;
    framing = { zoom: mix("zoom"), focusX: mix("focusX"), focusY: mix("focusY"), rotation: mix("rotation") };
  }
  const pose = cameraPose(segment.move?.kind ?? "none", segment.move?.amount ?? 0, at, segment.durationInFrames, fps);
  const rotation = framing.rotation + pose.rotation;
  const felt = touch?.(segment.startFrame + at, segment.keyframes?.zoom !== undefined || (segment.move?.kind ?? "none") !== "none", segment.startFrame + Math.min(Math.max(at, 0), segment.durationInFrames - 1));
  const scale = framing.zoom * pose.scale * coverScale(rotation, width, height) * (felt?.scale ?? 1);
  // Cropped, the picture is slid until the speaker is in the middle. Zooms then grow out of them.
  const windowAspect = use(WindowAspect) ?? width / height;
  const sourceAspect = how.sourceAspect ?? 16 / 9;
  const { still } = segment;
  // Where a picture is held, whoever is in it is still in the same place.
  const seen = at + (reach ? Math.min(Math.max(local, reach.first), reach.last) - local : 0);
  const subject = followsSpeaker(how, segment) ? subjectAt(how.subject, (still?.frame ?? segment.sourceStartFrame + seen * speedOf(segment)) / fps) : null;
  const shown = contain === null ? Math.min(1, windowAspect / sourceAspect) : 1;
  const slide = subject === null ? framing.focusX : centreOn(subject, shown * sourceAspect, sourceAspect);
  const origin = subject === null || shown > 0.99 ? (subject ?? framing.focusX) : (subject - slide * (1 - shown)) / shown;
  const across = (x: number) => `${(x * 100).toFixed(2)}% ${(framing.focusY * 100).toFixed(2)}%`;
  const grade = gradeLook(segment.grade, frame, unit);

  // Handles under a transition contain whatever was cut, often an "um". Keep them silent.
  const volume = useCallback(
    (f: number) => {
      const into = f - head;
      if (into < 0 || into >= durationInFrames) return 0;
      // Where the piece before still sounds, the two are mixed so that together they stay as loud as they were.
      const opens = soundIn > 0 ? Math.sin((Math.PI / 2) * Math.min(1, (into + 0.5) / soundIn)) : Math.min(1, (into + 1) / AUDIO_RAMP_FRAMES);
      const closes = soundOut ? 1 : Math.min(1, (durationInFrames - into) / AUDIO_RAMP_FRAMES);
      return Math.min(opens, closes) * (segments[indexAt(segments, into)].volume ?? 1) * level;
    },
    [head, durationInFrames, segments, level, soundIn, soundOut],
  );

  // The box takes the footage's own shape, so zooms, colour and vignettes stay inside the picture.
  const frameAspect = width / height;
  const box: CSSProperties =
    contain === null
      ? { background: palette.background }
      : contain > frameAspect
        ? { top: `${(1 - frameAspect / contain) * 50}%`, height: `${(frameAspect / contain) * 100}%`, bottom: "auto" }
        : contain > 0
          ? { left: `${(1 - contain / frameAspect) * 50}%`, width: `${(contain / frameAspect) * 100}%`, right: "auto" }
          : {};

  // A clip with a ground and nothing on it. The effects still work, so it can be given texture.
  if (still && still.frame === undefined) {
    return (
      <AbsoluteFill style={{ overflow: "hidden", isolation: "isolate" }}>
        <EffectStack effects={segment.effects} at={at} length={segment.durationInFrames} timelineFrame={segment.startFrame + at}>
          {still.color ? <AbsoluteFill style={{ background: still.color }} /> : <Backdrop kind={ground === "blur" ? "look" : ground} />}
        </EffectStack>
      </AbsoluteFill>
    );
  }

  const picture: CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: contain === 0 ? "contain" : "cover",
    objectPosition: across(slide),
    transform: `translate(${(pose.x + (felt?.x ?? 0)) * 100}%, ${pose.y * 100}%) scale(${scale}) rotate(${rotation}deg)`,
    transformOrigin: across(origin),
    filter: [grade.filter, felt && felt.blur > 0.15 ? `blur(${(felt.blur * unit).toFixed(2)}px)` : null].filter(Boolean).join(" ") || undefined,
  };
  // What is only carried over never makes the video wait: without it there is simply a cut.
  const waits = carried === undefined;
  const held = (sourceFrame: number) => <Freeze frame={0}><OffthreadVideo src={src} muted trimBefore={Math.max(0, sourceFrame)} pauseWhenBuffering={waits} onError={onError} style={picture} /></Freeze>;
  // A transition out of an intro can begin before the recording does. Its first picture waits.
  const early = still ? 0 : Math.max(0, Math.ceil(head - clip.sourceStartFrame / speed));
  // Another camera may be on just outside the clip, or for a flash at its edge. The nearest picture of this one stands in.
  const opens = Math.max(early, head + (reach?.first ?? -Infinity));
  const closes = head + (reach?.last ?? Infinity);
  const sourceOf = (f: number) => Math.round(clip.sourceStartFrame + (f - head) * speed);
  const waiting = still ? null : frame < opens ? sourceOf(opens) : frame > closes ? sourceOf(closes) : null;
  const after = local - durationInFrames;
  const carriedVolume = carried && after >= 0 && after < carried.heard ? Math.min(1, Math.cos((Math.PI / 2) * ((after + 0.5) / carried.heard)) * (segment.volume ?? 1) * level) : 0;
  // Nothing of it is seen or heard in a fade that only holds a picture, so it is not played at all.
  const plays = !still && (waits || waiting === null || (carried?.heard ?? 0) > 0);

  return (
    <AbsoluteFill style={{ ...box, overflow: "hidden", isolation: "isolate" }}>
      <EffectStack effects={segment.effects} at={at} length={segment.durationInFrames} timelineFrame={segment.startFrame + at}>
      {src && !failed ? (
        // Turned round as a whole, so a mirrored picture stays where its framing put it.
        <AbsoluteFill style={segment.mirrored ? { transform: "scaleX(-1)" } : undefined}>
          {still ? held(still.frame ?? 0) : (
            <>
              {plays ? (
                <Sequence from={early} layout="none">
                  <OffthreadVideo
                    src={src}
                    trimBefore={Math.max(0, Math.round(clip.sourceStartFrame - (head - early) * speed))}
                    playbackRate={speed}
                    volume={carried ? carriedVolume : (f) => volume(f + early)}
                    muted={muted || (carried !== undefined && carried.heard === 0)}
                    useWebAudioApi={waits && level * Math.max(...segments.map((s) => s.volume ?? 1)) > 1}
                    pauseWhenBuffering={waits}
                    onError={onError}
                    style={picture}
                  />
                </Sequence>
              ) : null}
              {waiting !== null ? <AbsoluteFill>{held(waiting)}</AbsoluteFill> : null}
            </>
          )}
        </AbsoluteFill>
      ) : null}
      {grade.layers.map((layer, i) => <AbsoluteFill key={i} style={layer} />)}
      </EffectStack>
    </AbsoluteFill>
  );
}
