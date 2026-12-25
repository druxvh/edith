"use client";

import { Eraser, Scissors, Search, Undo2 } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Empty } from "@/components/bench/panel";
import { Button } from "@/components/ui/button";
import { usePlayhead } from "@/hooks/use-playhead";
import { cutSource, restoreSource } from "@/lib/edl/edit";
import { sourceToTimelineExact, timelineToSource } from "@/lib/edl/segments";
import { formatClock, secondsToFrames } from "@/lib/edl/time";
import { cn } from "@/lib/utils";
import { seekTo } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import type { TranscriptWord } from "@/types/timeline";

/** Paragraphs break after a sentence once there is enough in them to be worth a timestamp. */
function paragraphs(words: TranscriptWord[]): { from: number; to: number }[] {
  const list: { from: number; to: number }[] = [];
  let from = 0;
  words.forEach((word, i) => {
    const pause = (words[i + 1]?.start ?? Infinity) - word.end;
    if (i - from >= 22 && /[.?!]$/.test(word.word) || pause > 1.6 || i === words.length - 1) {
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
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  const [query, setQuery] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const spans = useRef<(HTMLSpanElement | null)[]>([]);
  const lit = useRef(-1);

  const placed = useDeferredValue(segments);
  const at = useMemo(() => words.map((word) => sourceToTimelineExact(placed, secondsToFrames(word.start, fps))), [words, placed, fps]);
  const blocks = useMemo(() => paragraphs(words), [words]);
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
  const restore = () => {
    if (!anyCut) return;
    editProject((p) => restoreSource(p, words, ...spanOf(low, high)));
    setRange(null);
  };
  const fillers = words.flatMap((word, i) => (word.isFiller && at[i] !== null ? [i] : []));
  const cutFillers = () =>
    editProject((p) => fillers.reduce((q, i) => cutSource(q, secondsToFrames(words[i].start, fps), secondsToFrames(words[i].end, fps)), p));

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

  if (words.length === 0) return <Empty title="No transcript for this edit">Edits made from now on keep their transcript, so you can cut the video by cutting words.</Empty>;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1.5 p-2">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a word" aria-label="Find a word" className="h-7 w-full rounded-md border border-input bg-field pl-7 outline-none placeholder:text-[#747474] focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring" />
        </div>
        <Button variant="ghost" size="sm" disabled={fillers.length === 0} onClick={cutFillers}><Eraser aria-hidden="true" />{fillers.length > 0 ? `Cut ${fillers.length} fillers` : "No fillers left"}</Button>
      </div>
      {mock ? <p className="px-3 pb-2 text-xs text-[#ffb84d]">Demo words. They do not match your clip.</p> : null}
      <div
        ref={body}
        role="group"
        aria-label="Transcript"
        tabIndex={0}
        onPointerDown={press}
        onKeyDown={(event) => {
          if (event.key === "Backspace" || event.key === "Delete") cut();
          else if (event.key === "Escape") setRange(null);
          else return;
          event.preventDefault();
          event.stopPropagation();
        }}
        className="thin-scroll min-h-0 flex-1 cursor-text overflow-y-auto px-3 pb-4 text-[0.9375rem] leading-7 select-none outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {blocks.map((block) => (
          <div key={block.from} className="mb-3">
            <span className="block text-xs leading-5 text-muted-foreground tabular">{formatClock(words[block.from].start)}</span>
            {words.slice(block.from, block.to).map((word, k) => {
              const i = block.from + k;
              return (
                <span
                  key={i}
                  ref={(element) => { spans.current[i] = element; }}
                  data-word={i}
                  className={cn(
                    "rounded-[3px] px-[0.13em] py-0.5 data-now:bg-value/30 data-now:text-white",
                    at[i] === null && "text-[#777] line-through decoration-[#777]",
                    word.isFiller && at[i] !== null && "text-[#ffb84d]",
                    i >= low && i <= high && "bg-blue text-white decoration-white/70",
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
      <div className="flex shrink-0 items-center gap-1.5 border-t p-2">
        <p className="min-w-0 flex-1 truncate px-1 text-xs text-muted-foreground">{chosen.length > 0 ? `${chosen.length} ${chosen.length === 1 ? "word" : "words"}, ${(chosen.at(-1)!.end - chosen[0].start).toFixed(1)} s` : "Drag across words to select them"}</p>
        <Button variant="secondary" size="sm" disabled={!anyCut} onClick={restore}><Undo2 aria-hidden="true" />Bring back</Button>
        <Button variant="secondary" size="sm" disabled={!anyKept} onClick={cut}><Scissors aria-hidden="true" />Cut</Button>
      </div>
    </div>
  );
}
