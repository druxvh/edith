"use client";

import { memo, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { keptOf, pictureAt, THUMB, useFilmstrip, type Filmstrip } from "@/components/timeline/use-filmstrip";
import { pointAt, useChat } from "@/components/chat/use-chat";
import { useElementSize } from "@/hooks/use-element-size";
import { usePlayhead } from "@/hooks/use-playhead";
import { chaptersOf } from "@/lib/edl/chapters";
import { isStill, segmentAt, speedOf } from "@/lib/edl/segments";
import { clamp, formatClock } from "@/lib/edl/time";
import { overlayLabel } from "@/lib/library/names";
import { cn } from "@/lib/utils";
import { themeOf } from "@/remotion/theme-of";
import { currentFrame, pausePlayback, seekTo, stepBy } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";
import { setUi, useUiStore } from "@/store/ui-store";
import type { TimelineProject } from "@/types/timeline";

const HEIGHT = 46;
/** Moving less than this is a click. */
const SLACK = 4;

/**
 * The whole video in one strip. A click goes there. Dragging marks a stretch, which goes into the message
 * that is being written, so that "cut this" is a complete sentence.
 */
export function TimeStrip({ project }: { project: TimelineProject }) {
  const { fps, durationInFrames: total } = project;
  const [measure, size] = useElementSize<HTMLDivElement>();
  const width = size?.width ?? 0;
  const strip = useFilmstrip(project.aRollSrc, () => keptOf(project));
  const range = useChat((s) => s.pointing.find((m) => m.kind === "range"));
  const fresh = useChat((s) => s.fresh);
  const chapters = useMemo(() => chaptersOf(project), [project]);
  const [marking, setMarking] = useState<{ from: number; to: number } | null>(null);
  const head = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const hover = useRef<HTMLSpanElement>(null);
  const anchor = useRef<number | null>(null);
  const share = (frame: number) => `${(clamp(frame, 0, total) / total) * 100}%`;

  usePlayhead((frame) => {
    if (head.current) head.current.style.left = share(frame);
    track.current?.setAttribute("aria-valuenow", String(frame));
    track.current?.setAttribute("aria-valuetext", formatClock(frame / fps));
  }, [total, fps]);

  /** Of the version that is on right now, which is another one as soon as "Before" is left. */
  const frameAt = (x: number) => { const box = track.current!.getBoundingClientRect(); const { durationInFrames: long } = useUiStore.getState().peek ?? useProjectStore.getState().project!; return Math.round(clamp((x - box.left) / box.width, 0, 1) * long); };
  const mark = (a: number, b: number) => {
    const [from, to] = a < b ? [a, b] : [b, a];
    if (to - from >= fps * 0.2) pointAt({ kind: "range", from: Math.round((from / fps) * 10) / 10, to: Math.round((to / fps) * 10) / 10 });
  };

  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const element = event.currentTarget;
    const start = { x: event.clientX, frame: frameAt(event.clientX) };
    let last: number | null = null;
    pausePlayback();
    element.setPointerCapture(event.pointerId);
    const move = (e: globalThis.PointerEvent) => {
      if (last === null) {
        if (Math.abs(e.clientX - start.x) < SLACK) return;
        // What is marked is for the next change, and that is made to the newest version.
        setUi({ peek: null });
        start.frame = frameAt(start.x);
      }
      last = frameAt(e.clientX);
      setMarking({ from: Math.min(start.frame, last), to: Math.max(start.frame, last) });
      seekTo(Math.min(total - 1, last));
    };
    const end = (e: globalThis.PointerEvent) => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", end);
      element.removeEventListener("pointercancel", end);
      setMarking(null);
      if (e.type === "pointercancel") return;
      if (last === null) seekTo(Math.min(total - 1, start.frame));
      else mark(start.frame, last);
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", end);
    element.addEventListener("pointercancel", end);
  };

  const keys = (event: KeyboardEvent) => {
    const by = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (by === 0 && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Home") return seekTo(0);
    if (event.key === "End") return seekTo(total - 1);
    // Held with Shift, the arrows mark a stretch from where the playhead was.
    if (event.shiftKey) { setUi({ peek: null }); anchor.current ??= currentFrame(); }
    else anchor.current = null;
    stepBy(by * fps * (event.shiftKey ? 0.5 : 1));
    if (anchor.current !== null) mark(anchor.current, currentFrame());
  };

  const shown = marking ?? (range ? { from: range.from * fps, to: range.to * fps } : null);
  return (
    <div className="pt-1 pb-1.5">
      <div className="relative h-6 text-[0.6875rem] leading-6 text-muted-foreground" aria-hidden={chapters.length === 0}>
        {chapters.map((c) => {
          const room = ((c.to - c.from) / total) * width;
          return room > 34 ? <button key={c.id} type="button" title={`${c.title}, ${formatClock(c.from / fps)}. Click to point at it`} onClick={() => { setUi({ peek: null }); seekTo(c.from); pointAt({ kind: "item", track: "chapter", id: c.id, label: c.title }); }} className="absolute truncate rounded-sm pr-1.5 text-left outline-none hover:text-white focus-visible:ring-1 focus-visible:ring-ring" style={{ left: share(c.from), maxWidth: room }}>{c.title}</button> : null;
        })}
      </div>
      <div ref={measure}>
        <div
          ref={track}
          role="slider"
          tabIndex={0}
          aria-label="Position. Drag to mark a stretch, or hold Shift with the arrow keys"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={0}
          onPointerDown={press}
          onKeyDown={keys}
          onPointerMove={(event) => { if (hover.current) { hover.current.style.left = share(frameAt(event.clientX)); hover.current.dataset.time = formatClock(frameAt(event.clientX) / fps); } }}
          className="group/strip relative cursor-crosshair touch-none rounded-lg outline-none select-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ height: HEIGHT }}
        >
          <div className="absolute inset-0 overflow-hidden rounded-lg bg-lane">
            <Pictures project={project} strip={strip} width={width} />
            {chapters.slice(1).map((c) => <span key={c.id} aria-hidden="true" className="absolute inset-y-0 w-px bg-white/70" style={{ left: share(c.from) }} />)}
            {shown ? <><span aria-hidden="true" className="absolute inset-y-0 left-0 bg-black/60" style={{ width: share(shown.from) }} /><span aria-hidden="true" className="absolute inset-y-0 right-0 bg-black/60" style={{ left: share(shown.to) }} /></> : null}
          </div>
          {fresh.map(([from, to], i) => <span key={`${from}-${i}`} aria-hidden="true" className="edith-pulse pointer-events-none absolute inset-y-0 rounded-md ring-2 ring-white" style={{ left: share(from), width: `max(6px, ${((Math.min(total, to) - from) / total) * 100}%)` }} />)}
          {shown ? (
            <span aria-hidden="true" className="pointer-events-none absolute -inset-y-px rounded-md ring-2 ring-value" style={{ left: share(shown.from), width: share(shown.to - shown.from) }}>
              <span className="absolute -top-6 left-1/2 -translate-x-1/2 rounded-md bg-value px-1.5 py-0.5 font-mono text-[0.6875rem] whitespace-nowrap text-black tabular">{formatClock(shown.from / fps)} to {formatClock(shown.to / fps)}</span>
            </span>
          ) : null}
          <span ref={hover} aria-hidden="true" data-time="" className={cn("pointer-events-none absolute inset-y-0 w-px bg-white/60 opacity-0 after:absolute after:-top-6 after:left-1/2 after:-translate-x-1/2 after:rounded-md after:bg-black/90 after:px-1.5 after:py-0.5 after:font-mono after:text-[0.6875rem] after:text-white after:content-[attr(data-time)]", !marking && "group-hover/strip:opacity-100")} />
          <span ref={head} aria-hidden="true" className="pointer-events-none absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.6)]" />
        </div>
      </div>
      <Things project={project} share={share} />
    </div>
  );
}

/** Where the graphics are, as thin marks. Each of them can be pointed at. */
const Things = memo(function Things({ project, share }: { project: TimelineProject; share: (frame: number) => string }) {
  const { overlays, durationInFrames: total } = project;
  const own = overlays.filter((o) => !o.lasts);
  if (own.length === 0) return <div className="h-2" />;
  return (
    <div className="relative mt-1.5 h-2" role="group" aria-label="Graphics in the video">
      {own.map((o) => (
        <button
          key={o.id}
          type="button"
          tabIndex={-1}
          title={`${overlayLabel(o)}. Click to point at it`}
          aria-label={`Point at ${overlayLabel(o)}`}
          onClick={() => { seekTo(Math.min(total - 1, o.startFrame + Math.min(36, Math.floor(o.durationInFrames / 2)))); pointAt({ kind: "item", track: "overlay", id: o.id, label: overlayLabel(o) }); }}
          className="absolute inset-y-0 flex min-w-1 items-center px-px outline-none"
          style={{ left: share(o.startFrame), width: `${(o.durationInFrames / total) * 100}%` }}
        >
          <span className="h-1 w-full rounded-full bg-[#8d78e0] hover:bg-white" />
        </button>
      ))}
    </div>
  );
});

/** Pictures from the recording, each the one nearest to what plays there. */
const Pictures = memo(function Pictures({ project, strip, width }: { project: TimelineProject; strip: Filmstrip | null; width: number }) {
  const { aRollSegments, durationInFrames: total, fps } = project;
  const accent = themeOf(project).palette.accent;
  if (width === 0) return null;
  const cell = (HEIGHT * THUMB.width) / THUMB.height;
  const count = Math.max(1, Math.ceil(width / cell));
  const filmed = aRollSegments.filter((s) => !isStill(s) || s.still?.frame !== undefined);
  /** The footage on screen at a frame, or what is nearest to it where a card has the picture to itself. */
  const footageAt = (frame: number) => { const on = segmentAt(aRollSegments, frame); return on && filmed.includes(on) ? on : filmed.reduce<(typeof filmed)[number] | undefined>((best, s) => (!best || Math.abs(s.startFrame - frame) < Math.abs(best.startFrame - frame) ? s : best), undefined); };
  return (
    <>
      {strip ? Array.from({ length: count }, (_, i) => {
        const frame = Math.min(total - 1, Math.floor(((i + 0.5) * cell * total) / width));
        const clip = footageAt(frame);
        if (!clip) return null;
        const into = Math.min(clip.durationInFrames - 1, Math.max(0, frame - clip.startFrame));
        const seconds = (clip.still?.frame ?? clip.sourceStartFrame + into * speedOf(clip)) / fps;
        return <span key={i} className="absolute inset-y-0 animate-in duration-500 fade-in-0" style={{ left: i * cell, width: cell + 0.5, backgroundImage: `url(${strip.url})`, backgroundSize: `${strip.count * cell}px ${HEIGHT}px`, backgroundPosition: `-${pictureAt(strip, seconds) * cell}px 0` }} />;
      }) : null}
      {aRollSegments.filter((s) => isStill(s) && s.still?.frame === undefined).map((s) => <span key={s.id} className="absolute inset-y-0 min-w-0.5" style={{ left: `${(s.startFrame / total) * 100}%`, width: `${(s.durationInFrames / total) * 100}%`, background: s.still?.color ?? accent }} />)}
    </>
  );
});
