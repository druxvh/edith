"use client";

import { Eye, EyeOff, Hand, Lock, LockOpen, Magnet, MapPin, MousePointer2, Scissors, Type, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type DragEvent, type PointerEvent, type RefObject } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { Panel } from "@/components/bench/panel";
import { heldItem } from "@/components/library/drag";
import { addFile, addGraphic, addMarker, addSound, applyLook, applyLoop, applyMotion, applyMove, applyTransition } from "@/components/studio/actions";
import { audioLane, CaptionLane, overlayLane, SurfaceContext, TransitionLane, VideoLane, VoiceLane } from "@/components/timeline/blocks";
import { BlockMenu } from "@/components/timeline/block-menu";
import { COMPACT_QUERY, headerWidth, overlayTrackAt, snap, snapPoints, type DragSurface } from "@/components/timeline/drag";
import { LevelMeter } from "@/components/timeline/level-meter";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { useElementSize } from "@/hooks/use-element-size";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePlayhead } from "@/hooks/use-playhead";
import { nearestCut, toggleHidden, toggleLocked, trackOf } from "@/lib/edl/edit";
import { segmentAt } from "@/lib/edl/segments";
import { clamp, formatClock, formatTimecode } from "@/lib/edl/time";
import { SOUNDS } from "@/lib/library/animations";
import { GRAPHICS } from "@/lib/library/graphics";
import { TRANSITIONS } from "@/lib/library/transitions";
import { cn } from "@/lib/utils";
import { currentFrame, pausePlayback, seekTo, togglePlayback, usePlaybackStore } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { MAX_PX_PER_SECOND, select, setTimelineScale, setUi, useUiStore, type Tool, type TrackId } from "@/store/ui-store";
import type { Lane } from "@/types/timeline";

interface LaneSpec {
  lane: Lane;
  code: string;
  name: string;
  height: number;
  Blocks: ComponentType<{ ppf: number }>;
  sound?: boolean;
}
const LANES: LaneSpec[] = [
  { lane: "captions", code: "C1", name: "Captions", height: 28, Blocks: CaptionLane },
  { lane: "overlay-2", code: "V4", name: "Graphics 3", height: 30, Blocks: overlayLane(2) },
  { lane: "overlay-1", code: "V3", name: "Graphics 2", height: 30, Blocks: overlayLane(1) },
  { lane: "overlay-0", code: "V2", name: "Charts & Motion", height: 32, Blocks: overlayLane(0) },
  { lane: "transitions", code: "T1", name: "Transitions", height: 22, Blocks: TransitionLane },
  { lane: "video", code: "V1", name: "A-Roll", height: 54, Blocks: VideoLane },
  { lane: "voice", code: "A1", name: "Voice", height: 34, Blocks: VoiceLane, sound: true },
  { lane: "audio-0", code: "A2", name: "Music", height: 32, Blocks: audioLane(0), sound: true },
  { lane: "audio-1", code: "A3", name: "Effects", height: 32, Blocks: audioLane(1), sound: true },
];

/** Room before 0:00 for the playhead's handle, and after the end for dragging. */
const PAD_START = 10;
const PAD_END = 40;

const TOOLS: { id: Tool; label: string; shortcut: string; icon: typeof Hand }[] = [
  { id: "select", label: "Selection tool", shortcut: "V", icon: MousePointer2 },
  { id: "razor", label: "Razor tool", shortcut: "C", icon: Scissors },
  { id: "hand", label: "Hand tool", shortcut: "H", icon: Hand },
];
const PLAIN_TEXT = GRAPHICS.find((g) => g.name === "Plain text")!;

export function Timeline() {
  return (
    <div className="flex h-full min-h-0 gap-1">
      <ToolStrip />
      <Panel label="Timeline" className="flex-1">
        <TimelineBar />
        <div className="flex min-h-0 flex-1">
          <Lanes />
          <LevelMeter />
        </div>
      </Panel>
    </div>
  );
}

function ToolStrip() {
  const tool = useUiStore((state) => state.tool);
  return (
    <div role="toolbar" aria-label="Tools" aria-orientation="vertical" className="flex w-10 shrink-0 flex-col items-center gap-1 rounded-lg bg-panel py-1.5">
      {TOOLS.map(({ id, label, shortcut, icon: Icon }) => (
        <IconButton key={id} label={label} shortcut={shortcut} side="right" onClick={() => setUi({ tool: id })} aria-pressed={tool === id} className={tool === id ? "bg-blue text-white hover:bg-blue" : undefined}><Icon /></IconButton>
      ))}
      <span className="my-1 h-px w-5 bg-line" />
      <IconButton label="Add text at the playhead" shortcut="T" side="right" onClick={() => addGraphic(PLAIN_TEXT)}><Type /></IconButton>
    </div>
  );
}

function TimelineBar() {
  const fps = useProjectStore((state) => state.project!.fps);
  const snapping = useUiStore((state) => state.snapping);
  const timecode = useRef<HTMLSpanElement>(null);
  usePlayhead((frame) => {
    if (timecode.current) timecode.current.textContent = formatTimecode(frame, fps);
  }, [fps]);
  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b px-3">
      <span ref={timecode} className="w-[72px] text-[0.9375rem] font-semibold text-value tabular" />
      <span className="mx-1.5 h-4 w-px bg-line" />
      <IconButton label="Snap to edges" shortcut="S" active={snapping} onClick={() => setUi({ snapping: !snapping })}><Magnet /></IconButton>
      <IconButton label="Add or remove a marker" shortcut="M" onClick={addMarker}><MapPin /></IconButton>
      <span className="ml-auto truncate text-xs text-muted-foreground max-lg:hidden">Drag anything from the library onto a track</span>
    </div>
  );
}

function LaneHeader({ spec, width }: { spec: LaneSpec; width: number }) {
  const hidden = useProjectStore((state) => state.project!.hiddenLanes?.includes(spec.lane) ?? false);
  const locked = useProjectStore((state) => state.project!.lockedLanes?.includes(spec.lane) ?? false);
  const [On, Off] = spec.sound ? [Volume2, VolumeX] : [Eye, EyeOff];
  const verb = spec.sound ? (hidden ? "Unmute" : "Mute") : hidden ? "Show" : "Hide";
  const small = "size-5 max-lg:hidden [&_svg:not([class*='size-'])]:size-3.5";
  return (
    <div className="sticky left-0 z-40 flex shrink-0 items-center gap-1 border-r border-b border-b-black/40 bg-panel pr-1 pl-1.5" style={{ width }}>
      <span className={cn("flex h-5 w-6 shrink-0 items-center justify-center rounded-[3px] text-[11px] font-semibold", hidden ? "bg-[#333] text-muted-foreground" : "bg-blue/85 text-white")}>{spec.code}</span>
      <span className={cn("min-w-0 flex-1 truncate text-xs max-lg:hidden", hidden && "text-muted-foreground line-through")} title={spec.name}>{spec.name}</span>
      {spec.lane === "voice" ? null : (
        <IconButton label={`${locked ? "Unlock" : "Lock"} ${spec.name}`} className={cn(small, locked ? "text-[#ffb84d]" : "text-[#7d7d7d]")} onClick={() => editProject((p) => toggleLocked(p, spec.lane))}>
          {locked ? <Lock /> : <LockOpen />}
        </IconButton>
      )}
      <IconButton label={`${verb} ${spec.name}`} className={cn(small, hidden ? "text-destructive" : "text-[#b5b5b5]")} onClick={() => editProject((p) => toggleHidden(p, spec.lane))}>
        {hidden ? <Off /> : <On />}
      </IconButton>
    </div>
  );
}

function Lanes() {
  const total = useProjectStore((state) => state.project!.durationInFrames);
  const fps = useProjectStore((state) => state.project!.fps);
  const usedTracks = useProjectStore((state) => state.project!.overlays.reduce((top, o) => Math.max(top, trackOf(o)), 0));
  const pxPerSecond = useUiStore((state) => state.pxPerSecond);
  const dragPxPerSecond = useUiStore((state) => state.dragPxPerSecond);
  const tool = useUiStore((state) => state.tool);
  const HEADER = headerWidth(useMediaQuery(COMPACT_QUERY));

  const scroller = useRef<HTMLDivElement>(null);
  const bench = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLDivElement>(null);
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

  const viewport = Math.max(0, (size?.width ?? 0) - HEADER);
  const seconds = total / fps;
  const fit = Math.max(1, (viewport - PAD_START - PAD_END) / seconds);
  const max = Math.max(MAX_PX_PER_SECOND, fit * 4);
  const scale = dragPxPerSecond ?? clamp(pxPerSecond ?? fit, fit, max);
  const ppf = scale / fps;
  // One empty graphics track is always on offer above the highest one in use.
  const lanes = LANES.filter(({ lane }) => lane !== "overlay-2" || usedTracks >= 1);

  /* Zooming keeps one moment still on screen: the playhead, or whatever is under the pointer. */
  const anchor = useRef<{ frame: number; x: number } | null>(null);
  const zoomTo = useCallback(
    (next: number, at?: { frame: number; x: number }) => {
      const element = scroller.current;
      if (!element) return;
      const frame = at?.frame ?? currentFrame();
      anchor.current = { frame, x: at?.x ?? clamp(PAD_START + frame * ppf - element.scrollLeft, 0, viewport) };
      setTimelineScale(next <= fit * 1.01 ? null : Math.min(next, max));
    },
    [fit, max, ppf, viewport],
  );
  useLayoutEffect(() => {
    if (!anchor.current || !scroller.current) return;
    scroller.current.scrollLeft = PAD_START + anchor.current.frame * ppf - anchor.current.x;
    anchor.current = null;
  }, [ppf]);

  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey && !event.altKey) return;
    event.preventDefault();
    const element = scroller.current!;
    const x = event.clientX - element.getBoundingClientRect().left - HEADER;
    zoomTo(scale * Math.exp(-event.deltaY * 0.006), { frame: (x + element.scrollLeft - PAD_START) / ppf, x });
  });
  const onZoomKey = useEffectEvent((event: Event) => {
    const { detail } = event as CustomEvent<"in" | "out" | "fit">;
    zoomTo(detail === "fit" ? fit : detail === "in" ? scale * 1.5 : scale / 1.5);
  });
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    // React's wheel listener is passive, which would let the browser zoom the page instead.
    const wheel = (event: WheelEvent) => onWheel(event);
    const zoomKey = (event: Event) => onZoomKey(event);
    element.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("edith:timeline-zoom", zoomKey);
    return () => {
      element.removeEventListener("wheel", wheel);
      window.removeEventListener("edith:timeline-zoom", zoomKey);
    };
  }, []);

  usePlayhead(
    (frame) => {
      const element = scroller.current;
      if (!element || !playhead.current) return;
      const x = frame * ppf;
      playhead.current.style.transform = `translateX(${x}px)`;
      const left = element.scrollLeft;
      const outside = x < left - PAD_START || x > left + element.clientWidth - HEADER - PAD_END;
      if (outside && !scrubbing.current && useUiStore.getState().dragPxPerSecond === null) element.scrollLeft = Math.max(0, x - 40);
    },
    [ppf],
  );

  const frameAt = (clientX: number) => (clientX - origin.current!.getBoundingClientRect().left) / ppf;

  /** A press on empty timeline moves the playhead, or pans with the hand tool. */
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const element = scroller.current!;
    const box = element.getBoundingClientRect();
    // Track headers and scrollbars are not timeline.
    if (event.clientX < box.left + HEADER || event.clientY > box.top + element.clientHeight || event.clientX > box.left + element.clientWidth) return;
    element.setPointerCapture(event.pointerId);
    let move: (e: globalThis.PointerEvent) => void;
    let end = (_e: globalThis.PointerEvent) => {};
    if (tool === "hand") {
      const from = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop };
      move = (e) => {
        element.scrollLeft = from.left - (e.clientX - from.x);
        element.scrollTop = from.top - (e.clientY - from.y);
      };
    } else {
      const wasPlaying = usePlaybackStore.getState().playing;
      pausePlayback();
      scrubbing.current = true;
      move = (e) => seekTo(clamp(frameAt(e.clientX), 0, total - 1));
      end = (e) => {
        scrubbing.current = false;
        if (wasPlaying) togglePlayback(e);
      };
      move(event.nativeEvent);
    }
    const stop = (e: globalThis.PointerEvent) => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", stop);
      element.removeEventListener("pointercancel", stop);
      end(e);
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", stop);
    element.addEventListener("pointercancel", stop);
  };

  const surface = useCallback((): DragSurface | null => {
    if (!scroller.current || !bench.current || !origin.current || !guide.current) return null;
    return { scroller: scroller.current, bench: bench.current, origin: origin.current, guide: guide.current };
  }, []);

  /* Dropping things from the library or the desktop. */
  const [dropping, setDropping] = useState<Lane | "cut" | "block" | null>(null);
  const over = (event: DragEvent) => {
    const item = heldItem();
    if (!item && !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    const project = useProjectStore.getState().project!;
    const at = frameAt(event.clientX);
    if (item?.kind === "transition") {
      const cut = nearestCut(project, at);
      guide.current!.style.opacity = cut ? "1" : "0";
      if (cut) guide.current!.style.transform = `translateX(${cut.startFrame * ppf}px)`;
      setDropping("cut");
      return;
    }
    if (item && item.kind !== "graphic" && item.kind !== "sound") {
      setDropping("block");
      return;
    }
    const snapped = useUiStore.getState().snapping ? snap([at], snapPoints(project, null), 8 / ppf)?.at : undefined;
    guide.current!.style.opacity = "1";
    guide.current!.style.transform = `translateX(${clamp(snapped ?? at, 0, total) * ppf}px)`;
    setDropping(item?.kind === "sound" ? "audio-1" : (`overlay-${overlayTrackAt(event.clientY) ?? 0}` as Lane));
  };
  const endDrop = () => {
    if (guide.current) guide.current.style.opacity = "0";
    setDropping(null);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    endDrop();
    const item = heldItem();
    const project = useProjectStore.getState().project!;
    const raw = clamp(frameAt(event.clientX), 0, total - 1);
    const at = Math.round((useUiStore.getState().snapping ? snap([raw], snapPoints(project, null), 8 / ppf)?.at : undefined) ?? raw);
    const track = overlayTrackAt(event.clientY) ?? undefined;
    const block = document.elementsFromPoint(event.clientX, event.clientY).map((e) => e.closest<HTMLElement>("[data-block]")).find(Boolean)?.dataset.block?.split(":");
    if (!item) {
      for (const file of event.dataTransfer.files) addFile(file, at, track);
      return;
    }
    switch (item.kind) {
      case "graphic":
        return addGraphic(GRAPHICS.find((g) => g.id === item.id)!, at, track);
      case "sound":
        return addSound(SOUNDS.find((s) => s.id === item.id)!, at);
      case "transition":
        return applyTransition(TRANSITIONS.find((t) => t.id === item.id)!, nearestCut(project, raw)?.id);
      case "look":
        return applyLook(item.look, segmentAt(project.aRollSegments, raw)?.id);
      case "move":
        return applyMove(item.move, segmentAt(project.aRollSegments, raw)?.id);
      case "motion":
        return applyMotion(item.edge, item.motion, block?.[0] === "overlay" ? block[1] : undefined);
      case "loop":
        return applyLoop(item.loop, block?.[0] === "overlay" ? block[1] : undefined);
    }
  };

  const openMenu = (event: React.MouseEvent) => {
    const block = (event.target as Element).closest<HTMLElement>("[data-block]")?.dataset.block?.split(":");
    select(block ? { track: block[0] as TrackId, id: block[1] } : null);
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ContextMenu>
        <ContextMenuTrigger asChild onContextMenu={openMenu}>
          <div
            ref={setScroller}
            data-testid="timeline-scroller"
            onPointerDown={press}
            onDragOver={over}
            onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && endDrop()}
            onDrop={drop}
            className={cn("edith-lanes relative min-h-0 flex-1 overflow-auto overscroll-contain", tool === "razor" && "[&_[data-block]]:cursor-crosshair", tool === "hand" && "cursor-grab [&_[data-block]]:cursor-grab")}
          >
            <div ref={bench} className="relative flex min-h-full flex-col touch-none" style={{ width: HEADER + PAD_START + total * ppf + PAD_END, "--ripple": "0px" } as React.CSSProperties}>
              <div className="sticky top-0 z-30 flex h-6 shrink-0 border-b border-black/40 bg-panel">
                <div className="sticky left-0 z-50 shrink-0 border-r bg-panel" style={{ width: HEADER }} />
                {size ? <Ruler scale={scale} seconds={seconds} /> : null}
              </div>
              {size ? (
                <SurfaceContext value={surface}>
                  {lanes.map((spec) => (
                    <div key={spec.lane} className="flex shrink-0" style={{ height: spec.height }}>
                      <LaneHeader spec={spec} width={HEADER} />
                      <div
                        role="group"
                        aria-label={spec.name}
                        data-lane={spec.lane}
                        onPointerDown={(event) => event.button === 0 && tool !== "hand" && select(null)}
                        className={cn("relative flex-1 border-b border-black/40 bg-[#181818]", dropping === spec.lane && "bg-blue/25", dropping === "cut" && spec.lane === "transitions" && "bg-blue/25")}
                      >
                        <div className="absolute inset-y-0" style={{ left: PAD_START, width: total * ppf, transform: "translateX(var(--ripple))" }}>
                          <spec.Blocks ppf={ppf} />
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="flex flex-1"><div className="sticky left-0 z-40 shrink-0 border-r bg-panel" style={{ width: HEADER }} /></div>
                </SurfaceContext>
              ) : null}
              <div ref={origin} className="pointer-events-none absolute inset-y-0 z-[35] w-0" style={{ left: HEADER + PAD_START }} aria-hidden="true">
                <Markers ppf={ppf} />
                <div ref={guide} className="absolute inset-y-0 left-0 w-px bg-white opacity-0" />
                <div ref={playhead} data-testid="playhead" className="absolute inset-y-0 left-0 w-px bg-value">
                  <span className="absolute top-1.5 left-1/2 h-4 w-3 -translate-x-1/2 rounded-t-[2px] bg-value [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)]" />
                </div>
              </div>
            </div>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent><BlockMenu /></ContextMenuContent>
      </ContextMenu>
      <ZoomBar header={HEADER} scroller={scroller} ppf={ppf} total={total} viewport={viewport} fit={fit / fps} max={max / fps} onZoom={(next, at) => zoomTo(next * fps, at)} />
    </div>
  );
}

function Markers({ ppf }: { ppf: number }) {
  const markers = useProjectStore((state) => state.project!.markers);
  return markers?.map((marker) => (
    <span key={marker.id} className="absolute inset-y-0 w-px bg-[#5fd38d]/45" style={{ left: marker.frame * ppf }}>
      <span className="absolute top-1 left-1/2 size-2 -translate-x-1/2 rotate-45 rounded-[1px] bg-[#5fd38d]" />
    </span>
  ));
}

const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120];

function Ruler({ scale, seconds }: { scale: number; seconds: number }) {
  const step = STEPS.find((candidate) => candidate * scale >= 70) ?? 300;
  const labels = useMemo(() => Array.from({ length: Math.floor(seconds / step) + 1 }, (_, i) => i * step), [seconds, step]);
  return (
    <div className="relative cursor-pointer" style={{ marginLeft: PAD_START, width: seconds * scale }} aria-hidden="true">
      <span className="absolute inset-x-0 bottom-0 h-1" style={{ backgroundImage: "linear-gradient(to right, #6a6a6a 1px, transparent 1px)", backgroundSize: `${(step / 10) * scale}px 100%` }} />
      {labels.map((at) => (
        <span key={at} className="absolute top-0 bottom-0 border-l border-[#7a7a7a] pl-1 text-[10px] leading-4 text-muted-foreground tabular select-none" style={{ left: at * scale }}>
          {step < 1 && at % 1 !== 0 ? "" : formatClock(at)}
        </span>
      ))}
    </div>
  );
}

/** Scrollbar and zoom in one: drag the middle to travel, drag either round end to zoom. */
function ZoomBar({ header, scroller, ppf, total, viewport, fit, max, onZoom }: { header: number; scroller: RefObject<HTMLDivElement | null>; ppf: number; total: number; viewport: number; fit: number; max: number; onZoom: (ppf: number, at: { frame: number; x: number }) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const width = PAD_START + total * ppf + PAD_END;

  const place = () => {
    if (!thumb.current || !scroller.current) return;
    thumb.current.style.left = `${(scroller.current.scrollLeft / width) * 100}%`;
    thumb.current.style.width = `${Math.min(1, viewport / width) * 100}%`;
  };
  // Re-attached on every render, which only happens when the scale or size changed.
  useEffect(() => {
    const element = scroller.current;
    place();
    element?.addEventListener("scroll", place, { passive: true });
    return () => element?.removeEventListener("scroll", place);
  });

  const drag = (part: "body" | "start" | "end") => (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const element = scroller.current;
    const rail = track.current?.getBoundingClientRect();
    if (!element || !rail) return;
    const from = { x: event.clientX, scroll: element.scrollLeft, width, ppf };
    // The far end of the visible range stays put while the near one is dragged.
    const still = part === "start" ? { frame: (from.scroll + viewport - PAD_START) / ppf, x: viewport } : { frame: (from.scroll - PAD_START) / ppf, x: 0 };
    const share = viewport / from.width;
    const move = (e: globalThis.PointerEvent) => {
      const moved = (e.clientX - from.x) / rail.width;
      if (part === "body") element.scrollLeft = from.scroll + moved * from.width;
      else onZoom(clamp((from.ppf * share) / Math.max(0.01, share + (part === "end" ? moved : -moved)), fit, max), still);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  return (
    <div className="flex h-5 shrink-0 items-center border-t">
      <div className="h-full shrink-0 border-r" style={{ width: header }} />
      <div ref={track} className="relative mx-2 h-2.5 min-w-0 flex-1">
        <div ref={thumb} onPointerDown={drag("body")} title="Drag to scroll. Drag an end to zoom." className="absolute inset-y-0 min-w-7 touch-none rounded-full bg-[#4a4a4a] hover:bg-[#5a5a5a]">
          <span onPointerDown={drag("start")} className="absolute top-0 left-0 size-2.5 cursor-ew-resize touch-none rounded-full border-2 border-[#c9c9c9] bg-panel" />
          <span onPointerDown={drag("end")} className="absolute top-0 right-0 size-2.5 cursor-ew-resize touch-none rounded-full border-2 border-[#c9c9c9] bg-panel" />
        </div>
      </div>
    </div>
  );
}

export const zoomTimeline = (direction: "in" | "out" | "fit") => window.dispatchEvent(new CustomEvent("edith:timeline-zoom", { detail: direction }));
