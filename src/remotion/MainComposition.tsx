import { memo, useMemo, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, OffthreadVideo, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { chaptersOf } from "../lib/edl/chapters";
import { isLayerOn, isVoiceOn, layerById, videoLayer } from "../lib/edl/layers";
import { timelineLevels } from "../lib/edl/loudness";
import { asideFor, ridersOf } from "../lib/edl/riders";
import { FRAMED_STAGES, stageCues } from "../lib/edl/stage";
import { isStill } from "../lib/edl/segments";
import { resolveTransitions } from "../lib/edl/transitions";
import { coversFrame, isTalkedOver, quietsCaptions } from "../lib/edl/visibility";
import { inkOnMap, type MapBase } from "./maps/style";
import type { AudioBlock, CaptionBlock, CaptionOverride, Layer, OverlayBlock, OverlayOf, Speaker, TimelineProject } from "../types/timeline";
import { buildClips } from "./clips";
import { CanvasReset, canvasStyle } from "./canvas";
import { ARollStage, withSplits, type Cue } from "./components/ARollStage";
import { ARollTrack, sameTrack } from "./components/ARollTrack";
import { Backdrop } from "./components/Backdrop";
import { isScrap, placeAt } from "./caption-place";
import { KineticCaptions } from "./components/KineticCaptions";
import { OverlayLayer } from "./components/OverlayLayer";
import { SoundTrack } from "./components/SoundTrack";
import { Adjustment, LayerEffects } from "./effects/stack";
import "./fonts";
import { CARD_NAMES } from "./fx/card-transitions";
import { ChaptersProvider, LevelsProvider } from "./graphics/kit";
import { getPreset } from "./presets";
import { stagePose } from "./stage";
import { lightness } from "./readable";
import { fetchFaces, themed } from "./theme-of";
import { ThemeProvider, useTheme } from "./theme";

export type MainCompositionProps = { project: TimelineProject };

const NO_AUDIO: AudioBlock[] = [];

/** A look with a light ground needs dark words where they stand on it instead of on the picture. */
const LIGHT_GROUNDS = new Set(["look", "grid", "dots", "waves"]);
function CaptionLayer({ captions, covering, maps, style, speakers, cues, opens, light }: { captions: CaptionBlock[]; covering: OverlayBlock[]; /** Maps that lie under the words for a while. */ maps: OverlayOf<"motion">[]; style?: CaptionOverride; speakers?: Speaker[]; cues: Cue[]; opens: [number, number][]; light: boolean }) {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { palette } = useTheme();
  // A full-frame statement already shows the spoken words, so captions step aside for it.
  const covered = covering.some((o) => frame >= o.startFrame && frame < o.startFrame + o.durationInFrames);
  if (covered) return null;
  /** Whether the usual place of the captions is outside the picture in a layout. */
  const line = style?.position ?? (height > width ? 0.85 : 0.9);
  const below = (stage: Cue["stage"]) => { const { x, y, w, h } = stagePose(stage, width, height); return line > y + h || line < y || x > 0.5 || x + w < 0.5; };
  /** The map or the place that lies under the words, which knows nothing of the layout of the footage. */
  const under = (from: number, to: number) => maps.find((o) => (from + to) / 2 >= o.startFrame && (from + to) / 2 < o.startFrame + o.durationInFrames);
  const place = (from: number, to: number) => {
    const ground = under(from, to);
    if (!ground) return placeAt(cues, from, to, light ? palette.text : undefined, opens, width > height, below);
    const ink = ground.props.kind === "map_journey" ? inkOnMap((ground.props.params.map as MapBase | undefined) ?? "satellite", palette) : undefined;
    return ink ? { beside: { from: 0, to: 1, ink } } : {};
  };
  return <KineticCaptions captions={captions} override={style} speakers={speakers} placeAt={(from, to) => (isScrap(covering, from, to, frame, fps) ? null : place(from, to))} />;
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
  const aRoll = useMemo(() => ({ aRollSegments, transitions, sourceDurationInFrames, aRollSrc, fit: project.fit, sourceAspect: project.sourceAspect, subject: project.subject, follow: project.follow, backdrop: project.backdrop, flow: project.flow, loudness }), [aRollSegments, transitions, sourceDurationInFrames, aRollSrc, project.fit, project.sourceAspect, project.subject, project.follow, project.backdrop, project.flow, loudness]);
  const on = useMemo(() => new Set(layers.filter((layer) => isLayerOn({ layers }, layer)).map((layer) => layer.id)), [layers]);
  const shown = useMemo(() => overlays.filter((o) => on.has(o.layer)), [overlays, on]);
  const visible = useMemo(() => shown.filter((o) => o.type !== "adjustment"), [shown]);
  const adjustments = useMemo(() => shown.filter((o): o is OverlayOf<"adjustment"> => o.type === "adjustment"), [shown]);
  const { flow } = project;
  const riders = useMemo(() => ridersOf({ aRollSegments, layers, overlays, flow }, shown), [aRollSegments, layers, overlays, flow, shown]);
  const byLayer = useMemo(() => {
    const riding = new Set([...riders.values()].flat());
    return new Map(layers.filter((l) => l.kind === "graphics").map((l) => [l.id, visible.filter((o) => o.layer === l.id && !riding.has(o))]));
  }, [layers, visible, riders]);
  const covering = useMemo(() => visible.filter(quietsCaptions), [visible]);
  const maps = useMemo(() => visible.filter((o): o is OverlayOf<"motion"> => isTalkedOver(o) && coversFrame(o)), [visible]);
  const audible = useMemo(() => audio.filter((a) => on.has(a.layer)), [audio, on]);
  const levels = useMemo(() => (loudness ? { at: timelineLevels(loudness, aRollSegments, fps) } : null), [loudness, aRollSegments, fps]);
  const { markers, durationInFrames } = project;
  const chapters = useMemo(() => chaptersOf({ markers, durationInFrames, aRollSegments }), [markers, durationInFrames, aRollSegments]);
  const starts = useMemo(() => chapters.map((c) => c.from), [chapters]);
  const stage = useMemo(() => ({ overlays, aRollSegments, layers, flow }), [overlays, aRollSegments, layers, flow]);
  const cues = useMemo(() => stageCues(stage), [stage]);
  const changes = useMemo(() => resolveTransitions(aRollSegments, transitions, sourceDurationInFrames), [aRollSegments, transitions, sourceDurationInFrames]);
  /** When the ground shows round the picture on its way from one shot to the next, from the start until it has all but landed. */
  const opens = useMemo(() => changes.filter((t) => t.kind in CARD_NAMES).map((t): [number, number] => [t.cutFrame - t.effectiveFrames / 2, t.cutFrame + Math.round(t.effectiveFrames * 0.36)]), [changes]);
  const arrivals = useMemo(() => aRollSegments.flatMap((s, i): [number, number][] => (isStill(s) ? [[s.startFrame - (changes.find((t) => t.segmentIndex === i)?.effectiveFrames ?? 0) / 2, s.startFrame]] : [])), [aRollSegments, changes]);
  const halves = useMemo<Cue[]>(() => (project.height >= project.width ? withSplits(cues, visible, fps) : cues), [cues, visible, fps, project.height, project.width]);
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
              <ARollStage project={stage} overlays={visible} arrivals={arrivals}>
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
              <AbsoluteFill key={layer.id} style={layerStyle(layer, depth)}><LayerEffects effects={layer.effects}><CaptionLayer captions={captions} covering={covering} maps={maps} style={project.captionStyle} speakers={project.speakers} cues={halves} opens={opens} light={LIGHT_GROUNDS.has(backdrop) && lightness(theme.palette.background) > 0.55} /></LayerEffects></AbsoluteFill>
            ) : null,
          )}
          <MemoSoundTrack audio={audible} captions={captions} layers={layers} voiceMuted={voiceMuted} chapters={starts} />
        </AbsoluteFill>
      </ChaptersProvider></LevelsProvider>
    </ThemeProvider>
  );
}
