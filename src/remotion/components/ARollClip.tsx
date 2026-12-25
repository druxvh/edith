import { useCallback, useState } from "react";
import { AbsoluteFill, OffthreadVideo, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Clip } from "../clips";
import { useTheme } from "../theme";

/** Short ramps so a cut in the middle of room tone does not click. */
const AUDIO_RAMP_FRAMES = 2;

export function ARollClip({ clip, src }: { clip: Clip; src: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { palette, spring: config } = useTheme();
  const [failed, setFailed] = useState(false);

  const local = frame - clip.head;
  const origin = clip.segments[0].startFrame;
  let index = 0;
  while (
    index + 1 < clip.segments.length &&
    clip.segments[index + 1].startFrame - origin <= local
  ) {
    index += 1;
  }
  const segment = clip.segments[index];
  const before = clip.segments[index - 1];
  const progress = before
    ? spring({
        frame: local - (segment.startFrame - origin),
        fps,
        config: { ...config, overshootClamping: true },
      })
    : 1;
  const mix = (from: number, to: number) => from + (to - from) * progress;
  const zoom = mix(before?.zoom ?? segment.zoom, segment.zoom);
  const focus = `${mix(before?.focusX ?? segment.focusX, segment.focusX) * 100}% ${
    mix(before?.focusY ?? segment.focusY, segment.focusY) * 100
  }%`;

  // Handles under a transition contain whatever was cut, often an "um". Keep them silent.
  const { head, durationInFrames } = clip;
  const volume = useCallback(
    (f: number) => {
      const into = f - head;
      if (into < 0 || into >= durationInFrames) return 0;
      const edge = Math.min(into + 1, durationInFrames - into);
      return Math.min(1, edge / AUDIO_RAMP_FRAMES);
    },
    [head, durationInFrames],
  );

  return (
    <AbsoluteFill style={{ background: palette.background, overflow: "hidden" }}>
      {src && !failed ? (
        <OffthreadVideo
          src={src}
          trimBefore={clip.sourceStartFrame - clip.head}
          volume={volume}
          pauseWhenBuffering
          onError={() => setFailed(true)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: focus,
            transform: `scale(${zoom})`,
            transformOrigin: focus,
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
}
