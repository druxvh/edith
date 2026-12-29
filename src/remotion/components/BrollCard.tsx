import { Img, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { OverlayProps } from "../../types/timeline";
import { clamp01, useThemeSpring } from "../motion";
import { useCanvas, useTextStyles, useTheme } from "../theme";
import { Card } from "./Card";

/** Supporting visual: an uploaded still with a slow push, or a themed plate without one. */
export function BrollCard({ title, caption, imageSrc }: OverlayProps<"broll_card">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const { durationInFrames } = useVideoConfig();
  const frame = useCurrentFrame();
  const text = useTextStyles();
  const copy = useThemeSpring(8);
  const push = interpolate(frame, [0, durationInFrames], [1, 1.08]);
  const innerRadius = u(Math.max(0, card.radius - 10));

  return (
    <Card width={600} padding={18}>
      {imageSrc ? (
        <div style={{ height: u(340), overflow: "hidden", borderRadius: innerRadius }}>
          <Img alt="" src={imageSrc} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${push})` }} />
        </div>
      ) : null}
      <div
        style={{
          padding: `${u(26)}px ${u(24)}px ${u(24)}px`,
          opacity: clamp01(copy),
          transform: `translateY(${u((1 - copy) * 16)}px)`,
        }}
      >
        <div style={{ ...text.heading, fontSize: u(imageSrc ? 40 : 58), lineHeight: 1.12 }}>{title}</div>
        {caption ? (
          <div style={{ ...text.body, fontSize: u(27), lineHeight: 1.35, marginTop: u(12), color: palette.mutedText }}>
            {caption}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
