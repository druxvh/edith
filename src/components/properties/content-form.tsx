"use client";

import { FileImage, Plus, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Field, NumberRow, Row, ScrubNumber, SecondsRow, Segmented, SelectRow, SliderRow, Switch, TextField } from "@/components/bench/fields";
import { IconButton } from "@/components/bench/icon-button";
import { MotionForm } from "@/components/properties/motion-form";
import { PICTURE_FILES } from "@/components/properties/picture-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { uploadFile } from "@/lib/client/api";
import { updateOverlay } from "@/lib/edl/edit";
import { cn } from "@/lib/utils";
import { editProject, useProjectStore } from "@/store/project-store";
import { MARK_NAMES } from "@/remotion/components/marks";
import { ANNOTATION_SHAPES, LOWER_THIRD_DESIGNS, TITLE_DESIGNS, type OverlayBlock, type OverlayOf, type OverlayProps, type OverlayType } from "@/types/timeline";

/** Which part of the picture a block of effects changes, and how it comes and goes. */
function AreaForm({ props, length, patch }: FormProps<"adjustment"> & { length: number }) {
  const fps = useProjectStore((state) => state.project!.fps);
  const { area, width, height, feather, inverted, fadeInFrames, fadeOutFrames } = props;
  return (
    <>
      <Row label="Works on">
        <Segmented label="Works on" className="flex-1" value={area} onChange={(next) => patch("area", { area: next })} options={[{ value: "frame", label: "All" }, { value: "box", label: "Box" }, { value: "ellipse", label: "Oval" }]} />
      </Row>
      {area === "frame" ? null : (
        <>
          <Row label="Size">
            <ScrubNumber label="Width" value={width} min={20} max={4000} onChange={(next) => patch("width", { width: Math.round(next) })} /><span className="text-xs text-muted-foreground">W</span>
            <ScrubNumber label="Height" value={height} min={20} max={4000} onChange={(next) => patch("height", { height: Math.round(next) })} /><span className="text-xs text-muted-foreground">H</span>
          </Row>
          <SliderRow label="Soft edge" value={feather} min={0} max={400} step={2} scale={1} onChange={(next) => patch("feather", { feather: next })} />
          <Switch label="Everywhere but here" hint="Leaves the shape alone and changes the rest" checked={inverted ?? false} onChange={(on) => patch("inverted", { inverted: on || undefined })} />
        </>
      )}
      <SecondsRow label="Fades in over" frames={fadeInFrames} fps={fps} min={0} onChange={(frames) => patch("fadeInFrames", { fadeInFrames: Math.min(Math.max(0, frames), length) })} />
      <SecondsRow label="Fades out over" frames={fadeOutFrames} fps={fps} min={0} onChange={(frames) => patch("fadeOutFrames", { fadeOutFrames: Math.min(Math.max(0, frames), length) })} />
    </>
  );
}

type Patch<T extends OverlayType> = (field: string, patch: Partial<OverlayProps<T>>) => void;
interface FormProps<T extends OverlayType> {
  props: OverlayProps<T>;
  patch: Patch<T>;
}
const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** One form per graphic. Every field writes typed JSON, never styling. */
export function ContentForm({ overlay }: { overlay: OverlayBlock }) {
  const patchFor =
    <T extends OverlayType>(target: OverlayOf<T>): Patch<T> =>
    (field, patch) =>
      editProject((project) => updateOverlay(project, target.id, (current) => ({ ...current, props: { ...current.props, ...patch } }) as OverlayBlock), { mergeKey: `${target.id}:${field}` });

  switch (overlay.type) {
    case "stat_counter":
      return <StatForm props={overlay.props} patch={patchFor<"stat_counter">(overlay)} />;
    case "bar_chart":
      return <BarForm props={overlay.props} patch={patchFor<"bar_chart">(overlay)} />;
    case "line_chart":
      return <LineForm props={overlay.props} patch={patchFor<"line_chart">(overlay)} />;
    case "comparison":
      return <ComparisonForm props={overlay.props} patch={patchFor<"comparison">(overlay)} />;
    case "donut_chart":
      return <DonutForm props={overlay.props} patch={patchFor<"donut_chart">(overlay)} />;
    case "lower_third":
      return <LowerThirdForm props={overlay.props} patch={patchFor<"lower_third">(overlay)} />;
    case "progress_steps":
      return <StepsForm props={overlay.props} patch={patchFor<"progress_steps">(overlay)} />;
    case "checklist":
      return <ChecklistForm props={overlay.props} patch={patchFor<"checklist">(overlay)} />;
    case "kinetic_quote":
      return <QuoteForm props={overlay.props} patch={patchFor<"kinetic_quote">(overlay)} />;
    case "broll_card":
      return <BrollForm props={overlay.props} patch={patchFor<"broll_card">(overlay)} />;
    case "title_card":
      return <TitleForm props={overlay.props} patch={patchFor<"title_card">(overlay)} />;
    case "text":
      return <TextForm props={overlay.props} patch={patchFor<"text">(overlay)} />;
    case "typewriter": {
      const patch = patchFor<"typewriter">(overlay);
      return <TextField label="Text" multiline maxLength={200} value={overlay.props.text} onChange={(text) => patch("text", { text })} hint="Longer lines type faster, so they always finish in time to be read." />;
    }
    case "adjustment":
      return <AreaForm props={overlay.props} length={overlay.durationInFrames} patch={patchFor<"adjustment">(overlay)} />;
    case "callout":
      return <CalloutForm props={overlay.props} patch={patchFor<"callout">(overlay)} />;
    case "social":
      return <SocialForm props={overlay.props} patch={patchFor<"social">(overlay)} />;
    case "message":
      return <MessageForm props={overlay.props} patch={patchFor<"message">(overlay)} />;
    case "countdown": {
      const patch = patchFor<"countdown">(overlay);
      return (
        <>
          <NumberRow label="Count from" value={overlay.props.from} min={1} max={60} step={0.1} onChange={(from) => patch("from", { from: Math.max(1, Math.round(from)) })} />
          <TextField label="Label" placeholder="Optional" value={overlay.props.label ?? ""} onChange={(label) => patch("label", { label: label || undefined })} />
        </>
      );
    }
    case "media":
      return <MediaForm props={overlay.props} patch={patchFor<"media">(overlay)} />;
    case "annotation":
      return <AnnotationForm props={overlay.props} patch={patchFor<"annotation">(overlay)} />;
    case "motion":
      return <MotionForm overlay={overlay} />;
  }
}

/* ------------------------------------------------------------------ */
/* Lists                                                               */
/* ------------------------------------------------------------------ */

const AddRow = ({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) => (
  <Button variant="ghost" size="xs" className="mt-1 -ml-1" disabled={disabled} onClick={onClick}><Plus aria-hidden="true" />{label}</Button>
);

export function ValueList({ legend, rows, max, min, onChange }: { legend: string; rows: { label: string; value: number }[]; max: number; min: number; onChange: (field: string, rows: { label: string; value: number }[]) => void }) {
  const set = (index: number, change: Partial<(typeof rows)[number]>, field: string) => onChange(`${index}.${field}`, rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  return (
    <fieldset>
      <legend className="mb-1 text-muted-foreground">{legend}</legend>
      <div className="space-y-1">
        {rows.map((row, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <Input aria-label={`${legend} ${i + 1} label`} value={row.label} maxLength={40} onChange={(event) => set(i, { label: event.target.value }, "label")} />
            <ScrubNumber label={`${legend} ${i + 1} value`} value={row.value} precision={Number.isInteger(row.value) ? 0 : 1} step={0.5} className="w-14 text-right" onChange={(value) => set(i, { value }, "value")} />
            <IconButton label={`Remove ${row.label || `row ${i + 1}`}`} size="icon-xs" disabled={rows.length <= min} onClick={() => onChange("remove", rows.filter((_, j) => j !== i))}><X /></IconButton>
          </div>
        ))}
      </div>
      <AddRow label="Add a value" disabled={rows.length >= max} onClick={() => onChange("add", [...rows, { label: "New", value: rows.at(-1)?.value ?? 50 }])} />
    </fieldset>
  );
}

export function TextList({ legend, rows, max, long, active, onActive, onChange }: { legend: string; rows: string[]; max: number; /** Letters one line may have. Past eighty it gets a box that wraps. */ long?: number; active?: number; onActive?: (index: number) => void; onChange: (field: string, rows: string[], removed?: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-muted-foreground">{legend}</legend>
      <div className="space-y-1">
        {rows.map((row, i) => (
          <div key={i} className="flex items-center gap-1.5">
            {onActive ? <input type="radio" name="active-step" checked={active === i} onChange={() => onActive(i)} aria-label={`Highlight up to step ${i + 1}`} className="size-3.5 shrink-0 accent-[var(--value)]" /> : null}
            {long && long > 80
              ? <Textarea aria-label={`${legend} ${i + 1}`} rows={2} value={row} maxLength={long} className="min-h-0 text-xs" onChange={(event) => onChange(String(i), rows.map((r, j) => (j === i ? event.target.value : r)))} />
              : <Input aria-label={`${legend} ${i + 1}`} value={row} maxLength={long ?? 60} onChange={(event) => onChange(String(i), rows.map((r, j) => (j === i ? event.target.value : r)))} />}
            <IconButton label={`Remove line ${i + 1}`} size="icon-xs" disabled={rows.length < 2} onClick={() => onChange("remove", rows.filter((_, j) => j !== i), i)}><X /></IconButton>
          </div>
        ))}
      </div>
      <AddRow label="Add a line" disabled={rows.length >= max} onClick={() => onChange("add", [...rows, "New line"])} />
    </fieldset>
  );
}

const Pair = ({ props, patch }: { props: { prefix?: string; suffix?: string }; patch: (field: string, value: { prefix?: string } | { suffix?: string }) => void }) => (
  <div className="grid grid-cols-2 gap-2">
    <TextField label="Before number" value={props.prefix ?? ""} placeholder="$" maxLength={4} onChange={(prefix) => patch("prefix", { prefix: prefix || undefined })} />
    <TextField label="After number" value={props.suffix ?? ""} placeholder="%" maxLength={8} onChange={(suffix) => patch("suffix", { suffix: suffix || undefined })} />
  </div>
);

/* ------------------------------------------------------------------ */
/* Forms                                                               */
/* ------------------------------------------------------------------ */

function StatForm({ props, patch }: FormProps<"stat_counter">) {
  return (
    <>
      <NumberRow label="Number" value={props.value} precision={Number.isInteger(props.value) ? 0 : 1} onChange={(value) => patch("value", { value })} />
      <Pair props={props} patch={patch} />
      <TextField label="Label" value={props.label} onChange={(label) => patch("label", { label })} />
      <TextField label="Note" placeholder="Optional" value={props.sublabel ?? ""} onChange={(sublabel) => patch("sublabel", { sublabel: sublabel || undefined })} />
    </>
  );
}

function BarForm({ props, patch }: FormProps<"bar_chart">) {
  return (
    <>
      <TextField label="Title" value={props.title} onChange={(value) => patch("title", { title: value })} />
      <Segmented label="Direction" value={props.layout ?? "columns"} onChange={(layout) => patch("layout", { layout })} options={[{ value: "columns", label: "Columns" }, { value: "rows", label: "Rows" }]} />
      <TextField label="Unit" value={props.suffix ?? ""} placeholder="%" maxLength={6} onChange={(suffix) => patch("suffix", { suffix: suffix || undefined })} />
      <ValueList legend="Bars" rows={props.items} min={1} max={6} onChange={(field, items) => patch(`items.${field}`, { items })} />
    </>
  );
}

function LineForm({ props, patch }: FormProps<"line_chart">) {
  return (
    <>
      <TextField label="Title" value={props.title} onChange={(value) => patch("title", { title: value })} />
      <TextField label="Unit" value={props.suffix ?? ""} placeholder="K" maxLength={6} onChange={(suffix) => patch("suffix", { suffix: suffix || undefined })} />
      <ValueList legend="Points" rows={props.points} min={2} max={8} onChange={(field, points) => patch(`points.${field}`, { points })} />
    </>
  );
}

function ComparisonForm({ props, patch }: FormProps<"comparison">) {
  return (
    <>
      <TextField label="Title" value={props.title} onChange={(value) => patch("title", { title: value })} />
      {(["before", "after"] as const).map((side) => (
        <Field key={side} label={title(side)}>
          <div className="flex items-center gap-1.5">
            <Input aria-label={`${title(side)} label`} value={props[side].label} maxLength={30} onChange={(event) => patch(`${side}.label`, { [side]: { ...props[side], label: event.target.value } })} />
            <ScrubNumber label={`${title(side)} value`} value={props[side].value} precision={Number.isInteger(props[side].value) ? 0 : 1} className="w-14 text-right" onChange={(value) => patch(`${side}.value`, { [side]: { ...props[side], value } })} />
          </div>
        </Field>
      ))}
      <Pair props={props} patch={patch} />
    </>
  );
}

function DonutForm({ props, patch }: FormProps<"donut_chart">) {
  return (
    <>
      <SliderRow label="Percentage" value={props.percentage} min={0} max={100} step={1} scale={1} suffix="%" onChange={(percentage) => patch("percentage", { percentage })} />
      <TextField label="Title" value={props.title} onChange={(value) => patch("title", { title: value })} />
      <TextField label="Label" value={props.label} onChange={(label) => patch("label", { label })} />
    </>
  );
}

function LowerThirdForm({ props, patch }: FormProps<"lower_third">) {
  const names: Record<(typeof LOWER_THIRD_DESIGNS)[number], string> = { bar: "Accent bar", boxed: "Two boxes", line: "Underline", tag: "Name tag", split: "Split", glass: "Glass", slanted: "Slanted", drawn: "Drawn outline", corners: "Corners", chip: "Role on top", marker: "Marker pen", offset: "Hard shadow", dot: "One line", grand: "Large name" };
  return (
    <>
      <SelectRow label="Design" value={props.design ?? "bar"} options={LOWER_THIRD_DESIGNS.map((value) => ({ value, label: names[value] }))} onChange={(design) => patch("design", { design })} />
      <TextField label="Name" value={props.heading} maxLength={48} onChange={(heading) => patch("heading", { heading })} />
      <TextField label="Role" value={props.subheading} maxLength={72} onChange={(subheading) => patch("subheading", { subheading })} />
    </>
  );
}

function StepsForm({ props, patch }: FormProps<"progress_steps">) {
  const { steps, activeIndex } = props;
  return (
    <>
      <TextField label="Title" value={props.title} onChange={(value) => patch("title", { title: value })} />
      <TextList
        legend="Steps"
        rows={steps}
        max={6}
        active={activeIndex}
        onActive={(index) => patch("activeIndex", { activeIndex: index })}
        onChange={(field, next, removed) =>
          patch(`steps.${field}`, { steps: next, activeIndex: Math.max(0, Math.min(removed !== undefined && activeIndex > removed ? activeIndex - 1 : activeIndex, next.length - 1)) })
        }
      />
    </>
  );
}

function ChecklistForm({ props, patch }: FormProps<"checklist">) {
  return (
    <>
      <TextField label="Title" value={props.title} onChange={(value) => patch("title", { title: value })} />
      <Segmented label="Mark" value={props.mark ?? "check"} onChange={(mark) => patch("mark", { mark })} options={[{ value: "check", label: "Ticks" }, { value: "cross", label: "Crosses" }, { value: "dot", label: "Dots" }]} />
      <TextList legend="Lines" rows={props.items} max={6} onChange={(field, items) => patch(`items.${field}`, { items })} />
    </>
  );
}

const bare = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}'’]/gu, "");

function QuoteForm({ props, patch }: FormProps<"kinetic_quote">) {
  const words = [...new Set(props.quote.split(/\s+/).map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean))];
  const accents = new Set((props.accentWord ?? "").split(/\s+/).map(bare).filter(Boolean));
  const toggle = (word: string) => {
    const next = words.filter((w) => (bare(w) === bare(word) ? !accents.has(bare(w)) : accents.has(bare(w))));
    patch("accentWord", { accentWord: next.join(" ") || undefined });
  };
  return (
    <>
      <TextField label="Title" multiline maxLength={140} value={props.quote} onChange={(quote) => patch("quote", { quote })} />
      <Field label="Accent words">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Accent words">
          {words.map((word) => {
            const on = accents.has(bare(word));
            return (
              <button key={word} type="button" aria-pressed={on} onClick={() => toggle(word)} className={cn("h-6 rounded-sm px-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-value text-black" : "bg-white/8 hover:bg-white/14")}>
                {word}
              </button>
            );
          })}
        </div>
      </Field>
    </>
  );
}

function TitleForm({ props, patch }: FormProps<"title_card">) {
  const names: Record<(typeof TITLE_DESIGNS)[number], string> = { center: "Centred", block: "Colour block", outline: "Outline", stack: "Stacked", minimal: "Corner", half: "Half and half", framed: "Framed", cinema: "Cinema", poster: "Poster", echo: "Echo", band: "Band", rules: "Between lines" };
  return (
    <>
      <SelectRow label="Design" value={props.design ?? "center"} options={TITLE_DESIGNS.map((value) => ({ value, label: names[value] }))} onChange={(design) => patch("design", { design })} />
      <TextField label="Line above" placeholder="Optional" value={props.eyebrow ?? ""} onChange={(eyebrow) => patch("eyebrow", { eyebrow: eyebrow || undefined })} />
      <TextField label="Title" multiline maxLength={90} value={props.title} onChange={(value) => patch("title", { title: value })} />
      <TextField label="Line below" placeholder="Optional" value={props.subtitle ?? ""} onChange={(subtitle) => patch("subtitle", { subtitle: subtitle || undefined })} />
    </>
  );
}

function TextForm({ props, patch }: FormProps<"text">) {
  return (
    <>
      <TextField label="Text" multiline maxLength={240} value={props.text} onChange={(text) => patch("text", { text })} />
      <NumberRow label="Size" value={props.size} min={12} max={400} suffix=" px" onChange={(size) => patch("size", { size })} />
      <SelectRow label="Font" value={props.font} options={[{ value: "heading", label: "Heading" }, { value: "body", label: "Body" }, { value: "numeric", label: "Numbers" }]} onChange={(font) => patch("font", { font })} />
      <Segmented label="Alignment" value={props.align} onChange={(align) => patch("align", { align })} options={[{ value: "left", label: "Left" }, { value: "center", label: "Centre" }, { value: "right", label: "Right" }]} />
      <SelectRow label="Background" value={props.background} options={[{ value: "none", label: "None" }, { value: "solid", label: "Solid" }, { value: "blur", label: "Frosted" }]} onChange={(background) => patch("background", { background })} />
      <Switch label="Shadow" checked={props.shadow} onChange={(shadow) => patch("shadow", { shadow })} />
    </>
  );
}

function CalloutForm({ props, patch }: FormProps<"callout">) {
  return (
    <>
      <TextField label="Text" value={props.text} maxLength={60} onChange={(text) => patch("text", { text })} />
      <TextField label="Note" placeholder="Optional" value={props.detail ?? ""} onChange={(detail) => patch("detail", { detail: detail || undefined })} />
      <SelectRow label="Arrow" value={props.arrow ?? "down"} options={(["none", "up", "down", "left", "right"] as const).map((value) => ({ value, label: title(value) }))} onChange={(arrow) => patch("arrow", { arrow })} />
    </>
  );
}

function SocialForm({ props, patch }: FormProps<"social">) {
  return (
    <>
      <TextField label="Platform" value={props.platform} maxLength={24} onChange={(platform) => patch("platform", { platform })} />
      <TextField label="Name or handle" value={props.handle} maxLength={40} onChange={(handle) => patch("handle", { handle })} />
      <TextField label="Button" value={props.action} maxLength={16} onChange={(action) => patch("action", { action })} />
    </>
  );
}

function MessageForm({ props, patch }: FormProps<"message">) {
  return (
    <>
      <TextField label="Name" value={props.name} maxLength={40} onChange={(name) => patch("name", { name })} />
      <TextField label="Message" multiline maxLength={160} value={props.text} onChange={(text) => patch("text", { text })} />
      <Segmented label="Side" value={props.side ?? "left"} onChange={(side) => patch("side", { side })} options={[{ value: "left", label: "Received" }, { value: "right", label: "Sent" }]} />
    </>
  );
}

function AnnotationForm({ props, patch }: FormProps<"annotation">) {
  return (
    <>
      <SelectRow label="Shape" value={props.shape} options={ANNOTATION_SHAPES.map((value) => ({ value, label: MARK_NAMES[value] }))} onChange={(shape) => patch("shape", { shape })} />
      <NumberRow label="Width" value={props.width} min={20} max={1800} suffix=" px" onChange={(width) => patch("width", { width })} />
      <NumberRow label="Height" value={props.height} min={10} max={1200} suffix=" px" onChange={(height) => patch("height", { height })} />
      {props.shape === "highlight" ? null : <NumberRow label="Thickness" value={props.thickness} min={2} max={40} step={0.2} suffix=" px" onChange={(thickness) => patch("thickness", { thickness })} />}
    </>
  );
}

export function FilePicker({ accept, label, hasFile, onPicked, onRemove }: { accept: string; label: string; hasFile: boolean; onPicked: (src: string, file: File) => void; onRemove: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const upload = async (file: File) => {
    setProgress(0);
    try {
      onPicked(await uploadFile(file, { onProgress: setProgress }), file);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The file could not be uploaded.");
    } finally {
      setProgress(null);
    }
  };
  return (
    <div className="flex gap-1.5">
      <input ref={input} type="file" accept={accept} className="sr-only" tabIndex={-1} aria-label={`Choose ${label}`} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(file); }} />
      <Button variant="secondary" size="sm" disabled={progress !== null} onClick={() => input.current?.click()}>
        {hasFile ? <FileImage aria-hidden="true" /> : <Upload aria-hidden="true" />}
        {progress !== null ? `Uploading ${Math.round(progress * 100)}%` : hasFile ? `Replace ${label}` : `Choose ${label}`}
      </Button>
      {hasFile ? <Button variant="ghost" size="sm" onClick={onRemove}>Remove</Button> : null}
    </div>
  );
}

const IMAGES = PICTURE_FILES;

function BrollForm({ props, patch }: FormProps<"broll_card">) {
  return (
    <>
      <FilePicker accept={IMAGES} label="picture" hasFile={Boolean(props.imageSrc)} onPicked={(imageSrc) => patch("imageSrc", { imageSrc })} onRemove={() => patch("imageSrc", { imageSrc: undefined })} />
      <TextField label="Title" value={props.title} onChange={(value) => patch("title", { title: value })} />
      <TextField label="Caption" placeholder="Optional" value={props.caption ?? ""} onChange={(caption) => patch("caption", { caption: caption || undefined })} />
    </>
  );
}

function MediaForm({ props, patch }: FormProps<"media">) {
  const video = props.kind === "video";
  return (
    <>
      <FilePicker accept={`${IMAGES},video/mp4,video/quicktime,video/webm`} label="file" hasFile={Boolean(props.src)} onPicked={(src, file) => patch("src", { src, kind: file.type.startsWith("video/") ? "video" : "image" })} onRemove={() => patch("src", { src: undefined })} />
      <Segmented label="Fit" value={props.fit} onChange={(fit) => patch("fit", { fit })} options={[{ value: "full", label: "Full frame" }, { value: "card", label: "Card" }, { value: "free", label: "Free" }]} />
      {props.fit === "full" ? null : <SliderRow label="Width" value={props.width} min={0.05} max={1} neutral={0.05} suffix="%" onChange={(width) => patch("width", { width })} />}
      {props.fit === "free" ? <SliderRow label="Roundness" value={props.round ?? 0} min={0} max={1} suffix="%" onChange={(round) => patch("round", { round })} /> : null}
      {video ? <SliderRow label="Sound" value={props.volume ?? 0} min={0} max={1} suffix="%" onChange={(volume) => patch("volume", { volume })} /> : null}
    </>
  );
}
