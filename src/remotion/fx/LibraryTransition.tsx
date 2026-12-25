import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { useId } from "react";
import { AbsoluteFill } from "remotion";
import type { TransitionKind } from "../../types/timeline";
import { transitionLook, type TransitionParams } from "./transitions";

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

function LibraryTransitionScene({ children, presentationDirection, presentationProgress, passedProps }: TransitionPresentationComponentProps<LibraryTransitionProps>) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const look = transitionLook(passedProps.kind, presentationProgress, passedProps.params);
  const entering = presentationDirection === "entering";
  const { zIndex, ...style } = entering ? look.incoming : look.outgoing;
  const split = look.split && Math.abs(look.split) > 0.3 ? look.split : 0;
  const filter = [style.filter, split ? `url(#${id})` : null].filter(Boolean).join(" ") || undefined;
  return (
    <AbsoluteFill style={{ zIndex }}>
      {split ? <ChannelSplit id={id} offset={split} /> : null}
      <AbsoluteFill style={{ ...style, filter }}>{children}</AbsoluteFill>
      {/* Overlays belong to the incoming scene because it is the one drawn last. */}
      {entering ? look.overlays.map((overlay, i) => <div key={i} style={overlay} />) : null}
    </AbsoluteFill>
  );
}

export const libraryTransition = (props: LibraryTransitionProps): TransitionPresentation<LibraryTransitionProps> => ({
  component: LibraryTransitionScene,
  props,
});
