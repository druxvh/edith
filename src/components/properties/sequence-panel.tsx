"use client";

import { Captions, Info, RotateCcw, TriangleAlert } from "lucide-react";
import { ColorRow, NumberRow, Row, Section, Segmented, SelectRow, SliderRow, Switch } from "@/components/bench/fields";
import { Button } from "@/components/ui/button";
import { ASPECTS, aspectOf, rebuildCaptions, setAspect, setCaptionStyle, type AspectRatio } from "@/lib/edl/edit";
import { formatClock } from "@/lib/edl/time";
import { CAPTION_MODE_NAMES } from "@/lib/library/animations";
import { captionSettings } from "@/remotion/components/KineticCaptions";
import { getPreset, PRESETS } from "@/remotion/presets";
import { editProject, useProjectStore, type EditOrigin } from "@/store/project-store";
import { applyPreset, openLibrary } from "@/components/studio/actions";
import { setUi } from "@/store/ui-store";
import { BACKDROPS, CAPTION_MODES, type Backdrop, type CaptionOverride } from "@/types/timeline";

const BACKDROP_NAMES: Record<Backdrop, string> = { look: "From the look", blur: "Blurred video", aurora: "Aurora", grid: "Grid floor", dots: "Dot wave", dither: "Dithered hills", waves: "Floating shapes" };
const ENTER_NAMES = { none: "At once", fade: "Fade", pop: "Pop", rise: "Rise", blur: "Blur", slide: "Slide" } as const;
const FONT_NAMES = { body: "Text", heading: "Heading", numeric: "Numbers" } as const;

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function summary({ fillersRemoved, silencesRemoved, secondsRemoved }: EditOrigin["stats"]): string {
  const cuts = [silencesRemoved ? plural(silencesRemoved, "pause") : null, fillersRemoved ? plural(fillersRemoved, "filler word") : null].filter(Boolean);
  if (cuts.length === 0) return "Nothing was cut from the original.";
  return `Cut ${cuts.join(" and ")}, ${Math.round(secondsRemoved)} seconds in all.`;
}

const directedBy = (origin: EditOrigin) =>
  origin.director === "model" ? `Directed by ${origin.model ?? "the AI Director"}.` : origin.director === "rules" ? "Graphics placed by built-in rules." : origin.director === "none" ? "No graphics were added." : "Directed with the sample plan.";

/** Says plainly when the words on screen are not the speaker's own. */
function DemoNotice() {
  return (
    <div role="note" className="m-3 flex gap-2.5 rounded-md bg-[#ffb84d]/12 p-3 ring-1 ring-[#ffb84d]/35">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[#ffb84d]" aria-hidden="true" />
      <div>
        <p className="font-semibold">These are demo words, not yours</p>
        <p className="mt-1 text-pretty text-foreground/80">Speech recognition was not set up when this edit was made, so the captions and graphics come from the sample script and nothing is trimmed.</p>
        <Button variant="secondary" size="sm" className="mt-2.5" onClick={() => setUi({ dialog: "settings", settingsPage: "Transcription" })}>Set up speech recognition</Button>
      </div>
    </div>
  );
}

/** What the panel shows when nothing is selected: settings for the whole video. */
export function SequencePanel() {
  const project = useProjectStore((state) => state.project)!;
  const origin = useProjectStore((state) => state.origin);
  const preset = getPreset(project.activePresetId);
  const style = captionSettings(preset, project.captionStyle);
  const setStyle = (patch: CaptionOverride) => editProject((p) => setCaptionStyle(p, patch), { mergeKey: `captions:${Object.keys(patch).join()}` });
  const { fps } = project;

  return (
    <>
      {origin?.transcript === "mock" ? <DemoNotice /> : null}
      <Section title="Video">
        <SelectRow label="Look" value={project.activePresetId} options={PRESETS.map((p) => ({ value: p.id, label: p.name }))} onChange={applyPreset} />
        <Row label="Frame">
          <Segmented label="Frame shape" className="flex-1" value={aspectOf(project)} onChange={(aspect: AspectRatio) => editProject((p) => setAspect(p, aspect))} options={(Object.keys(ASPECTS) as AspectRatio[]).map((value) => ({ value, label: value }))} />
        </Row>
        <Row label="Picture">
          <Segmented label="How the footage fits" className="flex-1" value={project.fit ?? "fill"} onChange={(fit) => editProject((p) => ({ ...p, fit: fit === "fill" ? undefined : fit }))} options={[{ value: "fill", label: "Fill the frame" }, { value: "fit", label: "Show all of it" }]} />
        </Row>
        {project.subject ? <Switch label="Follow the speaker" hint="Keeps whoever talks in the picture when it is cropped, and zooms towards them. A clip you frame yourself stays as you left it." checked={project.follow !== false} onChange={(on) => editProject((p) => ({ ...p, follow: on ? undefined : false }))} /> : null}
        <SelectRow label="Backdrop" value={project.backdrop ?? (project.fit === "fit" ? "blur" : "look")} options={BACKDROPS.map((value) => ({ value, label: BACKDROP_NAMES[value] }))} onChange={(backdrop) => editProject((p) => ({ ...p, backdrop }))} />
        <p className="text-xs text-pretty text-muted-foreground">The backdrop shows wherever the picture leaves room, such as beside a speaker layout.</p>
        <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5 pt-1">
          <dt className="text-muted-foreground">Size</dt><dd className="tabular">{project.width} × {project.height}, {fps} fps</dd>
          <dt className="text-muted-foreground">Length</dt><dd className="tabular">{formatClock(project.durationInFrames / fps)}</dd>
          <dt className="text-muted-foreground">Contents</dt><dd>{plural(project.aRollSegments.length, "clip")}, {plural(project.overlays.length, "graphic")}</dd>
        </dl>
      </Section>
      <Section title="Captions" actions={<Button variant="ghost" size="xs" onClick={() => openLibrary("captions")}>Browse</Button>} onReset={project.captionStyle ? () => editProject((p) => setCaptionStyle(p, null)) : undefined}>
        <SelectRow label="Style" value={style.mode} options={CAPTION_MODES.map((value) => ({ value, label: CAPTION_MODE_NAMES[value] }))} onChange={(mode) => setStyle({ mode })} />
        <NumberRow label="Size" value={(project.captionStyle?.scale ?? 1) * 100} min={40} max={250} suffix=" %" onChange={(scale) => setStyle({ scale: scale / 100 })} />
        <SliderRow label="Height" value={project.captionStyle?.position ?? 0.88} min={0.08} max={0.95} neutral={0.88} onChange={(position) => setStyle({ position })} />
        {style.mode === "word" ? null : <NumberRow label="Words at once" value={style.maxWords} min={1} max={10} step={0.1} onChange={(maxWords) => setStyle({ maxWords: Math.round(maxWords) })} />}
        <SelectRow label="Font" value={style.font} options={(["body", "heading", "numeric"] as const).map((value) => ({ value, label: FONT_NAMES[value] }))} onChange={(font) => setStyle({ font })} />
        <SelectRow label="Arrive with" value={style.enter} options={(["none", "fade", "pop", "rise", "blur", "slide"] as const).map((value) => ({ value, label: ENTER_NAMES[value] }))} onChange={(enter) => setStyle({ enter })} />
        <Switch label="Capitals" checked={style.uppercase} onChange={(uppercase) => setStyle({ uppercase })} />
        <Switch label="Make key words bigger" hint="Picks out numbers and the longest word of each phrase" checked={style.emphasis} onChange={(emphasis) => setStyle({ emphasis })} />
        {(project.speakers?.length ?? 0) > 0 ? <Switch label="Colour by speaker" hint="Set who is talking in the Transcript" checked={project.captionStyle?.bySpeaker ?? false} onChange={(bySpeaker) => setStyle({ bySpeaker })} /> : null}
        <ColorRow label="Text" value={project.captionStyle?.color} inherited={style.color} onChange={(color) => setStyle({ color })} />
        <ColorRow label="Highlight" value={project.captionStyle?.highlight} inherited={style.highlight} onChange={(highlight) => setStyle({ highlight })} />
        {origin && origin.words.length > 0 ? (
          <Button variant="secondary" size="sm" title="Discards edits you made to caption text" onClick={() => editProject((p) => rebuildCaptions(p, origin.words))}><RotateCcw aria-hidden="true" />Rewrite from the transcript</Button>
        ) : null}
      </Section>
      {origin && (origin.transcript !== "mock" || origin.notes.length > 0) ? (
        <Section title="First cut">
          {origin.transcript !== "mock" ? <p>{summary(origin.stats)} {directedBy(origin)}</p> : null}
          {origin.notes.map((note) => <p key={note} className="flex gap-2 text-xs text-pretty text-muted-foreground"><Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />{note}</p>)}
        </Section>
      ) : null}
      <p className="flex items-start gap-2 px-3 py-4 text-xs text-pretty text-muted-foreground"><Captions className="mt-px size-3.5 shrink-0" aria-hidden="true" />Select anything on the timeline or in the picture to edit it here.</p>
    </>
  );
}
