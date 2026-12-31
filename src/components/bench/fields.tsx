"use client";

import { ChevronDown, RotateCcw } from "lucide-react";
import { useId, useEffect, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { usePlayhead } from "@/hooks/use-playhead";
import { clamp } from "@/lib/edl/time";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Sections and rows                                                   */
/* ------------------------------------------------------------------ */

/** Which sections are folded, kept while moving between clips so the panel does not jump about. */
const folded = new Set<string>();

export function Section({ title, onReset, actions, children, startFolded }: { title: string; onReset?: () => void; actions?: ReactNode; children: ReactNode; startFolded?: boolean }) {
  const [open, setOpen] = useState(() => {
    if (startFolded && !folded.has(`seen:${title}`)) {
      folded.add(`seen:${title}`);
      folded.add(title);
    }
    return !folded.has(title);
  });
  return (
    <section className="@container border-b">
      <div className="flex h-9 items-center gap-1 pr-2 pl-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            if (open) folded.add(title);
            else folded.delete(title);
            setOpen(!open);
          }}
          className="flex h-7 flex-1 items-center gap-1.5 rounded-md px-1 text-left text-sm font-semibold outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", !open && "-rotate-90")} aria-hidden="true" />
          {title}
        </button>
        {actions}
        {onReset ? <IconButton label={`Reset ${title.toLowerCase()}`} onClick={onReset} size="icon-xs"><RotateCcw /></IconButton> : null}
      </div>
      {open ? <div className="space-y-2.5 px-3 pb-3.5 pl-7">{children}</div> : null}
    </section>
  );
}

/** Where letters are large or the panel is narrow, the name goes above its control instead of squeezing it. */
const STACKS = "@max-[18rem]:flex-wrap @max-[18rem]:gap-y-1";
const LABEL = "w-24 shrink-0 text-muted-foreground @max-[18rem]:w-full";

/** Name on the left, control on the right, on one shared column so values line up. */
export function Row({ label, htmlFor, children, className }: { label: string; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-6 items-center gap-3", STACKS, className)}>
      <label htmlFor={htmlFor} className={LABEL}>{label}</label>
      <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
    </div>
  );
}

export function Field({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="mb-1 block text-muted-foreground">{label}</label>
      {children}
      {hint ? <p className="mt-1.5 text-xs leading-relaxed text-pretty text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Numbers                                                             */
/* ------------------------------------------------------------------ */

export interface ScrubNumberProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** Change per pixel dragged and per arrow key. */
  step?: number;
  precision?: number;
  suffix?: string;
  /** For animated values: the value on a frame. The text then follows the playhead by itself. */
  read?: (frame: number) => number;
  className?: string;
}

/**
 * A number you can drag, type or step. Blue marks it as workable. While animated it writes
 * its text straight to the page, so playing or scrubbing never re-renders the panel.
 */
export function ScrubNumber({ label, value, onChange, min = -Infinity, max = Infinity, step = 1, precision = 0, suffix = "", read, className }: ScrubNumberProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = useRef<HTMLSpanElement>(null);
  const live = useRef(value);
  // Typing swaps the number for a field. When it ends by key, the keyboard goes back to the number.
  const back = useRef(false);
  useEffect(() => {
    if (draft !== null || !back.current) return;
    back.current = false;
    text.current?.focus();
  }, [draft]);
  const show = (n: number) => `${(Object.is(n, -0) ? 0 : n).toFixed(precision)}${suffix}`;
  const settle = (n: number) => clamp(Number(n.toFixed(precision + 2)), min, max);

  usePlayhead(
    (frame) => {
      live.current = read ? read(frame) : value;
      if (!text.current) return;
      text.current.textContent = show(live.current);
      text.current.setAttribute("aria-valuenow", String(Number(live.current.toFixed(precision))));
      text.current.setAttribute("aria-valuetext", show(live.current));
    },
    [value, read, draft, precision, suffix],
  );

  const drag = (event: PointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0) return;
    const target = event.currentTarget;
    const start = live.current;
    const origin = event.clientX;
    let moved = false;
    target.setPointerCapture(event.pointerId);
    const move = (e: globalThis.PointerEvent) => {
      const distance = e.clientX - origin;
      if (!moved && Math.abs(distance) < 3) return;
      moved = true;
      onChange(settle(start + distance * step * (e.shiftKey ? 5 : e.altKey ? 0.1 : 1)));
    };
    const stop = (e: globalThis.PointerEvent) => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
      target.removeEventListener("pointercancel", stop);
      if (!moved && e.type === "pointerup") setDraft(live.current.toFixed(precision));
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  };

  const keys = (event: KeyboardEvent<HTMLSpanElement>) => {
    const direction = event.key === "ArrowUp" || event.key === "ArrowRight" ? 1 : event.key === "ArrowDown" || event.key === "ArrowLeft" ? -1 : 0;
    if (direction) onChange(settle(live.current + direction * Math.max(step, 10 ** -precision) * (event.shiftKey ? 10 : 1)));
    else if (event.key === "Enter") setDraft(live.current.toFixed(precision));
    else if (/^[\d.-]$/.test(event.key) && !event.metaKey && !event.ctrlKey) setDraft(event.key);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  if (draft !== null) {
    const commit = (keep: boolean) => {
      const parsed = Number(draft.replace(/,/g, "").replace(suffix.trim(), ""));
      if (keep && draft.trim() !== "" && Number.isFinite(parsed)) onChange(settle(parsed));
      setDraft(null);
    };
    return (
      <input
        autoFocus
        aria-label={label}
        inputMode="decimal"
        value={draft}
        onFocus={(event) => draft.length > 1 && event.target.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => commit(true)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key !== "Enter" && event.key !== "Escape") return;
          back.current = true;
          commit(event.key === "Enter");
        }}
        className={cn("h-6 w-16 rounded-sm bg-field px-1 text-value ring-1 ring-ring outline-none tabular", className)}
      />
    );
  }
  return (
    <span
      ref={text}
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuenow={Number(value.toFixed(precision))}
      aria-valuemin={Number.isFinite(min) ? min : undefined}
      aria-valuemax={Number.isFinite(max) ? max : undefined}
      onPointerDown={drag}
      onKeyDown={keys}
      className={cn("inline-block h-6 min-w-8 cursor-ew-resize touch-none rounded-sm px-1 leading-6 text-value select-none outline-none tabular hover:bg-white/8 focus-visible:ring-1 focus-visible:ring-ring", className)}
    />
  );
}

export function NumberRow({ label, ...props }: ScrubNumberProps) {
  return (
    <Row label={label}>
      <ScrubNumber label={label} {...props} />
    </Row>
  );
}

/** Slider with a number beside it. Double-click the slider to go back to neutral. */
export function SliderRow({ label, value, onChange, min, max, step = 0.01, neutral = 0, scale = 100, suffix = "", precision = 0, track }: { label: string; value: number; onChange: (value: number) => void; min: number; max: number; step?: number; neutral?: number; scale?: number; suffix?: string; precision?: number; track?: string }) {
  const id = useId();
  const share = (n: number) => ((n - min) / (max - min)) * 100;
  const [from, to] = [share(neutral), share(value)].sort((a, b) => a - b);
  /** The number beside the slider can be set more finely, but where only whole things are counted, half of one does not exist. */
  const fitted = (n: number) => (Number.isInteger(step) && Number.isInteger(min) ? min + Math.round((n - min) / step) * step : n);
  return (
    <div className={cn("flex min-h-6 items-center gap-3", STACKS)}>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        onDoubleClick={() => onChange(neutral)}
        className="edith-range min-w-0 flex-1"
        style={{ "--track": track ?? `linear-gradient(to right, #4b4b4b ${from}%, var(--value) ${from}% ${to}%, #4b4b4b ${to}%)` } as CSSProperties}
      />
      <ScrubNumber label={`${label} amount`} value={value * scale} onChange={(n) => onChange(Math.min(max, fitted(n / scale)))} min={min * scale} max={max * scale} step={((max - min) * scale) / 200} precision={precision} suffix={suffix} className="w-12 text-right" />
    </div>
  );
}

/**
 * A point of the picture, picked on a small one. The numbers beside it do the same for the
 * keyboard. `aspect` is the width of the frame over its height.
 */
export function PointRow({ label, x, y, aspect, range = [0, 1], onChange }: { label: string; x: number; y: number; aspect: number; range?: [least: number, most: number]; onChange: (point: { x?: number; y?: number }) => void }) {
  const drag = (event: PointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0) return;
    const target = event.currentTarget;
    const box = target.getBoundingClientRect();
    target.setPointerCapture(event.pointerId);
    const move = (e: { clientX: number; clientY: number }) => onChange({ x: Number(clamp((e.clientX - box.left) / box.width, 0, 1).toFixed(3)), y: Number(clamp((e.clientY - box.top) / box.height, 0, 1).toFixed(3)) });
    const stop = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
      target.removeEventListener("pointercancel", stop);
    };
    move(event);
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  };
  const [least, most] = range;
  const long = 76;
  return (
    <Row label={label}>
      <span onPointerDown={drag} onDoubleClick={() => onChange({ x: 0.5, y: 0.5 })} title="Drag the dot. Double-click for the middle" aria-hidden="true" className="relative shrink-0 cursor-crosshair touch-none overflow-hidden rounded-md bg-field ring-1 ring-line hover:ring-white/30" style={{ width: aspect >= 1 ? long : Math.round(long * aspect), height: aspect >= 1 ? Math.round(long / aspect) : long }}>
        <span className="absolute inset-x-0 top-1/2 h-px bg-white/10" /><span className="absolute inset-y-0 left-1/2 w-px bg-white/10" />
        <span className="absolute size-2.5 -translate-1/2 rounded-full border-2 border-white bg-value" style={{ left: `${clamp(x, 0, 1) * 100}%`, top: `${clamp(y, 0, 1) * 100}%` }} />
      </span>
      <span className="grid grid-cols-[auto_auto] items-center gap-x-1">
        <span className="text-xs text-muted-foreground">X</span><ScrubNumber label={`${label}, across`} value={x * 100} min={least * 100} max={most * 100} suffix="%" onChange={(next) => onChange({ x: next / 100 })} />
        <span className="text-xs text-muted-foreground">Y</span><ScrubNumber label={`${label}, down`} value={y * 100} min={least * 100} max={most * 100} suffix="%" onChange={(next) => onChange({ y: next / 100 })} />
      </span>
    </Row>
  );
}

/** Stored in frames, shown in seconds. */
export function SecondsRow({ label, frames, fps, onChange, min = 0 }: { label: string; frames: number; fps: number; onChange: (frames: number) => void; min?: number }) {
  return <NumberRow label={label} value={frames / fps} step={1 / fps} precision={2} suffix=" s" min={min / fps} onChange={(seconds) => onChange(Math.round(seconds * fps))} />;
}

/* ------------------------------------------------------------------ */
/* Text, choices and colour                                            */
/* ------------------------------------------------------------------ */

export function TextField({ label, value, onChange, multiline, hint, maxLength = 120, ...props }: { label: string; value: string; onChange: (value: string) => void; multiline?: boolean; hint?: ReactNode } & Pick<ComponentProps<"input">, "placeholder" | "maxLength">) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      {multiline ? (
        <Textarea id={id} value={value} rows={2} maxLength={maxLength} className="resize-none" onChange={(event) => onChange(event.target.value)} placeholder={props.placeholder} />
      ) : (
        <Input id={id} value={value} maxLength={maxLength} onChange={(event) => onChange(event.target.value)} {...props} />
      )}
    </Field>
  );
}

export function SelectRow<T extends string>({ label, value, options, onChange, placeholder }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; /** Shown while the value is empty. */ placeholder?: string }) {
  return (
    <Row label={label}>
      <Select value={value} onValueChange={(next) => onChange(next as T)}>
        <SelectTrigger aria-label={label} className="w-full min-w-0"><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>
          {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </Row>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange, className }: { label: string; value: T | undefined; options: { value: T; label: ReactNode; name?: string }[]; onChange: (value: T) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex h-7 min-w-0 rounded-md bg-field p-0.5 ring-1 ring-line", className)}>
      {options.map((option, i) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={option.name}
            title={option.name}
            tabIndex={on || (value === undefined && i === 0) ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              event.preventDefault();
              event.stopPropagation();
              const next = (i + step + options.length) % options.length;
              onChange(options[next].value);
              (event.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
            }}
            className={cn(
              "flex min-w-0 flex-1 items-center justify-center gap-1 rounded-[3px] px-2 text-xs whitespace-nowrap outline-none focus-visible:ring-1 focus-visible:ring-ring [&_svg]:size-3.5",
              on ? "bg-[#454545] text-white" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function Switch({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (checked: boolean) => void; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="group flex w-full items-start gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className={cn("mt-0.5 flex h-4 w-7 shrink-0 items-center rounded-full border-2 transition-colors", checked ? "border-blue bg-blue" : "border-[#8a8a8a] group-hover:border-[#b0b0b0]")}>
        <span className={cn("size-2 rounded-full transition-transform", checked ? "translate-x-3.5 bg-white" : "translate-x-0.5 bg-[#b0b0b0]")} />
      </span>
      <span className="min-w-0">
        <span className="block">{label}</span>
        {hint ? <span className="mt-0.5 block text-xs text-pretty text-muted-foreground">{hint}</span> : null}
      </span>
    </button>
  );
}

const toHex = (color: string): string => {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  const parts = color.match(/[\d.]+/g);
  if (!parts || parts.length < 3) return "#000000";
  return `#${parts.slice(0, 3).map((n) => Math.round(Number(n)).toString(16).padStart(2, "0")).join("")}`;
};

/** A colour that follows the look until it is changed, and can go back to following it. */
export function ColorRow({ label, value, inherited, from = "From the look", onChange }: { label: string; value: string | undefined; inherited: string; /** Where the colour comes from while none was chosen. */ from?: string; onChange: (value: string | undefined) => void }) {
  const id = useId();
  const shown = toHex(value ?? inherited);
  return (
    <Row label={label} htmlFor={id}>
      <span className="relative h-6 w-10 shrink-0 overflow-hidden rounded-sm ring-1 ring-white/25" style={{ background: shown }}>
        <input id={id} type="color" value={shown} onChange={(event) => onChange(event.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
      </span>
      <span className={cn("flex-1 truncate text-xs tabular", value ? "text-foreground uppercase" : "text-muted-foreground")}>{value ? shown : from}</span>
      {value ? <IconButton label={`Reset ${label.toLowerCase()}`} size="icon-xs" onClick={() => onChange(undefined)}><RotateCcw /></IconButton> : null}
    </Row>
  );
}
