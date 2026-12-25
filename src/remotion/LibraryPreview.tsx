import { AbsoluteFill } from "remotion";
import type { NewOverlay } from "../lib/edl/edit";
import type { CaptionBlock, CaptionOverride, OverlayBlock, PresetId } from "../types/timeline";
import { KineticCaptions } from "./components/KineticCaptions";
import { OverlayLayer } from "./components/OverlayLayer";
import "./fonts";
import { getPreset } from "./presets";
import { ThemeProvider } from "./theme";

export const PREVIEW_FPS = 30;

export type LibraryPreviewProps = {
  presetId: PresetId;
  length: number;
  block?: NewOverlay;
  captions?: CaptionBlock[];
  captionStyle?: CaptionOverride;
};

/** One library item on a plain ground, drawn by the same components as the finished video. */
export function LibraryPreview({ presetId, length, block, captions, captionStyle }: LibraryPreviewProps) {
  const overlay = block && ({ placement: "center", ...block, id: "preview", startFrame: 0, durationInFrames: length } as OverlayBlock);
  return (
    <ThemeProvider theme={getPreset(presetId)}>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 30%, #4a4f59, #24262b 75%)" }}>
        {overlay ? <OverlayLayer overlays={[overlay]} /> : null}
        {captions ? <KineticCaptions captions={captions} override={captionStyle} /> : null}
      </AbsoluteFill>
    </ThemeProvider>
  );
}
