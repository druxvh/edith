"use client";

import { ImageUp, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/editor/icon-button";
import { Field, NumberField, NumberInput, Section, TextField } from "@/components/editor/inspector/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { uploadFile } from "@/lib/client/api";
import { updateOverlay } from "@/lib/edl/edit";
import { cn } from "@/lib/utils";
import { editProject } from "@/store/project-store";
import type { OverlayBlock, OverlayOf, OverlayProps, OverlayType } from "@/types/timeline";

type Patch<T extends OverlayType> = (field: string, patch: Partial<OverlayProps<T>>) => void;
interface FormProps<T extends OverlayType> {
  props: OverlayProps<T>;
  patch: Patch<T>;
}

/** One form per graphic. Every field writes typed JSON, never styling. */
export function OverlayForm({ overlay }: { overlay: OverlayBlock }) {
  const patchFor =
    <T extends OverlayType>(target: OverlayOf<T>): Patch<T> =>
    (field, patch) =>
      editProject(
        (project) =>
          updateOverlay(project, target.id, (current) => ({ ...current, props: { ...current.props, ...patch } }) as OverlayBlock),
        { mergeKey: `${target.id}:${field}` },
      );

  switch (overlay.type) {
    case "stat_counter":
      return <StatForm props={overlay.props} patch={patchFor<"stat_counter">(overlay)} />;
    case "bar_chart":
      return <BarChartForm props={overlay.props} patch={patchFor<"bar_chart">(overlay)} />;
    case "donut_chart":
      return <DonutForm props={overlay.props} patch={patchFor<"donut_chart">(overlay)} />;
    case "lower_third":
      return <LowerThirdForm props={overlay.props} patch={patchFor<"lower_third">(overlay)} />;
    case "progress_steps":
      return <StepsForm props={overlay.props} patch={patchFor<"progress_steps">(overlay)} />;
    case "kinetic_quote":
      return <QuoteForm props={overlay.props} patch={patchFor<"kinetic_quote">(overlay)} />;
    case "broll_card":
      return <BrollForm props={overlay.props} patch={patchFor<"broll_card">(overlay)} />;
  }
}

function StatForm({ props, patch }: FormProps<"stat_counter">) {
  return (
    <Section title="Content">
      <div className="grid grid-cols-[1fr_4rem_4rem] gap-2">
        <NumberField label="Number" value={props.value} onChange={(value) => patch("value", { value })} />
        <TextField label="Before" value={props.prefix ?? ""} placeholder="$" maxLength={4} onChange={(prefix) => patch("prefix", { prefix })} />
        <TextField label="After" value={props.suffix ?? ""} placeholder="%" maxLength={6} onChange={(suffix) => patch("suffix", { suffix })} />
      </div>
      <TextField label="Label" value={props.label} onChange={(label) => patch("label", { label })} />
      <TextField label="Note" value={props.sublabel ?? ""} placeholder="Optional" onChange={(sublabel) => patch("sublabel", { sublabel: sublabel || undefined })} />
    </Section>
  );
}

function BarChartForm({ props, patch }: FormProps<"bar_chart">) {
  const { items } = props;
  const setItem = (index: number, change: Partial<(typeof items)[number]>, field: string) =>
    patch(`items.${index}.${field}`, { items: items.map((item, i) => (i === index ? { ...item, ...change } : item)) });
  return (
    <Section title="Content">
      <div className="grid grid-cols-[1fr_4rem] gap-2">
        <TextField label="Title" value={props.title} onChange={(title) => patch("title", { title })} />
        <TextField label="Unit" value={props.suffix ?? ""} placeholder="%" maxLength={6} onChange={(suffix) => patch("suffix", { suffix })} />
      </div>
      <fieldset>
        <legend className="mb-1.5 text-xs text-foreground/85">Bars</legend>
        <div className="space-y-1.5">
          {items.map((item, i) => (
            <div key={i} className="grid grid-cols-[1fr_4.5rem_1.75rem] items-center gap-1.5">
              <Input aria-label={`Bar ${i + 1} label`} value={item.label} maxLength={40} onChange={(event) => setItem(i, { label: event.target.value }, "label")} />
              <NumberInput ariaLabel={`Bar ${i + 1} value`} value={item.value} onChange={(value) => setItem(i, { value }, "value")} />
              <IconButton
                label={`Remove ${item.label || `bar ${i + 1}`}`}
                disabled={items.length < 2}
                onClick={() => patch("items.remove", { items: items.filter((_, j) => j !== i) })}
              >
                <X />
              </IconButton>
            </div>
          ))}
        </div>
        <AddRow label="Add bar" disabled={items.length >= 6} onClick={() => patch("items.add", { items: [...items, { label: "New bar", value: items.at(-1)?.value ?? 50 }] })} />
      </fieldset>
    </Section>
  );
}

function DonutForm({ props, patch }: FormProps<"donut_chart">) {
  return (
    <Section title="Content">
      <TextField label="Title" value={props.title} onChange={(title) => patch("title", { title })} />
      <NumberField label="Percentage" value={props.percentage} min={0} max={100} onChange={(percentage) => patch("percentage", { percentage })} />
      <TextField label="Label" value={props.label} onChange={(label) => patch("label", { label })} />
    </Section>
  );
}

function LowerThirdForm({ props, patch }: FormProps<"lower_third">) {
  return (
    <Section title="Content">
      <TextField label="Name" value={props.heading} maxLength={48} onChange={(heading) => patch("heading", { heading })} />
      <TextField label="Role" value={props.subheading} maxLength={72} onChange={(subheading) => patch("subheading", { subheading })} />
    </Section>
  );
}

function StepsForm({ props, patch }: FormProps<"progress_steps">) {
  const { steps, activeIndex } = props;
  return (
    <Section title="Content">
      <TextField label="Title" value={props.title} onChange={(title) => patch("title", { title })} />
      <fieldset>
        <legend className="mb-1.5 text-xs text-foreground/85">Steps, with the highlighted one marked</legend>
        <div className="space-y-1.5">
          {steps.map((step, i) => (
            <div key={i} className="grid grid-cols-[1.75rem_1fr_1.75rem] items-center gap-1.5">
              <label className="flex size-7 cursor-pointer items-center justify-center">
                <input
                  type="radio"
                  name="active-step"
                  checked={activeIndex === i}
                  onChange={() => patch("activeIndex", { activeIndex: i })}
                  className="size-3.5 accent-foreground"
                  aria-label={`Highlight step ${i + 1}`}
                />
              </label>
              <Input aria-label={`Step ${i + 1}`} value={step} maxLength={48} onChange={(event) => patch(`steps.${i}`, { steps: steps.map((s, j) => (j === i ? event.target.value : s)) })} />
              <IconButton
                label={`Remove step ${i + 1}`}
                disabled={steps.length < 2}
                onClick={() =>
                  patch("steps.remove", {
                    steps: steps.filter((_, j) => j !== i),
                    activeIndex: Math.max(0, Math.min(activeIndex > i ? activeIndex - 1 : activeIndex, steps.length - 2)),
                  })
                }
              >
                <X />
              </IconButton>
            </div>
          ))}
        </div>
        <AddRow label="Add step" disabled={steps.length >= 6} onClick={() => patch("steps.add", { steps: [...steps, "New step"] })} />
      </fieldset>
    </Section>
  );
}

const bare = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}'’]/gu, "");

function QuoteForm({ props, patch }: FormProps<"kinetic_quote">) {
  const words = [...new Set(props.quote.split(/\s+/).map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean))];
  return (
    <Section title="Content">
      <TextField label="Title" multiline maxLength={140} value={props.quote} onChange={(quote) => patch("quote", { quote })} />
      <Field label="Accent word">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Accent word">
          {words.map((word) => {
            const active = bare(word) === bare(props.accentWord ?? "");
            return (
              <button
                key={word}
                type="button"
                aria-pressed={active}
                onClick={() => patch("accentWord", { accentWord: active ? undefined : word })}
                className={cn(
                  "rounded-md px-2 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-accent",
                )}
              >
                {word}
              </button>
            );
          })}
        </div>
      </Field>
    </Section>
  );
}

function BrollForm({ props, patch }: FormProps<"broll_card">) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File) => {
    setUploading(true);
    try {
      patch("imageSrc", { imageSrc: await uploadFile(file) });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The image could not be uploaded.");
    } finally {
      setUploading(false);
    }
  };
  return (
    <Section title="Content">
      <Field label="Image">
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose an image"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(file);
          }}
        />
        <div className="flex gap-1.5">
          <Button variant="outline" size="sm" disabled={uploading} onClick={() => input.current?.click()}>
            <ImageUp aria-hidden="true" />
            {uploading ? "Uploading" : props.imageSrc ? "Replace image" : "Add an image"}
          </Button>
          {props.imageSrc ? <Button variant="ghost" size="sm" onClick={() => patch("imageSrc", { imageSrc: undefined })}>Remove</Button> : null}
        </div>
      </Field>
      <TextField label="Title" value={props.title} onChange={(title) => patch("title", { title })} />
      <TextField label="Caption" value={props.caption ?? ""} placeholder="Optional" onChange={(caption) => patch("caption", { caption: caption || undefined })} />
    </Section>
  );
}

function AddRow({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" className="mt-1.5 -ml-1.5" disabled={disabled} onClick={onClick}>
      <Plus aria-hidden="true" />
      {label}
    </Button>
  );
}
