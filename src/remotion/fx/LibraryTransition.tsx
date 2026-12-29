import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { useId, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, Img } from "remotion";
import type { TransitionKind } from "../../types/timeline";
import { transitionLook, type DrawnShape, type TransitionLook, type TransitionParams } from "./transitions";

export type LibraryTransitionProps = { kind: TransitionKind; params: TransitionParams };

/** Splits the red and blue channels apart. Browsers have no CSS filter for this, so it is SVG. */
export function ChannelSplit({ id, offset }: { id: string; offset: number }) {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <filter id={id} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
        <feColorMatrix in="SourceGraphic" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
        <feOffset in="r" dx={offset} result="ro" />
        <feColorMatrix in="SourceGraphic" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
        <feColorMatrix in="SourceGraphic" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
        <feOffset in="b" dx={-offset} result="bo" />
        <feBlend in="ro" in2="g" mode="screen" result="rg" />
        <feBlend in="rg" in2="bo" mode="screen" />
      </filter>
    </svg>
  );
}

/** Lines and fills above both scenes. The box stretches with the picture, so the lines keep to its edges. */
export function Shapes({ shapes, aspect }: { shapes: DrawnShape[]; aspect: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const shown = shapes.filter((shape) => shape.d && (shape.opacity ?? 1) > 0.004);
  if (shown.length === 0) return null;
  return (
    <svg viewBox={`0 0 ${(1000 * aspect).toFixed(1)} 1000`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }} aria-hidden="true">
      {shown.map(({ gradient }, i) => gradient ? (
        <linearGradient key={`g${i}`} id={`${id}g${i}`} gradientUnits="userSpaceOnUse" x1={gradient.from[0]} y1={gradient.from[1]} x2={gradient.to[0]} y2={gradient.to[1]}>
          {gradient.stops.map(([offset, color]) => <stop key={offset} offset={offset} stopColor={color} />)}
        </linearGradient>
      ) : null)}
      {shown.map(({ d, gradient, fill = "none", stroke, strokeWidth, opacity, glow, blend }, i) => (
        <path key={i} d={d} fill={gradient ? `url(#${id}g${i})` : fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" opacity={opacity} style={{ mixBlendMode: blend, filter: glow ? `drop-shadow(0 0 ${glow.size * 0.5}px ${glow.color})` : undefined }} />
      ))}
    </svg>
  );
}

/** One side of a transition. Shared by the video and the thumbnails, so both always agree. */
export function TransitionScene({ look, entering, aspect, children }: { look: TransitionLook; entering: boolean; aspect: number; children: ReactNode }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { zIndex, ...style } = entering ? look.incoming : look.outgoing;
  const clip = entering ? look.clip?.incoming : look.clip?.outgoing;
  const markup = entering ? look.svgFilter?.incoming : look.svgFilter?.outgoing;
  const stage = entering ? look.stageFilter?.incoming : look.stageFilter?.outgoing;
  const split = look.split && Math.abs(look.split) > 0.3 ? look.split : 0;
  const filter = [markup ? `url(#${id}f)` : null, style.filter, split ? `url(#${id}s)` : null].filter(Boolean).join(" ") || undefined;
  const scene = <AbsoluteFill style={{ ...style, filter } as CSSProperties}>{children}</AbsoluteFill>;
  // Light, lines and panels go with whichever scene is on top, or they would be covered.
  const outgoingOnTop = Number(look.outgoing.zIndex ?? 0) > Number(look.incoming.zIndex ?? 0);
  const onTop = entering !== outgoingOnTop;
  return (
    <AbsoluteFill style={{ zIndex }}>
      {split ? <ChannelSplit id={`${id}s`} offset={split} /> : null}
      {markup || stage ? (
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
          {/* The markup is written in this folder, from numbers only. */}
          {markup ? <filter id={`${id}f`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB" dangerouslySetInnerHTML={{ __html: markup }} /> : null}
          {stage ? <filter id={`${id}t`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB" dangerouslySetInnerHTML={{ __html: stage }} /> : null}
        </svg>
      ) : null}
      {clip ? (
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
          <clipPath id={`${id}c`} clipPathUnits="objectBoundingBox"><path d={clip} /></clipPath>
        </svg>
      ) : null}
      {entering && look.under ? <Shapes shapes={look.under} aspect={aspect} /> : null}
      {/* The cut-out stays still while the scene inside it moves. Always there, so the video is never remounted. */}
      <AbsoluteFill style={clip || stage ? { ...(clip && { clipPath: `url(#${id}c)` }), ...(stage && { filter: `url(#${id}t)` }) } : undefined}>{scene}</AbsoluteFill>
      {onTop ? look.overlays.map((overlay, i) => <div key={i} style={overlay} />) : null}
      {onTop && look.shapes ? <Shapes shapes={look.shapes} aspect={aspect} /> : null}
      {onTop && look.picture?.src ? <Img alt="" src={look.picture.src} style={{ position: "absolute", objectFit: "contain", ...look.picture.style }} /> : null}
    </AbsoluteFill>
  );
}

function LibraryTransitionScene({ children, presentationDirection, presentationProgress, passedProps }: TransitionPresentationComponentProps<LibraryTransitionProps>) {
  const { kind, params } = passedProps;
  return (
    <TransitionScene look={transitionLook(kind, presentationProgress, params)} entering={presentationDirection === "entering"} aspect={params.width / params.height}>
      {children}
    </TransitionScene>
  );
}

export const libraryTransition = (props: LibraryTransitionProps): TransitionPresentation<LibraryTransitionProps> => ({
  component: LibraryTransitionScene,
  props,
});
