import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import type { OverlayBlock, Placement } from "../../types/timeline";
import { UnitScale, useCanvas } from "../theme";
import { AnimatedBarChart } from "./AnimatedBarChart";
import { AnimatedDonutChart } from "./AnimatedDonutChart";
import { SPLIT_PICTURE_SHARE } from "./ARollStage";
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

/** How much each card grows in 9:16, limited by how tall it is. */
const PORTRAIT_SCALE: Partial<Record<OverlayBlock["type"], number>> = {
  donut_chart: 1.42,
  stat_counter: 1.28,
  progress_steps: 1.28,
  broll_card: 1.1,
  bar_chart: 1.08,
  lower_third: 1.3,
};

/** Beside the speaker in 16:9. In 9:16, inside the lower half that `ARollStage` clears. */
function OverlaySlot({ overlay, children }: { overlay: OverlayBlock; children: ReactNode }) {
  const { u, portrait } = useCanvas();
  const isLowerThird = overlay.type === "lower_third";
  let style: CSSProperties;
  if (isLowerThird) {
    style = {
      justifyContent: "flex-end",
      alignItems: HORIZONTAL[overlay.placement],
      padding: portrait ? `0 ${u(60)}px ${u(430)}px` : `0 ${u(96)}px ${u(196)}px`,
    };
  } else if (portrait) {
    style = { top: `${SPLIT_PICTURE_SHARE * 100}%`, alignItems: "center", justifyContent: "center", paddingBottom: u(340) };
  } else {
    style = {
      justifyContent: "center",
      alignItems: HORIZONTAL[overlay.placement],
      padding: `0 ${u(64)}px ${u(150)}px`,
    };
  }
  return (
    <AbsoluteFill style={{ height: "auto", ...style, pointerEvents: "none" }}>
      <div data-hit style={{ maxWidth: "100%" }}>
        <UnitScale value={portrait ? (PORTRAIT_SCALE[overlay.type] ?? 1) : 1}>{children}</UnitScale>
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
