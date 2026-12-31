import { memo, useMemo, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { IDENTITY, transformAt } from "../../lib/edl/edit";
import { isTalkedOver } from "../../lib/edl/visibility";
import type { OverlayBlock, Param, Placement } from "../../types/timeline";
import { EffectDefs, useGraphicEffects } from "../effects/stack";
import { motionStyles } from "../fx/motion";
import { graphicDef, graphicParams } from "../graphics";
import { BlockStartProvider, useVoiceAt } from "../graphics/kit";
import { isFillGraphic } from "../graphics/layout";
import { AHEAD_SECONDS } from "../maps/waiting";
import { BlockMotionProvider, joinStyles, type BlockMotion } from "../motion";
import { StyledTheme, UnitScale, useCanvas } from "../theme";
import { AnimatedBarChart } from "./AnimatedBarChart";
import { AnimatedDonutChart } from "./AnimatedDonutChart";
import { Annotation, Callout, Media } from "./Annotation";
import { SPLIT_PICTURE_SHARE } from "../stage";
import { isCard } from "./ARollStage";
import { BrollCard } from "./BrollCard";
import { Checklist, Message, Social } from "./Checklist";
import { Hit } from "./Hit";
import { KineticQuote } from "./KineticQuote";
import { Comparison, LineChart } from "./LineChart";
import { LowerThird } from "./LowerThird";
import { ProgressSteps } from "./ProgressSteps";
import { StatCounter } from "./StatCounter";
import { Countdown, TextBlock, Typewriter } from "./TextBlock";
import { TitleCard } from "./TitleCard";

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
    case "title_card":
      return <TitleCard {...overlay.props} />;
    case "text":
      return <TextBlock {...overlay.props} />;
    case "line_chart":
      return <LineChart {...overlay.props} />;
    case "comparison":
      return <Comparison {...overlay.props} />;
    case "checklist":
      return <Checklist {...overlay.props} />;
    case "callout":
      return <Callout {...overlay.props} />;
    case "social":
      return <Social {...overlay.props} />;
    case "message":
      return <Message {...overlay.props} />;
    case "countdown":
      return <Countdown {...overlay.props} />;
    case "typewriter":
      return <Typewriter {...overlay.props} />;
    case "media":
      return <Media {...overlay.props} />;
    case "annotation":
      return <Annotation {...overlay.props} />;
    case "motion": {
      const Graphic = graphicDef(overlay.props.kind)?.Component as ComponentType<Record<string, Param>> | undefined;
      return Graphic ? <Graphic {...graphicParams(overlay.props.kind, overlay.props.params)} /> : null;
    }
    // Drawn by `Adjustment`, outside the layer it is on.
    case "adjustment":
      return null;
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
  line_chart: 1.12,
  comparison: 1.4,
  checklist: 1.28,
  lower_third: 1.3,
  social: 1.15,
};

/** Graphics that lay themselves out over the whole frame. */
export const fillsFrame = (overlay: OverlayBlock) =>
  overlay.type === "kinetic_quote" || overlay.type === "title_card" || (overlay.type === "media" && overlay.props.fit === "full") || (overlay.type === "motion" && isFillGraphic(overlay.props.kind));

/** Beside the speaker in 16:9. In taller frames, inside the lower half that `ARollStage` clears. */
function OverlaySlot({ overlay, children }: { overlay: OverlayBlock; children: ReactNode }) {
  const { u, portrait, width, height } = useCanvas();
  const card = isCard(overlay);
  /** In a tall frame the picture gives up half of it for a card, or for whatever asked for a layout of two halves. */
  const halved = portrait && (card || overlay.stage === "left" || overlay.stage === "right");
  // Less height than 9:16 means less room under the speaker.
  const tightness = halved ? Math.min(1, height / width / (16 / 9)) : 1;
  let style: CSSProperties;
  if (overlay.type === "lower_third") {
    style = {
      justifyContent: "flex-end",
      alignItems: HORIZONTAL[overlay.placement],
      padding: portrait ? `0 ${u(60)}px ${height * 0.224}px` : `0 ${u(96)}px ${u(196)}px`,
    };
  } else if (halved) {
    // Above the picture when that is at the bottom, otherwise between it and the captions.
    style = overlay.stage === "right"
      ? { bottom: `${SPLIT_PICTURE_SHARE * 100}%`, alignItems: "center", justifyContent: "center", paddingTop: height * 0.04 }
      : { top: `${SPLIT_PICTURE_SHARE * 100}%`, alignItems: "center", justifyContent: "center", paddingBottom: height * 0.177 };
  } else {
    style = {
      justifyContent: "center",
      alignItems: HORIZONTAL[overlay.placement],
      padding: card ? `0 ${u(64)}px ${u(150)}px` : `0 ${u(portrait ? 60 : 96)}px`,
    };
  }
  return (
    <AbsoluteFill style={{ height: "auto", ...style, pointerEvents: "none" }}>
      <Hit>
        <UnitScale value={portrait ? (PORTRAIT_SCALE[overlay.type] ?? 1) * tightness : 1}>{children}</UnitScale>
      </Hit>
    </AbsoluteFill>
  );
}

/** Drawn as one card, which moves itself. Motion graphics say so in their definition. */
const SHEETS = new Set<OverlayBlock["type"]>(["stat_counter", "bar_chart", "donut_chart", "progress_steps", "broll_card", "line_chart", "comparison", "checklist"]);
const isSheet = (overlay: OverlayBlock) => (overlay.type === "motion" ? graphicDef(overlay.props.kind)?.sheet === true : SHEETS.has(overlay.type));

/** Reads the block's position, keyframes and animations for this frame and hands them down. */
function OverlayFrame({ overlay }: { overlay: OverlayBlock }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { unit } = useCanvas();
  const { motion } = overlay;
  const { x, y, scale, rotation, opacity } = transformAt(overlay, frame);
  const moved = overlay.keyframes || overlay.transform !== undefined;
  const effects = useGraphicEffects(overlay.effects, overlay.startFrame, overlay.durationInFrames);
  const voice = useVoiceAt(overlay.startFrame + frame, frame);
  const { edge, loop } = motionStyles(motion, frame, overlay.durationInFrames, fps, unit, voice);
  const value: BlockMotion = {
    transform: moved && overlay.transform !== IDENTITY ? { transform: `translate(${x * unit}px, ${y * unit}px) rotate(${rotation}deg) scale(${scale})`, opacity } : {},
    edge,
    loop: joinStyles(loop, effects.style),
    ownsIn: motion?.in !== undefined,
    ownsOut: motion?.out !== undefined,
    sheet: isSheet(overlay),
  };
  const content = useMemo(() => renderOverlay(overlay), [overlay]);
  return (
    <BlockMotionProvider value={value}>
      <BlockStartProvider value={overlay.startFrame}>
      <StyledTheme style={overlay.style}>
        {/* `data-overlay-id` lets the studio find a graphic on the canvas. */}
        <AbsoluteFill data-overlay-id={overlay.id} data-face={overlay.style?.font} style={{ pointerEvents: "none" }}>
          <EffectDefs defs={effects.defs} spill={!fillsFrame(overlay)} />
          {overlay.type === "motion" && isFillGraphic(overlay.props.kind) ? (
            <Hit fill style={{ position: "absolute", inset: 0 }}>{content}</Hit>
          ) : fillsFrame(overlay) ? content : <OverlaySlot overlay={overlay}>{content}</OverlaySlot>}
        </AbsoluteFill>
      </StyledTheme>
      </BlockStartProvider>
    </BlockMotionProvider>
  );
}

export const MemoOverlayFrame = memo(OverlayFrame);

export function OverlayLayer({ overlays }: { overlays: OverlayBlock[] }) {
  const { fps } = useVideoConfig();
  return overlays.map((overlay) => (
    <Sequence key={overlay.id} from={overlay.startFrame} durationInFrames={overlay.durationInFrames} name={overlay.type} premountFor={fps * (isTalkedOver(overlay) ? AHEAD_SECONDS : 1)}>
      <MemoOverlayFrame overlay={overlay} />
    </Sequence>
  ));
}
