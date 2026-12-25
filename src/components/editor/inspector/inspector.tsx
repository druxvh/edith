"use client";

import { AlignCenterVertical, AlignEndVertical, AlignStartVertical, Captions, Film, Scissors, Shuffle, Trash2, X, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { addTransitionInto, deleteSelection, splitAtPlayhead } from "@/components/editor/actions";
import { IconButton } from "@/components/editor/icon-button";
import { Field, SecondsField, Section, SliderField, TextField } from "@/components/editor/inspector/fields";
import { OverlayForm } from "@/components/editor/inspector/overlay-form";
import { ProjectPanel } from "@/components/editor/inspector/project-panel";
import { OVERLAY_META } from "@/components/editor/overlay-meta";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { retimeCaptionText } from "@/lib/edl/captions";
import {
  aspectOf,
  canTransitionInto,
  MIN_BLOCK_FRAMES,
  moveCaption,
  moveOverlay,
  trimCaption,
  trimOverlay,
  updateCaption,
  updateOverlay,
  updateSegment,
  updateTransition,
} from "@/lib/edl/edit";
import { formatTimecode } from "@/lib/edl/time";
import { maxTransitionFrames, MIN_TRANSITION_FRAMES } from "@/lib/edl/transitions";
import { getPreset } from "@/remotion/presets";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, useUiStore } from "@/store/ui-store";
import {
  MAX_ZOOM,
  MIN_ZOOM,
  type ARollSegment,
  type CaptionBlock,
  type OverlayBlock,
  type Placement,
  type TimelineProject,
  type TransitionBlock,
  type TransitionKind,
} from "@/types/timeline";

/** Follows the selection, never the playhead: nothing here re-renders during playback. */
export function Inspector() {
  const selection = useUiStore((state) => state.selection);
  const project = useProjectStore((state) => state.project)!;
  return (
    <aside aria-label="Inspector" className="flex w-80 shrink-0 flex-col overflow-y-auto border-l bg-panel max-md:w-full max-md:overflow-visible max-md:border-t max-md:border-l-0">
      {panelFor(project, selection) ?? <ProjectPanel />}
    </aside>
  );
}

function panelFor(project: TimelineProject, selection: ReturnType<typeof useUiStore.getState>["selection"]): ReactNode {
  if (!selection) return null;
  const byId = (block: { id: string }) => block.id === selection.id;
  switch (selection.track) {
    case "overlay": {
      const overlay = project.overlays.find(byId);
      return overlay ? <OverlayPanel key={overlay.id} overlay={overlay} fps={project.fps} portrait={aspectOf(project) === "9:16"} /> : null;
    }
    case "aroll": {
      const index = project.aRollSegments.findIndex(byId);
      return index >= 0 ? <SegmentPanel key={selection.id} segment={project.aRollSegments[index]} index={index} project={project} /> : null;
    }
    case "caption": {
      const caption = project.captions.find(byId);
      return caption ? <CaptionPanel key={caption.id} caption={caption} fps={project.fps} /> : null;
    }
    case "transition": {
      const transition = project.transitions.find(byId);
      return transition ? <TransitionPanel key={transition.id} transition={transition} project={project} /> : null;
    }
  }
}

function PanelHeader({ icon: Icon, title, deleteLabel }: { icon: LucideIcon; title: string; deleteLabel: string }) {
  return (
    <div className="sticky top-0 z-10 flex h-11 shrink-0 items-center gap-2 border-b bg-panel pr-2 pl-4">
      <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
      <h2 className="flex-1 truncate text-sm font-medium">{title}</h2>
      <IconButton label={deleteLabel} shortcut="⌫" onClick={deleteSelection}><Trash2 /></IconButton>
      <IconButton label="Close" shortcut="Esc" onClick={() => select(null)}><X /></IconButton>
    </div>
  );
}

function OverlayPanel({ overlay, fps, portrait }: { overlay: OverlayBlock; fps: number; portrait: boolean }) {
  const { name, icon } = OVERLAY_META[overlay.type];
  // In 9:16 cards fill the space below the speaker, so only lower thirds can move sideways.
  const canPlace = overlay.type !== "kinetic_quote" && (!portrait || overlay.type === "lower_third");
  return (
    <>
      <PanelHeader icon={icon} title={name} deleteLabel={`Delete ${name.toLowerCase()}`} />
      <OverlayForm overlay={overlay} />
      {canPlace ? (
        <Section title="Position">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            className="w-full"
            value={overlay.placement}
            aria-label="Position"
            onValueChange={(value) =>
              value && editProject((project) => updateOverlay(project, overlay.id, (o) => ({ ...o, placement: value as Placement })))
            }
          >
            <ToggleGroupItem value="left" className="flex-1"><AlignStartVertical aria-hidden="true" />Left</ToggleGroupItem>
            <ToggleGroupItem value="center" className="flex-1"><AlignCenterVertical aria-hidden="true" />Center</ToggleGroupItem>
            <ToggleGroupItem value="right" className="flex-1"><AlignEndVertical aria-hidden="true" />Right</ToggleGroupItem>
          </ToggleGroup>
        </Section>
      ) : null}
      <Timing block={overlay} fps={fps} move={moveOverlay} trim={trimOverlay} />
    </>
  );
}

function Timing({
  block,
  fps,
  move,
  trim,
}: {
  block: { id: string; startFrame: number; durationInFrames: number };
  fps: number;
  move: typeof moveOverlay;
  trim: typeof trimOverlay;
}) {
  return (
    <Section title="Timing">
      <div className="grid grid-cols-2 gap-2">
        <SecondsField
          label="Starts at (seconds)"
          frames={block.startFrame}
          fps={fps}
          onChange={(frame) => editProject((project) => move(project, block.id, frame), { mergeKey: `${block.id}:start` })}
        />
        <SecondsField
          label="Lasts (seconds)"
          frames={block.durationInFrames}
          fps={fps}
          min={MIN_BLOCK_FRAMES}
          onChange={(frames) =>
            editProject((project) => trim(project, block.id, "end", block.startFrame + frames), { mergeKey: `${block.id}:duration` })
          }
        />
      </div>
    </Section>
  );
}

function CaptionPanel({ caption, fps }: { caption: CaptionBlock; fps: number }) {
  // The draft keeps spaces and empty states while typing; the video only ever gets whole words.
  const [draft, setDraft] = useState<string | null>(null);
  const text = caption.words.map((word) => word.text).join(" ");
  return (
    <>
      <PanelHeader icon={Captions} title="Caption" deleteLabel="Delete caption" />
      <Section title="Content">
        <div onBlur={() => setDraft(null)}>
          <TextField
            label="Text"
            multiline
            value={draft ?? text}
            hint="Fixing a word keeps its timing. Adding or removing words spreads them evenly."
            onChange={(next) => {
              setDraft(next);
              if (next.trim()) {
                editProject((project) => updateCaption(project, caption.id, (c) => retimeCaptionText(c, next)), { mergeKey: `${caption.id}:text` });
              }
            }}
          />
        </div>
      </Section>
      <Timing block={caption} fps={fps} move={moveCaption} trim={trimCaption} />
    </>
  );
}

const KIND_NAMES: Record<TransitionKind, string> = { fade: "Fade", slide: "Slide", wipe: "Wipe", push_cut: "Push cut" };

function TransitionPanel({ transition, project }: { transition: TransitionBlock; project: TimelineProject }) {
  const { aRollSegments, sourceDurationInFrames, fps } = project;
  const index = aRollSegments.findIndex((segment) => segment.id === transition.toSegmentId);
  const max = Math.floor(maxTransitionFrames(aRollSegments, index, sourceDurationInFrames) / 2) * 2;
  const preset = getPreset(project.activePresetId);
  return (
    <>
      <PanelHeader icon={Shuffle} title="Transition" deleteLabel="Delete transition" />
      <Section title="Content">
        <Field label="Style">
          <Select
            value={transition.kind}
            onValueChange={(kind) => editProject((p) => updateTransition(p, transition.id, { kind: kind as TransitionBlock["kind"] }))}
          >
            <SelectTrigger className="w-full" aria-label="Transition style"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="preset">Match the look ({KIND_NAMES[preset.defaultTransition]})</SelectItem>
              {(Object.keys(KIND_NAMES) as TransitionKind[]).map((kind) => (
                <SelectItem key={kind} value={kind}>{KIND_NAMES[kind]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {max > MIN_TRANSITION_FRAMES ? (
          <SliderField
            label="Length"
            value={Math.min(transition.durationInFrames, max)}
            min={MIN_TRANSITION_FRAMES}
            max={max}
            step={2}
            format={(frames) => `${(frames / fps).toFixed(2)} s`}
            onChange={(durationInFrames) =>
              editProject((p) => updateTransition(p, transition.id, { durationInFrames }), { mergeKey: `${transition.id}:duration` })
            }
          />
        ) : null}
        <p className="text-xs text-pretty text-muted-foreground">
          On the cut at {formatTimecode(aRollSegments[index]?.startFrame ?? 0, fps)}. The longest it can be depends on the clips beside it.
        </p>
      </Section>
    </>
  );
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

function SegmentPanel({ segment, index, project }: { segment: ARollSegment; index: number; project: TimelineProject }) {
  const { fps, transitions, aRollSegments } = project;
  const transition = transitions.find((t) => t.toSegmentId === segment.id);
  const set = (field: "zoom" | "focusX" | "focusY", value: number) =>
    editProject((p) => updateSegment(p, segment.id, { [field]: value }), { mergeKey: `${segment.id}:${field}` });
  const sourceEnd = segment.sourceStartFrame + segment.durationInFrames;
  const reframes = segment.zoom > 1 || aspectOf(project) === "9:16";
  return (
    <>
      <PanelHeader icon={Film} title={`Clip ${index + 1} of ${aRollSegments.length}`} deleteLabel="Delete clip" />
      <Section title="Framing">
        <SliderField label="Zoom" value={segment.zoom} min={MIN_ZOOM} max={MAX_ZOOM} step={0.01} format={(value) => `${value.toFixed(2)}×`} onChange={(value) => set("zoom", value)} />
        {reframes ? (
          <>
            <SliderField label="Focus, left to right" value={segment.focusX} min={0} max={1} step={0.01} format={percent} onChange={(value) => set("focusX", value)} />
            <SliderField label="Focus, top to bottom" value={segment.focusY} min={0} max={1} step={0.01} format={percent} onChange={(value) => set("focusY", value)} />
          </>
        ) : null}
      </Section>
      <Section title="Clip">
        <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
          <dt className="text-muted-foreground">Length</dt>
          <dd className="text-right tabular">{(segment.durationInFrames / fps).toFixed(2)} s</dd>
          <dt className="text-muted-foreground">From the original</dt>
          <dd className="text-right tabular">{formatTimecode(segment.sourceStartFrame, fps)} to {formatTimecode(sourceEnd, fps)}</dd>
        </dl>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" onClick={splitAtPlayhead}><Scissors aria-hidden="true" />Split at playhead</Button>
          {transition ? (
            <Button variant="outline" size="sm" onClick={() => select({ track: "transition", id: transition.id })}><Shuffle aria-hidden="true" />Edit transition</Button>
          ) : canTransitionInto(project, segment.id) ? (
            <Button variant="outline" size="sm" onClick={() => addTransitionInto(segment.id)}><Shuffle aria-hidden="true" />Add transition</Button>
          ) : null}
        </div>
        <p className="text-xs text-pretty text-muted-foreground">
          Drag either end of the clip on the timeline to bring back footage that was cut.
        </p>
      </Section>
    </>
  );
}
