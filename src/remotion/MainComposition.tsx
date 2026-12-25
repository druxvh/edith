import { memo, useMemo } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import type { OverlayBlock, TimelineProject } from "../types/timeline";
import { ARollStage } from "./components/ARollStage";
import { ARollTrack } from "./components/ARollTrack";
import { KineticCaptions } from "./components/KineticCaptions";
import { OverlayLayer } from "./components/OverlayLayer";
import "./fonts";
import { getPreset } from "./presets";
import { ThemeProvider } from "./theme";

export type MainCompositionProps = { project: TimelineProject };

/** A full-frame quote already shows the spoken words, so captions step aside for it. */
function CaptionLayer({ project }: MainCompositionProps) {
  const frame = useCurrentFrame();
  const covered = project.overlays.some(
    (overlay: OverlayBlock) =>
      overlay.type === "kinetic_quote" &&
      frame >= overlay.startFrame &&
      frame < overlay.startFrame + overlay.durationInFrames,
  );
  return covered ? null : <KineticCaptions captions={project.captions} />;
}

const MemoARollTrack = memo(ARollTrack);
const MemoOverlayLayer = memo(OverlayLayer);

export function MainComposition({ project }: MainCompositionProps) {
  const theme = getPreset(project.activePresetId);
  const { aRollSegments, transitions, sourceDurationInFrames, aRollSrc } = project;
  // Editing a chart must not re-render the video track, and vice versa.
  const aRoll = useMemo(
    () => ({ aRollSegments, transitions, sourceDurationInFrames, aRollSrc }),
    [aRollSegments, transitions, sourceDurationInFrames, aRollSrc],
  );

  return (
    <ThemeProvider theme={theme}>
      <AbsoluteFill style={{ background: theme.palette.background }}>
        <ARollStage overlays={project.overlays}>
          <MemoARollTrack project={aRoll} />
        </ARollStage>
        <MemoOverlayLayer overlays={project.overlays} />
        <CaptionLayer project={project} />
      </AbsoluteFill>
    </ThemeProvider>
  );
}
