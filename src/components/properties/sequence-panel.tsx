"use client";

import { Captions, Info, RotateCcw, TriangleAlert } from "lucide-react";
import { ColorRow, Row, Section, Segmented, SelectRow, SliderRow, Switch } from "@/components/bench/fields";
import { CaptionStyle } from "@/components/properties/caption-style";
import { FlowSection } from "@/components/properties/flow-section";
import { TypefaceRow } from "@/components/properties/typeface-row";
import { Button } from "@/components/ui/button";
import { ASPECTS, aspectOf, rebuildCaptions, setAspect, type AspectRatio } from "@/lib/edl/edit";
import { formatClock } from "@/lib/edl/time";
import { getPreset, PRESETS } from "@/remotion/presets";
import { editProject, useProjectStore, type EditOrigin } from "@/store/project-store";
import { applyPreset } from "@/components/studio/actions";
import { setUi } from "@/store/ui-store";
import { BACKDROPS, type Backdrop, type PresetTheme, type ThemeOverride } from "@/types/timeline";

const BACKDROP_NAMES: Record<Backdrop, string> = { look: "From the look", blur: "Blurred video", aurora: "Aurora", grid: "Grid floor", dots: "Dot wave", dither: "Dithered hills", waves: "Floating shapes" };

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
        <Button variant="secondary" size="sm" className="mt-2.5" onClick={() => setUi({ dialog: "settings", settingsPage: "Keys and models", settingsJob: "listen" })}>Set up speech recognition</Button>
      </div>
    </div>
  );
}

const COLOURS: readonly (readonly [key: "accent" | "second" | "background" | "surface" | "text", label: string])[] = [["accent", "Main"], ["second", "Second"], ["background", "Ground"], ["surface", "Cards"], ["text", "Text"]];

/** Own colours and typefaces on top of a look. The brand templates use the same rows. */
export function ThemeRows({ look, value, onChange }: { look: PresetTheme; value: ThemeOverride | undefined; onChange: (patch: Partial<ThemeOverride>, field: string) => void }) {
  return (
    <>
      {COLOURS.map(([key, label]) => <ColorRow key={key} label={label} value={value?.[key]} inherited={look.palette[key] ?? look.palette.accent} from={key === "second" && !look.palette.second ? "Same as main" : "From the look"} onChange={(color) => onChange({ [key]: color }, key)} />)}
      <TypefaceRow label="Headings" value={value?.heading} onChange={(heading) => onChange({ heading }, "heading")} />
      <TypefaceRow label="Text" value={value?.body} onChange={(body) => onChange({ body }, "body")} />
      <SliderRow label="Corners" value={value?.corners ?? look.card.radius} min={0} max={80} step={1} neutral={look.card.radius} scale={1} onChange={(corners) => onChange({ corners }, "corners")} />
    </>
  );
}
/** Without the settings that were cleared, and nothing at all when none is left. */
export const themeWith = (theme: ThemeOverride | undefined, patch: Partial<ThemeOverride>): ThemeOverride | undefined => {
  const next = Object.fromEntries(Object.entries({ ...theme, ...patch }).filter(([, value]) => value !== undefined));
  return Object.keys(next).length > 0 ? next : undefined;
};

/** What the panel shows when nothing is selected: settings for the whole video. */
export function SequencePanel() {
  const project = useProjectStore((state) => state.project)!;
  const origin = useProjectStore((state) => state.origin);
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
      <FlowSection />
      <Section title="Your colours and type" startFolded onReset={project.theme ? () => editProject((p) => ({ ...p, theme: undefined }), { label: "Went back to the look’s own colours" }) : undefined}>
        <ThemeRows look={getPreset(project.activePresetId)} value={project.theme} onChange={(patch, field) => editProject((p) => ({ ...p, theme: themeWith(p.theme, patch) }), { mergeKey: `theme:${field}`, label: "Changed the video’s colours and type" })} />
        <p className="text-xs text-pretty text-muted-foreground">They go through everything in the video: graphics, captions, titles and transitions. A brand template can carry them to other videos.</p>
      </Section>
      <CaptionStyle>
        {origin && origin.words.length > 0 ? (
          <Button variant="secondary" size="sm" title="Discards edits you made to caption text" onClick={() => editProject((p) => rebuildCaptions(p, origin.words))}><RotateCcw aria-hidden="true" />Rewrite from the transcript</Button>
        ) : null}
      </CaptionStyle>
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
