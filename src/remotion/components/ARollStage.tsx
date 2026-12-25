import type { ReactNode } from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { OverlayBlock, OverlayType } from "../../types/timeline";
import { useCanvas, useTheme } from "../theme";

/** Share of a tall or square frame the picture keeps while a card is on screen. */
export const SPLIT_PICTURE_SHARE = 0.48;

/** Graphics that sit beside the speaker, and so need room made for them in a tall frame. */
const CARDS = new Set<OverlayType>(["stat_counter", "bar_chart", "donut_chart", "progress_steps", "broll_card", "line_chart", "comparison", "checklist"]);
export const isCard = (overlay: OverlayBlock) =>
  CARDS.has(overlay.type) || (overlay.type === "media" && overlay.props.fit === "card");

/**
 * In a tall frame the speaker fills the picture, so a card would sit on their face. While one
 * is showing, the picture springs up into the top half and leaves the lower half for it.
 */
export function ARollStage({ overlays, children }: { overlays: OverlayBlock[]; children: ReactNode }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { portrait } = useCanvas();
  const { spring: config } = useTheme();

  let split = 0;
  if (portrait) {
    const settings = { fps, config: { ...config, overshootClamping: true } };
    for (const overlay of overlays) {
      const end = overlay.startFrame + overlay.durationInFrames;
      if (!isCard(overlay) || frame < overlay.startFrame || frame > end + fps * 2) continue;
      const enter = spring({ ...settings, frame: frame - overlay.startFrame });
      const leave = spring({ ...settings, frame: frame - (end - 8) });
      split = Math.max(split, enter - leave);
    }
  }

  return (
    <AbsoluteFill style={{ bottom: "auto", height: `${(1 - split * (1 - SPLIT_PICTURE_SHARE)) * 100}%`, overflow: "hidden" }}>
      {children}
    </AbsoluteFill>
  );
}
