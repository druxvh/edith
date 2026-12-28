import { use, useCallback, useState, type CSSProperties } from "react";
import { AbsoluteFill, Freeze, OffthreadVideo, Sequence, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { framingAt } from "../../lib/edl/edit";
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

/**
 * `contain` is the footage's own width over height when all of it should show, with the
 * backdrop around it, or null to crop it to the frame.
 */
export function ARollClip({ clip, src, muted, contain, level, ground, framing: how }: { clip: Clip; src: string; muted: boolean; contain: number | null; level: number; /** What a clip without any picture stands on. */ ground: BackdropKind; framing: Pick<TimelineProject, "subject" | "follow" | "sourceAspect"> }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { palette, spring: config } = useTheme();
  const { unit, width, height } = useCanvas();
  const [failed, setFailed] = useState(false);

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
  const scale = framing.zoom * pose.scale * coverScale(rotation, width, height);
  // Cropped, the picture is slid until the speaker is in the middle. Zooms then grow out of them.
  const windowAspect = use(WindowAspect) ?? width / height;
  const sourceAspect = how.sourceAspect ?? 16 / 9;
  const { still } = segment;
  const subject = followsSpeaker(how, segment) ? subjectAt(how.subject, (still?.frame ?? segment.sourceStartFrame + at * speedOf(segment)) / fps) : null;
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
      const edge = Math.min(into + 1, durationInFrames - into);
      return Math.min(1, edge / AUDIO_RAMP_FRAMES) * (segments[indexAt(segments, into)].volume ?? 1) * level;
    },
    [head, durationInFrames, segments, level],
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
    transform: `translate(${pose.x * 100}%, ${pose.y * 100}%) scale(${scale}) rotate(${rotation}deg)`,
    transformOrigin: across(origin),
    filter: grade.filter,
  };
  const held = (sourceFrame: number) => <Freeze frame={0}><OffthreadVideo src={src} muted trimBefore={Math.max(0, sourceFrame)} pauseWhenBuffering onError={() => setFailed(true)} style={picture} /></Freeze>;
  // A transition out of an intro can begin before the recording does. Its first picture waits.
  const early = still ? 0 : Math.max(0, Math.ceil(head - clip.sourceStartFrame / speed));

  return (
    <AbsoluteFill style={{ ...box, overflow: "hidden", isolation: "isolate" }}>
      <EffectStack effects={segment.effects} at={at} length={segment.durationInFrames} timelineFrame={segment.startFrame + at}>
      {src && !failed ? (
        // Turned round as a whole, so a mirrored picture stays where its framing put it.
        <AbsoluteFill style={segment.mirrored ? { transform: "scaleX(-1)" } : undefined}>
          {still ? held(still.frame ?? 0) : (
            <>
              {frame < early ? held(0) : null}
              <Sequence from={early} layout="none">
                <OffthreadVideo
                  src={src}
                  trimBefore={Math.max(0, Math.round(clip.sourceStartFrame - (head - early) * speed))}
                  playbackRate={speed}
                  volume={(f) => volume(f + early)}
                  muted={muted}
                  useWebAudioApi={level * Math.max(...segments.map((s) => s.volume ?? 1)) > 1}
                  pauseWhenBuffering
                  onError={() => setFailed(true)}
                  style={picture}
                />
              </Sequence>
            </>
          )}
        </AbsoluteFill>
      ) : null}
      {grade.layers.map((layer, i) => <AbsoluteFill key={i} style={layer} />)}
      </EffectStack>
    </AbsoluteFill>
  );
}
