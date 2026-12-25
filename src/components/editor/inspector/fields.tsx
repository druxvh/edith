"use client";

import { useId, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { clamp } from "@/lib/edl/time";
import { cn } from "@/lib/utils";

export function Section({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-3 border-t px-4 py-4 first:border-t-0", className)}>
      {title ? (
        <div className="flex h-6 items-center justify-between">
          <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Field({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs text-foreground/85">{label}</label>
      {children}
      {hint ? <p className="mt-1.5 text-xs text-pretty text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  multiline,
  placeholder,
  maxLength = 120,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
  maxLength?: number;
  hint?: string;
}) {
  const id = useId();
  const shared = { id, value, placeholder, maxLength } as const;
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      {multiline ? (
        <Textarea {...shared} rows={3} className="min-h-0 resize-none" onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Input {...shared} onChange={(event) => onChange(event.target.value)} />
      )}
    </Field>
  );
}

const tidy = (value: number) => String(Number(value.toFixed(3)));

/**
 * A number that updates the video as you type. The draft lets people pass through states such
 * as "" or "-" without the field fighting them; leaving the field shows the stored value.
 */
export function NumberInput({
  id,
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  ariaLabel,
  className,
}: {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  ariaLabel?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (next: number) => onChange(clamp(next, min, max));
  return (
    <Input
      id={id}
      inputMode="decimal"
      autoComplete="off"
      aria-label={ariaLabel}
      value={draft ?? tidy(value)}
      className={cn("tabular", className)}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        const parsed = Number(text.replace(/,/g, ""));
        if (text.trim() !== "" && Number.isFinite(parsed)) commit(parsed);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        setDraft(null);
        commit(value + (event.key === "ArrowUp" ? 1 : -1) * step * (event.shiftKey ? 10 : 1));
      }}
    />
  );
}

export function NumberField({ label, hint, ...props }: { label: string; hint?: string } & Omit<Parameters<typeof NumberInput>[0], "id">) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <NumberInput id={id} {...props} />
    </Field>
  );
}

/** Stored in frames, edited in seconds. */
export function SecondsField({ label, frames, fps, onChange, min }: { label: string; frames: number; fps: number; onChange: (frames: number) => void; min?: number }) {
  return (
    <NumberField
      label={label}
      value={Number((frames / fps).toFixed(2))}
      step={0.1}
      min={(min ?? 0) / fps}
      onChange={(seconds) => onChange(Math.round(seconds * fps))}
    />
  );
}

export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  format,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}) {
  return (
    <div>
      <div className="mb-2 flex justify-between text-xs">
        <span className="text-foreground/85">{label}</span>
        <span className="text-muted-foreground tabular">{format(value)}</span>
      </div>
      <Slider value={[value]} min={min} max={max} step={step} onValueChange={([next]) => onChange(next)} aria-label={label} />
    </div>
  );
}
