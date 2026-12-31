"use client";

import { AudioLines, BookmarkPlus, BriefcaseBusiness, CaseSensitive, Ellipsis, Eraser, ListStart, Loader2, PencilLine, Plus, Scissors, Search, Undo2, UserRound, X } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { toast } from "sonner";
import { Empty } from "@/components/bench/panel";
import { Button } from "@/components/ui/button";
import { usePlayhead } from "@/hooks/use-playhead";
import { IconButton } from "@/components/bench/icon-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { speakerId } from "@/lib/edl/captions";
import { addSpeaker, correctWords, cutSource, cutSources, looseEnds, removeSpeaker, restoreSource, setSpeaker, tidyLooseEnds, updateSpeaker } from "@/lib/edl/edit";
import { exactIn, timelineToSource } from "@/lib/edl/segments";
import { formatClock, secondsToFrames } from "@/lib/edl/time";
import { openWith } from "@/lib/highlights/cut";
import { startChapter } from "@/components/studio/actions";
import { findVoices, giveExample, knownVoices } from "@/components/transcript/find-voices";
import { cn } from "@/lib/utils";
import { seekTo } from "@/store/playback-store";
import { editProject, updateOrigin, useProjectStore } from "@/store/project-store";
import { setUi } from "@/store/ui-store";
import type { Speaker, TranscriptWord } from "@/types/timeline";

/** Paragraphs break when someone else talks, and after a sentence once there is enough in them to be worth a timestamp. */
function paragraphs(words: TranscriptWord[], who: (string | undefined)[] | null): { from: number; to: number }[] {
  const list: { from: number; to: number }[] = [];
  let from = 0;
  words.forEach((word, i) => {
    const pause = (words[i + 1]?.start ?? Infinity) - word.end;
    const turn = who !== null && i < words.length - 1 && who[i + 1] !== who[i];
    if ((i - from >= 22 && /[.?!]$/.test(word.word)) || pause > 1.6 || turn || i === words.length - 1) {
      list.push({ from, to: i + 1 });
      from = i + 1;
    }
  });
  return list;
}

const NO_WORDS: TranscriptWord[] = [];

/** Air kept around a cut so the words beside it are not clipped. */
const HAIR_SECONDS = 0.04;

/** Edit the video by editing what was said. Cut words are struck through and can come back. */
export function TranscriptPanel() {
  const words = useProjectStore((state) => state.origin?.words ?? NO_WORDS);
  const mock = useProjectStore((state) => state.origin?.transcript === "mock");
  const segments = useProjectStore((state) => state.project!.aRollSegments);
  const fps = useProjectStore((state) => state.project!.fps);
  const opened = segments.some((s) => s.teaser);
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  /** The right words for the ones that are selected, while they are being typed. */
  const [fix, setFix] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const spans = useRef<(HTMLSpanElement | null)[]>([]);
  const lit = useRef(-1);

  const placed = useDeferredValue(segments);
  const at = useMemo(() => { const exact = exactIn(placed); return words.map((word) => exact(secondsToFrames(word.start, fps))); }, [words, placed, fps]);
  const captions = useProjectStore((state) => state.project!.captions);
  const speakers = useProjectStore((state) => state.project!.speakers);
  /** Who says each word: what its caption was given, or what the listener heard if the word is cut. */
  const who = useMemo(() => {
    if (!speakers || speakers.length === 0) return null;
    let k = 0;
    return words.map((word, i) => {
      const frame = at[i];
      if (frame === null) return word.speaker === undefined ? undefined : speakerId(word.speaker);
      while (k < captions.length - 1 && captions[k + 1].startFrame <= frame) k += 1;
      while (k > 0 && captions[k].startFrame > frame) k -= 1;
      return captions[k]?.speaker;
    });
  }, [words, at, captions, speakers]);
  const blocks = useMemo(() => paragraphs(words, who), [words, who]);
  const found = query.trim().toLowerCase();

  // The spoken word is lit by hand, so playback never re-renders six hundred words.
  usePlayhead(
    (frame) => {
      const source = timelineToSource(segments, frame) / fps;
      let index = words.findLastIndex((word) => word.start <= source + 0.02);
      if (index >= 0 && source > words[index].end + 0.6) index = -1;
      if (index === lit.current) return;
      spans.current[lit.current]?.removeAttribute("data-now");
      const span = spans.current[index];
      span?.setAttribute("data-now", "");
      lit.current = index;
      const pane = body.current;
      if (!span || !pane || pane.matches(":hover")) return;
      const box = pane.getBoundingClientRect();
      const mine = span.getBoundingClientRect();
      if (mine.top < box.top + 24 || mine.bottom > box.bottom - 24) pane.scrollTop += mine.top - box.top - box.height / 3;
    },
    [words, segments, fps],
  );

  const [low, high] = range ? [Math.min(range.from, range.to), Math.max(range.from, range.to)] : [-1, -2];
  const chosen = words.slice(low, high + 1);
  const anyKept = at.slice(low, high + 1).some((frame) => frame !== null);
  const anyCut = at.slice(low, high + 1).some((frame) => frame === null);

  /** Source frames for a run of words, reaching half way into the silence on each side. */
  const spanOf = (from: number, to: number) => {
    const before = words[from - 1]?.end ?? 0;
    const after = words[to + 1]?.start ?? words[to].end + 0.3;
    const start = Math.max(before + HAIR_SECONDS, Math.min(words[from].start, (before + words[from].start) / 2 + HAIR_SECONDS));
    const end = Math.max(words[to].end, Math.min(after - HAIR_SECONDS, words[to].end + 0.25));
    return [secondsToFrames(Math.min(start, words[from].start), fps), secondsToFrames(end, fps)] as const;
  };
  const cut = () => {
    if (!anyKept) return;
    editProject((p) => cutSource(p, ...spanOf(low, high)));
    setRange(null);
  };
  const correct = () => {
    const done = fix === null ? null : correctWords(useProjectStore.getState().project!, words, low, high, fix);
    if (done) {
      editProject(() => done.project, { label: `Corrected “${chosen.map((w) => w.word).join(" ").slice(0, 40)}”` });
      updateOrigin({ words: done.words });
    }
    setFix(null);
    setRange(null);
    body.current?.focus({ preventScroll: true });
  };
  const restore = () => {
    if (!anyCut) return;
    editProject((p) => restoreSource(p, words, ...spanOf(low, high)));
    setRange(null);
  };
  const fillers = words.flatMap((word, i) => (word.isFiller && at[i] !== null ? [i] : []));
  const cutFillers = () =>
    editProject((p) => cutSources(p, fillers.map((i) => [secondsToFrames(words[i].start, fps), secondsToFrames(words[i].end, fps)])));

  const wordAt = (event: { clientX: number; clientY: number }) => {
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-word]");
    return hit ? Number(hit.dataset.word) : null;
  };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const start = wordAt(event);
    if (start === null) {
      setRange(null);
      return;
    }
    if (event.shiftKey && range) {
      setRange({ from: range.from, to: start });
      return;
    }
    let dragged = false;
    const move = (e: globalThis.PointerEvent) => {
      const now = wordAt(e);
      if (now === null || (now === start && !dragged)) return;
      dragged = true;
      setRange({ from: start, to: now });
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      if (dragged) return;
      setRange({ from: start, to: start });
      const frame = at[start];
      if (frame !== null) seekTo(frame);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };

  useEffect(() => {
    if (!found) return;
    const index = words.findIndex((word) => word.word.toLowerCase().includes(found));
    spans.current[index]?.scrollIntoView({ block: "center" });
  }, [found, words]);

  /** Words said twice in a row, the way people restart a sentence. */
  const repeats = useMemo(() => words.flatMap((word, i) => {
    const bare = (w: TranscriptWord | undefined) => w?.word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "") ?? "";
    let next = i + 1;
    while (words[next]?.isFiller) next += 1;
    return bare(word).length > 0 && !word.isFiller && next < words.length && bare(word) === bare(words[next]) && words[next].start - word.end < 0.8 && at[i] !== null ? [i] : [];
  }), [words, at]);
  const loose = useMemo(() => looseEnds({ aRollSegments: placed, captions, fps }).length, [placed, captions, fps]);
  const cutRepeats = () => editProject((p) => cutSources(p, repeats.map((i) => [secondsToFrames(words[i].start, fps), secondsToFrames(words[i + 1]?.start ?? words[i].end, fps)])), { label: `Cut ${repeats.length} repeated ${repeats.length === 1 ? "word" : "words"}` });

  const assign = (speaker: string | undefined) => {
    const frames = at.slice(low, high + 1).filter((frame): frame is number => frame !== null);
    giveExample(words, low, high, speaker);
    if (frames.length > 0) editProject((p) => setSpeaker(p, Math.min(...frames), Math.max(...frames) + 1, speaker));
  };

  if (words.length === 0) return <Empty title="No transcript for this edit">Edits made from now on keep their transcript, so you can cut the video by cutting words.</Empty>;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 p-2">
        <div className="relative min-w-28 flex-1">
          <Search className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a word" aria-label="Find a word" className="h-7 w-full rounded-md border border-input bg-field pl-7 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring" />
        </div>
        <Button variant="ghost" size="sm" title="Keep only the best parts" onClick={() => setUi({ dialog: "shorten" })}><Scissors aria-hidden="true" />Shorten</Button>
        <Button variant="ghost" size="sm" disabled={fillers.length === 0} onClick={cutFillers}><Eraser aria-hidden="true" />{fillers.length > 0 ? `Cut ${fillers.length} ${fillers.length === 1 ? "filler" : "fillers"}` : "No fillers left"}</Button>
        {loose > 0 ? <Button variant="ghost" size="sm" title="Capitals and full stops where a cut took them away" onClick={() => editProject(tidyLooseEnds, { label: "Tidied up sentences at the cuts" })}><CaseSensitive aria-hidden="true" />Tidy {loose} {loose === 1 ? "sentence" : "sentences"}</Button> : null}
        {repeats.length > 0 ? <Button variant="ghost" size="sm" title="Words said twice in a row" onClick={cutRepeats}><Eraser aria-hidden="true" />Cut {repeats.length} {repeats.length === 1 ? "repeat" : "repeats"}</Button> : null}
      </div>
      <Speakers />
      {mock ? <p className="px-3 pb-2 text-xs text-[#ffb84d]">Demo words. They do not match your clip.</p> : null}
      <div
        ref={body}
        role="group"
        aria-label="Transcript"
        tabIndex={0}
        onPointerDown={press}
        onDoubleClick={() => chosen.length > 0 && setFix(chosen.map((w) => w.word).join(" "))}
        onKeyDown={(event) => {
          if (event.key === "Backspace" || event.key === "Delete") cut();
          else if (event.key === "Enter" && chosen.length > 0) setFix(chosen.map((w) => w.word).join(" "));
          else if (event.key === "Escape") setRange(null);
          else return;
          event.preventDefault();
          event.stopPropagation();
        }}
        className="thin-scroll min-h-0 flex-1 cursor-text overflow-y-auto px-3 pb-4 text-[0.9375rem] leading-7 select-none outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {blocks.map((block) => (
          <div key={block.from} className="mb-3 [contain-intrinsic-size:auto_6rem] [content-visibility:auto]">
            <button type="button" title="Select this part" onPointerDown={(event) => event.stopPropagation()} onClick={() => setRange({ from: block.from, to: block.to - 1 })} className="flex items-baseline gap-2 rounded-sm text-xs leading-5 text-muted-foreground tabular outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              {formatClock(words[block.from].start)}
              <SpeakerName speaker={speakers?.find((s) => s.id === who?.[block.from])} />
            </button>
            {words.slice(block.from, block.to).map((word, k) => {
              const i = block.from + k;
              return (
                <span
                  key={i}
                  ref={(element) => { spans.current[i] = element; }}
                  data-word={i}
                  className={cn(
                    "rounded-[3px] px-[0.13em] py-0.5 data-now:bg-value/30 data-now:text-white",
                    at[i] === null && "text-[#70707a] line-through decoration-[#70707a]",
                    word.isFiller && at[i] !== null && "text-[#ffb84d]",
                    i >= low && i <= high && "bg-value/45 text-white decoration-white/70",
                    found && word.word.toLowerCase().includes(found) && "ring-1 ring-[#ffb84d]",
                  )}
                >
                  {word.word}{" "}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {fix !== null ? (
        <form className="flex shrink-0 items-center gap-1.5 border-t p-2" onSubmit={(event) => { event.preventDefault(); correct(); }}>
          <input autoFocus value={fix} aria-label="What was really said" onChange={(event) => setFix(event.target.value)} onFocus={(event) => event.target.select()} onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Escape") setFix(null); }} className="h-7 min-w-0 flex-1 rounded-md border border-input bg-field px-2 outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring" />
          <Button type="button" variant="ghost" size="sm" onClick={() => setFix(null)}>Cancel</Button>
          <Button type="submit" size="sm" disabled={fix.trim() === ""}>Correct</Button>
        </form>
      ) : null}
      <div className={cn("flex shrink-0 flex-wrap items-center gap-1.5 border-t p-2", fix !== null && "hidden")}>
        <p className="min-w-24 flex-1 truncate px-1 text-xs text-muted-foreground">{chosen.length > 0 ? `${chosen.length} ${chosen.length === 1 ? "word" : "words"}, ${(chosen.at(-1)!.end - chosen[0].start).toFixed(1)} s` : "Drag across words to select them"}</p>
        <WordsMenu disabled={chosen.length === 0} opened={opened} onCorrect={() => setFix(chosen.map((w) => w.word).join(" "))} onOpenWith={(on) => editProject((p) => openWith(p, words, on ? { start: chosen[0].start, end: chosen.at(-1)!.end } : null), { label: on ? "Chose the opening line" : "Took the opening line away" })} onChapter={at[low] === null || at[low] === undefined ? undefined : () => startChapter(at[low]!, chosen.slice(0, 7).map((w) => w.word).join(" ").replace(/[.,;:!?]+$/, ""))} />
        <WhoSpeaks disabled={chosen.length === 0} onPick={assign} />
        <Button variant="secondary" size="sm" disabled={!anyCut} onClick={restore}><Undo2 aria-hidden="true" />Bring back</Button>
        <Button variant="secondary" size="sm" disabled={!anyKept} onClick={cut}><Scissors aria-hidden="true" />Cut</Button>
      </div>
    </div>
  );
}

/** Names and colours for the people talking. Captions can then take each person's colour. */
function Speakers() {
  const speakers = useProjectStore((state) => state.project!.speakers);
  const voices = useProjectStore((state) => state.origin?.voices);
  const src = useProjectStore((state) => state.project!.aRollSrc);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  if (!speakers || speakers.length === 0) return null;
  const known = knownVoices(voices ?? []);
  const missing = speakers.filter((s) => !known.has(s.id));
  const find = async () => {
    abort.current = new AbortController();
    setBusy(true);
    try {
      await findVoices(abort.current.signal);
    } catch (error) {
      if (!abort.current.signal.aborted) toast.error(error instanceof Error ? error.message : "The voices could not be told apart. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-2 pb-2">
      {speakers.map((speaker) => (
        <span key={speaker.id} className="group/speaker flex h-7 items-center gap-1.5 rounded-full bg-white/7 pr-1 pl-1.5">
          <span className="relative size-4 overflow-hidden rounded-full" style={{ background: speaker.color }}>
            <input type="color" value={speaker.color} aria-label={`Colour for ${speaker.name}`} onChange={(event) => { const { value } = event.target; editProject((p) => updateSpeaker(p, speaker.id, { color: value }), { mergeKey: `${speaker.id}:color` }); }} className="absolute inset-0 size-full cursor-pointer opacity-0" />
          </span>
          <input value={speaker.name} aria-label="Speaker name" maxLength={40} onChange={(event) => { const { value } = event.target; editProject((p) => updateSpeaker(p, speaker.id, { name: value }), { mergeKey: `${speaker.id}:name` }); }} onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()} className="min-w-12 bg-transparent text-xs text-white outline-none [field-sizing:content]" />
          <WhatTheyDo speaker={speaker} />
          <IconButton label={`Remove ${speaker.name}`} size="icon-xs" onClick={() => editProject((p) => removeSpeaker(p, speaker.id))}><X /></IconButton>
        </span>
      ))}
      {src && speakers.length > 1 && voices && voices.length > 0 ? (
        <Button variant="secondary" size="sm" disabled={busy || known.size < 2} title={known.size < 2 ? "Select a sentence or two for each person first, and say who it is" : "Listens for the same voices in every other line"} onClick={() => void find()}>{busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <AudioLines aria-hidden="true" />}{busy ? "Listening" : "Find the rest by voice"}</Button>
      ) : null}
      {voices && voices.length > 0 && missing.length > 0 ? <p className="w-full px-1 text-xs text-pretty text-muted-foreground">Give {missing.map((s) => s.name).join(" and ")} a sentence or two as well: select the words, then press Speaker.</p> : null}
    </div>
  );
}

/** What else can be made of the words that are selected. */
function WordsMenu({ disabled, opened, onCorrect, onOpenWith, onChapter }: { disabled: boolean; opened: boolean; onCorrect: () => void; onOpenWith: (on: boolean) => void; onChapter?: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="secondary" size="icon-sm" disabled={disabled && !opened} aria-label="More for these words" title="More for these words"><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={disabled} onSelect={() => setTimeout(onCorrect)}><PencilLine aria-hidden="true" />Correct what was heard</DropdownMenuItem>
        <DropdownMenuItem disabled={disabled} onSelect={() => onOpenWith(true)}><ListStart aria-hidden="true" />Hear this first, then begin</DropdownMenuItem>
        {opened ? <DropdownMenuItem onSelect={() => onOpenWith(false)}><X aria-hidden="true" />Take the opening line away</DropdownMenuItem> : null}
        <DropdownMenuItem disabled={disabled || !onChapter} onSelect={onChapter}><BookmarkPlus aria-hidden="true" />Start a chapter here</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Goes under their name wherever that is shown. */
function WhatTheyDo({ speaker }: { speaker: Speaker }) {
  const set = (role: string) => editProject((p) => updateSpeaker(p, speaker.id, { role: role || undefined }), { mergeKey: `${speaker.id}:role` });
  return (
    <Popover>
      <PopoverTrigger asChild><button type="button" aria-label={`What ${speaker.name} does${speaker.role ? `: ${speaker.role}` : ""}`} title={speaker.role ?? "Add what they do, for name straps"} className={cn("flex size-5 items-center justify-center rounded-full outline-none hover:bg-white/14 focus-visible:ring-2 focus-visible:ring-ring", speaker.role ? "text-white" : "text-muted-foreground")}><BriefcaseBusiness className="size-3" aria-hidden="true" /></button></PopoverTrigger>
      <PopoverContent className="w-64">
        <label htmlFor={`role-${speaker.id}`} className="mb-1.5 block text-muted-foreground">What {speaker.name} does</label>
        <Input id={`role-${speaker.id}`} autoFocus value={speaker.role ?? ""} maxLength={80} placeholder="Founder, a company" onChange={(event) => set(event.target.value)} onKeyDown={(event) => event.stopPropagation()} />
        <p className="mt-2 text-xs text-pretty text-muted-foreground">Name straps of a brand template show it under the name.</p>
      </PopoverContent>
    </Popover>
  );
}

/** A name over the words it belongs to, in that person's colour. */
const SpeakerName = ({ speaker }: { speaker?: Speaker }) => (speaker ? <span className="font-semibold" style={{ color: speaker.color }}>{speaker.name}</span> : null);

function WhoSpeaks({ disabled, onPick }: { disabled: boolean; onPick: (speaker: string | undefined) => void }) {
  const speakers = useProjectStore((state) => state.project!.speakers) ?? [];
  const add = () => {
    // Numbered, because that is how the words of a recording know their speaker.
    const id = speakerId([...speakers.keys(), speakers.length].find((n) => !speakers.some((s) => s.id === speakerId(n)))!);
    editProject((p) => addSpeaker(p, id), { mergeKey: `speaker:${id}` });
    onPick(id);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="secondary" size="sm" disabled={disabled} title="Say who is talking in the selected words"><UserRound aria-hidden="true" />Speaker</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {speakers.map((speaker) => <DropdownMenuItem key={speaker.id} onSelect={() => onPick(speaker.id)}><span className="size-3 rounded-full" style={{ background: speaker.color }} />{speaker.name}</DropdownMenuItem>)}
        <DropdownMenuItem onSelect={add}><Plus />New speaker</DropdownMenuItem>
        {speakers.length > 0 ? <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => onPick(undefined)}>Nobody in particular</DropdownMenuItem></> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
