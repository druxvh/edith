"use client";

import { AudioLines, Captions, Film, FlipHorizontal2, Shuffle, Trash2, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ColorRow, NumberRow, Row, ScrubNumber, SecondsRow, Section, Segmented, SelectRow, SliderRow, Switch, TextField } from "@/components/bench/fields";
import { IconButton } from "@/components/bench/icon-button";
import { KeyframeRow, type KeyedProperty } from "@/components/bench/keyframe-row";
import { Panel, PanelTitle } from "@/components/bench/panel";
import { ContentForm } from "@/components/properties/content-form";
import { SequencePanel } from "@/components/properties/sequence-panel";
import { applyLoop, applyMotion, applyMove, deleteSelection, previewEdge } from "@/components/studio/actions";
import { OVERLAY_META, overlayLabel } from "@/components/studio/overlay-meta";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import * as edit from "@/lib/edl/edit";
import { retimeCaptionText } from "@/lib/edl/captions";
import { sourceEnd, speedOf } from "@/lib/edl/segments";
import { clamp, formatTimecode } from "@/lib/edl/time";
import { maxTransitionFrames, MIN_TRANSITION_FRAMES } from "@/lib/edl/transitions";
import { EASE_NAMES, LOOK_NAMES, LOOP_NAMES, MOTION_NAMES, MOVE_NAMES } from "@/lib/library/animations";
import { TRANSITION_NAMES } from "@/lib/library/transitions";
import { DEFAULT_INTENSITY, defaultColor, defaultDirection, TRANSITION_USES } from "@/remotion/fx/transitions";
import { getPreset } from "@/remotion/presets";
import { currentFrame } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { openLibrary, select, useUiStore } from "@/store/ui-store";
import { CAMERA_MOVES, EASES, LOOKS, LOOP_KINDS, MAX_SPEED, MAX_ZOOM, MIN_SPEED, MOTION_KINDS, OVERLAY_TRACKS, TRANSITION_KINDS, type ARollSegment, type AudioBlock, type CaptionBlock, type Ease, type FramingKey, type Grade, type OverlayBlock, type Placement, type TimelineProject, type TransformKey, type TransitionBlock } from "@/types/timeline";

const EASE_OPTIONS = EASES.map((value) => ({ value, label: EASE_NAMES[value] }));

/** Follows the selection, never the playhead: nothing here re-renders during playback. */
export function PropertiesPanel() {
  const selection = useUiStore((state) => state.selection);
  const project = useProjectStore((state) => state.project)!;
  const find = <T extends { id: string }>(blocks: T[] | undefined) => blocks?.find((block) => block.id === selection?.id);
  let body: ReactNode = null;
  switch (selection?.track) {
    case "overlay": {
      const overlay = find(project.overlays);
      if (overlay) body = <OverlayProperties key={overlay.id} overlay={overlay} project={project} />;
      break;
    }
    case "aroll": {
      const segment = find(project.aRollSegments);
      if (segment) body = <ClipProperties key={segment.id} segment={segment} project={project} />;
      break;
    }
    case "caption": {
      const caption = find(project.captions);
      if (caption) body = <CaptionProperties key={caption.id} caption={caption} fps={project.fps} />;
      break;
    }
    case "transition": {
      const transition = find(project.transitions);
      if (transition) body = <TransitionProperties key={transition.id} transition={transition} project={project} />;
      break;
    }
    case "audio": {
      const block = find(project.audio);
      if (block) body = <AudioProperties key={block.id} block={block} fps={project.fps} />;
    }
  }
  return (
    <Panel label="Properties">
      <PanelTitle>Properties</PanelTitle>
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">{body ?? <SequencePanel />}</div>
    </Panel>
  );
}

function Heading({ icon: Icon, title, kind }: { icon: LucideIcon; title: string; kind: string }) {
  return (
    <div className="flex h-10 items-center gap-2 border-b pr-2 pl-3">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate font-semibold" title={title}>{title}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{kind}</span>
      <IconButton label={`Delete ${kind.toLowerCase()}`} shortcut="⌫" onClick={deleteSelection}><Trash2 /></IconButton>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Graphics                                                            */
/* ------------------------------------------------------------------ */

function OverlayProperties({ overlay, project }: { overlay: OverlayBlock; project: TimelineProject }) {
  const { name, icon } = OVERLAY_META[overlay.type];
  const { fps } = project;
  const { palette } = getPreset(project.activePresetId);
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
  const style = (patch: NonNullable<OverlayBlock["style"]>) =>
    editProject((p) => edit.updateOverlay(p, id, (o) => {
      const next = Object.fromEntries(Object.entries({ ...o.style, ...patch }).filter(([, value]) => value));
      return { ...o, style: Object.keys(next).length > 0 ? next : undefined } as OverlayBlock;
    }), { mergeKey: `${id}:style` });

  return (
    <>
      <Heading icon={icon} title={overlayLabel(overlay)} kind={name} />
      <Section title="Content"><ContentForm overlay={overlay} /></Section>
      <Section title="Transform" onReset={overlay.transform || overlay.keyframes ? () => editProject((p) => edit.resetTransform(p, id)) : undefined}>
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
        <Row label="Side">
          <Segmented label="Side" className="flex-1" value={overlay.placement} onChange={(placement: Placement) => editProject((p) => edit.updateOverlay(p, id, (o) => ({ ...o, placement })))} options={[{ value: "left", label: "Left" }, { value: "center", label: "Centre" }, { value: "right", label: "Right" }]} />
        </Row>
      </Section>
      <MotionSection overlay={overlay} fps={fps} />
      <Section title="Colours" startFolded onReset={overlay.style ? () => editProject((p) => edit.updateOverlay(p, id, (o) => ({ ...o, style: undefined }))) : undefined}>
        <ColorRow label="Accent" value={overlay.style?.accent} inherited={palette.accent} onChange={(accent) => style({ accent })} />
        <ColorRow label="Background" value={overlay.style?.surface} inherited={palette.surface} onChange={(surface) => style({ surface })} />
        <ColorRow label="Text" value={overlay.style?.text} inherited={palette.text} onChange={(text) => style({ text })} />
      </Section>
      <Section title="Timing">
        <SecondsRow label="Starts at" frames={startFrame} fps={fps} onChange={(frame) => editProject((p) => edit.moveOverlay(p, id, frame), { mergeKey: `${id}:start` })} />
        <SecondsRow label="Lasts" frames={durationInFrames} fps={fps} min={edit.MIN_BLOCK_FRAMES} onChange={(frames) => editProject((p) => edit.trimOverlay(p, id, "end", startFrame + frames), { mergeKey: `${id}:length` })} />
        <Row label="Track">
          <Segmented label="Track" className="flex-1" value={String(edit.trackOf(overlay))} onChange={(track) => editProject((p) => edit.moveOverlay(p, id, startFrame, Number(track)))} options={Array.from({ length: OVERLAY_TRACKS }, (_, i) => ({ value: String(i), label: `V${i + 2}` }))} />
        </Row>
      </Section>
    </>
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
                <SelectRow label="Easing" value={current.ease} options={EASE_OPTIONS} onChange={(ease) => setEdge(edge, { ease })} />
              </>
            ) : null}
          </div>
        );
      })}
      <SelectRow label="Loop" value={motion?.loop?.kind ?? "none"} options={LOOP_KINDS.map((value) => ({ value, label: LOOP_NAMES[value] }))} onChange={(kind) => applyLoop(kind, id)} />
      {motion?.loop ? (
        <SliderRow label="Strength" value={motion.loop.amount} min={0} max={1} suffix="%" onChange={(amount) => editProject((p) => edit.updateOverlay(p, id, (o) => ({ ...o, motion: { ...o.motion, loop: { kind: o.motion!.loop!.kind, amount } } }) as OverlayBlock), { mergeKey: `${id}:loop` })} />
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

function ClipProperties({ segment, project }: { segment: ARollSegment; project: TimelineProject }) {
  const { fps, transitions, aRollSegments } = project;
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
  const transition = transitions.find((t) => t.toSegmentId === id);
  const reframed = segment.zoom !== 1 || segment.rotation || segment.mirrored || segment.keyframes;

  return (
    <>
      <Heading icon={Film} title={`Clip ${index + 1} of ${aRollSegments.length}`} kind="Clip" />
      <Section title="Transform" onReset={reframed ? () => editProject((p) => edit.updateSegment({ ...p, aRollSegments: p.aRollSegments.map((s) => (s.id === id ? { ...s, keyframes: undefined } : s)) }, id, { zoom: 1, focusX: 0.5, focusY: 0.4, rotation: undefined, mirrored: undefined })) : undefined}>
        <KeyframeRow label="Scale" start={startFrame} length={durationInFrames} properties={[keyed("zoom")]} onToggle={toggle("zoom")}>
          <ScrubNumber label="Scale" value={base.zoom * 100} read={read("zoom", 100)} min={100} max={MAX_ZOOM * 100} step={0.5} suffix=" %" onChange={(zoom) => set("zoom", zoom / 100)} />
        </KeyframeRow>
        <KeyframeRow label="Focus point" start={startFrame} length={durationInFrames} properties={[keyed("focusX"), keyed("focusY")]} onToggle={toggle("focusX", "focusY")}>
          <ScrubNumber label="Focus X" value={base.focusX * 100} read={read("focusX", 100)} min={0} max={100} step={0.5} onChange={(x) => set("focusX", x / 100)} /><span className="text-xs text-muted-foreground">X</span>
          <ScrubNumber label="Focus Y" value={base.focusY * 100} read={read("focusY", 100)} min={0} max={100} step={0.5} onChange={(y) => set("focusY", y / 100)} /><span className="text-xs text-muted-foreground">Y</span>
        </KeyframeRow>
        <KeyframeRow label="Rotation" start={startFrame} length={durationInFrames} properties={[keyed("rotation")]} onToggle={toggle("rotation")}>
          <ScrubNumber label="Rotation" value={base.rotation} read={read("rotation")} min={-180} max={180} precision={1} step={0.25} suffix="°" onChange={(rotation) => set("rotation", rotation)} />
        </KeyframeRow>
        {segment.keyframes ? <KeyframeEase block={segment} track="aroll" /> : null}
        <Button variant="secondary" size="sm" aria-pressed={segment.mirrored ?? false} onClick={() => editProject((p) => edit.updateSegment(p, id, { mirrored: segment.mirrored ? undefined : true }))}><FlipHorizontal2 aria-hidden="true" />{segment.mirrored ? "Unflip" : "Flip"}</Button>
      </Section>
      <Section title="Speed">
        <NumberRow label="Speed" value={speedOf(segment) * 100} min={MIN_SPEED * 100} max={MAX_SPEED * 100} step={0.5} suffix=" %" onChange={(speed) => editProject((p) => edit.setSpeed(p, id, Math.round(speed) / 100), { mergeKey: `${id}:speed` })} />
        <Segmented label="Speed presets" value={String(speedOf(segment))} onChange={(speed) => editProject((p) => edit.setSpeed(p, id, Number(speed)))} options={["0.5", "0.75", "1", "1.25", "1.5", "2"].map((value) => ({ value, label: `${Number(value) * 100}` , name: `${Number(value) * 100}%` }))} />
      </Section>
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
      <Section title="Camera" actions={<Button variant="ghost" size="xs" onClick={() => openLibrary("camera")}>Browse</Button>} onReset={segment.move ? () => editProject((p) => edit.updateSegment(p, id, { move: undefined })) : undefined}>
        <SelectRow label="Move" value={segment.move?.kind ?? "none"} options={CAMERA_MOVES.map((value) => ({ value, label: MOVE_NAMES[value] }))} onChange={(kind) => applyMove(kind, id)} />
        {segment.move ? <SliderRow label="Strength" value={segment.move.amount} min={0} max={1} suffix="%" onChange={(amount) => editProject((p) => edit.updateSegment(p, id, { move: { kind: segment.move!.kind, amount } }), { mergeKey: `${id}:move` })} /> : null}
      </Section>
      <Section title="Sound" actions={segment.volume !== undefined ? <Button variant="ghost" size="xs" onClick={() => editProject((p) => edit.applyToAllSegments(p, id, "volume"))}>Apply to all</Button> : undefined}>
        <SliderRow label="Volume" value={segment.volume ?? 1} min={0} max={2} neutral={1} suffix="%" onChange={(volume) => editProject((p) => edit.updateSegment(p, id, { volume }), { mergeKey: `${id}:volume` })} />
      </Section>
      <Section title="Source">
        <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5">
          <dt className="text-muted-foreground">On screen</dt><dd className="tabular">{(durationInFrames / fps).toFixed(2)} s</dd>
          <dt className="text-muted-foreground">In the original</dt><dd className="tabular">{formatTimecode(segment.sourceStartFrame, fps)} to {formatTimecode(sourceEnd(segment), fps)}</dd>
        </dl>
        {transition ? (
          <Button variant="secondary" size="sm" onClick={() => select({ track: "transition", id: transition.id })}><Shuffle aria-hidden="true" />Edit the transition into this clip</Button>
        ) : edit.canTransitionInto(project, id) ? (
          <Button variant="secondary" size="sm" onClick={() => openLibrary("transitions")}><Shuffle aria-hidden="true" />Add a transition into this clip</Button>
        ) : null}
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Transitions, captions and sound                                     */
/* ------------------------------------------------------------------ */

function TransitionProperties({ transition, project }: { transition: TransitionBlock; project: TimelineProject }) {
  const { aRollSegments, sourceDurationInFrames, fps } = project;
  const { id } = transition;
  const index = aRollSegments.findIndex((segment) => segment.id === transition.toSegmentId);
  const max = Math.floor(maxTransitionFrames(aRollSegments, index, sourceDurationInFrames) / 2) * 2;
  const preset = getPreset(project.activePresetId);
  const kind = transition.kind === "preset" ? preset.defaultTransition : transition.kind;
  const uses = TRANSITION_USES[kind];
  const set = (patch: Partial<Omit<TransitionBlock, "id">>, mergeKey?: string) => editProject((p) => edit.updateTransition(p, id, patch), { mergeKey });
  return (
    <>
      <Heading icon={Shuffle} title={TRANSITION_NAMES[kind]} kind="Transition" />
      <Section title="Effect" actions={<Button variant="ghost" size="xs" onClick={() => openLibrary("transitions")}>Browse</Button>}>
        <SelectRow
          label="Type"
          value={transition.kind}
          options={[{ value: "preset", label: `From the look (${TRANSITION_NAMES[preset.defaultTransition]})` }, ...TRANSITION_KINDS.map((value) => ({ value, label: TRANSITION_NAMES[value] }))]}
          onChange={(value) => set({ kind: value as TransitionBlock["kind"], direction: undefined, intensity: undefined, color: undefined })}
        />
        {uses.direction ? <Row label="Direction"><Segmented label="Direction" className="flex-1" value={transition.direction ?? defaultDirection(kind)} onChange={(direction) => set({ direction })} options={[{ value: "left", label: "←", name: "Left" }, { value: "right", label: "→", name: "Right" }, { value: "up", label: "↑", name: "Up" }, { value: "down", label: "↓", name: "Down" }]} /></Row> : null}
        {uses.intensity ? <SliderRow label="Intensity" value={transition.intensity ?? DEFAULT_INTENSITY} min={0} max={1} suffix="%" onChange={(intensity) => set({ intensity }, `${id}:intensity`)} /> : null}
        {uses.ease ? <SelectRow label="Easing" value={transition.ease ?? "smooth"} options={EASE_OPTIONS} onChange={(ease) => set({ ease })} /> : null}
        {uses.color ? <ColorRow label="Colour" value={transition.color} inherited={defaultColor(kind)} onChange={(color) => set({ color }, `${id}:color`)} /> : null}
      </Section>
      <Section title="Timing">
        <SecondsRow label="Lasts" frames={Math.min(transition.durationInFrames, max)} fps={fps} min={MIN_TRANSITION_FRAMES} onChange={(frames) => set({ durationInFrames: clamp(2 * Math.round(frames / 2), MIN_TRANSITION_FRAMES, max) }, `${id}:length`)} />
        <p className="text-xs text-pretty text-muted-foreground">Up to {(max / fps).toFixed(2)} s here. It needs spare footage on both sides of the cut at {formatTimecode(aRollSegments[index]?.startFrame ?? 0, fps)}.</p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            const { kind: k, direction, ease, intensity, color, durationInFrames } = transition;
            editProject((p) => edit.setAllTransitions(p, { kind: k, direction, ease, intensity, color, durationInFrames }));
          }}
        >
          Use on every transition
        </Button>
      </Section>
    </>
  );
}

function CaptionProperties({ caption, fps }: { caption: CaptionBlock; fps: number }) {
  const { id } = caption;
  // The draft keeps spaces and empty states while typing; the video only ever gets whole words.
  const [draft, setDraft] = useState<string | null>(null);
  const text = caption.words.map((word) => word.text).join(" ");
  return (
    <>
      <Heading icon={Captions} title={text} kind="Caption" />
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
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => editProject((p) => edit.mergeCaption(p, id))}>Join with next</Button>
          <Button variant="secondary" size="sm" onClick={() => select(null)}>Style all captions</Button>
        </div>
      </Section>
      <Section title="Timing">
        <SecondsRow label="Starts at" frames={caption.startFrame} fps={fps} onChange={(frame) => editProject((p) => edit.moveCaption(p, id, frame), { mergeKey: `${id}:start` })} />
        <SecondsRow label="Lasts" frames={caption.durationInFrames} fps={fps} min={edit.MIN_BLOCK_FRAMES} onChange={(frames) => editProject((p) => edit.trimCaption(p, id, "end", caption.startFrame + frames), { mergeKey: `${id}:length` })} />
      </Section>
    </>
  );
}

function AudioProperties({ block, fps }: { block: AudioBlock; fps: number }) {
  const { id } = block;
  const set = (patch: Parameters<typeof edit.updateAudio>[2], field: string) => editProject((p) => edit.updateAudio(p, id, patch), { mergeKey: `${id}:${field}` });
  return (
    <>
      <Heading icon={AudioLines} title={block.name} kind={block.track === 0 ? "Music" : "Sound"} />
      <Section title="Level">
        <SliderRow label="Volume" value={block.volume} min={0} max={2} neutral={1} suffix="%" onChange={(volume) => set({ volume }, "volume")} />
        <SecondsRow label="Fade in" frames={block.fadeInFrames} fps={fps} onChange={(frames) => set({ fadeInFrames: clamp(frames, 0, block.durationInFrames) }, "fadeIn")} />
        <SecondsRow label="Fade out" frames={block.fadeOutFrames} fps={fps} onChange={(frames) => set({ fadeOutFrames: clamp(frames, 0, block.durationInFrames) }, "fadeOut")} />
        <Switch label="Lower under speech" hint="Dips while someone is talking and comes back in the gaps." checked={block.duck ?? false} onChange={(duck) => set({ duck }, "duck")} />
      </Section>
      <Section title="Timing">
        <SecondsRow label="Starts at" frames={block.startFrame} fps={fps} onChange={(frame) => editProject((p) => edit.moveAudio(p, id, frame), { mergeKey: `${id}:start` })} />
        <SecondsRow label="Lasts" frames={block.durationInFrames} fps={fps} min={edit.MIN_BLOCK_FRAMES} onChange={(frames) => editProject((p) => edit.trimAudio(p, id, "end", block.startFrame + frames), { mergeKey: `${id}:length` })} />
      </Section>
    </>
  );
}
