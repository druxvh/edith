import { memo, useMemo, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, OffthreadVideo, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { chaptersOf } from "../lib/edl/chapters";
import { isLayerOn, isVoiceOn, layerById, videoLayer } from "../lib/edl/layers";
import { timelineLevels } from "../lib/edl/loudness";
import { asideFor, ridersOf } from "../lib/edl/riders";
import { FRAMED_STAGES, stageCues, type StageCue } from "../lib/edl/stage";
import { resolveTransitions } from "../lib/edl/transitions";
import { coversFrame } from "../lib/edl/visibility";
import type { AudioBlock, CaptionBlock, CaptionOverride, Layer, OverlayBlock, OverlayOf, Speaker, TimelineProject } from "../types/timeline";
import { buildClips } from "./clips";
import { CanvasReset, canvasStyle } from "./canvas";
import { ARollStage } from "./components/ARollStage";
import { ARollTrack, sameTrack } from "./components/ARollTrack";
import { Backdrop } from "./components/Backdrop";
import { KineticCaptions, type CaptionPlace } from "./components/KineticCaptions";
import { OverlayLayer } from "./components/OverlayLayer";
import { SoundTrack } from "./components/SoundTrack";
import { Adjustment, LayerEffects } from "./effects/stack";
import "./fonts";
import { CARD_NAMES } from "./fx/card-transitions";
import { ChaptersProvider, LevelsProvider } from "./graphics/kit";
import { getPreset } from "./presets";
import { fetchFaces, lightness, themed } from "./theme-of";
import { ThemeProvider, useTheme } from "./theme";

export type MainCompositionProps = { project: TimelineProject };

const NO_AUDIO: AudioBlock[] = [];

/** A look with a light ground needs dark words where they stand on it instead of on the picture. */
const LIGHT_GROUNDS = new Set(["look", "grid", "dots", "waves"]);
/** Frames the picture needs to get out of the way of the words, or back under them. */
const MOVES_FOR = 11;
const sideOf = (stage: StageCue["stage"] | undefined) => (stage === "left" || stage === "right" ? stage : null);
/** Where a line belongs that begins at `from`, by what the picture does at `middle`, half way through it. */
function placeAt(cues: StageCue[], from: number, middle: number, ink: string | undefined, opens: [number, number][], wide: boolean): CaptionPlace {
  const now = cues.findLastIndex((cue) => cue.startFrame <= middle);
  // In a tall frame the picture takes the whole width, so there is no side to go to.
  const side = wide ? sideOf(cues[now]?.stage) : null;
  const moves = wide && now > 0 && sideOf(cues[now - 1].stage) !== side ? cues[now].startFrame + MOVES_FOR : undefined;
  // Words that begin while the picture is on its way through a transition would stand on the ground behind it.
  const lands = opens.find(([start, end]) => from >= start && from < end)?.[1];
  return { ...(side && { beside: side === "left" ? { from: 0.51, to: 0.98, ink } : { from: 0.02, to: 0.49, ink } }), clearFrom: moves ?? lands };
}

function CaptionLayer({ captions, covering, style, speakers, cues, opens, light }: { captions: CaptionBlock[]; covering: OverlayBlock[]; style?: CaptionOverride; speakers?: Speaker[]; cues: StageCue[]; opens: [number, number][]; light: boolean }) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const { palette } = useTheme();
  // A full-frame statement already shows the spoken words, so captions step aside for it.
  const covered = covering.some((o) => frame >= o.startFrame && frame < o.startFrame + o.durationInFrames);
  if (covered) return null;
  return <KineticCaptions captions={captions} override={style} speakers={speakers} placeAt={(from, middle) => placeAt(cues, from, middle, light ? palette.text : undefined, opens, width > height)} />;
}

/** The same footage, soft and enlarged, filling what the picture leaves empty. */
const BlurredFootage = memo(function BlurredFootage({ src, segments, sourceDurationInFrames }: { src: string; segments: TimelineProject["aRollSegments"]; sourceDurationInFrames: number }) {
  const { width, fps } = useVideoConfig();
  const clips = useMemo(() => buildClips({ aRollSegments: segments, transitions: [], sourceDurationInFrames }), [segments, sourceDurationInFrames]);
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
      <AbsoluteFill style={{ filter: `blur(${width * 0.028}px) brightness(0.62) saturate(1.2)`, transform: "scale(1.16)" }}>
        {clips.filter((clip) => !clip.segments[0].still).map((clip) => (
          <Sequence key={clip.key} from={clip.segments[0].startFrame} durationInFrames={clip.durationInFrames} premountFor={fps}>
            <OffthreadVideo src={src} muted trimBefore={clip.sourceStartFrame} playbackRate={clip.speed} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </Sequence>
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
});

const MemoARollTrack = memo(ARollTrack, sameTrack);
const MemoOverlayLayer = memo(OverlayLayer);
const MemoSoundTrack = memo(SoundTrack);

/** Order comes from `zIndex`, not from the document, so moving a layer never reloads the video. */
const layerStyle = (layer: Layer, depth: number): CSSProperties => ({
  zIndex: 100 - depth,
  pointerEvents: "none",
  ...(layer.opacity !== undefined && layer.opacity < 1 && { opacity: layer.opacity }),
  ...(layer.blend && layer.blend !== "normal" && { mixBlendMode: layer.blend }),
});

/** A layer of graphics. It steps aside while a card that used to cover it is drawn below it. */
function GraphicsBox({ aside, style, children }: { aside: [number, number][]; style: CSSProperties; children: ReactNode }) {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={aside.some(([from, to]) => frame >= from && frame < to) ? { ...style, visibility: "hidden" } : style}>{children}</AbsoluteFill>;
}

export function MainComposition({ project }: MainCompositionProps) {
  const look = getPreset(project.activePresetId);
  const theme = useMemo(() => themed(look, project.theme), [look, project.theme]);
  fetchFaces(project.theme, look);
  const { aRollSegments, transitions, sourceDurationInFrames, aRollSrc, overlays, captions, layers, fps, loudness } = project;
  const audio = project.audio ?? NO_AUDIO;
  // Editing a chart must not re-render the video track, and vice versa.
  const aRoll = useMemo(() => ({ aRollSegments, transitions, sourceDurationInFrames, aRollSrc, fit: project.fit, sourceAspect: project.sourceAspect, subject: project.subject, follow: project.follow, backdrop: project.backdrop }), [aRollSegments, transitions, sourceDurationInFrames, aRollSrc, project.fit, project.sourceAspect, project.subject, project.follow, project.backdrop]);
  const on = useMemo(() => new Set(layers.filter((layer) => isLayerOn({ layers }, layer)).map((layer) => layer.id)), [layers]);
  const shown = useMemo(() => overlays.filter((o) => on.has(o.layer)), [overlays, on]);
  const visible = useMemo(() => shown.filter((o) => o.type !== "adjustment"), [shown]);
  const adjustments = useMemo(() => shown.filter((o): o is OverlayOf<"adjustment"> => o.type === "adjustment"), [shown]);
  const riders = useMemo(() => ridersOf({ aRollSegments, layers, overlays }, shown), [aRollSegments, layers, overlays, shown]);
  const byLayer = useMemo(() => {
    const riding = new Set([...riders.values()].flat());
    return new Map(layers.filter((l) => l.kind === "graphics").map((l) => [l.id, visible.filter((o) => o.layer === l.id && !riding.has(o))]));
  }, [layers, visible, riders]);
  const covering = useMemo(() => visible.filter((o) => o.hushes || coversFrame(o)), [visible]);
  const audible = useMemo(() => audio.filter((a) => on.has(a.layer)), [audio, on]);
  const levels = useMemo(() => (loudness ? { at: timelineLevels(loudness, aRollSegments, fps) } : null), [loudness, aRollSegments, fps]);
  const { markers, durationInFrames } = project;
  const chapters = useMemo(() => chaptersOf({ markers, durationInFrames, aRollSegments }), [markers, durationInFrames, aRollSegments]);
  const stage = useMemo(() => ({ overlays, aRollSegments, layers }), [overlays, aRollSegments, layers]);
  const cues = useMemo(() => stageCues(stage), [stage]);
  /** When the ground shows round the picture on its way from one shot to the next, from the start until it has all but landed. */
  const opens = useMemo(() => resolveTransitions(aRollSegments, transitions, sourceDurationInFrames).filter((t) => t.kind in CARD_NAMES).map((t): [number, number] => [t.cutFrame - t.effectiveFrames / 2, t.cutFrame + Math.round(t.effectiveFrames * 0.36)]), [aRollSegments, transitions, sourceDurationInFrames]);
  // A second copy of the footage costs a second decoder, so it is only there when it can be seen.
  const open = useMemo(() => project.fit === "fit" || cues.some((cue) => FRAMED_STAGES.has(cue.stage)), [project.fit, cues]);
  const footage = videoLayer(project);
  const voiceMuted = !isVoiceOn(project);
  const backdrop = project.backdrop ?? (project.fit === "fit" ? "blur" : "look");

  return (
    <ThemeProvider theme={theme}>
      <LevelsProvider value={levels}><ChaptersProvider value={chapters}>
        <AbsoluteFill data-canvas style={{ ...canvasStyle(theme), background: theme.palette.background, isolation: "isolate" }}>
          <CanvasReset />
          {open || !on.has(footage.id) ? <AbsoluteFill style={{ zIndex: 0 }}>{backdrop === "blur" && aRollSrc && on.has(footage.id) ? <BlurredFootage src={aRollSrc} segments={aRollSegments} sourceDurationInFrames={sourceDurationInFrames} /> : <Backdrop kind={backdrop} />}</AbsoluteFill> : null}
          <AbsoluteFill style={{ ...layerStyle(footage, layers.indexOf(footage)), ...(!on.has(footage.id) && { visibility: "hidden" }) }}>
            <LayerEffects effects={footage.effects}>
              <ARollStage project={stage} overlays={visible}>
                <MemoARollTrack project={aRoll} muted={voiceMuted} volume={footage.volume ?? 1} riders={riders} />
              </ARollStage>
            </LayerEffects>
          </AbsoluteFill>
          {/* Sorted by id: where a layer stands is up to its zIndex. */}
          {[...byLayer].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, blocks]) =>
            blocks.length > 0 ? (
              <GraphicsBox key={id} aside={asideFor({ layers }, riders, id)} style={layerStyle(layerById(project, id)!, layers.findIndex((l) => l.id === id))}><LayerEffects effects={layerById(project, id)!.effects}><MemoOverlayLayer overlays={blocks} /></LayerEffects></GraphicsBox>
            ) : null,
          )}
          {adjustments.map((overlay) => {
            const depth = layers.findIndex((l) => l.id === overlay.layer);
            const layer = layers[depth];
            return (
              <Sequence key={overlay.id} from={overlay.startFrame} durationInFrames={overlay.durationInFrames} name="effects" layout="none">
                <Adjustment overlay={overlay} zIndex={100 - depth} share={layer?.opacity ?? 1} blend={layer?.blend} />
              </Sequence>
            );
          })}
          {layers.map((layer, depth) =>
            layer.kind === "captions" && on.has(layer.id) ? (
              <AbsoluteFill key={layer.id} style={layerStyle(layer, depth)}><LayerEffects effects={layer.effects}><CaptionLayer captions={captions} covering={covering} style={project.captionStyle} speakers={project.speakers} cues={cues} opens={opens} light={LIGHT_GROUNDS.has(backdrop) && lightness(theme.palette.background) > 0.55} /></LayerEffects></AbsoluteFill>
            ) : null,
          )}
          <MemoSoundTrack audio={audible} captions={captions} layers={layers} voiceMuted={voiceMuted} />
        </AbsoluteFill>
      </ChaptersProvider></LevelsProvider>
    </ThemeProvider>
  );
}
