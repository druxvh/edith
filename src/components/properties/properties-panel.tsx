"use client";

import { AudioLines, Captions, Eye, EyeOff, Film, FlipHorizontal2, Play, Shuffle, Snowflake, SquareDashed, Trash2, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CaptionStyle } from "@/components/properties/caption-style";
import { EffectsSection } from "@/components/properties/effects-section";
import { TypefaceRow } from "@/components/properties/typeface-row";
import { ColorRow, Field, NumberRow, PointRow, Row, ScrubNumber, SecondsRow, Section, Segmented, SelectRow, SliderRow, Switch, TextField } from "@/components/bench/fields";
import { IconButton } from "@/components/bench/icon-button";
import { KeyframeRow, type KeyedProperty } from "@/components/bench/keyframe-row";
import { ContentForm, FilePicker } from "@/components/properties/content-form";
import { MusicTurns } from "@/components/properties/music-turns";
import { PICTURE_FILES } from "@/components/properties/picture-list";
import { SequencePanel } from "@/components/properties/sequence-panel";
import { applyFix, applyLoop, applyMotion, applyMove, applyStage, applyTransitionEverywhere, bringForward, deleteSelection, duplicateSelection, foldLayer, giveOwnClip, keepOn, openLibrary, previewEdge, removeLayer, replay } from "@/components/studio/actions";
import { overlayIcon } from "@/components/studio/overlay-meta";
import { LABEL_NAMES } from "@/components/timeline/layer-header";
import { DRAWN_ROLES, HEARD_ROLES, LayerIcon, ROLE_HINTS } from "@/components/timeline/layer-meta";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePlayhead } from "@/hooks/use-playhead";
import * as edit from "@/lib/edl/edit";
import { followsSpeaker } from "@/lib/edl/subject";
import { canDeleteLayer, labelOf, layerItems, layersOf, renameLayer, ROLE_NAMES, updateLayer } from "@/lib/edl/layers";
import { retimeCaptionText } from "@/lib/edl/captions";
import { JOIN_NAMES } from "@/lib/edl/flow";
import { segmentAt, sourceEnd, speedOf } from "@/lib/edl/segments";
import { STAGE_NAMES } from "@/lib/edl/stage";
import { clamp, formatTimecode } from "@/lib/edl/time";
import { maxTransitionFrames, MIN_TRANSITION_FRAMES } from "@/lib/edl/transitions";
import { coversFrame, visibilityOf, type Visibility } from "@/lib/edl/visibility";
import { EASE_NAMES, LOOK_NAMES, LOOP_NAMES, MOTION_NAMES, MOVE_NAMES } from "@/lib/library/animations";
import { blockLabel, overlayKindName } from "@/lib/library/names";
import { TRANSITION_NAMES } from "@/lib/library/transitions";
import { cn } from "@/lib/utils";
import { fillsFrame } from "@/remotion/components/OverlayLayer";
import { STYLE_GAPS } from "@/remotion/graphics/style-gaps";
import { MOTION_USES, VOICE_LOOPS } from "@/remotion/fx/motion";
import { DEFAULT_INTENSITY, TRANSITION_USES, transitionParams } from "@/remotion/fx/transitions";
import { themeOf } from "@/remotion/theme-of";
import { currentFrame } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, setUi, useUiStore } from "@/store/ui-store";
import { BLENDS, CAMERA_MOVES, EASES, JOINS, LABELS, LASTS, LOOKS, LOOP_KINDS, MAX_SPEED, MAX_ZOOM, MIN_SPEED, MOTION_KINDS, STAGES, TRANSITION_KINDS, type ARollSegment, type AudioBlock, type Blend, type CaptionBlock, type Ease, type FramingKey, type Grade, type Join, type Lasts, type Layer, type LayerRole, type OverlayBlock, type Placement, type Stage, type TimelineProject, type TransformKey, type TransitionBlock } from "@/types/timeline";

const EASE_OPTIONS = EASES.map((value) => ({ value, label: EASE_NAMES[value] }));
const BLEND_NAMES: Record<Blend, string> = { normal: "Normal", screen: "Screen", lighten: "Lighten", multiply: "Multiply", overlay: "Overlay", "soft-light": "Soft light", difference: "Difference" };

/** Follows the selection, never the playhead: nothing here re-renders during playback. */
export function PropertiesPanel() {
  const selection = useUiStore((state) => state.selection);
  const count = useUiStore((state) => state.extra.length + 1);
  const project = useProjectStore((state) => state.project)!;
  const find = <T extends { id: string }>(blocks: T[] | undefined) => blocks?.find((block) => block.id === selection?.id);
  let body: ReactNode = null;
  if (count > 1) body = <SeveralProperties count={count} />;
  else
    switch (selection?.track) {
      case "overlay": {
        const overlay = find(project.overlays);
        if (overlay) body = <OverlayProperties key={overlay.id} overlay={overlay} project={project} />;
        break;
      }
      case "aroll": {
        const segment = find(project.aRollSegments);
        if (segment?.still && segment.still.frame === undefined) body = <BlankProperties key={segment.id} segment={segment} project={project} />;
        else if (segment) body = <ClipProperties key={segment.id} segment={segment} project={project} />;
        break;
      }
      case "caption": {
        const caption = find(project.captions);
        if (caption) body = <CaptionProperties key={caption.id} caption={caption} project={project} />;
        break;
      }
      case "transition": {
        const transition = find(project.transitions);
        if (transition) body = <TransitionProperties key={transition.id} transition={transition} project={project} />;
        break;
      }
      case "audio": {
        const block = find(project.audio);
        if (block) body = <AudioProperties key={block.id} block={block} project={project} />;
        break;
      }
      case "layer": {
        const layer = find(project.layers);
        if (layer) body = <LayerProperties key={layer.id} layer={layer} project={project} />;
      }
    }
  return <div className="thin-scroll h-full min-h-0 overflow-y-auto">{body ?? <SequencePanel />}</div>;
}

/** Whether the selected thing can be seen at the playhead, and if not, why. */
function Seen({ project, target }: { project: TimelineProject; target: edit.BlockRef }) {
  const [answer, setAnswer] = useState<Visibility>({ seen: true });
  usePlayhead((frame) => {
    const next = visibilityOf(project, target, frame);
    setAnswer((old) => (old.seen === next.seen && (old.seen || (!next.seen && old.reason === next.reason)) ? old : next));
  }, [project, target.id]);
  const sound = target.track === "audio";
  if (answer.seen) return <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Eye className="size-3.5 text-value" aria-hidden="true" />{sound ? "Heard" : "On screen"} at the playhead</p>;
  const { fix } = answer;
  return (
    <div className="flex items-center gap-2 text-xs">
      <EyeOff className="size-3.5 shrink-0 text-[#ffc56b]" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-pretty text-foreground/85">{answer.reason}</span>
      {fix && answer.action ? <Button variant="secondary" size="xs" className="shrink-0" onClick={() => applyFix(fix)}>{answer.action}</Button> : null}
    </div>
  );
}

/** What is selected: its name, which can be typed over, what sort of thing it is, and whether it shows. */
function Heading({ icon: Icon, project, target, kind, onPlay }: { icon: LucideIcon; project: TimelineProject; target: edit.BlockRef; kind: string; onPlay?: () => void }) {
  const label = blockLabel(project, target);
  const named = target.track === "overlay" || target.track === "aroll" || target.track === "audio";
  const block = edit.blockById(project, target) as { name?: string } | undefined;
  return (
    <div className="border-b px-3 pt-2 pb-2.5">
      <div className="flex items-center gap-1.5">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {named ? (
          <input
            key={target.id}
            value={block?.name ?? ""}
            placeholder={label}
            aria-label={`Name of this ${kind.toLowerCase()}`}
            title="Type a name of your own"
            maxLength={60}
            onChange={(event) => {
              const { value } = event.target;
              editProject((p) => (value === "" || value.trim() !== "" ? edit.renameBlock(p, target, value) : p), { mergeKey: `${target.id}:name` });
            }}
            onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            className="h-7 min-w-0 flex-1 truncate rounded-md bg-transparent px-1 font-semibold text-white outline-none placeholder:text-white hover:bg-white/7 focus:bg-field focus:ring-1 focus:ring-ring focus:placeholder:text-muted-foreground"
          />
        ) : <span className="min-w-0 flex-1 truncate px-1 font-semibold text-white" title={label}>{label}</span>}
        {onPlay ? <IconButton label="Play it" onClick={onPlay}><Play /></IconButton> : null}
        <IconButton label={`Delete ${kind.toLowerCase()}`} shortcut="delete" onClick={deleteSelection}><Trash2 /></IconButton>
      </div>
      <div className="mt-1.5 pl-6"><Seen project={project} target={target} /></div>
    </div>
  );
}

function SeveralProperties({ count }: { count: number }) {
  return (
    <div className="space-y-3 p-3">
      <h3 className="font-semibold text-white">{count} items selected</h3>
      <p className="text-xs text-pretty text-muted-foreground">Drag one of them on the timeline to move them together. Click an item on its own to change its settings.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={duplicateSelection}>Duplicate</Button>
        <Button variant="secondary" size="sm" onClick={deleteSelection}><Trash2 aria-hidden="true" />Delete</Button>
        <Button variant="ghost" size="sm" onClick={() => select(null)}>Deselect</Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Layers                                                              */
/* ------------------------------------------------------------------ */

const LAYER_KIND_NAMES: Record<Layer["kind"], string> = { graphics: "Graphics layer", captions: "Captions layer", video: "Video layer", sound: "Sound layer" };

function LayerProperties({ layer, project }: { layer: Layer; project: TimelineProject }) {
  const { id, kind } = layer;
  const set = (patch: Partial<Layer>, field: string) => editProject((p) => updateLayer(p, id, patch), { mergeKey: `${id}:${field}` });
  const items = layerItems(project, layer).length;
  const sound = kind === "sound";
  return (
    <>
      <div className="border-b px-3 pt-2 pb-2.5">
        <div className="flex items-center gap-1.5">
          <span data-label={labelOf(layer)} className="flex size-6 shrink-0 items-center justify-center rounded-md bg-label text-label-ink"><LayerIcon layer={layer} className="size-3.5" /></span>
          <input value={layer.name} aria-label="Layer name" maxLength={60} onChange={(event) => { const { value } = event.target; editProject((p) => renameLayer(p, id, value), { mergeKey: `${id}:name` }); }} onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()} className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1 font-semibold text-white outline-none hover:bg-white/7 focus:bg-field focus:ring-1 focus:ring-ring" />
          {canDeleteLayer(layer) ? <IconButton label="Delete layer" onClick={() => removeLayer(id)}><Trash2 /></IconButton> : null}
        </div>
        <p className="mt-1 pl-7.5 text-xs text-muted-foreground">{layer.role ? `${ROLE_NAMES[layer.role]} layer` : LAYER_KIND_NAMES[kind]}, {items === 1 ? "1 item" : `${items} items`}</p>
      </div>
      <Section title="Layer">
        <Row label="Colour">
          <div className="flex flex-wrap gap-1.5">
            {LABELS.map((label) => <button key={label} type="button" data-label={label} aria-label={LABEL_NAMES[label]} title={LABEL_NAMES[label]} aria-pressed={labelOf(layer) === label} onClick={() => set({ label }, "label")} className={cn("size-5 rounded-full bg-label ring-1 ring-white/20 outline-none focus-visible:ring-2 focus-visible:ring-ring", labelOf(layer) === label && "ring-2 ring-white ring-offset-2 ring-offset-panel")} />)}
          </div>
        </Row>
        {sound || kind === "video" ? <SliderRow label={sound ? "Volume" : "Voice volume"} value={layer.volume ?? 1} min={0} max={2} neutral={1} suffix="%" onChange={(volume) => set({ volume }, "volume")} /> : null}
        {sound ? null : <SliderRow label="Opacity" value={layer.opacity ?? 1} min={0} max={1} neutral={1} suffix="%" onChange={(opacity) => set({ opacity: opacity >= 1 ? undefined : opacity }, "opacity")} />}
        {sound || kind === "video" ? null : <SelectRow label="Blending" value={layer.blend ?? "normal"} options={BLENDS.map((value) => ({ value, label: BLEND_NAMES[value] }))} onChange={(blend) => set({ blend: blend === "normal" ? undefined : blend }, "blend")} />}
      </Section>
      {sound ? null : <EffectsSection key={id} target={{ on: "layer", id }} />}
      <Section title="Switches">
        <Switch label={sound ? "Heard" : "Shown"} hint={sound ? "In the preview and in the exported video" : "In the preview and in the exported video"} checked={!layer.hidden} onChange={(on) => set({ hidden: on ? undefined : true }, "hidden")} />
        {kind === "video" ? <Switch label="Voice" hint="The sound that was recorded with the picture" checked={!layer.muted} onChange={(on) => set({ muted: on ? undefined : true }, "muted")} /> : <Switch label={sound ? "Hear only this" : "Show only this"} hint={sound ? "Other sounds and the voice go quiet" : "Other graphics and captions step aside while you work"} checked={layer.solo ?? false} onChange={(solo) => set({ solo: solo || undefined }, "solo")} />}
        <Switch label="Locked" hint="Nothing on it can be moved or changed" checked={layer.locked ?? false} onChange={(locked) => set({ locked: locked || undefined }, "locked")} />
      </Section>
      <Section title="In the timeline">
        {canDeleteLayer(layer) ? <SelectRow<LayerRole> label="Made for" value={layer.role ?? (sound ? "sound" : "graphics")} options={(sound ? HEARD_ROLES : DRAWN_ROLES).map((value) => ({ value, label: ROLE_NAMES[value] }))} onChange={(role) => set({ role: role === "graphics" || role === "sound" ? undefined : role }, "role")} /> : null}
        <Switch label="Folded" hint="Shown as a thin strip, to save room" checked={layer.folded ?? false} onChange={(folded) => foldLayer(id, folded)} />
        {layer.role ? <p className="text-xs text-pretty text-muted-foreground">{ROLE_HINTS[layer.role]}. That is a hint for you: anything can still be put here.</p> : null}
        {canDeleteLayer(layer) ? <p className="text-xs text-pretty text-muted-foreground">While this layer is selected, what you add from the library goes here.</p> : null}
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Graphics                                                            */
/* ------------------------------------------------------------------ */

function OverlayProperties({ overlay, project }: { overlay: OverlayBlock; project: TimelineProject }) {
  const { fps } = project;
  const { palette } = themeOf(project);
  const { id, startFrame, durationInFrames } = overlay;
  const local = () => clamp(currentFrame() - startFrame, 0, durationInFrames - 1);
  const base = overlay.transform ?? edit.IDENTITY;
  const set = (key: TransformKey, value: number) => editProject((p) => edit.setTransform(p, id, { [key]: value }, local()), { mergeKey: `${id}:${key}` });
  const keyed = (key: TransformKey): KeyedProperty => ({
    keys: overlay.keyframes?.[key],
    valueAt: (frame) => edit.transformAt(overlay, frame)[key],
    setKeys: (keys) => editProject((p) => edit.setTransformKeys(p, id, key, keys)),
  });
  /** Animated values follow the playhead; plain ones only change when edited. */
  const read = (key: TransformKey, scale = 1) => (overlay.keyframes?.[key] ? (frame: number) => edit.transformAt(overlay, clamp(frame - startFrame, 0, durationInFrames - 1))[key] * scale : undefined);
  const toggle = (...keys: TransformKey[]) => (frame: number) => {
    const on = keys.some((key) => overlay.keyframes?.[key]);
    editProject((p) => keys.filter((key) => Boolean(overlay.keyframes?.[key]) === on).reduce((q, key) => edit.toggleTransformKeys(q, id, key, frame), p));
  };
  /** Rows that would do nothing here are left out. */
  const gaps = STYLE_GAPS[overlay.type === "motion" ? overlay.props.kind : overlay.type] ?? [];
  const style = (patch: NonNullable<OverlayBlock["style"]>) =>
    editProject((p) => edit.updateOverlay(p, id, (o) => {
      const next = Object.fromEntries(Object.entries({ ...o.style, ...patch }).filter(([, value]) => value));
      return { ...o, style: Object.keys(next).length > 0 ? next : undefined } as OverlayBlock;
    }), { mergeKey: `${id}:style` });

  return (
    <>
      <Heading icon={overlayIcon(overlay)} project={project} target={{ track: "overlay", id }} kind={overlayKindName(overlay)} onPlay={() => replay({ track: "overlay", id })} />
      {overlay.type === "adjustment" ? <EffectsSection key={id} target={{ on: "graphic", id }} /> : null}
      <Section title={overlay.type === "adjustment" ? "Where and when" : "Content"}><ContentForm overlay={overlay} /></Section>
      {overlay.type === "adjustment" ? null : <Section title="Speaker" actions={<Button variant="ghost" size="xs" onClick={() => openLibrary("layouts")}>Browse</Button>} onReset={overlay.stage ? () => applyStage("full") : undefined}>
        <StagePicker value={overlay.stage ?? "full"} onChange={(stage) => applyStage(stage)} />
        <p className="text-xs text-pretty text-muted-foreground">What the speaker’s picture does while this is on screen.</p>
      </Section>}
      {overlay.type === "adjustment" && overlay.props.area === "frame" ? null : <Section title="Transform" onReset={overlay.transform || overlay.keyframes ? () => editProject((p) => edit.resetTransform(p, id)) : undefined}>
        <KeyframeRow label="Position" start={startFrame} length={durationInFrames} properties={[keyed("x"), keyed("y")]} onToggle={toggle("x", "y")}>
          <ScrubNumber label="Position X" value={base.x} read={read("x")} onChange={(x) => set("x", x)} /><span className="text-xs text-muted-foreground">X</span>
          <ScrubNumber label="Position Y" value={base.y} read={read("y")} onChange={(y) => set("y", y)} /><span className="text-xs text-muted-foreground">Y</span>
        </KeyframeRow>
        <KeyframeRow label="Scale" start={startFrame} length={durationInFrames} properties={[keyed("scale")]} onToggle={toggle("scale")}>
          <ScrubNumber label="Scale" value={base.scale * 100} read={read("scale", 100)} min={5} max={800} suffix=" %" onChange={(scale) => set("scale", scale / 100)} />
        </KeyframeRow>
        <KeyframeRow label="Rotation" start={startFrame} length={durationInFrames} properties={[keyed("rotation")]} onToggle={toggle("rotation")}>
          <ScrubNumber label="Rotation" value={base.rotation} read={read("rotation")} precision={1} step={0.5} suffix="°" onChange={(rotation) => set("rotation", rotation)} />
        </KeyframeRow>
        <KeyframeRow label="Opacity" start={startFrame} length={durationInFrames} properties={[keyed("opacity")]} onToggle={toggle("opacity")}>
          <ScrubNumber label="Opacity" value={base.opacity * 100} read={read("opacity", 100)} min={0} max={100} suffix=" %" onChange={(opacity) => set("opacity", opacity / 100)} />
        </KeyframeRow>
        {overlay.keyframes ? <KeyframeEase block={overlay} track="overlay" /> : null}
        {overlay.type === "adjustment" || fillsFrame(overlay) ? null : <Row label="Side">
          <Segmented label="Side" className="flex-1" value={overlay.placement} onChange={(placement: Placement) => editProject((p) => edit.updateOverlay(p, id, (o) => ({ ...o, placement })))} options={[{ value: "left", label: "Left" }, { value: "center", label: "Centre" }, { value: "right", label: "Right" }]} />
        </Row>}
      </Section>}
      {overlay.type === "adjustment" ? null : <>
      <MotionSection overlay={overlay} fps={fps} />
      <EffectsSection key={id} target={{ on: "graphic", id }} />
      {gaps.length < 4 ? <Section title="Colours and font" startFolded onReset={overlay.style ? () => editProject((p) => edit.updateOverlay(p, id, (o) => ({ ...o, style: undefined }))) : undefined}>
        {gaps.includes("accent") ? null : <ColorRow label="Accent" value={overlay.style?.accent} inherited={palette.accent} onChange={(accent) => style({ accent })} />}
        {gaps.includes("surface") ? null : <ColorRow label="Background" value={overlay.style?.surface} inherited={palette.surface} onChange={(surface) => style({ surface })} />}
        {gaps.includes("text") ? null : <ColorRow label="Text" value={overlay.style?.text} inherited={palette.text} from="From the design" onChange={(text) => style({ text })} />}
        {gaps.includes("font") ? null : <TypefaceRow value={overlay.style?.font} onChange={(font) => style({ font })} />}
      </Section> : null}
      </>}
      <Section title="Timing">
        <SecondsRow label="Starts at" frames={startFrame} fps={fps} onChange={(frame) => editProject((p) => edit.moveOverlay(p, id, frame), { mergeKey: `${id}:start` })} />
        <SecondsRow label="Lasts" frames={durationInFrames} fps={fps} min={edit.MIN_BLOCK_FRAMES} onChange={(frames) => editProject((p) => edit.trimOverlay(p, id, "end", startFrame + frames), { mergeKey: `${id}:length` })} />
        <LastsRow track="overlay" id={id} value={overlay.lasts} />
        <Switch label="Captions wait" hint="For words on screen that say what is being said" checked={overlay.hushes === true} onChange={(on) => editProject((p) => edit.updateOverlay(p, id, (o) => ({ ...o, hushes: on || undefined }) as OverlayBlock), { label: on ? "Let the captions wait for a graphic" : "Brought the captions back" })} />
        <SelectRow label="Layer" value={overlay.layer} options={layersOf(project, "graphics").map((l) => ({ value: l.id, label: l.name }))} onChange={(layer) => editProject((p) => edit.moveOverlay(p, id, startFrame, layer))} />
        {!overlay.lasts && coversFrame(overlay) && segmentAt(project.aRollSegments, startFrame)?.still === undefined ? (
          <div className="rounded-lg bg-white/5 p-2.5 text-xs">
            <p className="mb-2 text-pretty text-muted-foreground">This hides the speaker, who goes on talking behind it.</p>
            <Button variant="secondary" size="xs" onClick={() => giveOwnClip(id)}>Let the talk wait for it</Button>
          </div>
        ) : null}
        <div className="flex gap-1.5"><Button variant="secondary" size="xs" onClick={() => bringForward(id, "front")}>Bring to the front</Button><Button variant="secondary" size="xs" onClick={() => bringForward(id, "back")}>Send back</Button></div>
      </Section>
    </>
  );
}

/** Whether something has a length of its own or stays on from one end to the other. */
function LastsRow({ track, id, value }: { track: "overlay" | "audio"; id: string; value: Lasts | undefined }) {
  return <SelectRow label="Stays on" value={value ?? "own"} options={[{ value: "own", label: "As long as it is" }, ...LASTS.map((lasts) => ({ value: lasts, label: edit.LASTS_NAMES[lasts] }))]} onChange={(next) => keepOn(track, id, next === "own" ? undefined : (next as Lasts))} />;
}

/** Small pictures of each layout: the frame, and where the speaker goes in it. */
function StagePicker({ value, onChange }: { value: Stage; onChange: (stage: Stage) => void }) {
  return (
    <div role="group" aria-label="Speaker layout" className="grid grid-cols-[repeat(auto-fill,minmax(3.4rem,1fr))] gap-1.5">
      {STAGES.map((stage) => (
        <button key={stage} type="button" aria-pressed={stage === value} title={STAGE_NAMES[stage]} aria-label={STAGE_NAMES[stage]} onClick={() => onChange(stage)} className={cn("rounded-md p-1 outline-none hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-ring", stage === value && "bg-white/14")}>
          <StageIcon stage={stage} on={stage === value} />
        </button>
      ))}
    </div>
  );
}

export function StageIcon({ stage, on }: { stage: Stage; on?: boolean }) {
  const boxes: Record<Stage, [x: number, y: number, w: number, h: number, r: number]> = { full: [0, 0, 32, 18, 0], dim: [0, 0, 32, 18, 0], blur: [0, 0, 32, 18, 0], push: [-3, -2, 38, 22, 0], left: [1.5, 1.5, 14.5, 15, 1.5], right: [16, 1.5, 14.5, 15, 1.5], frame: [4, 2, 24, 13.5, 1.5], corner: [21.5, 11, 9, 5.5, 1], circle: [1.5, 9.5, 7, 7, 3.5] };
  const [x, y, w, h, r] = boxes[stage];
  const ink = on ? "#ffffff" : "#b9b9c2";
  return (
    <svg viewBox="0 0 32 18" className="block w-full rounded-[3px] bg-[#2a2a2f]" aria-hidden="true">
      <g clipPath="inset(0)" opacity={stage === "dim" ? 0.35 : stage === "blur" ? 0.6 : 1} style={stage === "blur" ? { filter: "blur(0.9px)" } : undefined}>
        <rect x={x} y={y} width={w} height={h} rx={r} fill={ink} opacity={0.28} />
        <circle cx={x + w / 2} cy={y + h * 0.4} r={Math.min(w, h) * 0.19} fill={ink} />
        <path d={`M${x + w / 2 - Math.min(w, h * 1.4) * 0.36} ${y + h}a${Math.min(w, h * 1.4) * 0.36} ${h * 0.36} 0 0 1 ${Math.min(w, h * 1.4) * 0.72} 0Z`} fill={ink} />
      </g>
    </svg>
  );
}

/** Easing for the keyframe at or before the playhead, which shapes the move that follows it. */
function KeyframeEase({ block, track }: { block: OverlayBlock | ARollSegment; track: "overlay" | "aroll" }) {
  const frames = edit.keyframeFrames(block);
  const [frame, setFrame] = useState(frames[0]);
  const chosen = frames.includes(frame) ? frame : frames[0];
  const ease = Object.values(block.keyframes ?? {}).flatMap((keys) => keys ?? []).find((key) => key.frame === chosen)?.ease ?? "smooth";
  return (
    <Row label="Easing after">
      <div className="flex min-w-0 flex-1 gap-1.5">
        <div className="flex-1"><SelectInline label="Keyframe" value={String(chosen)} options={frames.map((f, i) => ({ value: String(f), label: `Key ${i + 1}` }))} onChange={(value) => setFrame(Number(value))} /></div>
        <div className="flex-1"><SelectInline label="Easing" value={ease} options={EASE_OPTIONS} onChange={(value) => editProject((p) => edit.easeKeyframes(p, track, block.id, chosen, value as Ease))} /></div>
      </div>
    </Row>
  );
}

function SelectInline({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-full min-w-0"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function MotionSection({ overlay, fps }: { overlay: OverlayBlock; fps: number }) {
  const { id, motion } = overlay;
  const setEdge = (edge: "in" | "out", patch: Partial<NonNullable<NonNullable<OverlayBlock["motion"]>["in"]>>) => {
    editProject((p) => edit.updateOverlay(p, id, (o) => ({ ...o, motion: { ...o.motion, [edge]: { ...o.motion![edge]!, ...patch } } }) as OverlayBlock), { mergeKey: `${id}:${edge}` });
    previewEdge(id, edge);
  };
  const setLoop = (patch: { amount?: number; speed?: number }) => editProject((p) => edit.updateOverlay(p, id, (o) => ({ ...o, motion: { ...o.motion, loop: { ...o.motion!.loop!, ...patch } } }) as OverlayBlock), { mergeKey: `${id}:loop` });
  const clear = (edge: "in" | "out") => editProject((p) => edit.updateOverlay(p, id, (o) => ({ ...o, motion: { ...o.motion, [edge]: undefined } }) as OverlayBlock));
  return (
    <Section
      title="Animation"
      actions={<Button variant="ghost" size="xs" onClick={() => openLibrary("animations")}>Browse</Button>}
      onReset={motion ? () => editProject((p) => edit.updateOverlay(p, id, (o) => ({ ...o, motion: undefined }))) : undefined}
    >
      {(["in", "out"] as const).map((edge) => {
        const current = motion?.[edge];
        return (
          <div key={edge} className="space-y-1.5">
            <SelectRow
              label={edge === "in" ? "In" : "Out"}
              value={current?.kind ?? "look"}
              options={[{ value: "look", label: "From the look" }, ...MOTION_KINDS.map((value) => ({ value, label: MOTION_NAMES[value] }))]}
              onChange={(value) => (value === "look" ? clear(edge) : applyMotion(edge, value as (typeof MOTION_KINDS)[number], id))}
            />
            {current && current.kind !== "none" ? (
              <>
                <SecondsRow label="Length" frames={current.durationInFrames} fps={fps} min={1} onChange={(frames) => setEdge(edge, { durationInFrames: Math.min(Math.max(1, frames), overlay.durationInFrames) })} />
                <SecondsRow label={edge === "in" ? "Waits" : "Gone early by"} frames={current.wait ?? 0} fps={fps} onChange={(frames) => setEdge(edge, { wait: Math.min(Math.max(0, frames), overlay.durationInFrames - 2) || undefined })} />
                {MOTION_USES[current.kind].ease ? <SelectRow label="Easing" value={current.ease} options={EASE_OPTIONS} onChange={(ease) => setEdge(edge, { ease })} /> : null}
                {MOTION_USES[current.kind].amount ? <SliderRow label={MOTION_USES[current.kind].amount!} value={current.amount ?? 1} min={0} max={3} step={0.05} neutral={1} suffix="%" onChange={(amount) => setEdge(edge, { amount })} /> : null}
                {MOTION_USES[current.kind].flip ? <Switch label={MOTION_USES[current.kind].flip!} checked={current.flip ?? false} onChange={(flip) => setEdge(edge, { flip: flip || undefined })} /> : null}
              </>
            ) : null}
          </div>
        );
      })}
      <SelectRow label="Loop" value={motion?.loop?.kind ?? "none"} options={LOOP_KINDS.map((value) => ({ value, label: LOOP_NAMES[value] }))} onChange={(kind) => applyLoop(kind, id)} />
      {motion?.loop ? (
        <>
          <SliderRow label="Strength" value={motion.loop.amount} min={0} max={1} neutral={0.5} suffix="%" onChange={(amount) => setLoop({ amount })} />
          <SliderRow label={VOICE_LOOPS.has(motion.loop.kind) ? "Reacts" : "Speed"} value={motion.loop.speed ?? 1} min={0.1} max={4} step={0.05} neutral={1} scale={1} precision={2} suffix="×" onChange={(speed) => setLoop({ speed })} />
        </>
      ) : null}
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Clips                                                               */
/* ------------------------------------------------------------------ */

const TONE_ROWS: { key: Exclude<keyof Grade, "look" | "lookAmount">; label: string; min: number; track?: string }[] = [
  { key: "exposure", label: "Exposure", min: -1 },
  { key: "contrast", label: "Contrast", min: -1 },
  { key: "saturation", label: "Saturation", min: -1, track: "linear-gradient(to right, #777, #c9a24b 50%, #ff5a2f)" },
  { key: "temperature", label: "Temperature", min: -1, track: "linear-gradient(to right, #3f8cff, #777, #ff9d2f)" },
  { key: "tint", label: "Tint", min: -1, track: "linear-gradient(to right, #35c86a, #777, #e24fd0)" },
  { key: "vignette", label: "Vignette", min: 0 },
  { key: "grain", label: "Grain", min: 0 },
  { key: "blur", label: "Blur", min: 0 },
];

/** The cut into a clip: the transition that is on it, or the way to one. */
function CutInto({ segment, project }: { segment: ARollSegment; project: TimelineProject }) {
  const transition = project.transitions.find((t) => t.toSegmentId === segment.id);
  if (transition) return <Button variant="secondary" size="sm" onClick={() => select({ track: "transition", id: transition.id })}><Shuffle aria-hidden="true" />Edit the transition into this clip</Button>;
  if (project.aRollSegments[0].id === segment.id) return null;
  return (
    <>
      <SelectRow label="Comes in with" value={segment.join ?? "video"} options={[{ value: "video", label: `Like the video (${project.flow ? "smooth" : "hard cut"})` }, ...JOINS.map((value) => ({ value, label: JOIN_NAMES[value] }))]} onChange={(join) => editProject((p) => edit.updateSegment(p, segment.id, { join: join === "video" ? undefined : (join as Join) }), { label: "Changed one cut" })} />
      {edit.canTransitionInto(project, segment.id) ? <Button variant="secondary" size="sm" onClick={() => openLibrary("transitions")}><Shuffle aria-hidden="true" />Add a transition into this clip</Button> : null}
    </>
  );
}

/** A clip with nothing of the recording in it: how long it is, and what it stands on. */
function BlankProperties({ segment, project }: { segment: ARollSegment; project: TimelineProject }) {
  const { fps } = project;
  const { id, still, durationInFrames } = segment;
  return (
    <>
      <Heading icon={SquareDashed} project={project} target={{ track: "aroll", id }} kind="Blank clip" />
      <Section title="Blank clip" onReset={still?.color ? () => editProject((p) => edit.updateStill(p, id, { color: undefined })) : undefined}>
        <SecondsRow label="Lasts" frames={durationInFrames} fps={fps} min={edit.MIN_SEGMENT_FRAMES} onChange={(frames) => editProject((p) => edit.setStillLength(p, id, frames), { mergeKey: `${id}:length` })} />
        <ColorRow label="Ground" value={still?.color} inherited={themeOf(project).palette.background} onChange={(color) => editProject((p) => edit.updateStill(p, id, { color }), { mergeKey: `${id}:ground` })} />
        <p className="text-xs text-pretty text-muted-foreground">Nothing of the recording plays here. Put a title, a picture or a clip of your own on it from the library.</p>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => openLibrary("graphics")}>Browse titles</Button>
          <CutInto segment={segment} project={project} />
        </div>
      </Section>
      <EffectsSection key={id} target={{ on: "clip", id }} />
    </>
  );
}

function ClipProperties({ segment, project }: { segment: ARollSegment; project: TimelineProject }) {
  const { fps, aRollSegments } = project;
  const { id, startFrame, durationInFrames } = segment;
  const index = aRollSegments.findIndex((s) => s.id === id);
  const local = () => clamp(currentFrame() - startFrame, 0, durationInFrames - 1);
  const grade = segment.grade ?? edit.NEUTRAL_GRADE;
  const base: Record<FramingKey, number> = { zoom: segment.zoom, focusX: segment.focusX, focusY: segment.focusY, rotation: segment.rotation ?? 0 };
  const set = (key: FramingKey, value: number) => editProject((p) => edit.setFraming(p, id, { [key]: value }, local()), { mergeKey: `${id}:${key}` });
  const read = (key: FramingKey, scale = 1) => (segment.keyframes?.[key] ? (frame: number) => edit.framingAt(segment, clamp(frame - startFrame, 0, durationInFrames - 1))[key] * scale : undefined);
  const keyed = (key: FramingKey): KeyedProperty => ({
    keys: segment.keyframes?.[key],
    valueAt: (frame) => edit.framingAt(segment, frame)[key],
    setKeys: (keys) => editProject((p) => edit.setFramingKeys(p, id, key, keys)),
  });
  const toggle = (...keys: FramingKey[]) => (frame: number) => {
    const on = keys.some((key) => segment.keyframes?.[key]);
    editProject((p) => keys.filter((key) => Boolean(segment.keyframes?.[key]) === on).reduce((q, key) => edit.toggleFramingKeys(q, id, key, frame), p));
  };
  const following = followsSpeaker(project, segment);
  const reframed = segment.zoom !== 1 || segment.focusX !== 0.5 || segment.rotation || segment.mirrored || segment.keyframes;

  return (
    <>
      <Heading icon={segment.still ? Snowflake : Film} project={project} target={{ track: "aroll", id }} kind={segment.still ? "Held picture" : "Clip"} />
      {segment.still ? <Section title="Held picture"><SecondsRow label="Lasts" frames={durationInFrames} fps={fps} min={edit.MIN_SEGMENT_FRAMES} onChange={(frames) => editProject((p) => edit.setStillLength(p, id, frames), { mergeKey: `${id}:length` })} /></Section> : null}
      <Section title="Layout" actions={segment.stage ? <Button variant="ghost" size="xs" onClick={() => editProject((p) => edit.applyToAllSegments(p, id, "stage"))}>Apply to all</Button> : undefined} onReset={segment.stage ? () => applyStage("full", id) : undefined}>
        <StagePicker value={segment.stage ?? "full"} onChange={(stage) => applyStage(stage, id)} />
      </Section>
      <Section title="Transform" onReset={reframed ? () => editProject((p) => edit.updateSegment({ ...p, aRollSegments: p.aRollSegments.map((s) => (s.id === id ? { ...s, keyframes: undefined } : s)) }, id, { zoom: 1, focusX: 0.5, focusY: 0.4, rotation: undefined, mirrored: undefined })) : undefined}>
        <KeyframeRow label="Scale" start={startFrame} length={durationInFrames} properties={[keyed("zoom")]} onToggle={toggle("zoom")}>
          <ScrubNumber label="Scale" value={base.zoom * 100} read={read("zoom", 100)} min={100} max={MAX_ZOOM * 100} step={0.5} suffix=" %" onChange={(zoom) => set("zoom", zoom / 100)} />
        </KeyframeRow>
        <KeyframeRow label="Focus point" start={startFrame} length={durationInFrames} properties={[keyed("focusX"), keyed("focusY")]} onToggle={toggle("focusX", "focusY")}>
          <ScrubNumber label="Focus X" value={base.focusX * 100} read={read("focusX", 100)} min={0} max={100} step={0.5} onChange={(x) => set("focusX", x / 100)} /><span className="text-xs text-muted-foreground">X</span>
          <ScrubNumber label="Focus Y" value={base.focusY * 100} read={read("focusY", 100)} min={0} max={100} step={0.5} onChange={(y) => set("focusY", y / 100)} /><span className="text-xs text-muted-foreground">Y</span>
        </KeyframeRow>
        {following ? <p className="text-xs text-pretty text-muted-foreground">Following the speaker. Change X, or drag the picture, to frame it yourself.</p> : null}
        <KeyframeRow label="Rotation" start={startFrame} length={durationInFrames} properties={[keyed("rotation")]} onToggle={toggle("rotation")}>
          <ScrubNumber label="Rotation" value={base.rotation} read={read("rotation")} min={-180} max={180} precision={1} step={0.25} suffix="°" onChange={(rotation) => set("rotation", rotation)} />
        </KeyframeRow>
        {segment.keyframes ? <KeyframeEase block={segment} track="aroll" /> : null}
        <Button variant="secondary" size="sm" className="mr-1.5" onClick={() => setUi({ reframing: true })}>Reframe on the picture</Button>
        <Button variant="secondary" size="sm" aria-pressed={segment.mirrored ?? false} onClick={() => editProject((p) => edit.updateSegment(p, id, { mirrored: segment.mirrored ? undefined : true }))}><FlipHorizontal2 aria-hidden="true" />{segment.mirrored ? "Unflip" : "Flip"}</Button>
      </Section>
      {segment.still ? null : <Section title="Speed">
        <NumberRow label="Speed" value={speedOf(segment) * 100} min={MIN_SPEED * 100} max={MAX_SPEED * 100} step={0.5} suffix=" %" onChange={(speed) => editProject((p) => edit.setSpeed(p, id, Math.round(speed) / 100), { mergeKey: `${id}:speed` })} />
        <Segmented label="Speed presets" value={String(speedOf(segment))} onChange={(speed) => editProject((p) => edit.setSpeed(p, id, Number(speed)))} options={["0.5", "0.75", "1", "1.25", "1.5", "2"].map((value) => ({ value, label: `${Number(value) * 100}` , name: `${Number(value) * 100}%` }))} />
      </Section>}
      <Section
        title="Colour"
        actions={<><Button variant="ghost" size="xs" onClick={() => openLibrary("colour")}>Browse</Button>{segment.grade ? <Button variant="ghost" size="xs" onClick={() => editProject((p) => edit.applyToAllSegments(p, id, "grade"))}>Apply to all</Button> : null}</>}
        onReset={segment.grade ? () => editProject((p) => edit.updateSegment(p, id, { grade: undefined })) : undefined}
      >
        <SelectRow label="Look" value={grade.look} options={LOOKS.map((value) => ({ value, label: LOOK_NAMES[value] }))} onChange={(look) => editProject((p) => edit.setGrade(p, id, { look }))} />
        {grade.look === "none" ? null : <SliderRow label="Look amount" value={grade.lookAmount} min={0} max={1} onChange={(lookAmount) => editProject((p) => edit.setGrade(p, id, { lookAmount }), { mergeKey: `${id}:lookAmount` })} />}
        {TONE_ROWS.map(({ key, label, min, track }) => (
          <SliderRow key={key} label={label} value={grade[key]} min={min} max={1} track={track} onChange={(value) => editProject((p) => edit.setGrade(p, id, { [key]: value }), { mergeKey: `${id}:${key}` })} />
        ))}
      </Section>
      <EffectsSection key={id} target={{ on: "clip", id }} />
      <Section title="Camera" actions={<Button variant="ghost" size="xs" onClick={() => openLibrary("camera")}>Browse</Button>} onReset={segment.move ? () => editProject((p) => edit.updateSegment(p, id, { move: undefined })) : undefined}>
        <SelectRow label="Move" value={segment.move?.kind ?? "none"} options={CAMERA_MOVES.map((value) => ({ value, label: MOVE_NAMES[value] }))} onChange={(kind) => applyMove(kind, id)} />
        {segment.move ? <SliderRow label="Strength" value={segment.move.amount} min={0} max={1} suffix="%" onChange={(amount) => editProject((p) => edit.updateSegment(p, id, { move: { kind: segment.move!.kind, amount } }), { mergeKey: `${id}:move` })} /> : null}
      </Section>
      {segment.still ? null : <Section title="Sound" actions={segment.volume !== undefined ? <Button variant="ghost" size="xs" onClick={() => editProject((p) => edit.applyToAllSegments(p, id, "volume"))}>Apply to all</Button> : undefined}>
        <SliderRow label="Volume" value={segment.volume ?? 1} min={0} max={2} neutral={1} suffix="%" onChange={(volume) => editProject((p) => edit.updateSegment(p, id, { volume }), { mergeKey: `${id}:volume` })} />
      </Section>}
      <Section title="Source">
        <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5">
          <dt className="text-muted-foreground">Position</dt><dd className="tabular">{index + 1} of {aRollSegments.length}</dd>
          <dt className="text-muted-foreground">Lasts</dt><dd className="tabular">{(durationInFrames / fps).toFixed(2)} s</dd>
          <dt className="text-muted-foreground">In the original</dt><dd className="tabular">{segment.still ? formatTimecode(segment.still.frame ?? 0, fps) : `${formatTimecode(segment.sourceStartFrame, fps)} to ${formatTimecode(sourceEnd(segment), fps)}`}</dd>
        </dl>
        <CutInto segment={segment} project={project} />
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Transitions, captions and sound                                     */
/* ------------------------------------------------------------------ */

/** A transition with nothing chosen, so that everything is as it comes. */
const PLAIN = { direction: undefined, ease: undefined, intensity: undefined, color: undefined, color2: undefined, pieces: undefined, blur: undefined, x: undefined, y: undefined, image: undefined } satisfies Partial<TransitionBlock>;

function TransitionProperties({ transition, project }: { transition: TransitionBlock; project: TimelineProject }) {
  const { aRollSegments, sourceDurationInFrames, fps } = project;
  const { id } = transition;
  const index = aRollSegments.findIndex((segment) => segment.id === transition.toSegmentId);
  const max = Math.floor(maxTransitionFrames(aRollSegments, index, sourceDurationInFrames) / 2) * 2;
  const preset = themeOf(project);
  const kind = transition.kind === "preset" ? preset.defaultTransition : transition.kind;
  const uses = TRANSITION_USES[kind];
  const params = transitionParams(kind, transition, preset.palette, project);
  const set = (patch: Partial<Omit<TransitionBlock, "id">>, mergeKey?: string) => editProject((p) => edit.updateTransition(p, id, patch), { mergeKey });
  return (
    <>
      <Heading icon={Shuffle} project={project} target={{ track: "transition", id }} kind="Transition" onPlay={() => replay({ track: "transition", id })} />
      <Section title="Effect" actions={<Button variant="ghost" size="xs" onClick={() => openLibrary("transitions")}>Browse</Button>} onReset={() => set(PLAIN)}>
        <SelectRow
          label="Type"
          value={transition.kind}
          options={[{ value: "preset", label: `From the look (${TRANSITION_NAMES[preset.defaultTransition]})` }, ...TRANSITION_KINDS.map((value) => ({ value, label: TRANSITION_NAMES[value] }))]}
          onChange={(value) => set({ ...PLAIN, kind: value as TransitionBlock["kind"] })}
        />
        {uses.direction ? <Row label="Direction"><Segmented label="Direction" className="flex-1" value={params.direction} onChange={(direction) => set({ direction })} options={[{ value: "left", label: "←", name: "Left" }, { value: "right", label: "→", name: "Right" }, { value: "up", label: "↑", name: "Up" }, { value: "down", label: "↓", name: "Down" }]} /></Row> : null}
        {uses.pieces ? <SliderRow label={uses.pieces[0]} value={params.pieces} min={uses.pieces[1]} max={uses.pieces[2]} step={1} neutral={uses.pieces[3]} scale={1} onChange={(pieces) => set({ pieces }, `${id}:pieces`)} /> : null}
        {uses.intensity ? <SliderRow label={uses.intensity === true ? "Intensity" : uses.intensity} value={params.intensity} min={0} max={1} neutral={DEFAULT_INTENSITY} suffix="%" onChange={(intensity) => set({ intensity }, `${id}:intensity`)} /> : null}
        {uses.blur ? <SliderRow label="Motion blur" value={params.blur} min={0} max={1} suffix="%" onChange={(blur) => set({ blur: blur || undefined }, `${id}:blur`)} /> : null}
        <SelectRow label="Easing" value={params.ease} options={EASE_OPTIONS} onChange={(ease) => set({ ease })} />
        {uses.color ? <ColorRow label={uses.color === true ? "Colour" : uses.color} value={transition.color} inherited={params.color} from="As it comes" onChange={(color) => set({ color }, `${id}:color`)} /> : null}
        {uses.color2 ? <ColorRow label={uses.color2 === true ? "Second colour" : uses.color2} value={transition.color2} inherited={params.color2} from="As it comes" onChange={(color2) => set({ color2 }, `${id}:color2`)} /> : null}
        {uses.image ? <Field label={uses.image}><FilePicker accept={PICTURE_FILES} label={uses.image.toLowerCase()} hasFile={Boolean(transition.image)} onPicked={(image) => set({ image })} onRemove={() => set({ image: undefined })} /></Field> : null}
        {uses.center ? <PointRow label="Opens from" x={params.x} y={params.y} aspect={project.width / project.height} onChange={(point) => set(point, `${id}:point`)} /> : null}
      </Section>
      <Section title="Timing">
        <SecondsRow label="Lasts" frames={Math.min(transition.durationInFrames, max)} fps={fps} min={MIN_TRANSITION_FRAMES} onChange={(frames) => set({ durationInFrames: clamp(2 * Math.round(frames / 2), MIN_TRANSITION_FRAMES, max) }, `${id}:length`)} />
        <p className="text-xs text-pretty text-muted-foreground">Up to {(max / fps).toFixed(2)} s here. It needs spare footage on both sides of the cut at {formatTimecode(aRollSegments[index]?.startFrame ?? 0, fps)}.</p>
<Button variant="secondary" size="sm" onClick={() => applyTransitionEverywhere({ ...transition, kind, frames: transition.durationInFrames })}>Use it on every cut</Button>
      </Section>
    </>
  );
}

function CaptionProperties({ caption, project }: { caption: CaptionBlock; project: TimelineProject }) {
  const { id } = caption;
  const { fps, speakers = [] } = project;
  // The draft keeps spaces and empty states while typing; the video only ever gets whole words.
  const [draft, setDraft] = useState<string | null>(null);
  const text = caption.words.map((word) => word.text).join(" ");
  return (
    <>
      <Heading icon={Captions} project={project} target={{ track: "caption", id }} kind="Caption" />
      <Section title="Words">
        <div onBlur={() => setDraft(null)}>
          <TextField
            label="Text"
            multiline
            maxLength={240}
            value={draft ?? text}
            hint="Fixing a word keeps its timing. Adding or removing words spreads them evenly."
            onChange={(next) => {
              setDraft(next);
              if (next.trim()) editProject((p) => edit.updateCaption(p, id, (c) => retimeCaptionText(c, next)), { mergeKey: `${id}:text` });
            }}
          />
        </div>
        <Field label="Make a word stand out">
          <div className="flex flex-wrap gap-1">
            {caption.words.map((word, i) => <button key={i} type="button" aria-pressed={word.strong ?? false} onClick={() => editProject((p) => edit.toggleStrong(p, id, i))} className={cn("h-6 rounded-md px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", word.strong ? "bg-white font-semibold text-black" : "bg-white/8 hover:bg-white/14")}>{word.text}</button>)}
          </div>
        </Field>
        {speakers.length > 0 ? <SelectRow label="Speaker" value={caption.speaker ?? "none"} options={[{ value: "none", label: "Not set" }, ...speakers.map((s) => ({ value: s.id, label: s.name }))]} onChange={(speaker) => editProject((p) => edit.updateCaption(p, id, (c) => ({ ...c, speaker: speaker === "none" ? undefined : speaker })))} /> : null}
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => editProject((p) => edit.mergeCaption(p, id))}>Join with next</Button>
        </div>
      </Section>
      <Section title="Timing">
        <SecondsRow label="Starts at" frames={caption.startFrame} fps={fps} onChange={(frame) => editProject((p) => edit.moveCaption(p, id, frame), { mergeKey: `${id}:start` })} />
        <SecondsRow label="Lasts" frames={caption.durationInFrames} fps={fps} min={edit.MIN_BLOCK_FRAMES} onChange={(frames) => editProject((p) => edit.trimCaption(p, id, "end", caption.startFrame + frames), { mergeKey: `${id}:length` })} />
      </Section>
      <CaptionStyle title="Style of every caption" />
    </>
  );
}

function AudioProperties({ block, project }: { block: AudioBlock; project: TimelineProject }) {
  const { id } = block;
  const { fps } = project;
  const set = (patch: Parameters<typeof edit.updateAudio>[2], field: string) => editProject((p) => edit.updateAudio(p, id, patch), { mergeKey: `${id}:${field}` });
  return (
    <>
      <Heading icon={AudioLines} project={project} target={{ track: "audio", id }} kind="Sound" />
      <Section title="Level">
        <SliderRow label="Volume" value={block.volume} min={0} max={2} neutral={1} suffix="%" onChange={(volume) => set({ volume }, "volume")} />
        <SecondsRow label="Fade in" frames={block.fadeInFrames} fps={fps} onChange={(frames) => set({ fadeInFrames: clamp(frames, 0, block.durationInFrames) }, "fadeIn")} />
        <SecondsRow label="Fade out" frames={block.fadeOutFrames} fps={fps} onChange={(frames) => set({ fadeOutFrames: clamp(frames, 0, block.durationInFrames) }, "fadeOut")} />
        <Switch label="Lower under speech" hint="Dips while someone is talking and comes back in the gaps." checked={block.duck ?? false} onChange={(duck) => set({ duck }, "duck")} />
        <Switch label="Start over when it ends" hint="Repeats for as long as you make it." checked={block.repeat ?? false} onChange={(on) => editProject((p) => edit.setRepeat(p, id, on), { label: on ? "Let a sound repeat" : "Stopped a sound repeating" })} />
        {block.repeat ? <MusicTurns block={block} onChange={(turns) => set({ turns }, "turns")} /> : null}
      </Section>
      <Section title="Timing">
        <SecondsRow label="Starts at" frames={block.startFrame} fps={fps} onChange={(frame) => editProject((p) => edit.moveAudio(p, id, frame), { mergeKey: `${id}:start` })} />
        <SecondsRow label="Lasts" frames={block.durationInFrames} fps={fps} min={edit.MIN_BLOCK_FRAMES} onChange={(frames) => editProject((p) => edit.trimAudio(p, id, "end", block.startFrame + frames), { mergeKey: `${id}:length` })} />
        <LastsRow track="audio" id={id} value={block.lasts} />
        <SelectRow label="Layer" value={block.layer} options={layersOf(project, "sound").map((l) => ({ value: l.id, label: l.name }))} onChange={(layer) => editProject((p) => edit.moveAudio(p, id, block.startFrame, layer))} />
      </Section>
    </>
  );
}
