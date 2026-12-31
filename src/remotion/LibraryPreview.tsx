import { AbsoluteFill, Img } from "remotion";
import type { NewOverlay } from "../lib/edl/edit";
import type { CaptionBlock, CaptionOverride, Grade, Layer, OverlayBlock, PresetId } from "../types/timeline";
import { ARollStage } from "./components/ARollStage";
import { Backdrop } from "./components/Backdrop";
import { KineticCaptions } from "./components/KineticCaptions";
import { OverlayLayer } from "./components/OverlayLayer";
import "./fonts";
import { CanvasReset, canvasStyle } from "./canvas";
import { gradeLook } from "./fx/grade";
import { QuietMaps } from "./maps/RealMap";
import { getPreset } from "./presets";
import { ThemeProvider } from "./theme";

export const PREVIEW_FPS = 30;
const PREVIEW_LAYERS: Layer[] = [{ id: "preview", kind: "graphics", name: "Preview" }];

export type LibraryPreviewProps = {
  presetId: PresetId;
  length: number;
  block?: NewOverlay;
  captions?: CaptionBlock[];
  captionStyle?: CaptionOverride;
  /** A picture to stand in for the speaker, laid out the way the graphic asks for. */
  still?: string;
  grade?: Grade;
};

/** One library item on a plain ground, drawn by the same components as the finished video. */
export function LibraryPreview({ presetId, length, block, captions, captionStyle, still, grade }: LibraryPreviewProps) {
  const look = gradeLook(grade, 0, 1);
  const overlay = block && ({ placement: "center", ...block, id: "preview", layer: "preview", startFrame: 0, durationInFrames: length } as OverlayBlock);
  return (
    <ThemeProvider theme={getPreset(presetId)}>
      <AbsoluteFill data-canvas style={{ ...canvasStyle(getPreset(presetId)), background: "radial-gradient(ellipse at 50% 30%, #4a4f59, #24262b 75%)" }}>
        <CanvasReset />
        {still ? (
          <>
            <Backdrop kind="look" />
            <ARollStage project={{ overlays: overlay ? [overlay] : [], aRollSegments: [], layers: PREVIEW_LAYERS }} overlays={overlay ? [overlay] : []}>
              <Img alt="" src={still} style={{ width: "100%", height: "100%", objectFit: "cover", filter: look.filter }} />
              {look.layers.map((layer, i) => <AbsoluteFill key={i} style={layer} />)}
            </ARollStage>
          </>
        ) : null}
        {overlay ? <QuietMaps value><OverlayLayer overlays={[overlay]} /></QuietMaps> : null}
        {captions ? <KineticCaptions captions={captions} override={captionStyle} /> : null}
      </AbsoluteFill>
    </ThemeProvider>
  );
}
