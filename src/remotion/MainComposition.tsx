import { memo, useMemo } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { isHidden, trackOf } from "../lib/edl/edit";
import type { AudioBlock, CaptionBlock, CaptionOverride, Lane, OverlayBlock, TimelineProject } from "../types/timeline";
import { ARollStage } from "./components/ARollStage";
import { ARollTrack } from "./components/ARollTrack";
import { KineticCaptions } from "./components/KineticCaptions";
import { OverlayLayer } from "./components/OverlayLayer";
import { SoundTrack } from "./components/SoundTrack";
import "./fonts";
import { getPreset } from "./presets";
import { ThemeProvider } from "./theme";

export type MainCompositionProps = { project: TimelineProject };

const NO_AUDIO: AudioBlock[] = [];

/** A full-frame statement already shows the spoken words, so captions step aside for it. */
const coversCaptions = (overlay: OverlayBlock) =>
  overlay.type === "kinetic_quote" ||
  (overlay.type === "title_card" && (overlay.props.design ?? "center") !== "stack" && overlay.props.design !== "minimal" && overlay.props.design !== "outline");

function CaptionLayer({ captions, overlays, style }: { captions: CaptionBlock[]; overlays: OverlayBlock[]; style?: CaptionOverride }) {
  const frame = useCurrentFrame();
  const covered = overlays.some((o) => coversCaptions(o) && frame >= o.startFrame && frame < o.startFrame + o.durationInFrames);
  return covered ? null : <KineticCaptions captions={captions} override={style} />;
}

const MemoARollTrack = memo(ARollTrack);
const MemoOverlayLayer = memo(OverlayLayer);
const MemoSoundTrack = memo(SoundTrack);

export function MainComposition({ project }: MainCompositionProps) {
  const theme = getPreset(project.activePresetId);
  const { aRollSegments, transitions, sourceDurationInFrames, aRollSrc, overlays, captions, hiddenLanes } = project;
  const audio = project.audio ?? NO_AUDIO;
  // Editing a chart must not re-render the video track, and vice versa.
  const showTransitions = !isHidden(project, "transitions");
  const aRoll = useMemo(
    () => ({ aRollSegments, transitions: showTransitions ? transitions : [], sourceDurationInFrames, aRollSrc }),
    [aRollSegments, transitions, sourceDurationInFrames, aRollSrc, showTransitions],
  );
  const visible = useMemo(() => {
    const shown = (lane: Lane) => !hiddenLanes?.includes(lane);
    // Higher tracks are drawn later, so they sit on top.
    return overlays.filter((o) => shown(`overlay-${trackOf(o)}` as Lane)).sort((a, b) => trackOf(a) - trackOf(b));
  }, [overlays, hiddenLanes]);
  const audible = useMemo(() => audio.filter((a) => !hiddenLanes?.includes(`audio-${a.track}` as Lane)), [audio, hiddenLanes]);
  const voiceMuted = isHidden(project, "voice");

  return (
    <ThemeProvider theme={theme}>
      <AbsoluteFill style={{ background: theme.palette.background }}>
        <ARollStage overlays={visible}>
          <AbsoluteFill style={isHidden(project, "video") ? { visibility: "hidden" } : undefined}>
            <MemoARollTrack project={aRoll} muted={voiceMuted} />
          </AbsoluteFill>
        </ARollStage>
        <MemoOverlayLayer overlays={visible} />
        {isHidden(project, "captions") ? null : <CaptionLayer captions={captions} overlays={visible} style={project.captionStyle} />}
        <MemoSoundTrack audio={audible} captions={captions} voiceMuted={voiceMuted} />
      </AbsoluteFill>
    </ThemeProvider>
  );
}
