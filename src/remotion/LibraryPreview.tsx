import { AbsoluteFill, Img } from "remotion";
import type { NewOverlay } from "../lib/edl/edit";
import type { CaptionBlock, CaptionOverride, Layer, OverlayBlock, PresetId } from "../types/timeline";
import { ARollStage } from "./components/ARollStage";
import { Backdrop } from "./components/Backdrop";
import { KineticCaptions } from "./components/KineticCaptions";
import { OverlayLayer } from "./components/OverlayLayer";
import "./fonts";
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
};

/** One library item on a plain ground, drawn by the same components as the finished video. */
export function LibraryPreview({ presetId, length, block, captions, captionStyle, still }: LibraryPreviewProps) {
  const overlay = block && ({ placement: "center", ...block, id: "preview", layer: "preview", startFrame: 0, durationInFrames: length } as OverlayBlock);
  return (
    <ThemeProvider theme={getPreset(presetId)}>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 30%, #4a4f59, #24262b 75%)" }}>
        {still ? (
          <>
            <Backdrop kind="look" />
            <ARollStage project={{ overlays: overlay ? [overlay] : [], aRollSegments: [], layers: PREVIEW_LAYERS }} overlays={overlay ? [overlay] : []}>
              <Img src={still} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </ARollStage>
          </>
        ) : null}
        {overlay ? <OverlayLayer overlays={[overlay]} /> : null}
        {captions ? <KineticCaptions captions={captions} override={captionStyle} /> : null}
      </AbsoluteFill>
    </ThemeProvider>
  );
}
