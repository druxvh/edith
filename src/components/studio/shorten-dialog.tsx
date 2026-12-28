"use client";

import { Loader2, Pause, Play, Quote, Sparkles, TriangleAlert } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Field, Segmented, SelectRow, Switch } from "@/components/bench/fields";
import { Empty } from "@/components/bench/panel";
import { useDirector } from "@/components/settings/model-status";
import { newId } from "@/components/studio/actions";
import { templateOn } from "@/components/templates/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { requestHighlights } from "@/lib/client/api";
import { setChapters } from "@/lib/edl/chapters";
import { formatClock } from "@/lib/edl/time";
import { keepStretches, nameParts } from "@/lib/highlights/cut";
import { choose, type Moment } from "@/lib/highlights/find";
import { applyTemplate, factsFor, putChapterCards } from "@/lib/template/apply";
import { chapterCard, sound } from "@/lib/template/starters";
import { cn } from "@/lib/utils";
import { seekTo } from "@/store/playback-store";
import { editProject, updateOrigin, useProjectStore } from "@/store/project-store";
import { directorRequest, useSettings } from "@/store/settings-store";
import { templateById } from "@/store/template-store";
import { select, setUi, useUiStore } from "@/store/ui-store";
import type { HighlightsResponse } from "@/types/highlights";
import type { TranscriptWord } from "@/types/timeline";

const NO_WORDS: TranscriptWord[] = [];
const LENGTHS = [30, 60, 90, 120, 180, 300, 480, 600, 900, 1200, 1800, 2700];
const say = (seconds: number) => (seconds < 60 ? `${seconds} seconds` : seconds % 60 === 0 ? `${seconds / 60} ${seconds === 60 ? "minute" : "minutes"}` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`);

/** Cuts a long talk down to its best parts, which are found, listened to and swapped here. */
export function ShortenDialog() {
  const open = useUiStore((state) => state.dialog === "shorten");
  const close = () => setUi({ dialog: null });
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="flex h-[min(720px,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(60rem,calc(100%-1.5rem))]">
        <DialogTitle className="flex h-11 shrink-0 items-center border-b px-4 text-sm font-semibold">Shorten to the best parts</DialogTitle>
        <DialogDescription className="sr-only">Finds the parts of the talk worth keeping, and lets you listen to them, swap them and name them</DialogDescription>
        {open ? <Shorten onClose={close} /> : null}
      </DialogContent>
    </Dialog>
  );
}

type Naming = "none" | "chapters" | "cards";
const totalOf = (moments: Moment[], picked: Set<string>) => moments.reduce((sum, m) => sum + (picked.has(m.id) ? m.seconds : 0), 0);

function Shorten({ onClose }: { onClose: () => void }) {
  const words = useProjectStore((state) => state.origin?.words ?? NO_WORDS);
  const known = useProjectStore((state) => state.origin?.parts);
  const src = useProjectStore((state) => state.project!.aRollSrc);
  const loudness = useProjectStore((state) => state.project!.loudness);
  const director = useDirector();
  const standing = useSettings((state) => state.brief.notes);
  const total = words.at(-1)?.end ?? 0;
  const lengths = useMemo(() => LENGTHS.filter((s) => s < total * 0.85), [total]);
  const [found, setFound] = useState<HighlightsResponse | undefined>(known);
  const [picked, setPicked] = useState(() => new Set(known?.picked));
  const [length, setLength] = useState(() => {
    const now = known ? totalOf(known.moments, new Set(known.picked)) : total / 4;
    return lengths.reduce((best, s) => (Math.abs(s - now) < Math.abs(best - now) ? s : best), lengths[0] ?? 30);
  });
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [opens, setOpens] = useState(() => known?.by === "model");
  const [naming, setNaming] = useState<Naming>(known?.by === "model" ? "cards" : "chapters");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const ids = { notes: useId() };
  useEffect(() => () => abort.current?.abort(), []);
  const player = usePart(src);

  const moments = found?.moments ?? [];
  const kept = totalOf(moments, picked);
  const titleOf = (m: Moment) => titles[m.id] ?? m.title;

  const find = async () => {
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    player.stop();
    setBusy(true);
    setError(null);
    try {
      const next = await requestHighlights({ transcript: words, seconds: length, loudness, director: directorRequest(), notes: [standing, notes].filter((n) => n.trim()).join("\n") }, controller.signal);
      setFound(next);
      setPicked(new Set(next.picked));
      setTitles({});
      setOpens(next.by === "model" && next.hook !== null);
      setNaming(next.by === "model" ? "cards" : "chapters");
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The parts could not be found. Try again.");
    } finally {
      if (abort.current === controller) setBusy(false);
    }
  };
  const fit = (seconds: number) => {
    setLength(seconds);
    if (moments.length > 0) setPicked(new Set(choose(moments, moments.map(() => new Map()), seconds).map((i) => moments[i].id)));
  };
  const toggle = (id: string) => setPicked((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; });

  const apply = () => {
    const chosen = moments.filter((m) => picked.has(m.id)).map((m) => ({ ...m, title: titleOf(m) }));
    if (!found || chosen.length === 0) return;
    const before = useProjectStore.getState().project!;
    editProject((p) => {
      const cut = keepStretches(p, words, chosen, opens ? found.hook : null);
      const named = naming === "none" ? setChapters(cut, []) : nameParts(cut, chosen, true);
      const template = templateById(templateOn(p));
      const card = template?.chapter ?? chapterCard("giant_title", {}, 2.4, { sounds: [sound("swoosh-soft", 0, 0.6)] });
      if (template) return applyTemplate(named, { ...template, chapter: naming === "cards" ? card : undefined }, factsFor(template, named, new Date()), newId);
      return naming === "cards" ? putChapterCards(named, card, newId) : named;
    }, { label: `Shortened to ${chosen.length} ${chosen.length === 1 ? "part" : "parts"}` });
    if (useProjectStore.getState().project !== before) updateOrigin({ parts: { ...found, picked: chosen.map((m) => m.id), moments: moments.map((m) => ({ ...m, title: titleOf(m) })) } });
    select(null);
    seekTo(0);
    onClose();
  };

  if (words.length === 0) return <Empty title="Nothing to choose from">Finding the best parts needs the transcript, and this edit was saved without one.</Empty>;
  if (lengths.length === 0) return <Empty title="This one is short already">Cut single words and sentences in the transcript instead.</Empty>;

  return (
    <>
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <div className="thin-scroll shrink-0 space-y-3.5 overflow-y-auto border-b p-4 max-md:max-h-[46%] md:w-[18rem] md:border-r md:border-b-0">
          {src && found ? (
            <div className="relative overflow-hidden rounded-lg bg-black">
              <video ref={player.video} src={src} preload="metadata" playsInline aria-label="The recording" className="aspect-video w-full object-contain" {...player.events} />
              <p aria-live="polite" className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-2.5 py-1 text-xs text-white">{player.playing ? titleOf(moments.find((m) => m.id === player.playing)!) : "Press play on a part to hear it"}</p>
            </div>
          ) : null}
          <SelectRow label="Length" value={String(length)} options={[...new Set([...lengths, length])].sort((a, b) => a - b).map((s) => ({ value: String(s), label: say(s) }))} onChange={(value) => fit(Number(value))} />
          <Field label="What matters to you?" htmlFor={ids.notes} hint={director.connected ? undefined : <>Built-in rules look for clear claims, numbers and stories. <button type="button" onClick={() => setUi({ dialog: "settings" })} className="underline decoration-white/30 underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">Connect a model</button> to say what to look for.</>}>
            <Input id={ids.notes} value={notes} maxLength={400} disabled={!director.connected || busy} placeholder={director.connected ? "Only what is about money" : "Needs a model"} onChange={(event) => setNotes(event.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button variant={found ? "secondary" : "default"} disabled={busy} onClick={() => void find()}>{busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}{busy ? "Reading the talk" : found ? "Look again" : "Find the best parts"}</Button>
            {busy ? <Button variant="outline" onClick={() => { abort.current?.abort(); setBusy(false); }}>Stop</Button> : null}
          </div>
          {error ? <p role="alert" className="flex gap-2 rounded-md bg-destructive/12 p-2.5 text-pretty text-destructive"><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{error}</p> : null}
          {found?.notes.map((note) => <p key={note} className="text-xs text-pretty text-[#ffb84d]">{note}</p>)}
          {found ? (
            <>
              <Field label="Titles of the parts" hint={naming === "cards" ? "A short card before each part. Titles can be changed in the list." : naming === "chapters" ? "Marks on the timeline, a topic bar can follow them, and Export has the list for the description." : undefined}>
                <Segmented label="Titles of the parts" value={naming} onChange={setNaming} options={[{ value: "none", label: "None" }, { value: "chapters", label: "Chapters" }, { value: "cards", label: "Cards" }]} />
              </Field>
              {found.hook ? (
                <div className="space-y-2">
                  <Switch label="Open with a strong line" hint="It is heard first, then the video begins" checked={opens} onChange={setOpens} />
                  {opens ? <p className="flex gap-2 rounded-md bg-white/5 p-2.5 text-pretty"><Quote className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /><span>{found.hook.text}</span></p> : null}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
        {found ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <Strip moments={moments} picked={picked} total={total} onPick={(m) => document.getElementById(`part-${m.id}`)?.scrollIntoView({ block: "center" })} />
            <ul aria-label="Parts of the talk" className="thin-scroll min-h-0 flex-1 overflow-y-auto p-2">
              {moments.map((m) => <Part key={m.id} moment={m} title={titleOf(m)} on={picked.has(m.id)} playing={player.playing === m.id} canPlay={src !== undefined} onToggle={() => toggle(m.id)} onPlay={() => player.toggle(m)} onTitle={(title) => setTitles((now) => ({ ...now, [m.id]: title }))} />)}
            </ul>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 items-center justify-center p-6"><p className="max-w-72 text-center text-pretty text-muted-foreground">{busy ? `${director.connected ? director.name : "Edith"} is reading ${formatClock(total)} of talk.` : "Choose a length and let Edith find the parts that say the most. Nothing is cut before you have seen them."}</p></div>
        )}
      </div>
      <div className="flex min-h-13 shrink-0 flex-wrap items-center gap-2 border-t px-4 py-2.5">
        <p role="status" className="min-w-0 flex-1 tabular">{found ? <>About <span className="font-semibold text-white">{formatClock(kept + (opens && found.hook ? found.hook.end - found.hook.start : 0) + (naming === "cards" ? picked.size * 2.4 : 0))}</span> <span className="text-muted-foreground">from {picked.size} of {moments.length} parts</span></> : null}</p>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!found || picked.size === 0} onClick={apply}>Cut to these parts</Button>
      </div>
    </>
  );
}

/** Plays one part of the recording at a time. */
function usePart(src: string | undefined) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const end = useRef(0);
  const stop = () => {
    video.current?.pause();
    setPlaying(null);
  };
  const toggle = (m: Moment) => {
    const element = video.current;
    if (!element || !src) return;
    if (playing === m.id) return stop();
    element.currentTime = Math.max(0, m.start - 0.1);
    end.current = m.end + 0.25;
    setPlaying(m.id);
    void element.play().catch(() => setPlaying(null));
  };
  return { video, playing, toggle, stop, events: { onTimeUpdate: () => { if (video.current && playing && video.current.currentTime >= end.current) stop(); }, onEnded: stop, onError: stop } };
}

/** The whole recording as a strip, so it is clear at a glance where the kept parts come from. */
function Strip({ moments, picked, total, onPick }: { moments: Moment[]; picked: Set<string>; total: number; onPick: (moment: Moment) => void }) {
  return (
    <div className="shrink-0 border-b px-3 pt-3 pb-2" aria-hidden="true">
      <div className="relative h-6 overflow-hidden rounded-md bg-white/5">
        {moments.map((m) => <button key={m.id} type="button" tabIndex={-1} onClick={() => onPick(m)} className={cn("absolute inset-y-0 min-w-[2px] rounded-[2px]", picked.has(m.id) ? "bg-value" : "bg-white/14 hover:bg-white/28")} style={{ left: `${(m.start / total) * 100}%`, width: `calc(${((m.end - m.start) / total) * 100}% - 1px)` }} />)}
      </div>
      <div className="mt-1 flex justify-between text-[0.6875rem] text-muted-foreground tabular"><span>0:00</span><span>{formatClock(total)}</span></div>
    </div>
  );
}

function Part({ moment: m, title, on, playing, canPlay, onToggle, onPlay, onTitle }: { moment: Moment; title: string; on: boolean; playing: boolean; canPlay: boolean; onToggle: () => void; onPlay: () => void; onTitle: (title: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li id={`part-${m.id}`} className={cn("flex gap-2.5 rounded-lg p-2 [contain-intrinsic-size:auto_5rem] [content-visibility:auto]", on ? "bg-white/7" : "opacity-75 hover:opacity-100")}>
      <input type="checkbox" checked={on} onChange={onToggle} aria-label={`Keep “${title}”`} className="mt-1.5 size-4 shrink-0 accent-white" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <input value={title} maxLength={60} aria-label="Title of this part" onChange={(event) => onTitle(event.target.value)} className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1.5 -ml-1.5 font-semibold text-white outline-none hover:bg-white/6 focus-visible:bg-field focus-visible:ring-1 focus-visible:ring-ring" />
          <span className="shrink-0 text-xs text-muted-foreground tabular">{formatClock(m.start)} · {Math.round(m.seconds)} s</span>
          <button type="button" disabled={!canPlay} onClick={onPlay} aria-label={playing ? "Stop" : `Play “${title}”`} className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-white outline-none hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">{playing ? <Pause className="size-3.5 fill-current" aria-hidden="true" /> : <Play className="size-3.5 translate-x-px fill-current" aria-hidden="true" />}</button>
        </div>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn("mt-0.5 block w-full rounded-sm text-left text-pretty text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", !open && "line-clamp-2")}>{m.text}</button>
        <p className="mt-1 text-xs text-muted-foreground/80">{m.why}</p>
      </div>
    </li>
  );
}
