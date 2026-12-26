"use client";

import type { ReactNode } from "react";
import { ColorRow, NumberRow, Row, Section, Segmented, SelectRow, SliderRow, Switch } from "@/components/bench/fields";
import { FontRow } from "@/components/properties/typeface-row";
import { openLibrary } from "@/components/studio/actions";
import { Button } from "@/components/ui/button";
import { setCaptionStyle } from "@/lib/edl/edit";
import { CAPTION_MODE_NAMES } from "@/lib/library/animations";
import { captionSettings } from "@/remotion/components/KineticCaptions";
import { getPreset } from "@/remotion/presets";
import { closestWeight, TYPEFACES } from "@/remotion/typefaces";
import { editProject, useProjectStore } from "@/store/project-store";
import { CAPTION_ENTRANCES, CAPTION_EXITS, CAPTION_MODES, type CaptionOverride } from "@/types/timeline";

const ENTER_NAMES = { none: "At once", fade: "Fade", pop: "Pop", rise: "Rise", blur: "Blur", slide: "Slide", zoom: "Zoom", tilt: "Tilt up", wipe: "Wipe" } as const;
const LEAVE_NAMES = { none: "At once", fade: "Fade", sink: "Sink", lift: "Lift", blur: "Blur", shrink: "Shrink" } as const;
const LOOK_FONTS = [{ value: "body" as const, label: "Text" }, { value: "heading" as const, label: "Heading" }, { value: "numeric" as const, label: "Numbers" }];
const WEIGHT_NAMES: Record<number, string> = { 100: "Thin", 200: "Extra light", 300: "Light", 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra bold", 900: "Black" };
const BEHIND = { auto: "From the style", none: "Nothing", box: "One box", lines: "A box on each line", glass: "Glass" } as const;
type Behind = keyof typeof BEHIND;

/** Everything about how captions look, for all of them at once. Folded parts open to finer controls. */
export function CaptionStyle({ title = "Captions", children }: { title?: string; children?: ReactNode }) {
  const project = useProjectStore((state) => state.project)!;
  const chosen = project.captionStyle;
  const style = captionSettings(getPreset(project.activePresetId), chosen);
  const set = (patch: CaptionOverride) => editProject((p) => setCaptionStyle(p, patch), { mergeKey: `captions:${Object.keys(patch).join()}` });
  /** Puts some of the settings back to what the style itself does. */
  const reset = (...keys: (keyof CaptionOverride)[]) => (keys.some((key) => chosen?.[key] !== undefined) ? () => set(Object.fromEntries(keys.map((key) => [key, undefined]))) : undefined);
  const face = style.typeface ? TYPEFACES[style.typeface] : null;
  const behind: Behind = chosen?.backdrop ?? "auto";

  return (
    <>
      <Section title={title} actions={<Button variant="ghost" size="xs" onClick={() => openLibrary("captions")}>Browse</Button>} onReset={chosen ? () => editProject((p) => setCaptionStyle(p, null)) : undefined}>
        <SelectRow label="Style" value={style.mode} options={CAPTION_MODES.map((value) => ({ value, label: CAPTION_MODE_NAMES[value] }))} onChange={(mode) => set({ mode })} />
        <NumberRow label="Size" value={(chosen?.scale ?? 1) * 100} min={40} max={250} suffix=" %" onChange={(scale) => set({ scale: scale / 100 })} />
        {style.mode === "word" ? null : <NumberRow label="Words at once" value={style.maxWords} min={1} max={10} step={0.1} onChange={(maxWords) => set({ maxWords: Math.round(maxWords) })} />}
        <ColorRow label="Text" value={chosen?.color} inherited={style.color} onChange={(color) => set({ color })} />
        <ColorRow label="Highlight" value={chosen?.highlight} inherited={style.highlight} onChange={(highlight) => set({ highlight })} />
        <Switch label="Make key words bigger" hint="Picks out numbers and the longest word of each phrase" checked={style.emphasis} onChange={(emphasis) => set({ emphasis })} />
        {(project.speakers?.length ?? 0) > 0 ? <Switch label="Colour by speaker" hint="Set who is talking in the Transcript" checked={chosen?.bySpeaker ?? false} onChange={(bySpeaker) => set({ bySpeaker })} /> : null}
        {children}
      </Section>
      <Section title="Caption type" startFolded onReset={reset("font", "typeface", "weight", "italic", "tracking", "lineHeight", "uppercase")}>
        <FontRow label="Font" value={style.typeface ?? style.font} own={LOOK_FONTS} onChange={(next) => (next === "body" || next === "heading" || next === "numeric" ? set({ font: next, typeface: undefined, weight: undefined, italic: undefined }) : set({ typeface: next, weight: undefined, italic: undefined }))} />
        {face && face.weights.length > 1 ? <SelectRow label="Weight" value={String(closestWeight(style.typeface!, style.fontWeight))} options={face.weights.map((w) => ({ value: String(w), label: WEIGHT_NAMES[w] }))} onChange={(weight) => set({ weight: Number(weight) })} /> : null}
        <SliderRow label="Letter space" value={style.tracking} min={-0.12} max={0.5} step={0.005} neutral={0} onChange={(tracking) => set({ tracking })} />
        <SliderRow label="Line height" value={style.lineHeight} min={0.7} max={2.2} neutral={1.2} onChange={(lineHeight) => set({ lineHeight })} />
        <Switch label="Capitals" checked={style.uppercase} onChange={(uppercase) => set({ uppercase })} />
        {face?.italic ? <Switch label="Italic" checked={style.italic} onChange={(italic) => set({ italic })} /> : null}
      </Section>
      <Section title="Caption place" startFolded onReset={reset("position", "offset", "align", "width", "tilt")}>
        <SliderRow label="Height" value={chosen?.position ?? 0.88} min={0.08} max={0.95} neutral={0.88} onChange={(position) => set({ position })} />
        <SliderRow label="Sideways" value={style.offset} min={-0.5} max={0.5} neutral={0} onChange={(offset) => set({ offset })} />
        <SliderRow label="Line width" value={chosen?.width ?? (project.height >= project.width ? 0.85 : 0.73)} min={0.15} max={1} neutral={project.height >= project.width ? 0.85 : 0.73} onChange={(width) => set({ width })} />
        <Row label="Align"><Segmented label="Align" className="flex-1" value={style.align} onChange={(align) => set({ align })} options={[{ value: "left", label: "Left" }, { value: "center", label: "Centre" }, { value: "right", label: "Right" }]} /></Row>
        <SliderRow label="Tilt" value={style.tilt} min={-30} max={30} step={0.5} neutral={0} scale={1} precision={1} suffix="°" onChange={(tilt) => set({ tilt })} />
        <p className="text-xs text-pretty text-muted-foreground">You can also drag the captions in the picture.</p>
      </Section>
      <Section title="Behind the captions" startFolded onReset={reset("backdrop", "backdropColor", "backdropOpacity", "backdropRadius", "backdropPadding")}>
        <SelectRow label="Behind" value={behind} options={(Object.keys(BEHIND) as Behind[]).map((value) => ({ value, label: BEHIND[value] }))} onChange={(next) => set({ backdrop: next === "auto" ? undefined : next })} />
        {style.backdrop && style.backdrop !== "none" ? (
          <>
            <ColorRow label="Colour" value={chosen?.backdropColor} inherited={style.backdropColor} onChange={(backdropColor) => set({ backdropColor })} />
            <SliderRow label="Strength" value={style.backdropOpacity} min={0} max={1} onChange={(backdropOpacity) => set({ backdropOpacity })} />
            <SliderRow label="Corners" value={style.backdropRadius} min={0} max={80} step={1} scale={1} onChange={(backdropRadius) => set({ backdropRadius })} />
            <SliderRow label="Room" value={style.backdropPadding} min={0} max={80} step={1} scale={1} onChange={(backdropPadding) => set({ backdropPadding })} />
          </>
        ) : null}
      </Section>
      <Section title="Caption edges and light" startFolded onReset={reset("outline", "outlineColor", "shadow", "glow")}>
        <SliderRow label="Outline" value={style.outline} min={0} max={24} step={0.5} scale={1} precision={1} onChange={(outline) => set({ outline })} />
        {style.outline > 0 ? <ColorRow label="Outline colour" value={chosen?.outlineColor} inherited={style.outlineColor} onChange={(outlineColor) => set({ outlineColor })} /> : null}
        <SliderRow label="Shadow" value={style.shadow} min={0} max={1} onChange={(shadow) => set({ shadow })} />
        <SliderRow label="Glow" value={style.glow} min={0} max={1} onChange={(glow) => set({ glow })} />
      </Section>
      <Section title="Caption movement" startFolded onReset={reset("enter", "leave", "speed", "upcoming", "activeScale")}>
        <SelectRow label="Arrive with" value={style.enter} options={CAPTION_ENTRANCES.map((value) => ({ value, label: ENTER_NAMES[value] }))} onChange={(enter) => set({ enter })} />
        <SelectRow label="Leave with" value={style.leave} options={CAPTION_EXITS.map((value) => ({ value, label: LEAVE_NAMES[value] }))} onChange={(leave) => set({ leave })} />
        <SliderRow label="Speed" value={style.speed} min={0.3} max={3} step={0.05} neutral={1} onChange={(speed) => set({ speed })} />
        <SliderRow label="Current word" value={style.activeScale} min={0.7} max={2} neutral={1} onChange={(activeScale) => set({ activeScale })} />
        <Switch label="Show words before they are said" checked={chosen?.upcoming !== undefined ? chosen.upcoming > 0 : style.showsUpcoming} onChange={(on) => set({ upcoming: on ? 0.45 : 0 })} />
        {chosen?.upcoming ? <SliderRow label="How clear" value={chosen.upcoming} min={0.05} max={1} neutral={0.45} onChange={(upcoming) => set({ upcoming })} /> : null}
      </Section>
    </>
  );
}
