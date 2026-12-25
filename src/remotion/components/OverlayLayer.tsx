import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import type { OverlayBlock, Placement } from "../../types/timeline";
import { UnitScale, useCanvas } from "../theme";
import { AnimatedBarChart } from "./AnimatedBarChart";
import { AnimatedDonutChart } from "./AnimatedDonutChart";
import { BrollCard } from "./BrollCard";
import { KineticQuote } from "./KineticQuote";
import { LowerThird } from "./LowerThird";
import { ProgressSteps } from "./ProgressSteps";
import { StatCounter } from "./StatCounter";

/** The one place where a semantic beat becomes a component. */
function renderOverlay(overlay: OverlayBlock): ReactNode {
  switch (overlay.type) {
    case "stat_counter":
      return <StatCounter {...overlay.props} />;
    case "bar_chart":
      return <AnimatedBarChart {...overlay.props} />;
    case "donut_chart":
      return <AnimatedDonutChart {...overlay.props} />;
    case "lower_third":
      return <LowerThird {...overlay.props} />;
    case "progress_steps":
      return <ProgressSteps {...overlay.props} />;
    case "kinetic_quote":
      return <KineticQuote {...overlay.props} />;
    case "broll_card":
      return <BrollCard {...overlay.props} />;
  }
}

const HORIZONTAL: Record<Placement, CSSProperties["alignItems"]> = {
  left: "flex-start",
  center: "center",
  right: "flex-end",
};

/** Keeps graphics beside the speaker in 16:9 and below their face in 9:16. */
function OverlaySlot({ overlay, children }: { overlay: OverlayBlock; children: ReactNode }) {
  const { u, portrait } = useCanvas();
  const isLowerThird = overlay.type === "lower_third";
  const style: CSSProperties = portrait
    ? {
        justifyContent: "flex-end",
        alignItems: isLowerThird ? HORIZONTAL[overlay.placement] : "center",
        padding: `0 ${u(70)}px ${u(560)}px`,
      }
    : {
        justifyContent: isLowerThird ? "flex-end" : "center",
        alignItems: HORIZONTAL[overlay.placement],
        padding: isLowerThird ? `0 ${u(96)}px ${u(196)}px` : `0 ${u(64)}px ${u(150)}px`,
      };
  return (
    <AbsoluteFill style={{ ...style, pointerEvents: "none" }}>
      <div data-hit style={{ maxWidth: "100%" }}>
        <UnitScale value={portrait ? 1.4 : 1}>{children}</UnitScale>
      </div>
    </AbsoluteFill>
  );
}

export function OverlayLayer({ overlays }: { overlays: OverlayBlock[] }) {
  const { fps } = useVideoConfig();
  return overlays.map((overlay) => (
    <Sequence
      key={overlay.id}
      from={overlay.startFrame}
      durationInFrames={overlay.durationInFrames}
      name={overlay.type}
      premountFor={fps}
    >
      {/* `data-overlay-id` lets the studio select a graphic by clicking it on the canvas. */}
      <AbsoluteFill data-overlay-id={overlay.id} style={{ pointerEvents: "none" }}>
        {overlay.type === "kinetic_quote" ? (
          renderOverlay(overlay)
        ) : (
          <OverlaySlot overlay={overlay}>{renderOverlay(overlay)}</OverlaySlot>
        )}
      </AbsoluteFill>
    </Sequence>
  ));
}
