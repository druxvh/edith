"use client";

import { Captions, ChartNoAxesColumn, Film, Scissors, Shuffle, Trash2, ZoomIn, ZoomOut, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, type ComponentType, type PointerEvent } from "react";
import { deleteSelection, splitAtPlayhead } from "@/components/editor/actions";
import { IconButton } from "@/components/editor/icon-button";
import { ARollLane, CaptionLane, OverlayLane, SurfaceContext, TransitionLane } from "@/components/editor/timeline/blocks";
import type { DragSurface } from "@/components/editor/timeline/drag";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useElementSize } from "@/hooks/use-element-size";
import { usePlayhead } from "@/hooks/use-playhead";
import { clamp, formatClock } from "@/lib/edl/time";
import { cn } from "@/lib/utils";
import { currentFrame, pausePlayback, seekTo, togglePlayback, usePlaybackStore } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";
import { MAX_PX_PER_SECOND, select, setTimelineScale, useUiStore } from "@/store/ui-store";

const TRACKS: { name: string; icon: LucideIcon; height: string; Lane: ComponentType<{ ppf: number }> }[] = [
  { name: "A-Roll", icon: Film, height: "h-11", Lane: ARollLane },
  { name: "Charts & Motion", icon: ChartNoAxesColumn, height: "h-9", Lane: OverlayLane },
  { name: "Captions", icon: Captions, height: "h-7", Lane: CaptionLane },
  { name: "Transitions", icon: Shuffle, height: "h-7", Lane: TransitionLane },
];

/** Room before 0:00 for the playhead's handle, and after the end for dragging. */
const PAD_START = 10;
const PAD_END = 28;

export function Timeline() {
  const total = useProjectStore((state) => state.project!.durationInFrames);
  const fps = useProjectStore((state) => state.project!.fps);
  const pxPerSecond = useUiStore((state) => state.pxPerSecond);
  const dragPxPerSecond = useUiStore((state) => state.dragPxPerSecond);

  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const [measure, size] = useElementSize<HTMLDivElement>();
  const setScroller = useCallback(
    (element: HTMLDivElement | null) => {
      scroller.current = element;
      return measure(element);
    },
    [measure],
  );

  const viewport = size?.width ?? 0;
  const seconds = total / fps;
  const fit = Math.max(1, (viewport - PAD_START - PAD_END) / seconds);
  const max = Math.max(MAX_PX_PER_SECOND, fit * 4);
  const scale = dragPxPerSecond ?? clamp(pxPerSecond ?? fit, fit, max);
  const ppf = scale / fps;

  /* Zooming keeps one moment still on screen: the playhead, or whatever is under the pointer. */
  const anchor = useRef<{ frame: number; x: number } | null>(null);
  const zoomTo = (next: number, at?: { frame: number; x: number }) => {
    const element = scroller.current;
    if (!element) return;
    const frame = at?.frame ?? currentFrame();
    const x = at?.x ?? clamp(PAD_START + frame * ppf - element.scrollLeft, 0, viewport);
    anchor.current = { frame, x };
    setTimelineScale(next <= fit * 1.01 ? null : Math.min(next, max));
  };
  useLayoutEffect(() => {
    if (!anchor.current || !scroller.current) return;
    scroller.current.scrollLeft = PAD_START + anchor.current.frame * ppf - anchor.current.x;
    anchor.current = null;
  }, [ppf]);

  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const element = scroller.current!;
    const x = event.clientX - element.getBoundingClientRect().left;
    zoomTo(scale * Math.exp(-event.deltaY * 0.006), { frame: (x + element.scrollLeft - PAD_START) / ppf, x });
  });
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    // React's wheel listener is passive, which would let the browser zoom the page instead.
    const listener = (event: WheelEvent) => onWheel(event);
    element.addEventListener("wheel", listener, { passive: false });
    return () => element.removeEventListener("wheel", listener);
  }, []);

  usePlayhead(
    (frame) => {
      const element = scroller.current;
      if (!element || !playhead.current) return;
      const x = frame * ppf;
      playhead.current.style.transform = `translateX(${x}px)`;
      const left = element.scrollLeft;
      const outside = x < left - PAD_START || x > left + element.clientWidth - PAD_END;
      if (outside && !scrubbing.current && useUiStore.getState().dragPxPerSecond === null) element.scrollLeft = Math.max(0, x - 40);
    },
    [ppf],
  );

  const scrub = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const element = event.currentTarget;
    const wasPlaying = usePlaybackStore.getState().playing;
    pausePlayback();
    scrubbing.current = true;
    element.setPointerCapture(event.pointerId);
    const seek = (clientX: number) => {
      const origin = content.current!.getBoundingClientRect().left;
      seekTo(clamp((clientX - origin) / ppf, 0, total - 1));
    };
    const move = (e: globalThis.PointerEvent) => seek(e.clientX);
    const stop = (e: globalThis.PointerEvent) => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", stop);
      element.removeEventListener("pointercancel", stop);
      scrubbing.current = false;
      if (wasPlaying) togglePlayback(e);
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", stop);
    element.addEventListener("pointercancel", stop);
    seek(event.clientX);
  };

  const surface = useCallback((): DragSurface | null => {
    if (!scroller.current || !content.current || !guide.current) return null;
    return { scroller: scroller.current, content: content.current, guide: guide.current };
  }, []);

  // The slider moves evenly through magnification, not pixels.
  const zoomPosition = Math.log(scale / fit) / Math.log(max / fit);

  return (
    <section aria-label="Timeline" className="shrink-0 border-t bg-panel pb-1">
      <div className="flex h-10 items-center gap-1 px-3">
        <IconButton label="Split at playhead" shortcut="S" onClick={splitAtPlayhead}><Scissors /></IconButton>
        <DeleteButton />
        <div className="ml-auto flex items-center gap-1">
          <IconButton label="Zoom out" onClick={() => zoomTo(scale / 1.5)} disabled={scale <= fit}><ZoomOut /></IconButton>
          <Slider
            className="w-28"
            value={[clamp(zoomPosition, 0, 1)]}
            min={0}
            max={1}
            step={0.01}
            aria-label="Timeline zoom"
            onValueChange={([position]) => zoomTo(fit * (max / fit) ** position)}
          />
          <IconButton label="Zoom in" onClick={() => zoomTo(scale * 1.5)} disabled={scale >= max}><ZoomIn /></IconButton>
          <Button variant="ghost" size="sm" onClick={() => zoomTo(fit)} disabled={pxPerSecond === null}>Fit</Button>
        </div>
      </div>

      <div className="flex">
        <div className="w-36 shrink-0 border-r pt-6 max-md:w-10" aria-hidden="true">
          {TRACKS.map(({ name, icon: Icon, height }) => (
            <div key={name} className={cn("mt-1 flex items-center gap-2 px-3 text-xs text-muted-foreground", height)}>
              <Icon className="size-3.5 shrink-0" />
              <span className="truncate max-md:hidden">{name}</span>
            </div>
          ))}
        </div>

        <div ref={setScroller} data-testid="timeline-scroller" className="edith-scrollbar min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain">
          <div className="touch-none pb-1.5" style={{ width: PAD_START + total * ppf + PAD_END }} onPointerDown={scrub}>
            <div ref={content} className="relative" style={{ marginLeft: PAD_START, width: total * ppf }}>
              {size ? (
                <SurfaceContext value={surface}>
                  <Ruler scale={scale} seconds={seconds} />
                  {TRACKS.map(({ name, height, Lane }) => (
                    <div
                      key={name}
                      role="group"
                      aria-label={name}
                      className={cn("relative mt-1 rounded-[4px] bg-white/[0.035]", height)}
                      onPointerDown={() => select(null)}
                    >
                      <Lane ppf={ppf} />
                    </div>
                  ))}
                </SurfaceContext>
              ) : null}
              <div ref={guide} className="pointer-events-none absolute inset-y-0 left-0 z-20 w-px bg-white opacity-0" aria-hidden="true" />
              <div ref={playhead} data-testid="playhead" className="pointer-events-none absolute inset-y-0 left-0 z-30 -ml-px w-0.5 bg-playhead" aria-hidden="true">
                <span className="absolute top-0 left-1/2 h-3.5 w-2.5 -translate-x-1/2 rounded-t-[3px] bg-playhead [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function DeleteButton() {
  const empty = useUiStore((state) => state.selection === null);
  return (
    <IconButton label="Delete selected" shortcut="⌫" onClick={deleteSelection} disabled={empty}><Trash2 /></IconButton>
  );
}

const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120];

function Ruler({ scale, seconds }: { scale: number; seconds: number }) {
  const step = STEPS.find((candidate) => candidate * scale >= 64) ?? 300;
  const labels = useMemo(() => Array.from({ length: Math.floor(seconds / step) + 1 }, (_, i) => i * step), [seconds, step]);
  const minor = (step / 5) * scale;
  return (
    <div
      className="relative h-6 cursor-pointer"
      style={{
        backgroundImage: "linear-gradient(to right, rgb(255 255 255 / 16%) 1px, transparent 1px)",
        backgroundSize: `${minor}px 4px`,
        backgroundPosition: "0 bottom",
        backgroundRepeat: "repeat-x",
      }}
      aria-hidden="true"
    >
      {labels.map((at) => (
        <span key={at} className="absolute top-0 bottom-0 border-l border-white/25 pl-1 text-[10px] leading-4 text-muted-foreground tabular select-none" style={{ left: at * scale }}>
          {step < 1 && at % 1 !== 0 ? "" : formatClock(at)}
        </span>
      ))}
    </div>
  );
}
