import { AbsoluteFill } from "remotion";
import type { Backdrop as BackdropKind } from "../../types/timeline";
import { graphicParams, MOTION_GRAPHICS } from "../graphics";
import { useTheme } from "../theme";

const GRAPHIC: Partial<Record<BackdropKind, string>> = { aurora: "backdrop_aurora", grid: "backdrop_grid", dots: "backdrop_dots", dither: "backdrop_dither", waves: "backdrop_shapes" };

/** What shows around the speaker when the picture does not fill the frame. */
export function Backdrop({ kind }: { kind: BackdropKind }) {
  const { palette } = useTheme();
  const graphic = GRAPHIC[kind];
  if (graphic) {
    const { Component } = MOTION_GRAPHICS[graphic];
    return <AbsoluteFill><Component {...graphicParams(graphic, {})} /></AbsoluteFill>;
  }
  return <AbsoluteFill style={{ background: `radial-gradient(ellipse 90% 80% at 50% 20%, color-mix(in srgb, ${palette.accent} 16%, ${palette.background}), ${palette.background} 70%)` }} />;
}
