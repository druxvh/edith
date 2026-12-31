"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { ExternalLink, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Field, Segmented, SelectRow, SliderRow, Switch, ColorRow } from "@/components/bench/fields";
import { linkPicture } from "@/components/directions/direction-face";
import { LineList, PickList } from "@/components/directions/pick-list";
import { Numbers, RhythmStrip } from "@/components/directions/rhythm-strip";
import { Swatches } from "@/components/directions/study-view";
import { themeWith, ThemeRows } from "@/components/properties/sequence-panel";
import { Button } from "@/components/ui/button";
import { sampleProject } from "@/data/sample-project";
import { useElementSize } from "@/hooks/use-element-size";
import { footageOf } from "@/lib/client/footage";
import { cutStretches } from "@/lib/chat/apply";
import { followDirection } from "@/lib/direction/apply";
import type { Still } from "@/lib/direction/stills";
import { factLines } from "@/lib/direction/words";
import { DEFAULT_FLOW, JOIN_NAMES } from "@/lib/edl/flow";
import { STAGE_NAMES } from "@/lib/edl/stage";
import { formatClock } from "@/lib/edl/time";
import { CAPTION_MODE_NAMES, CAPTION_TEMPLATES, LOOK_NAMES, MOVE_NAMES, MUSIC } from "@/lib/library/animations";
import { TRANSITION_NAMES } from "@/lib/library/transitions";
import { cn } from "@/lib/utils";
import { MainComposition } from "@/remotion/MainComposition";
import { MOTION_GRAPHICS } from "@/remotion/graphics";
import { getPreset, PRESETS } from "@/remotion/presets";
import { useProjectStore } from "@/store/project-store";
import type { EditDirection, Manual, Part, Reference } from "@/types/direction";
import { CAMERA_MOVES, CAPTION_MODES, JOINS, LOOKS, STAGES, TRANSITION_KINDS, type TimelineProject } from "@/types/timeline";

const PAGES = ["Feel", "Rhythm", "Captions", "Graphics", "Sound", "Rules"] as const;
type Page = (typeof PAGES)[number];
/** Every page but the last is a part that can be left out. */
const partOf = (page: Page): Part | null => (page === "Rules" ? null : (page.toLowerCase() as Part));
type Change = (patch: Partial<EditDirection>) => void;

/** A direction laid out: what it was taken from, what it makes of a video, and every choice in between. */
export function Board({ direction, onChange }: { direction: EditDirection; onChange: Change }) {
  const [page, setPage] = useState<Page>("Feel");
  const set = (patch: Partial<Manual>) => onChange({ manual: { ...direction.manual, ...patch } });
  const part = partOf(page);
  const uses = (p: Part | null) => p === null || direction.parts.includes(p);
  return (
    <div className="flex min-h-0 flex-1 max-md:flex-col">
      <Stage direction={direction} />
      <div className="flex min-h-0 flex-1 flex-col md:w-[22rem] md:flex-none md:border-l">
        <div className="shrink-0 px-4 pt-3 pb-2">
          <input value={direction.name} maxLength={60} aria-label="Name of the direction" placeholder="Name it" onChange={(event) => onChange({ name: event.target.value })} className="w-full truncate rounded-md bg-transparent font-(family-name:--font-wordmark) text-[1.5rem] leading-tight tracking-[-0.01em] text-white italic outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
          <textarea value={direction.summary} maxLength={900} rows={3} aria-label="What it feels like" placeholder="What it feels like, in a sentence or two" onChange={(event) => onChange({ summary: event.target.value })} className="thin-scroll mt-1 w-full resize-none rounded-md bg-transparent leading-snug text-pretty text-foreground/85 outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
        </div>
        <nav aria-label="Parts of the direction" className="flex shrink-0 flex-wrap gap-px border-y p-1.5">
          {PAGES.map((name) => <button key={name} type="button" aria-current={name === page} onClick={() => setPage(name)} className={cn("h-7 flex-1 rounded-md px-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring", name === page ? "bg-white/12 text-white" : "text-muted-foreground hover:bg-white/6 hover:text-foreground", !uses(partOf(name)) && "line-through opacity-60")}>{name}</button>)}
        </nav>
        <div key={page} className="thin-scroll @container min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {part ? <div className="border-b border-line pb-3"><Switch label="Follow this part" hint={uses(part) ? undefined : "Left out. Videos keep what they have."} checked={uses(part)} onChange={(on) => onChange({ parts: on ? [...direction.parts, part] : direction.parts.filter((p) => p !== part) })} /></div> : null}
          <fieldset disabled={!uses(part)} className="min-w-0 space-y-3 disabled:pointer-events-none disabled:opacity-40">
            {page === "Feel" ? <Feel manual={direction.manual} set={set} /> : null}
            {page === "Rhythm" ? <Rhythm manual={direction.manual} set={set} /> : null}
            {page === "Captions" ? <CaptionsPage manual={direction.manual} set={set} /> : null}
            {page === "Graphics" ? <Graphics manual={direction.manual} set={set} /> : null}
            {page === "Sound" ? <Sound manual={direction.manual} set={set} /> : null}
          </fieldset>
          {page === "Rules" ? <Rules direction={direction} onChange={onChange} /> : null}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* What it is, and what it makes                                       */
/* ------------------------------------------------------------------ */

const SECONDS = 12;
/** The liveliest few seconds of a video, to try a direction on. */
function excerpt(project: TimelineProject): TimelineProject {
  const length = SECONDS * project.fps;
  if (project.durationInFrames <= length * 1.2) return project;
  const events = [...project.overlays.filter((o) => !o.lasts).map((o) => o.startFrame), ...project.transitions.flatMap((t) => project.aRollSegments.find((s) => s.id === t.toSegmentId)?.startFrame ?? [])];
  let best = { from: 0, score: -1 };
  for (let from = 0; from + length <= project.durationInFrames; from += project.fps) {
    const score = events.filter((frame) => frame >= from + 6 && frame < from + length - project.fps).length;
    if (score > best.score) best = { from, score };
  }
  try {
    return cutStretches(project, [[0, best.from], [best.from + length, project.durationInFrames]]);
  } catch {
    return project;
  }
}

/** Where each still of a reference came from. */
interface Shown { src: string; at?: number; reference: Reference; what?: string }

function Stage({ direction }: { direction: EditDirection }) {
  const shown = useMemo(() => direction.references.flatMap((reference): Shown[] => {
    if (reference.frames.length === 0) { const src = linkPicture(reference.url); return src ? [{ src, reference }] : []; }
    // What was noticed is told by the still nearest to it.
    const told = new Map<number, string>();
    for (const m of reference.moments) {
      const nearest = m.at === undefined ? 0 : reference.frames.reduce((best, f, i) => (Math.abs((f.at ?? 0) - m.at!) < Math.abs((reference.frames[best].at ?? 0) - m.at!) ? i : best), 0);
      if (!told.has(nearest)) told.set(nearest, m.what);
    }
    return reference.frames.map((frame, i) => ({ ...frame, reference, ...(told.has(i) && { what: told.get(i) }) }));
  }), [direction.references]);
  const [mode, setMode] = useState<"theirs" | "yours">("theirs");
  const [index, setIndex] = useState(() => Math.max(0, shown.findIndex((s) => s.what)));
  const now = shown[Math.min(index, shown.length - 1)];
  const reference = now?.reference ?? direction.references[0];
  const measured = reference?.measured;
  const both = shown.length > 0;
  const seeing = both ? mode : "yours";
  return (
    <section aria-label="Reference and result" className="flex min-h-0 min-w-0 flex-col gap-2.5 bg-black/35 p-3 max-md:h-[46%] max-md:shrink-0 md:flex-1">
      <div className="relative min-h-0 flex-1">
        {seeing === "theirs" && now ? (
          <div className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-lg bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element -- a still the app has stored itself */}
            <img key={now.src} src={now.src} alt={now.what ?? `A still from “${reference.name}”`} className="max-h-full max-w-full animate-in object-contain duration-200 fade-in-0" />
            {now.what ? <p className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/90 to-transparent px-4 pt-10 pb-3 pl-28 text-right text-pretty text-white">{now.at !== undefined ? <span className="mr-2 font-mono text-xs text-white/70 tabular">{formatClock(now.at)}</span> : null}{now.what}</p> : null}
            {reference.url ? <a href={reference.url} target="_blank" rel="noreferrer" className="absolute top-2.5 right-2.5 flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-xs text-white outline-none hover:bg-black focus-visible:ring-2 focus-visible:ring-ring">Watch it on YouTube<ExternalLink className="size-3" aria-hidden="true" /></a> : null}
          </div>
        ) : <Yours direction={direction} />}
        {both ? <Segmented label="Show" className="absolute bottom-2.5 left-2.5 w-24 bg-black/80 [&>button]:px-1" value={mode} onChange={setMode} options={[{ value: "theirs", label: "Theirs" }, { value: "yours", label: "Yours" }]} /> : null}
      </div>
      {shown.length > 1 ? (
        <ul className="thin-scroll flex h-11 shrink-0 gap-1 overflow-x-auto" aria-label="Stills">
          {shown.map((s, i) => (
            <li key={s.src} className="h-full shrink-0">
              <button type="button" aria-pressed={mode === "theirs" && i === index} aria-label={`Still ${i + 1}${s.at !== undefined ? ` at ${formatClock(s.at)}` : ""}${s.what ? `, ${s.what}` : ""}`} title={s.what} onClick={() => { setIndex(i); setMode("theirs"); }} className={cn("relative h-full overflow-hidden rounded-md opacity-65 outline-none hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring", mode === "theirs" && i === index && "opacity-100 ring-2 ring-white ring-inset")}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a still the app has stored itself */}
                <img src={s.src} alt="" className="h-full w-auto" />
                {s.what ? <span className="absolute top-1 right-1 size-1.5 rounded-full bg-white shadow" aria-hidden="true" /> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {measured ? (
        <div className="shrink-0 space-y-2.5 max-md:hidden">
          {measured.shots.length > 1 ? <RhythmStrip measured={measured} onPick={(at) => { const near = shown.reduce((best, s, i) => (s.reference === reference && Math.abs((s.at ?? 0) - at) < Math.abs((shown[best].at ?? 0) - at) ? i : best), index); setIndex(near); setMode("theirs"); }} /> : null}
          <div className="grid items-end gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]">
            {measured.shots.length > 0 ? <Numbers measured={measured} /> : <p className="text-xs text-pretty text-muted-foreground">{factLines(measured).join(" ")}</p>}
            <Swatches colours={measured.palette} className="h-7" />
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** The direction on a few seconds of the open video, or of the sample when none is open. */
function Yours({ direction: { manual, parts } }: { direction: EditDirection }) {
  const player = useRef<PlayerRef>(null);
  const [stage, size] = useElementSize<HTMLDivElement>();
  const [playing, setPlaying] = useState(false);
  const [talk] = useState(() => { const { project } = useProjectStore.getState(); return excerpt(project?.aRollSrc ? project : sampleProject(manual.look)); });
  const [footage, setFootage] = useState<Still[]>([]);
  useEffect(() => { let live = true; void footageOf(talk).then((stills) => live && setFootage(stills)); return () => { live = false; }; }, [talk]);
  const project = useMemo(() => { let n = 0; return followDirection(talk, { manual, parts }, { newId: (prefix) => `${prefix}-d${n++}`, footage }); }, [talk, manual, parts, footage]);
  const inputProps = useMemo(() => ({ project }), [project]);
  const { width, height, durationInFrames, fps } = project;
  const fit = size ? Math.min(size.width / width, size.height / height) : 0;
  const ready = fit > 0;
  const still = useMemo(() => { const first = talk.overlays.filter((o) => !o.lasts && o.type !== "adjustment").sort((a, b) => a.startFrame - b.startFrame)[0]; return Math.min(talk.durationInFrames - 1, first ? first.startFrame + Math.round(Math.min(first.durationInFrames * 0.6, talk.fps * 1.6)) : Math.round(talk.fps * 2)); }, [talk]);
  useEffect(() => {
    const current = player.current;
    if (!ready || !current) return;
    const [on, off] = [() => setPlaying(true), () => setPlaying(false)];
    current.addEventListener("play", on);
    current.addEventListener("pause", off);
    return () => { current.removeEventListener("play", on); current.removeEventListener("pause", off); };
  }, [ready]);
  return (
    <div ref={stage} className="absolute inset-0">
      {ready ? (
        <div className="absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden rounded-lg bg-black" style={{ width: Math.floor(width * fit), height: Math.floor(height * fit) }}>
          <Player ref={player} component={MainComposition} inputProps={inputProps} durationInFrames={durationInFrames} fps={fps} compositionWidth={width} compositionHeight={height} initialFrame={still} loop clickToPlay={false} style={{ width: "100%", height: "100%" }} />
          <button type="button" onClick={(event) => player.current?.toggle(event)} aria-label={playing ? "Pause" : "Play what it makes of your video"} className="absolute inset-0 flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
            <span className={cn("flex size-12 items-center justify-center rounded-full bg-black/65 text-white transition-opacity", playing && "opacity-0")}>{playing ? <Pause className="size-5 fill-current" aria-hidden="true" /> : <Play className="size-5 translate-x-px fill-current" aria-hidden="true" />}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The choices                                                         */
/* ------------------------------------------------------------------ */

interface PageProps { manual: Manual; set: (patch: Partial<Manual>) => void }
const Note = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-pretty text-muted-foreground">{children}</p>;
const Heading = ({ children }: { children: React.ReactNode }) => <h3 className="pt-2 font-semibold text-white first:pt-0">{children}</h3>;

function Feel({ manual, set }: PageProps) {
  const { colour } = manual;
  const look = getPreset(manual.look);
  const tint = (patch: Partial<Manual["colour"]>) => set({ colour: { ...colour, ...patch } });
  return (
    <>
      <SelectRow label="Look" value={manual.look} options={PRESETS.map((p) => ({ value: p.id, label: p.name }))} onChange={(value) => set({ look: value })} />
      <ThemeRows look={look} value={manual.theme} onChange={(patch) => set({ theme: themeWith(manual.theme, patch) })} />
      <Heading>Footage</Heading>
      {colour.tone ? <><SliderRow label="Match colour" value={colour.match} min={0} max={1} neutral={0.6} suffix="%" onChange={(match) => tint({ match })} /><Note>Brings the light and colour of your recording towards the reference.</Note></> : null}
      <SelectRow label="Colour look" value={colour.look} options={LOOKS.map((value) => ({ value, label: LOOK_NAMES[value] }))} onChange={(value) => tint({ look: value })} />
      {colour.look === "none" ? null : <SliderRow label="How much" value={colour.amount} min={0} max={1} neutral={0.7} suffix="%" onChange={(amount) => tint({ amount })} />}
      <SliderRow label="Film grain" value={colour.grain} min={0} max={1} suffix="%" onChange={(grain) => tint({ grain })} />
      <SliderRow label="Dark edges" value={colour.vignette} min={0} max={1} suffix="%" onChange={(vignette) => tint({ vignette })} />
      <SliderRow label="Cinema bars" value={manual.bars} min={0} max={0.2} step={0.005} suffix="%" onChange={(bars) => set({ bars })} />
    </>
  );
}

const JOIN_OPTIONS = JOINS.map((value) => ({ value, label: JOIN_NAMES[value] }));
const TRANSITION_OPTIONS = TRANSITION_KINDS.map((value) => ({ value, label: TRANSITION_NAMES[value] }));
const MOVE_OPTIONS = CAMERA_MOVES.filter((m) => m !== "none").map((value) => ({ value, label: MOVE_NAMES[value] }));

function Rhythm({ manual, set }: PageProps) {
  const { camera, transitions } = manual;
  const flow = manual.flow ?? { ...DEFAULT_FLOW, jump: "cut" as const, change: "cut" as const, push: 0 };
  const join = (patch: Partial<typeof flow>) => set({ flow: { ...flow, ...patch } });
  return (
    <>
      <Field label="First cut" hint="How much of the pauses and filler words goes when a new edit is made."><Segmented label="First cut" value={manual.pace} onChange={(pace) => set({ pace })} options={[{ value: "calm", label: "Calm" }, { value: "natural", label: "Natural" }, { value: "tight", label: "Tight" }]} /></Field>
      <Heading>Shots</Heading>
      <SelectRow label="In one shot" value={flow.jump} options={JOIN_OPTIONS} onChange={(jump) => join({ jump })} />
      <SelectRow label="To a new shot" value={flow.change} options={JOIN_OPTIONS} onChange={(change) => join({ change })} />
      <SliderRow label="Slow push-in" value={flow.push} min={0} max={0.12} step={0.005} neutral={DEFAULT_FLOW.push} suffix="%" precision={1} onChange={(push) => join({ push })} />
      <PickList label="Camera moves" options={MOVE_OPTIONS} value={camera.moves} max={4} empty="None" onChange={(moves) => set({ camera: { ...camera, moves } })} />
      {camera.moves.length > 0 ? <SliderRow label="How strong" value={camera.amount} min={0} max={1} neutral={0.2} suffix="%" onChange={(amount) => set({ camera: { ...camera, amount } })} /> : null}
      <Heading>Transitions</Heading>
      <SelectRow label="How often" value={transitions.often} options={[{ value: "never", label: "Never" }, { value: "chapters", label: "Into chapters" }, { value: "sometimes", label: "Now and then" }, { value: "often", label: "Often" }]} onChange={(often) => set({ transitions: { ...transitions, often } })} />
      {transitions.often === "never" ? null : (
        <>
          <PickList label="Which ones, in turn" options={TRANSITION_OPTIONS} value={transitions.kinds} max={5} empty="None yet" onChange={(kinds) => set({ transitions: { ...transitions, kinds } })} />
          <Switch label="With a soft swoosh" checked={transitions.sound} onChange={(sound) => set({ transitions: { ...transitions, sound } })} />
        </>
      )}
    </>
  );
}

function CaptionsPage({ manual, set }: PageProps) {
  const { on, style } = manual.captions;
  const own = getPreset(manual.look).captionStyle;
  const change = (patch: Partial<typeof style>) => set({ captions: { on, style: Object.fromEntries(Object.entries({ ...style, ...patch }).filter(([, v]) => v !== undefined)) } });
  return (
    <>
      <Switch label="Captions" checked={on} onChange={(next) => set({ captions: { on: next, style } })} />
      {on ? (
        <>
          <SelectRow label="Start from" value="" placeholder="Choose a style" options={CAPTION_TEMPLATES.map((t) => ({ value: t.id, label: t.name }))} onChange={(id) => { const template = CAPTION_TEMPLATES.find((t) => t.id === id); if (template) set({ captions: { on, style: { ...template.style, ...(style.position !== undefined && { position: style.position }), ...(style.scale !== undefined && { scale: style.scale }) } } }); }} />
          <SelectRow label="Style" value={style.mode ?? own.mode} options={CAPTION_MODES.map((value) => ({ value, label: CAPTION_MODE_NAMES[value] }))} onChange={(mode) => change({ mode })} />
          <SliderRow label="Size" value={style.scale ?? 1} min={0.4} max={2.5} neutral={1} suffix="%" onChange={(scale) => change({ scale })} />
          <SliderRow label="Height" value={1 - (style.position ?? 0.86)} min={0} max={1} neutral={0.14} suffix="%" onChange={(up) => change({ position: Number((1 - up).toFixed(3)) })} />
          <SliderRow label="Words at once" value={style.maxWords ?? own.maxWords} min={1} max={10} step={1} neutral={own.maxWords} scale={1} onChange={(maxWords) => change({ maxWords })} />
          <ColorRow label="Colour" value={style.color} inherited={own.color} onChange={(color) => change({ color })} />
          <ColorRow label="Picked out" value={style.highlight} inherited={own.highlight} onChange={(highlight) => change({ highlight })} />
          <Switch label="In capitals" checked={style.uppercase ?? own.uppercase} onChange={(uppercase) => change({ uppercase })} />
          <Switch label="Larger words that matter" checked={style.emphasis ?? false} onChange={(emphasis) => change({ emphasis })} />
        </>
      ) : <Note>The words are still there, and can be switched on for any video.</Note>}
    </>
  );
}

const KIND_OPTIONS = Object.entries(MOTION_GRAPHICS).filter(([kind]) => !kind.startsWith("backdrop_")).map(([value, def]) => ({ value, label: def.name })).sort((a, b) => a.label.localeCompare(b.label));

function Graphics({ manual, set }: PageProps) {
  const { graphics } = manual;
  const change = (patch: Partial<Manual["graphics"]>) => set({ graphics: { ...graphics, ...patch } });
  return (
    <>
      <Field label="How many"><Segmented label="How many graphics" value={graphics.amount} onChange={(amount) => change({ amount })} options={[{ value: "none", label: "None" }, { value: "light", label: "A few" }, { value: "balanced", label: "Balanced" }, { value: "rich", label: "Many" }]} /></Field>
      <PickList label="Kinds that suit it, best first" options={KIND_OPTIONS} value={graphics.kinds} max={12} empty="Any that fit what is said" onChange={(kinds) => change({ kinds })} />
      <PickList label="Where the speaker goes meanwhile" options={STAGES.map((value) => ({ value, label: STAGE_NAMES[value] }))} value={graphics.layouts} max={4} empty="As each graphic needs it" onChange={(layouts) => change({ layouts })} />
      <Note>What a graphic says comes from the talk, so these guide whoever directs. In the chat, or with “Direct again”, they are followed.</Note>
    </>
  );
}

function Sound({ manual, set }: PageProps) {
  const { music } = manual;
  return (
    <>
      <SelectRow label="Music" value={music.track ?? "none"} options={[{ value: "none", label: "None" }, ...MUSIC.map((t) => ({ value: t.id, label: t.name })), ...(music.track && !MUSIC.some((t) => t.id === music.track) ? [{ value: music.track, label: music.track }] : [])]} onChange={(track) => set({ music: { ...music, track: track === "none" ? null : track } })} />
      {music.track ? <SliderRow label="How loud" value={music.volume} min={0} max={1} neutral={0.3} suffix="%" onChange={(volume) => set({ music: { ...music, volume } })} /> : null}
      <Note>Music goes under the whole talk and drops while people speak. A video that has music already keeps its own.</Note>
    </>
  );
}

function Rules({ direction, onChange }: { direction: EditDirection; onChange: Change }) {
  return (
    <>
      <LineList label="How it is put together" value={direction.shape} max={8} placeholder="First, then, and at the end" onChange={(shape) => onChange({ shape })} />
      <LineList label="Do" value={direction.rules} max={14} placeholder="For example: hold on a face before a chapter ends" onChange={(rules) => onChange({ rules })} />
      <LineList label="Do not" value={direction.avoid} max={14} placeholder="For example: no whooshes" onChange={(avoid) => onChange({ avoid })} />
      <Note>These go along with everything you ask in the chat about a video that follows this direction, and to the director.</Note>
    </>
  );
}

export function BoardFooter({ readBy, asking, canUse, usable, onStay, onDiscard, onSave, onUse, useLabel }: { readBy: string | null; asking: boolean; canUse: boolean; usable: boolean; onStay: () => void; onDiscard: () => void; onSave: () => void; onUse: () => void; useLabel: string }) {
  return (
    <div className="flex min-h-13 shrink-0 flex-wrap items-center gap-2 border-t px-4 py-2.5">
      {asking ? (
        <>
          <p role="alert" className="min-w-0 flex-1 text-pretty">Close without saving this direction?</p>
          <Button variant="outline" onClick={onStay}>Keep it open</Button>
          <Button variant="destructive" onClick={onDiscard}>Discard</Button>
        </>
      ) : (
        <>
          <p className="min-w-32 flex-1 truncate text-xs text-muted-foreground" title={readBy ?? undefined}>{readBy ? `Read by ${readBy}` : "Measured by Edith"}</p>
          <Button variant={canUse ? "outline" : "default"} disabled={!usable} onClick={onSave}>Save</Button>
          {canUse ? <Button disabled={!usable} onClick={onUse}>{useLabel}</Button> : null}
        </>
      )}
    </div>
  );
}
