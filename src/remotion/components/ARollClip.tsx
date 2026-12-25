import { useCallback, useState, type CSSProperties } from "react";
import { AbsoluteFill, OffthreadVideo, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { framingAt } from "../../lib/edl/edit";
import type { ARollSegment } from "../../types/timeline";
import type { Clip } from "../clips";
import { cameraPose, coverScale } from "../fx/camera";
import { gradeLook } from "../fx/grade";
import { useCanvas, useTheme } from "../theme";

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
export function ARollClip({ clip, src, muted, contain, level }: { clip: Clip; src: string; muted: boolean; contain: number | null; level: number }) {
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
  const focus = `${framing.focusX * 100}% ${framing.focusY * 100}%`;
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

  return (
    <AbsoluteFill style={{ ...box, overflow: "hidden", isolation: "isolate" }}>
      {src && !failed ? (
        <OffthreadVideo
          src={src}
          trimBefore={Math.max(0, Math.round(clip.sourceStartFrame - head * speed))}
          playbackRate={speed}
          volume={volume}
          muted={muted}
          useWebAudioApi={level * Math.max(...segments.map((s) => s.volume ?? 1)) > 1}
          pauseWhenBuffering
          onError={() => setFailed(true)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: contain === 0 ? "contain" : "cover",
            objectPosition: focus,
            transform: `translate(${pose.x * 100}%, ${pose.y * 100}%) scale(${scale * (segment.mirrored ? -1 : 1)}, ${scale}) rotate(${rotation}deg)`,
            transformOrigin: focus,
            filter: grade.filter,
          }}
        />
      ) : null}
      {grade.layers.map((layer, i) => <AbsoluteFill key={i} style={layer} />)}
    </AbsoluteFill>
  );
}
