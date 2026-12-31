"use client";

import { MapPinned, RotateCcw } from "lucide-react";
import { createContext, use, useId, useState } from "react";
import { Row, Segmented, SelectRow, SliderRow, Switch, TextField } from "@/components/bench/fields";
import { IconButton } from "@/components/bench/icon-button";
import { isMapKind, openStudio } from "@/components/maps/actions";
import { FilePicker, TextList, ValueList } from "@/components/properties/content-form";
import { PICTURE_FILES, PictureList } from "@/components/properties/picture-list";
import { Button } from "@/components/ui/button";
import { setParam } from "@/lib/edl/edit";
import { cn } from "@/lib/utils";
import { graphicDef } from "@/remotion/graphics";
import { resolveParam, type Field } from "@/remotion/graphics/define";
import { ICONS } from "@/remotion/graphics/icons";
import { TONES, tone, type Tone } from "@/remotion/graphics/kit";
import { PRESETS } from "@/remotion/presets";
import { themeOf } from "@/remotion/theme-of";
import { editProject, useProjectStore } from "@/store/project-store";
import type { MapStop, OverlayOf, Param, PresetTheme } from "@/types/timeline";

/** The form for any motion graphic, built from the controls it says it has. */
export function MotionForm({ overlay }: { overlay: OverlayOf<"motion"> }) {
  const def = graphicDef(overlay.props.kind);
  if (!def) return <p className="text-xs text-pretty text-muted-foreground">This graphic comes from a newer version of Edith, so its settings cannot be shown here.</p>;
  const set = (key: string) => (value: Param) => editProject((p) => setParam(p, overlay.id, key, value), { mergeKey: `${overlay.id}:${key}` });
  const { params } = overlay.props;
  const asked = ({ needs }: Field) => !needs || (resolveParam(def.fields[needs.list], params[needs.list]) as unknown[]).length >= needs.count;
  const controls = Object.entries(def.fields).filter(([, spec]) => asked(spec)).map(([key, spec]) => <Control key={key} spec={spec} value={resolveParam(spec, overlay.props.params[key])} onChange={set(key)} />);
  if (!isMapKind(overlay.props.kind)) return controls;
  return (
    <>
      <Button className="w-full" onClick={() => openStudio(overlay.id)}><MapPinned aria-hidden="true" />{overlay.props.kind === "map_journey" ? "Open the map studio" : "Find a photo and look around"}</Button>
      {controls}
    </>
  );
}

/** The places of a map. They are chosen and set in the studio, where they can be seen. */
function StopList({ label, value }: { label: string; value: MapStop[] }) {
  return (
    <div>
      <p className="mb-1 text-muted-foreground">{label}</p>
      <ol className="space-y-1">
        {value.map((stop, i) => <li key={i} className="flex items-center gap-2 rounded-md bg-white/5 px-2.5 py-1.5"><span className="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-white/14 text-[0.6875rem]">{i + 1}</span><span className="min-w-0 flex-1 truncate">{stop.name || "No name"}</span><span className="shrink-0 text-xs text-muted-foreground tabular">{stop.hold.toFixed(1)} s</span></li>)}
      </ol>
    </div>
  );
}

/** The colours a form is about, where that is not the open video, such as in a brand template. */
export const PaletteContext = createContext<PresetTheme["palette"] | null>(null);

/** One setting, drawn the way its field asks for. Effects use it as well. */
export function Control({ spec, value, onChange }: { spec: Field; value: Param; onChange: (value: Param) => void }) {
  switch (spec.type) {
    case "text":
      return <TextField label={spec.label} multiline={spec.long || String(value).length > 34} maxLength={spec.max ?? 200} value={String(value)} onChange={onChange} />;
    case "number": {
      const step = spec.step ?? 1;
      return <SliderRow label={spec.label} value={Number(value)} min={spec.min} max={spec.max} step={step} neutral={spec.value} scale={1} precision={step < 0.1 ? 2 : step < 1 ? 1 : 0} suffix={spec.unit ? ` ${spec.unit}` : ""} onChange={onChange} />;
    }
    case "toggle":
      return <Switch label={spec.label} checked={Boolean(value)} onChange={onChange} />;
    case "choice":
      return spec.options.length <= 4 && spec.options.every(([, name]) => name.length < 10) ? (
        <Row label={spec.label}><Segmented label={spec.label} className="flex-1" value={String(value)} onChange={onChange} options={spec.options.map(([option, name]) => ({ value: option, label: name }))} /></Row>
      ) : (
        <SelectRow label={spec.label} value={String(value)} onChange={onChange} options={spec.options.map(([option, name]) => ({ value: option, label: name }))} />
      );
    case "color":
      return <ToneRow label={spec.label} value={String(value)} initial={spec.value} onChange={onChange} />;
    case "list":
      return <TextList legend={spec.label} rows={value as string[]} max={spec.max} long={spec.long} onChange={(_, rows) => onChange(rows)} />;
    case "table":
      return <ValueList legend={spec.label} rows={value as { label: string; value: number }[]} min={1} max={spec.max} onChange={(_, rows) => onChange(rows)} />;
    case "image":
      return <FilePicker accept={PICTURE_FILES} label={spec.label} hasFile={Boolean(value)} onPicked={(src) => onChange(src)} onRemove={() => onChange("")} />;
    case "pictures":
      return <PictureList label={spec.label} value={value as string[]} max={spec.max} onChange={onChange} />;
    case "stops":
      return <StopList label={spec.label} value={value as MapStop[]} />;
    case "panorama":
      return <FilePicker accept={PICTURE_FILES} label={spec.label} hasFile={Boolean(value)} onPicked={(src) => onChange(src)} onRemove={() => onChange("")} />;
    case "icon":
      return <IconRow label={spec.label} value={String(value)} onChange={onChange} />;
  }
}

/** The look's own colours as swatches, which keep following the look, and any other colour besides. */
function ToneRow({ label, value, initial, onChange }: { label: string; value: string; initial: string; onChange: (value: string) => void }) {
  const id = useId();
  const given = use(PaletteContext);
  const ofVideo = useProjectStore((state) => (state.project ? themeOf(state.project).palette : null));
  const palette = given ?? ofVideo ?? PRESETS[0].palette;
  const own = value.startsWith("#");
  return (
    <Row label={label} htmlFor={id}>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {(Object.keys(TONES) as Tone[]).filter((t) => t !== "surface" && (t !== "second" || palette.second !== undefined || value === "second")).map((t) => (
          <button key={t} type="button" aria-label={`${label}: ${TONES[t]}`} title={t === "white" || t === "black" ? TONES[t] : `${TONES[t]}, from the look`} aria-pressed={value === t} onClick={() => onChange(t)} className={cn("size-5 shrink-0 rounded-full ring-1 ring-white/25 outline-none focus-visible:ring-2 focus-visible:ring-ring", value === t && "ring-2 ring-white ring-offset-2 ring-offset-panel")} style={{ background: tone(palette, t) }} />
        ))}
        <span className={cn("relative size-5 shrink-0 overflow-hidden rounded-full ring-1 ring-white/25", own && "ring-2 ring-white ring-offset-2 ring-offset-panel")} title="Any colour" style={{ background: own ? value : "conic-gradient(#ff5f57, #febc2e, #28c840, #3da9fc, #b26bff, #ff5f57)" }}>
          <input id={id} type="color" value={own ? value : "#ffffff"} onChange={(event) => onChange(event.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </span>
        <span className="flex-1" />
        {value !== initial ? <IconButton label={`Reset ${label.toLowerCase()}`} size="icon-xs" onClick={() => onChange(initial)}><RotateCcw /></IconButton> : null}
      </div>
    </Row>
  );
}

function IconRow({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const Current = ICONS[value as keyof typeof ICONS] ?? ICONS.star;
  return (
    <div>
      <Row label={label}><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-7 items-center gap-2 rounded-md bg-secondary px-2 outline-none hover:bg-[#303036] focus-visible:ring-2 focus-visible:ring-ring"><Current className="size-4" aria-hidden="true" />{open ? "Close" : "Change"}</button></Row>
      {open ? (
        <div role="group" aria-label="Icons" className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(1.9rem,1fr))] gap-0.5">
          {Object.entries(ICONS).map(([name, Icon]) => (
            <button key={name} type="button" aria-label={name.replace(/([A-Z])/g, " $1").toLowerCase()} aria-pressed={name === value} onClick={() => onChange(name)} className={cn("flex aspect-square items-center justify-center rounded-md outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-ring", name === value && "bg-white text-black hover:bg-white")}><Icon className="size-4" aria-hidden="true" /></button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
