"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Field, SelectRow, SliderRow, Switch, TextField } from "@/components/bench/fields";
import { FilePicker } from "@/components/properties/content-form";
import { MusicTurns, trackName, withLength } from "@/components/properties/music-turns";
import { Control, PaletteContext } from "@/components/properties/motion-form";
import { PICTURE_AND_CLIP_FILES, PICTURE_FILES } from "@/components/properties/picture-list";
import { themeWith, ThemeRows } from "@/components/properties/sequence-panel";
import { editTemplate, putTemplateOn, setStandardTemplate } from "@/components/templates/actions";
import { TemplateFace } from "@/components/templates/template-face";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { sampleProject } from "@/data/sample-project";
import { useElementSize } from "@/hooks/use-element-size";
import { readVideoInfo } from "@/lib/client/api";
import { formatClock } from "@/lib/edl/time";
import { CAPTION_TEMPLATES, LOOK_NAMES, MUSIC, SOUNDS } from "@/lib/library/animations";
import { GRAPHICS } from "@/lib/library/graphics";
import { TRANSITION_NAMES } from "@/lib/library/transitions";
import { previewOf, shortTalk, type PreviewPart } from "@/lib/template/preview";
import { adaptLogo, adaptsLogo, BAR_LAYER, chapterCard, cornerLogo, cut, LOGO_LAYER, PART_KINDS, partOf, PROGRESS_LAYER, progressBar, sound, STARTERS, TEMPLATE_LAYERS, topicBar, type PartName, type Starter } from "@/lib/template/starters";
import { cn } from "@/lib/utils";
import { MainComposition } from "@/remotion/MainComposition";
import { graphicDef } from "@/remotion/graphics";
import { resolveParam } from "@/remotion/graphics/define";
import { getPreset, PRESETS } from "@/remotion/presets";
import { readableOn } from "@/remotion/readable";
import { themed } from "@/remotion/theme-of";
import { useProjectStore } from "@/store/project-store";
import { saveTemplate, useTemplates } from "@/store/template-store";
import { useUiStore } from "@/store/ui-store";
import type { BrandTemplate, TemplatePart } from "@/types/template";
import { LOOKS, TRANSITION_KINDS, type OverlayBlock, type OverlayOf, type Param, type TransitionKind } from "@/types/timeline";

const PAGES = ["Show", "Colours", "Intro", "Chapters", "On screen", "Talk", "Outro"] as const;
type Page = (typeof PAGES)[number];
type Change = (patch: Partial<BrandTemplate>) => void;

/** Puts a brand together: every choice is seen at once on a few seconds of talk. */
export function TemplateDialog() {
  const open = useUiStore((state) => state.template);
  const [asking, setAsking] = useState(false);
  const changed = useRef(false);
  const close = () => {
    setAsking(false);
    changed.current = false;
    editTemplate(null);
  };
  return (
    <Dialog open={open !== null} onOpenChange={(next) => { if (next) return; if (changed.current) setAsking(true); else close(); }}>
      <DialogContent className="flex h-[min(720px,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(70rem,calc(100%-1.5rem))]">
        <DialogTitle className="flex h-11 shrink-0 items-center border-b px-4 text-sm font-semibold">Brand template</DialogTitle>
        <DialogDescription className="sr-only">Logo, colours, intro, outro and everything else the videos of one show have in common</DialogDescription>
        {open ? <Editor key={open.id} start={open} asking={asking} onStay={() => setAsking(false)} onChanged={() => { changed.current = true; }} onClose={close} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Editor({ start, asking, onStay, onChanged, onClose }: { start: BrandTemplate; asking: boolean; onStay: () => void; onChanged: () => void; onClose: () => void }) {
  const [template, setTemplate] = useState(start);
  const [page, setPage] = useState<Page>("Show");
  const known = useTemplates((state) => state.templates.some((t) => t.id === start.id));
  const inVideo = useProjectStore((state) => state.project !== null) && typeof location !== "undefined" && location.pathname.startsWith("/editor");
  const standard = useTemplates((state) => state.standard === start.id);
  const [first, setFirst] = useState(standard);
  const change: Change = (patch) => {
    setTemplate((current) => ({ ...current, ...patch }));
    onChanged();
  };
  const save = (use: boolean) => {
    const named = { ...template, name: template.name.trim() || template.show.trim() || "My template", updatedAt: Date.now(), color: template.theme?.accent ?? getPreset(template.look).palette.accent };
    if (!saveTemplate(named)) return void toast.error("The browser has no room left for this template. Delete an old edit and try again.");
    if (first !== standard) setStandardTemplate(first ? named.id : null);
    onClose();
    if (use) putTemplateOn(named);
    else toast.success(`Saved “${named.name}”`);
  };
  const palette = useMemo(() => themed(getPreset(template.look), template.theme).palette, [template.look, template.theme]);
  return (
    <PaletteContext value={palette}>
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <Preview template={template} page={page} onPage={setPage} />
        <div className="flex min-h-0 flex-1 flex-col md:w-[22rem] md:flex-none md:border-l">
          <nav aria-label="Parts of the template" className="flex shrink-0 flex-wrap gap-0.5 border-b p-1.5">
            {PAGES.map((name) => <button key={name} type="button" aria-current={name === page} onClick={() => setPage(name)} className={cn("h-7 shrink-0 rounded-md px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring", name === page ? "bg-white/14 text-white" : "text-muted-foreground hover:bg-white/6 hover:text-foreground")}>{name}</button>)}
          </nav>
          <div key={page} className="thin-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {page === "Show" ? <ShowPage template={template} change={change} /> : null}
            {page === "Colours" ? <ColoursPage template={template} change={change} /> : null}
            {page === "Intro" ? <PartPage key="intro" where="intro" template={template} change={change} /> : null}
            {page === "Chapters" ? <PartPage key="chapter" where="chapter" template={template} change={change} /> : null}
            {page === "On screen" ? <ScreenPage template={template} change={change} /> : null}
            {page === "Talk" ? <TalkPage template={template} change={change} /> : null}
            {page === "Outro" ? <PartPage key="outro" where="outro" template={template} change={change} /> : null}
          </div>
        </div>
      </div>
      <div className="flex min-h-13 shrink-0 flex-wrap items-center gap-2 border-t px-4 py-2.5">
        {asking ? (
          <>
            <p role="alert" className="min-w-0 flex-1 text-pretty">Close without saving what you changed?</p>
            <Button variant="outline" onClick={onStay}>Keep editing</Button>
            <Button variant="destructive" onClick={onClose}>Discard</Button>
          </>
        ) : (
          <>
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={first} onChange={(event) => setFirst(event.target.checked)} className="size-4 accent-white" />Start new videos with this</label>
            <Button variant={inVideo ? "outline" : "default"} onClick={() => save(false)}>{known ? "Save" : "Save template"}</Button>
            {inVideo ? <Button onClick={() => save(true)}>Save and use here</Button> : null}
          </>
        )}
      </div>
    </PaletteContext>
  );
}

/* ------------------------------------------------------------------ */
/* Preview                                                             */
/* ------------------------------------------------------------------ */

/** Which part of the preview belongs to which page. */
const SHOWS: Record<Page, PreviewPart> = { Show: "intro", Colours: "intro", Intro: "intro", Chapters: "chapter", "On screen": "talk", Talk: "talk", Outro: "outro" };

function Preview({ template, page, onPage }: { template: BrandTemplate; page: Page; onPage: (page: Page) => void }) {
  const player = useRef<PlayerRef>(null);
  const [stage, size] = useElementSize<HTMLDivElement>();
  const [playing, setPlaying] = useState(false);
  // The open video itself, if there is one: nothing shows better how a template will look on it.
  const [talk] = useState(() => { const { project } = useProjectStore.getState(); return shortTalk(project && project.aRollSrc ? project : sampleProject(template.look)); });
  const [today] = useState(() => new Date());
  const { project, at, from } = useMemo(() => previewOf(template, talk, today), [template, talk, today]);
  const inputProps = useMemo(() => ({ project }), [project]);
  const { width, height, durationInFrames, fps } = project;
  const fit = size ? Math.min(size.width / width, size.height / height) : 0;
  const ready = fit > 0;
  const rest = at[SHOWS[page]] ?? at.talk;
  const resting = useRef(rest);
  useEffect(() => { resting.current = rest; }, [rest]);

  // Another page is about another moment, so the preview goes there.
  useEffect(() => {
    const current = player.current;
    if (!ready || !current) return;
    current.pause();
    current.seekTo(resting.current);
  }, [page, ready]);
  useEffect(() => {
    const current = player.current;
    if (!ready || !current) return;
    const [on, off] = [() => setPlaying(true), () => setPlaying(false)];
    current.addEventListener("play", on);
    current.addEventListener("pause", off);
    return () => {
      current.removeEventListener("play", on);
      current.removeEventListener("pause", off);
    };
  }, [ready]);

  const play = (event: React.MouseEvent) => {
    const current = player.current;
    if (!current) return;
    if (!playing) current.seekTo(from[SHOWS[page]] ?? from.talk ?? 0);
    current.toggle(event);
  };
  const marks: [Page, string, number][] = [
    ...(template.intro ? [["Intro", "Intro", template.intro.durationInFrames] as [Page, string, number]] : []),
    ["Talk", "The talk", talk.durationInFrames],
    ...(template.chapter ? [["Chapters", "Chapter", template.chapter.durationInFrames] as [Page, string, number]] : []),
    ...(template.outro ? [["Outro", "Outro", template.outro.durationInFrames] as [Page, string, number]] : []),
  ];
  return (
    <section aria-label="Preview" className="flex min-h-0 min-w-0 flex-col gap-2 bg-black/35 p-3 max-md:h-[38%] max-md:shrink-0 md:flex-1">
      <div ref={stage} className="relative min-h-0 flex-1">
        {ready ? (
          <div className="group/play absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden rounded-lg bg-black" style={{ width: Math.floor(width * fit), height: Math.floor(height * fit) }}>
            <Player ref={player} component={MainComposition} inputProps={inputProps} durationInFrames={durationInFrames} fps={fps} compositionWidth={width} compositionHeight={height} initialFrame={Math.min(rest, durationInFrames - 1)} clickToPlay={false} style={{ width: "100%", height: "100%" }} />
            <button type="button" onClick={play} aria-label={playing ? "Pause the preview" : "Play the preview"} className="absolute inset-0 flex items-end justify-start p-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
              <span className="flex size-9 items-center justify-center rounded-full bg-black/65 text-white">{playing ? <Pause className="size-4 fill-current" aria-hidden="true" /> : <Play className="size-4 translate-x-px fill-current" aria-hidden="true" />}</span>
            </button>
          </div>
        ) : null}
      </div>
      <div role="group" aria-label="Parts of the video" className="flex h-7 shrink-0 gap-1">
        {marks.map(([to, label, frames]) => {
          const on = SHOWS[page] === SHOWS[to];
          return <button key={label} type="button" aria-pressed={on} onClick={() => onPage(to)} style={{ flexGrow: Math.max(60, frames) }} className={cn("flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-white text-black" : "bg-white/8 text-muted-foreground hover:bg-white/14 hover:text-white")}><span className="truncate">{label}</span><span className="tabular opacity-85">{to === "Talk" ? "" : formatClock(frames / fps)}</span></button>;
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Pages                                                               */
/* ------------------------------------------------------------------ */

const Note = ({ children }: { children: ReactNode }) => <p className="text-xs text-pretty text-muted-foreground">{children}</p>;
const Heading = ({ children }: { children: ReactNode }) => <h3 className="pt-2 font-semibold text-white first:pt-0">{children}</h3>;

function ShowPage({ template, change }: { template: BrandTemplate; change: Change }) {
  const from = (starter: Starter) => {
    const { about: _about, name: _name, ...look } = starter;
    // Everything about how it looks, and nothing about whose it is.
    const ownMusic = template.music && !MUSIC.some((m) => m.src === template.music!.src) ? template.music : undefined;
    change({ captions: undefined, grade: undefined, intro: undefined, chapter: undefined, outro: undefined, names: undefined, cuts: undefined, ...look, music: ownMusic ?? look.music });
  };
  return (
    <>
      <TextField label="Name of the show" value={template.show} maxLength={80} placeholder="The Long Table" onChange={(show) => change({ show, ...(template.name === "" || template.name === template.show || STARTERS.some((s) => s.name === template.name) ? { name: show || template.name } : {}) })} />
      <Field label="Logo">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md p-1.5 ring-1 ring-white/12" style={{ background: template.theme?.background ?? getPreset(template.look).palette.background }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- someone's own logo, any shape, as it is */}
            {template.logo ? <img src={template.logo} alt="Your logo" className="max-h-full max-w-full object-contain" /> : <span className="text-[0.6875rem] opacity-80" style={{ color: readableOn(template.theme?.background ?? getPreset(template.look).palette.background) }}>None yet</span>}
          </span>
          <FilePicker accept={PICTURE_FILES} label="logo" hasFile={Boolean(template.logo)} onPicked={(logo) => change({ logo })} onRemove={() => change({ logo: "" })} />
        </div>
      </Field>
      <Note>A PNG with a clear background works best. Until there is one, the first letter of the show stands in.</Note>
      <div className="grid grid-cols-2 gap-2">
        <TextField label="Host" value={template.host?.name ?? ""} maxLength={60} placeholder="Optional" onChange={(name) => change({ host: name || template.host?.role ? { name, role: template.host?.role ?? "" } : undefined })} />
        <TextField label="What they do" value={template.host?.role ?? ""} maxLength={80} placeholder="Host" onChange={(role) => change({ host: role || template.host?.name ? { name: template.host?.name ?? "", role } : undefined })} />
      </div>
      <TextField label="Name of this template" value={template.name} maxLength={60} onChange={(name) => change({ name })} />
      <Heading>Start from</Heading>
      <Note>Sets the look, the intro, the outro and the rest. Your name, logo and host stay.</Note>
      <div className="grid grid-cols-2 gap-2">
        {STARTERS.map((starter) => (
          <button key={starter.name} type="button" title={starter.about} onClick={() => from(starter)} className="min-w-0 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <TemplateFace template={{ ...starter, logo: template.logo, show: template.show }} className="aspect-video w-full rounded-lg ring-1 ring-white/12 hover:ring-white/55" />
            <span className="mt-1 block truncate px-0.5 text-xs text-muted-foreground">{starter.name}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function ColoursPage({ template, change }: { template: BrandTemplate; change: Change }) {
  return (
    <>
      <SelectRow label="Look" value={template.look} options={PRESETS.map((p) => ({ value: p.id, label: p.name }))} onChange={(look) => change({ look })} />
      <ThemeRows look={getPreset(template.look)} value={template.theme} onChange={(patch) => change({ theme: themeWith(template.theme, patch) })} />
      <Note>These go through everything: the intro and outro, captions, name straps, and every graphic you add later.</Note>
      {template.theme ? <Button variant="ghost" size="sm" onClick={() => change({ theme: undefined })}>Use the look’s own</Button> : null}
    </>
  );
}

/** Filled in by the template itself, so nobody is asked for them twice. */
const FILLED = new Set(["image", "show", "title", "cover"]);
const NAMED = new Set(["logo_reveal", "logo_bug"]);

/** The controls of one graphic in a template. */
function PieceControls({ piece, onChange }: { piece: OverlayOf<"motion">; onChange: (piece: OverlayOf<"motion">) => void }) {
  const { kind, params } = piece.props;
  const def = graphicDef(kind);
  if (!def) return null;
  const set = (key: string, value: Param) => onChange({ ...piece, props: { kind, params: { ...params, [key]: value } } });
  return Object.entries(def.fields)
    .filter(([key]) => !FILLED.has(key) && !(key === "name" && NAMED.has(kind)))
    .map(([key, spec]) => <Control key={`${kind}-${key}`} spec={spec} value={resolveParam(spec, params[key])} onChange={(value) => set(key, value)} />);
}

const NONE = "none";
const transitionOptions = [{ value: NONE, label: "A plain cut" }, ...TRANSITION_KINDS.map((value) => ({ value: value as string, label: TRANSITION_NAMES[value] }))];
const soundOptions = [{ value: NONE, label: "No sound" }, ...SOUNDS.map((s) => ({ value: s.id, label: s.name }))];
const isMotion = (block: OverlayBlock | undefined): block is OverlayOf<"motion"> => block?.type === "motion";

const PART_WORDS: Record<PartName, { label: string; none: string; seconds: number; transition: string; without: string }> = {
  intro: { label: "Opens with", none: "No intro", seconds: 4, transition: "Into the talk", without: "The video starts with the first words of the talk." },
  chapter: { label: "Card", none: "No cards", seconds: 2.4, transition: "In and out", without: "Chapters start without a card. They still name themselves in the topic bar and in the list for the description." },
  outro: { label: "Ends with", none: "No outro", seconds: 7, transition: "Out of the talk", without: "The video ends with the last words of the talk." },
};

function PartPage({ where, template, change }: { where: PartName; template: BrandTemplate; change: Change }) {
  const part = template[where];
  const [main, ...others] = part?.overlays ?? [];
  const words = PART_WORDS[where];
  const kinds: readonly (readonly [string, string])[] = PART_KINDS[where];
  const chosen = !part ? NONE : isMotion(main) && kinds.some(([kind]) => kind === main.props.kind) ? main.props.kind : main?.type === "media" ? "file" : "custom";
  const set = (patch: Partial<TemplatePart>) => part && change({ [where]: { ...part, ...patch } });
  const withMain = (block: OverlayBlock) => set({ overlays: [block, ...others] });
  const choose = (value: string) => {
    if (value === NONE) return change({ [where]: undefined });
    if (value === "custom") return;
    const transition = part?.transition ?? cut("depth_push", 24, { direction: "up" });
    const seconds = part ? part.durationInFrames / 30 : words.seconds;
    if (value === "file") {
      const durationInFrames = Math.round(seconds * 30);
      return change({ [where]: { durationInFrames, still: {}, overlays: [{ id: "file", type: "media", placement: "center", props: { kind: "video", fit: "full", width: 1, volume: 1 }, layer: "brand", startFrame: 0, durationInFrames }], audio: [], transition } });
    }
    change({ [where]: (where === "chapter" ? chapterCard : partOf)(value, {}, seconds, { sounds: part?.audio, transition }) });
  };
  const length = (seconds: number) => {
    if (!part) return;
    const durationInFrames = Math.round(seconds * 30);
    // What ran to the end keeps running to the end.
    set({ durationInFrames, overlays: part.overlays.map((o) => (o.startFrame + o.durationInFrames >= part.durationInFrames - 2 ? { ...o, durationInFrames: Math.max(6, durationInFrames - o.startFrame) } : o)) });
  };
  return (
    <>
      {where === "chapter" ? <Note>A short card in front of every chapter, with its title on it. Name chapters on the timeline, or let “Shorten” do it.</Note> : null}
      <SelectRow label={words.label} value={chosen} onChange={choose} options={[{ value: NONE, label: words.none }, ...kinds.map(([value, label]) => ({ value: value as string, label })), { value: "file", label: "Your own video or picture" }, ...(chosen === "custom" ? [{ value: "custom", label: "As made in the editor" }] : [])]} />
      {part ? <SliderRow label="Lasts" value={part.durationInFrames / 30} min={1} max={chosen === "file" ? 60 : 20} step={0.1} neutral={words.seconds} scale={1} precision={1} suffix=" s" onChange={length} /> : null}
      {part && isMotion(main) && chosen !== "custom" ? <PieceControls piece={main} onChange={withMain} /> : null}
      {part && main?.type === "media" ? (
        <>
          <FilePicker
            accept={PICTURE_AND_CLIP_FILES}
            label="file"
            hasFile={Boolean(main.props.src)}
            onPicked={(src, file) => {
              const video = file.type.startsWith("video/");
              withMain({ ...main, props: { ...main.props, src, kind: video ? "video" : "image" } });
              if (!video) return;
              const url = URL.createObjectURL(file);
              void readVideoInfo(url).then(({ durationInSeconds }) => {
                const durationInFrames = Math.max(30, Math.min(1800, Math.round(durationInSeconds * 30)));
                change({ [where]: { ...part, durationInFrames, overlays: [{ ...main, durationInFrames, props: { ...main.props, src, kind: "video" } }, ...others] } });
              }).catch(() => undefined).finally(() => URL.revokeObjectURL(url));
            }}
            onRemove={() => withMain({ ...main, props: { ...main.props, src: undefined } })}
          />
          {main.props.kind === "video" ? <SliderRow label="Its sound" value={main.props.volume ?? 0} min={0} max={1} neutral={1} suffix="%" onChange={(volume) => withMain({ ...main, props: { ...main.props, volume } })} /> : null}
        </>
      ) : null}
      {chosen === "custom" ? <Note>This part was put together on the timeline. Put the template on a video, change it there, and save that video as a template again.</Note> : null}
      {part ? (
        <>
          <Heading>Around it</Heading>
          <SelectRow label="Sound" value={SOUNDS.find((s) => s.src === part.audio[0]?.src)?.id ?? NONE} options={soundOptions} onChange={(id) => set({ audio: id === NONE ? [] : [sound(id, 0.05, 0.8), ...part.audio.slice(1)] })} />
          <SelectRow label={words.transition} value={part.transition?.kind ?? NONE} options={transitionOptions} onChange={(kind) => set({ transition: kind === NONE ? undefined : cut(kind as TransitionKind, 28, kind === "stinger" ? { image: "{logo}", durationInFrames: 40 } : {}) })} />
          <Note>In any text, {"{title}"} becomes the title of the video, {"{show}"} the show, {"{host}"} the host and {"{date}"} the day it was made{where === "chapter" ? <>. On these cards, {"{chapter}"} is the title of the chapter and {"{number}"} its number</> : null}.</Note>
        </>
      ) : <Note>{words.without}</Note>}
    </>
  );
}

function ScreenPage({ template, change }: { template: BrandTemplate; change: Change }) {
  const { lasting, layers } = template;
  const piece = (kind: string) => lasting.find((o): o is OverlayOf<"motion"> => isMotion(o) && o.props.kind === kind);
  const replace = (next: OverlayBlock) => change({ lasting: lasting.map((o) => (o.id === next.id ? next : o)) });
  const toggle = (kind: string, make: () => OverlayBlock, layer = TEMPLATE_LAYERS[0]) => (on: boolean) =>
    change({ lasting: on ? [...lasting, make()] : lasting.filter((o) => !(isMotion(o) && o.props.kind === kind)), layers: layers.some((l) => l.id === layer.id) ? layers : [...layers, layer] });
  const parts: [kind: string, label: string, hint: string, make: () => OverlayBlock, layer?: typeof BAR_LAYER][] = [
    ["logo_bug", "Logo", "Stays in its place for the whole talk", cornerLogo, LOGO_LAYER],
    ["topic_bar", "Topic bar", "The show and the subject, along an edge", topicBar, BAR_LAYER],
    ["progress_bar", "Progress bar", "How far the video has got", progressBar, PROGRESS_LAYER],
  ];
  return parts.map(([kind, label, hint, make, layer]) => {
    const block = piece(kind);
    return (
      <section key={kind} aria-label={label} className="space-y-3 border-b pb-3 last:border-b-0">
        <Switch label={label} hint={hint} checked={block !== undefined} onChange={toggle(kind, make, layer)} />
        {block && kind === "logo_bug" && block.layer === LOGO_LAYER.id ? <Switch label="Adapt to the picture" hint="For a white logo: it turns dark on pale ground" checked={adaptsLogo(layers)} onChange={(on) => change({ layers: adaptLogo(layers, on), lasting: lasting.map((o) => (o.id === block.id && isMotion(o) ? { ...o, props: { ...o.props, params: { ...o.props.params, ...(on ? { shadow: 0, plate: "none", ink: "white" } : { shadow: 0.45 }) } } } : o)) })} /> : null}
        {block ? <PieceControls piece={block} onChange={replace} /> : null}
      </section>
    );
  });
}

const STRAPS = GRAPHICS.flatMap((g) => (g.block.type === "lower_third" && g.block.props.design ? [{ value: g.block.props.design as string, label: g.name }] : []));

function TalkPage({ template, change }: { template: BrandTemplate; change: Change }) {
  const caption = CAPTION_TEMPLATES.find((c) => JSON.stringify(c.style ?? null) === JSON.stringify(template.captions ?? null));
  const { names, cuts, music } = template;
  return (
    <>
      <SelectRow label="Captions" value={caption?.id ?? "own"} options={[...(caption ? [] : [{ value: "own", label: "This template’s own" }]), ...CAPTION_TEMPLATES.map((c) => ({ value: c.id, label: c.name }))]} onChange={(id) => { const next = CAPTION_TEMPLATES.find((c) => c.id === id); if (next) change({ captions: next.style ?? undefined }); }} />
      <SelectRow label="Footage" value={template.grade ?? "none"} options={LOOKS.map((value) => ({ value, label: LOOK_NAMES[value] }))} onChange={(grade) => change({ grade: grade === "none" ? undefined : grade })} />
      <Heading>Name straps</Heading>
      <SelectRow label="Design" value={names?.design ?? NONE} options={[{ value: NONE, label: "No name straps" }, ...STRAPS]} onChange={(design) => change({ names: design === NONE ? undefined : { seconds: 4, placement: "left", ...names, design: design as NonNullable<typeof names>["design"] } })} />
      {names ? <SliderRow label="Each lasts" value={names.seconds} min={1} max={12} step={0.5} neutral={4} scale={1} precision={1} suffix=" s" onChange={(seconds) => change({ names: { ...names, seconds } })} /> : null}
      <Note>Everyone who has a name in the transcript gets one, the first time they speak.</Note>
      <Heading>Cuts</Heading>
      <SelectRow label="Transition" value={cuts?.transition.kind ?? NONE} options={transitionOptions} onChange={(kind) => change({ cuts: kind === NONE ? undefined : { every: cuts?.every ?? 3, transition: cut(kind as TransitionKind, kind === "stinger" ? 40 : 22, kind === "stinger" ? { image: "{logo}" } : {}) } })} />
      {cuts ? <SliderRow label="On every" value={cuts.every} min={1} max={12} step={1} neutral={3} scale={1} suffix={cuts.every === 1 ? " cut" : ". cut"} onChange={(every) => change({ cuts: { ...cuts, every } })} /> : null}
      <Heading>Music</Heading>
      <MusicRows music={music} change={change} />
    </>
  );
}

function MusicRows({ music, change }: { music: BrandTemplate["music"]; change: Change }) {
  const bed = (src: string, name: string, frames: number, volume: number): NonNullable<BrandTemplate["music"]> => ({ id: "music", name, src, layer: "brand-music", startFrame: 0, durationInFrames: frames, sourceStartFrame: 0, sourceDurationInFrames: frames, volume, fadeInFrames: 30, fadeOutFrames: 60, duck: true, repeat: true });
  const known = MUSIC.find((m) => m.src === music?.src);
  return (
    <>
      <SelectRow label="Under it" value={known?.id ?? (music ? "own" : NONE)} options={[{ value: NONE, label: "No music" }, ...MUSIC.map((m) => ({ value: m.id, label: m.name })), ...(music && !known ? [{ value: "own", label: music.name }] : [])]} onChange={(id) => { const next = MUSIC.find((m) => m.id === id); if (next) change({ music: { ...bed(next.src, next.name, next.frames, next.volume), turns: music?.turns } }); else if (id === NONE) change({ music: undefined }); }} />
      <FilePicker accept="audio/*,.mp3,.wav,.m4a,.ogg" label="track" hasFile={Boolean(music && !known)} onRemove={() => change({ music: undefined })} onPicked={(src, file) => withLength(file, (frames) => change({ music: { ...bed(src, trackName(file), frames, 0.35), turns: music?.turns } }))} />
      {music ? <SliderRow label="Volume" value={music.volume} min={0} max={1} neutral={0.35} suffix="%" onChange={(volume) => change({ music: { ...music, volume } })} /> : null}
      {music ? <MusicTurns block={music} onChange={(turns) => change({ music: { ...music, turns } })} /> : null}
      {music ? <Note>It starts over when it ends, and goes quiet while someone is speaking.</Note> : null}
    </>
  );
}
