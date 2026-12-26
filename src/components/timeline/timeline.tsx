"use client";

import { ChevronDown, ChevronsDownUp, ChevronsUpDown, Copy, Eraser, Eye, Layers2, LockOpen, Magnet, MapPin, Maximize2, Minus, MousePointer2, Plus, Rows3, Scissors, Slice, Trash2, Type } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { heldItem } from "@/components/library/drag";
import { addFile, addGraphic, addMarker, addSound, applyLook, applyLoop, applyMotion, applyMove, applyStage, applyTransition, deleteSelection, duplicateSelection, foldEveryLayer, newId, removeEmpty, splitAtPlayhead } from "@/components/studio/actions";
import { addEffectBlock, applyEffect } from "@/components/studio/effect-actions";
import { isMenuKey, itemTowards, openMenuAt } from "@/components/studio/getting-around";
import { AddLayer } from "@/components/timeline/add-layer";
import { BlockMenu } from "@/components/timeline/block-menu";
import { clock, rowAt, snap, SNAP_PX, snapPoints, type DragSurface, type RowTarget } from "@/components/timeline/drag";
import { EmptyRow } from "@/components/timeline/empty-row";
import { LayerHeader } from "@/components/timeline/layer-header";
import { LevelMeter } from "@/components/timeline/level-meter";
import { CaptionsRow, GraphicsRow, SoundRow, SurfaceContext, VideoRow } from "@/components/timeline/rows";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useElementSize } from "@/hooks/use-element-size";
import { usePlayhead } from "@/hooks/use-playhead";
import { nearestCut, type BlockRef } from "@/lib/edl/edit";
import { addLayer, isLayerOn, labelOf, layerItems, updateLayers } from "@/lib/edl/layers";
import { segmentAt } from "@/lib/edl/segments";
import { clamp, formatClock, formatTimecode } from "@/lib/edl/time";
import { SOUNDS } from "@/lib/library/animations";
import { effectTemplate } from "@/lib/library/effects";
import { GRAPHICS } from "@/lib/library/graphics";
import { MOTION_TEMPLATES } from "@/lib/library/motion";
import { blockLabel } from "@/lib/library/names";
import { TRANSITIONS } from "@/lib/library/transitions";
import { cn } from "@/lib/utils";
import { TEXT_SCALE, useComfort, useCrowding } from "@/store/comfort-store";
import { setPreference, useLayout, type RowSize } from "@/store/layout-store";
import { currentFrame, pausePlayback, seekTo, togglePlayback, usePlaybackStore } from "@/store/playback-store";
import { adjustView, editProject, useProjectStore } from "@/store/project-store";
import { MAX_PX_PER_SECOND, select, selectedRefs, setTimelineScale, setUi, useUiStore, type TrackId } from "@/store/ui-store";
import type { Layer, LayerKind } from "@/types/timeline";

const ROW_HEIGHT: Record<RowSize, Record<LayerKind, number>> = {
  small: { captions: 24, graphics: 24, video: 62, sound: 26 },
  medium: { captions: 28, graphics: 32, video: 82, sound: 34 },
  large: { captions: 38, graphics: 48, video: 124, sound: 58 },
};
/** Thin enough to stack a dozen, tall enough to still show what is where and to be unfolded. */
const FOLDED: Record<LayerKind, number> = { captions: 14, graphics: 14, video: 20, sound: 14 };
/** Rows grow with the letters and buttons in them. A height somebody dragged stays as it is. */
function useRowHeight(layer: Layer): number {
  const size = useLayout((state) => state.rows);
  const larger = useComfort((state) => TEXT_SCALE[state.text] * (state.targets ? 1.18 : 1));
  return !layer.folded && layer.height ? layer.height : Math.round((layer.folded ? FOLDED : ROW_HEIGHT[size])[layer.kind] * larger);
}

/** Room before 0:00 for the playhead's handle, and after the end for dragging. */
const PAD_START = 12;
const PAD_END = 48;
const RULER = 26;
const NARROW_HEADERS = 44;

const PLAIN_TEXT = GRAPHICS.find((g) => g.name === "Plain text")!;
export const templateById = (id: string) => GRAPHICS.find((g) => g.id === id) ?? MOTION_TEMPLATES.find((g) => g.id === id);

export function Timeline() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <TimelineBar />
      <div className="flex min-h-0 flex-1">
        <Lanes />
        <LevelMeter />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Toolbar                                                             */
/* ------------------------------------------------------------------ */

const Rule = () => <span className="mx-1 h-4 w-px shrink-0 bg-line" />;

function TimelineBar() {
  const fps = useProjectStore((state) => state.project!.fps);
  const snapping = useUiStore((state) => state.snapping);
  const tool = useUiStore((state) => state.tool);
  const selected = useUiStore((state) => state.selection !== null);
  const timecode = useRef<HTMLSpanElement>(null);
  const [measure, size] = useElementSize<HTMLDivElement>();
  const roomy = (size?.width ?? 0) > 760 * useCrowding();
  usePlayhead((frame) => {
    if (timecode.current) timecode.current.textContent = formatTimecode(frame, fps);
  }, [fps]);
  return (
    <div ref={measure} role="toolbar" aria-label="Timeline tools" className="flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto border-b px-2 [scrollbar-width:none]">
      <span ref={timecode} className="mr-1 w-[4.65rem] shrink-0 font-mono text-[0.8125rem] font-medium text-value tabular" />
      <Rule />
      <IconButton label="Select and move" shortcut="select" active={tool === "select"} onClick={() => setUi({ tool: "select" })}><MousePointer2 /></IconButton>
      <IconButton label="Razor: click a clip to cut it" shortcut="razor" active={tool === "razor"} className={tool === "razor" ? "bg-value text-black hover:bg-value hover:text-black" : undefined} onClick={() => setUi({ tool: tool === "razor" ? "select" : "razor" })}><Slice /></IconButton>
      <Rule />
      {roomy ? (
        <Button variant="ghost" size="xs" onClick={splitAtPlayhead} title="Split at the playhead (⌘K)"><Scissors aria-hidden="true" />Split</Button>
      ) : (
        <IconButton label="Split at the playhead" shortcut="split" onClick={splitAtPlayhead}><Scissors /></IconButton>
      )}
      <IconButton label="Duplicate" shortcut="duplicate" disabled={!selected} onClick={duplicateSelection}><Copy /></IconButton>
      <IconButton label="Delete" shortcut="delete" disabled={!selected} onClick={deleteSelection}><Trash2 /></IconButton>
      <Rule />
      {roomy ? (
        <Button variant="ghost" size="xs" onClick={() => addGraphic(PLAIN_TEXT)} title="Add text at the playhead (T)"><Type aria-hidden="true" />Text</Button>
      ) : (
        <IconButton label="Add text at the playhead" shortcut="text" onClick={() => addGraphic(PLAIN_TEXT)}><Type /></IconButton>
      )}
      <AddLayer>
        {roomy ? <Button variant="ghost" size="xs"><Layers2 aria-hidden="true" />Add layer</Button> : <Button variant="ghost" size="icon-sm" aria-label="Add a layer" title="Add a layer"><Layers2 aria-hidden="true" /></Button>}
      </AddLayer>
      <IconButton label="Add or remove a marker" shortcut="marker" onClick={addMarker}><MapPin /></IconButton>
      <span className="min-w-2 flex-1" />
      <IconButton label={snapping ? "Snapping is on" : "Snapping is off"} shortcut="snapping" active={snapping} onClick={() => setUi({ snapping: !snapping })}><Magnet /></IconButton>
      <Rule />
      <IconButton label="Zoom out" shortcut="zoomOut" onClick={() => zoomTimeline("out")}><Minus /></IconButton>
      <IconButton label="Zoom in" shortcut="zoomIn" onClick={() => zoomTimeline("in")}><Plus /></IconButton>
      <IconButton label="Show the whole video" shortcut="zoomFit" onClick={() => zoomTimeline("fit")}><Maximize2 /></IconButton>
    </div>
  );
}

const ROW_SIZES: { value: RowSize; label: string }[] = [{ value: "small", label: "Small rows" }, { value: "medium", label: "Medium rows" }, { value: "large", label: "Large rows" }];

/** What can be done to all of the rows at once, behind the word "Layers". */
function LayersMenu({ narrow }: { narrow: boolean }) {
  const rows = useLayout((state) => state.rows);
  const layers = useProjectStore((state) => state.project!.layers);
  const some = (test: (layer: Layer) => unknown) => layers.some(test);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Layers: row size, folding and more" title="Row size, folding and more" onPointerDown={(event) => event.stopPropagation()} className={cn("flex h-5 min-w-0 items-center gap-1 rounded-[5px] outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-ring", narrow ? "px-0.5" : "px-1")}>
          {narrow ? <Rows3 className="size-3.5" aria-hidden="true" /> : <>Layers<ChevronDown className="size-3" aria-hidden="true" /></>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuRadioGroup value={rows} onValueChange={(next) => setPreference({ rows: next as RowSize })}>
          {ROW_SIZES.map(({ value, label }) => <DropdownMenuRadioItem key={value} value={value}>{label}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
        <DropdownMenuItem disabled={!some((l) => l.height)} onSelect={() => adjustView((p) => updateLayers(p, { height: undefined }))}>Forget heights set by hand</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!some((l) => !l.folded && l.kind !== "video")} onSelect={() => foldEveryLayer(true)}><ChevronsDownUp />Fold all but the video</DropdownMenuItem>
        <DropdownMenuItem disabled={!some((l) => l.folded)} onSelect={() => foldEveryLayer(false)}><ChevronsUpDown />Unfold all</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!some((l) => l.hidden)} onSelect={() => editProject((p) => updateLayers(p, { hidden: undefined }), { label: "Showed every layer" })}><Eye />Show every layer</DropdownMenuItem>
        <DropdownMenuItem disabled={!some((l) => l.locked)} onSelect={() => editProject((p) => updateLayers(p, { locked: undefined }), { label: "Unlocked every layer" })}><LockOpen />Unlock every layer</DropdownMenuItem>
        <DropdownMenuItem onSelect={removeEmpty}><Eraser />Remove empty layers</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ------------------------------------------------------------------ */
/* Rows                                                                */
/* ------------------------------------------------------------------ */

function Row({ layer, ppf, total, headers, dropping, container, onLine }: { layer: Layer; ppf: number; total: number; headers: number; dropping: boolean; container: () => HTMLElement | null; onLine: (y: number | null) => void }) {
  const height = useRowHeight(layer);
  const on = useProjectStore((state) => isLayerOn(state.project!, layer));
  const empty = useProjectStore((state) => (layer.kind === "graphics" || layer.kind === "sound") && layerItems(state.project!, layer).length === 0);
  const selected = useUiStore((state) => state.selection?.track === "layer" && state.selection.id === layer.id);
  return (
    <div className="flex shrink-0" data-layer={layer.id} data-kind={layer.kind} data-label={labelOf(layer)} data-folded={layer.folded || undefined} style={{ height }}>
      <LayerHeader layer={layer} width={headers} height={height} container={container} onLine={onLine} />
      <div role="group" aria-label={layer.name} className={cn("relative flex-1 border-b border-black/50", dropping ? "bg-value/20" : selected ? "bg-[#17171b]" : "bg-lane")}>
        {empty && !layer.folded && !layer.locked && !dropping ? <span className="absolute inset-0" style={{ paddingLeft: PAD_START }}><EmptyRow layer={layer} left={headers} /></span> : null}
        <div className={cn("absolute inset-y-0 transition-opacity", !on && "opacity-35", layer.locked && "[background-image:repeating-linear-gradient(135deg,rgb(255_255_255/0.05)_0_4px,transparent_4px_9px)]")} style={{ left: PAD_START, width: total * ppf, transform: "translateX(var(--ripple))" }}>
          {layer.kind === "video" ? <VideoRow layer={layer} ppf={ppf} height={height - 1} /> : layer.kind === "captions" ? <CaptionsRow ppf={ppf} /> : layer.kind === "sound" ? <SoundRow layer={layer} ppf={ppf} height={height - 1} /> : <GraphicsRow layer={layer} ppf={ppf} />}
        </div>
      </div>
    </div>
  );
}

function Lanes() {
  const total = useProjectStore((state) => state.project!.durationInFrames);
  const fps = useProjectStore((state) => state.project!.fps);
  const layers = useProjectStore((state) => state.project!.layers);
  const pxPerSecond = useUiStore((state) => state.pxPerSecond);
  const dragPxPerSecond = useUiStore((state) => state.dragPxPerSecond);
  const tool = useUiStore((state) => state.tool);
  const wanted = useLayout((state) => state.headers);
  const larger = useComfort((state) => TEXT_SCALE[state.text]);

  const scroller = useRef<HTMLDivElement>(null);
  const bench = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLDivElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const insert = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const razor = useRef<HTMLDivElement>(null);
  const marquee = useRef<HTMLDivElement>(null);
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

  // On a narrow timeline the names give way to icons, so there is room left for the clips.
  const headers = (size?.width ?? 1000) < 460 ? NARROW_HEADERS : Math.round(Math.min(wanted * larger, (size?.width ?? 1000) * 0.4));
  const viewport = Math.max(0, (size?.width ?? 0) - headers);
  const seconds = total / fps;
  const fit = Math.max(1, (viewport - PAD_START - PAD_END) / seconds);
  const max = Math.max(MAX_PX_PER_SECOND, fit * 4);
  const scale = dragPxPerSecond ?? clamp(pxPerSecond ?? fit, fit, max);
  const ppf = scale / fps;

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
    const x = event.clientX - element.getBoundingClientRect().left - headers;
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
      const outside = x < left - PAD_START || x > left + element.clientWidth - headers - PAD_END;
      if (outside && !scrubbing.current && useUiStore.getState().dragPxPerSecond === null) element.scrollLeft = Math.max(0, x - 60);
    },
    [ppf, headers],
  );

  const frameAt = (clientX: number) => (clientX - origin.current!.getBoundingClientRect().left) / ppf;
  const line = (y: number | null) => {
    if (!insert.current || !bench.current) return;
    insert.current.style.opacity = y === null ? "0" : "1";
    if (y !== null) insert.current.style.transform = `translateY(${y - bench.current.getBoundingClientRect().top}px)`;
  };

  /** Runs a pointer gesture on the scroller until it is let go. */
  const follow = (event: PointerEvent<HTMLElement>, move: (e: globalThis.PointerEvent) => void, end: (e: globalThis.PointerEvent) => void = () => {}) => {
    const element = scroller.current!;
    element.setPointerCapture(event.pointerId);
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

  const pan = (event: PointerEvent<HTMLElement>) => {
    event.preventDefault();
    const element = scroller.current!;
    const from = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop };
    follow(event, (e) => {
      element.scrollLeft = from.left - (e.clientX - from.x);
      element.scrollTop = from.top - (e.clientY - from.y);
    });
  };

  const scrub = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const wasPlaying = usePlaybackStore.getState().playing;
    pausePlayback();
    scrubbing.current = true;
    const move = (e: { clientX: number }) => seekTo(clamp(frameAt(e.clientX), 0, total - 1));
    move(event);
    follow(event, move, (e) => {
      scrubbing.current = false;
      if (wasPlaying) togglePlayback(e);
    });
  };

  /** On empty timeline a click moves the playhead there and a drag draws a box that selects. */
  const press = (event: PointerEvent<HTMLDivElement>) => {
    const element = scroller.current!;
    // Menus opened from a row are drawn elsewhere, but React still passes their clicks up to here.
    if (!element.contains(event.target as Node)) return;
    if (event.button === 1) return pan(event);
    if (event.button !== 0) return;
    const box = element.getBoundingClientRect();
    // Row headers and scrollbars are not timeline.
    if (event.clientX < box.left + headers || event.clientY > box.top + element.clientHeight || event.clientX > box.left + element.clientWidth) return;
    const adding = event.shiftKey || event.metaKey || event.ctrlKey;
    const kept = adding ? selectedRefs() : [];
    const from = { x: event.clientX, y: event.clientY, scroll: element.scrollLeft };
    let drawn = false;
    follow(
      event,
      (e) => {
        if (!drawn && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 5) return;
        drawn = true;
        const area = { left: Math.min(from.x - (element.scrollLeft - from.scroll), e.clientX), right: Math.max(from.x - (element.scrollLeft - from.scroll), e.clientX), top: Math.min(from.y, e.clientY), bottom: Math.max(from.y, e.clientY) };
        const base = bench.current!.getBoundingClientRect();
        Object.assign(marquee.current!.style, { opacity: "1", left: `${area.left - base.left}px`, top: `${area.top - base.top}px`, width: `${area.right - area.left}px`, height: `${area.bottom - area.top}px` });
        const hits = [...bench.current!.querySelectorAll<HTMLElement>("[data-block]")].flatMap((block): BlockRef[] => {
          const b = block.getBoundingClientRect();
          if (b.right < area.left || b.left > area.right || b.bottom < area.top || b.top > area.bottom) return [];
          const [track, id] = block.dataset.block!.split(":");
          return track === "transition" ? [] : [{ track: track as TrackId, id }];
        });
        const all = [...kept, ...hits.filter((h) => !kept.some((k) => k.id === h.id))];
        select(all[0] ?? null, all.slice(1));
      },
      () => {
        marquee.current!.style.opacity = "0";
        if (drawn || adding) return;
        select(null);
        seekTo(clamp(frameAt(from.x), 0, total - 1));
      },
    );
  };

  const surface = useCallback((): DragSurface | null => {
    if (!scroller.current || !bench.current || !origin.current || !guide.current || !insert.current || !tip.current) return null;
    return { scroller: scroller.current, bench: bench.current, origin: origin.current, guide: guide.current, insert: insert.current, tip: tip.current, headers: () => headers };
  }, [headers]);

  /* Dropping things from the library or the desktop. */
  const [dropping, setDropping] = useState<string | null>(null);
  const over = (event: DragEvent) => {
    const item = heldItem();
    if (!item && !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    const project = useProjectStore.getState().project!;
    const at = frameAt(event.clientX);
    const video = layers.find((l) => l.kind === "video")!.id;
    const say = (text: string) => {
      tip.current!.textContent = text;
      tip.current!.style.opacity = "1";
      tip.current!.style.transform = `translate(${event.clientX + 14}px, ${event.clientY + 18}px)`;
    };
    const mark = (frame: number | null) => {
      guide.current!.style.opacity = frame === null ? "0" : "1";
      if (frame !== null) guide.current!.style.transform = `translateX(${frame * ppf}px)`;
    };
    if (item?.kind === "transition") {
      const cut = nearestCut(project, at);
      mark(cut?.startFrame ?? null);
      say(cut ? `On the cut at ${clock(cut.startFrame, fps)}` : "No cut has room for a transition");
      setDropping(video);
      return;
    }
    if (item?.kind === "look" || item?.kind === "move") {
      const clip = segmentAt(project.aRollSegments, at);
      mark(null);
      say(clip ? (clip.name ?? `Clip ${project.aRollSegments.indexOf(clip) + 1}`) : "Drop on a clip");
      setDropping(video);
      return;
    }
    if (item?.kind === "effect") {
      const template = effectTemplate(item.id);
      const under = blockUnder(event);
      const rowId = rowUnder(event);
      const row = rowId ? layers.find((l) => l.id === rowId) : undefined;
      const onBlock = !template?.area && under && (under[0] === "aroll" ? template?.on.includes("picture") : under[0] === "overlay" && template?.on.some((s) => s !== "picture"));
      mark(null);
      line(null);
      if (onBlock) {
        setDropping(null);
        say(`On ${blockLabel(project, { track: under[0] as TrackId, id: under[1] })}`);
        return;
      }
      if (row?.kind === "video" || row?.kind === "captions") {
        setDropping(row.id);
        say(row.kind === "video" ? "On all of the footage" : "On every caption");
        return;
      }
    }
    if (item && item.kind !== "graphic" && item.kind !== "sound" && item.kind !== "effect") {
      say("Drop on a graphic");
      return;
    }
    const snapped = useUiStore.getState().snapping ? snap([at], snapPoints(project), SNAP_PX / ppf)?.at : undefined;
    const frame = clamp(snapped ?? at, 0, total);
    mark(frame);
    const row = rowAt(event.clientY, item?.kind === "sound" ? "sound" : "graphics", bench.current!);
    line(row && "insert" in row ? row.y : null);
    setDropping(row && "layer" in row ? row.layer : null);
    say(`${clock(frame, fps)}  ·  ${row && "layer" in row ? layers.find((l) => l.id === row.layer)?.name : "New layer"}`);
  };
  /** The block and the row under the pointer, whatever is drawn on top of them. */
  const blockUnder = (event: DragEvent) => document.elementsFromPoint(event.clientX, event.clientY).map((e) => e.closest<HTMLElement>("[data-block]")).find(Boolean)?.dataset.block?.split(":");
  const rowUnder = (event: DragEvent) => document.elementsFromPoint(event.clientX, event.clientY).map((e) => e.closest<HTMLElement>("[data-layer]")).find(Boolean)?.dataset.layer;
  const endDrop = () => {
    for (const element of [guide, tip]) if (element.current) element.current.style.opacity = "0";
    line(null);
    setDropping(null);
  };
  /** The layer to drop on, made first when the drop was between two rows. */
  const layerFor = (row: RowTarget | null, kind: "graphics" | "sound"): string | undefined => {
    if (!row) return undefined;
    if ("layer" in row) return row.layer;
    const id = newId("layer");
    editProject((p) => addLayer(p, kind, id, { index: row.insert }), { mergeKey: `drop:${id}` });
    return id;
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    endDrop();
    const item = heldItem();
    const project = useProjectStore.getState().project!;
    const raw = clamp(frameAt(event.clientX), 0, total - 1);
    const at = Math.round((useUiStore.getState().snapping ? snap([raw], snapPoints(project), SNAP_PX / ppf)?.at : undefined) ?? raw);
    const block = blockUnder(event);
    const clip = segmentAt(project.aRollSegments, raw)?.id;
    if (!item) {
      for (const file of event.dataTransfer.files) {
        const sound = file.type.startsWith("audio/");
        addFile(file, { atFrame: at, layer: layerFor(rowAt(event.clientY, sound ? "sound" : "graphics", bench.current!), sound ? "sound" : "graphics") });
      }
      return;
    }
    switch (item.kind) {
      case "graphic":
        return addGraphic(templateById(item.id)!, { atFrame: at, layer: layerFor(rowAt(event.clientY, "graphics", bench.current!), "graphics") });
      case "sound":
        return addSound(SOUNDS.find((s) => s.id === item.id)!, at, layerFor(rowAt(event.clientY, "sound", bench.current!), "sound"));
      case "effect": {
        const template = effectTemplate(item.id)!;
        if (!template.area && block && (block[0] === "aroll" || block[0] === "overlay")) return applyEffect(template, "selected", [{ on: block[0] === "aroll" ? "clip" : "graphic", id: block[1] }]);
        const row = layers.find((l) => l.id === rowUnder(event));
        if (!template.area && (row?.kind === "video" || row?.kind === "captions")) return applyEffect(template, "selected", [{ on: "layer", id: row.id }]);
        if (!template.on.includes("area")) return applyEffect(template, "block");
        return void addEffectBlock(template, { atFrame: at, layer: layerFor(rowAt(event.clientY, "graphics", bench.current!), "graphics") });
      }
      case "transition":
        return applyTransition(TRANSITIONS.find((t) => t.id === item.id)!, nearestCut(project, raw)?.id);
      case "look":
        return applyLook(item.look, clip);
      case "move":
        return applyMove(item.move, clip);
      case "stage":
        return applyStage(item.stage, block?.[0] === "aroll" ? block[1] : clip);
      case "motion":
        return applyMotion(item.edge, item.motion, block?.[0] === "overlay" ? block[1] : undefined);
      case "loop":
        return applyLoop(item.loop, block?.[0] === "overlay" ? block[1] : undefined);
    }
  };

  /** Arrow keys walk from item to item while the keyboard is on one. After a click they still move the playhead. */
  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    const item = (event.target as HTMLElement).closest<HTMLElement>("[data-block]");
    if (!item || item !== event.target || !item.matches(":focus-visible")) return;
    const [track, id] = item.dataset.block!.split(":") as [TrackId, string];
    if (isMenuKey(event)) {
      event.preventDefault();
      openMenuAt(item);
      return;
    }
    if (event.metaKey || event.ctrlKey) return;
    if (event.altKey) {
      // What is moved is what the keyboard is on, so it is selected first. The shortcut itself runs after this.
      if (event.key.startsWith("Arrow") && !selectedRefs().some((ref) => ref.id === id)) select({ track, id });
      return;
    }
    const next = itemTowards(bench.current!, item, event.key);
    if (next === undefined || event.shiftKey) return;
    event.preventDefault();
    if (!next) return;
    next.focus({ preventScroll: true });
    const element = scroller.current!;
    const [box, at] = [element.getBoundingClientRect(), next.getBoundingClientRect()];
    // The names on the left and the ruler on top cover part of what scrolls behind them.
    if (at.left < box.left + headers + 8) element.scrollLeft -= box.left + headers + 24 - at.left;
    else if (at.right > box.left + element.clientWidth) element.scrollLeft += Math.min(at.right - box.left - element.clientWidth + 24, at.left - box.left - headers - 24);
    if (at.top < box.top + RULER) element.scrollTop -= box.top + RULER + 4 - at.top;
    else if (at.bottom > box.top + element.clientHeight) element.scrollTop += at.bottom - box.top - element.clientHeight + 4;
  };

  const openMenu = (event: React.MouseEvent) => {
    // A row's own menu has already answered.
    if (event.defaultPrevented) return;
    const block = (event.target as Element).closest<HTMLElement>("[data-block]")?.dataset.block?.split(":");
    if (!block) return select(null);
    const ref: BlockRef = { track: block[0] as TrackId, id: block[1] };
    if (!selectedRefs().some((r) => r.id === ref.id)) select(ref);
  };

  const resizeHeaders = (event: PointerEvent<HTMLElement>) => {
    event.stopPropagation();
    const from = { x: event.clientX, width: headers };
    follow(event, (e) => setPreference({ headers: Math.round(clamp((from.width + e.clientX - from.x) / larger, 112, 320)) }));
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ContextMenu>
        <ContextMenuTrigger asChild onContextMenu={openMenu}>
          <div
            ref={setScroller}
            data-testid="timeline-scroller"
            role="group"
            aria-label="Layers and items. Arrow keys go from item to item, Enter selects one, Shift F10 opens its menu."
            onPointerDown={press}
            onKeyDown={walk}
            onPointerMove={(event) => {
              if (tool !== "razor" || !razor.current || !origin.current) return;
              razor.current.style.transform = `translateX(${event.clientX - origin.current.getBoundingClientRect().left}px)`;
            }}
            onDragOver={over}
            onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && endDrop()}
            onDrop={drop}
            className={cn("edith-lanes group/lanes relative min-h-0 flex-1 overflow-auto overscroll-contain bg-lane", tool === "razor" && "[&_[data-block]]:cursor-crosshair")}
          >
            <div ref={bench} className="relative flex min-h-full flex-col touch-none" style={{ width: headers + PAD_START + total * ppf + PAD_END, "--ripple": "0px" } as React.CSSProperties}>
              <div className="sticky top-0 z-50 flex shrink-0 border-b border-black/50 bg-panel" style={{ height: RULER }}>
                <div className={cn("sticky left-0 z-50 flex shrink-0 items-center border-r bg-panel text-[0.6875rem] text-muted-foreground", headers > NARROW_HEADERS ? "pl-1.5" : "pl-0.5")} style={{ width: headers }}>
                  <LayersMenu narrow={headers <= NARROW_HEADERS} />
                  <span className="flex-1" />
                  <AddLayer><button type="button" aria-label="Add a layer" title="Add a layer" onPointerDown={(event) => event.stopPropagation()} className="mr-1.5 flex size-5 items-center justify-center rounded-[5px] outline-none hover:bg-white/12 hover:text-white focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-3.5" aria-hidden="true" /></button></AddLayer>
                  {headers > NARROW_HEADERS ? <span onPointerDown={resizeHeaders} title="Drag to change the width of the names" className="absolute inset-y-0 -right-[3px] w-1.5 cursor-col-resize touch-none hover:bg-value/60" /> : null}
                </div>
                {size ? <Ruler scale={scale} seconds={seconds} onScrub={scrub} /> : null}
              </div>
              {size ? (
                <SurfaceContext value={surface}>
                  {layers.map((layer) => <Row key={layer.id} layer={layer} ppf={ppf} total={total} headers={headers} dropping={dropping === layer.id} container={() => bench.current} onLine={line} />)}
                  <div className="flex min-h-9 flex-1">
                    <div className="sticky left-0 z-40 shrink-0 border-r bg-panel p-1" style={{ width: headers }}>
                      <AddLayer side="top">
                        <button type="button" aria-label="Add a layer" onPointerDown={(event) => event.stopPropagation()} className="flex h-6 w-full items-center justify-center gap-1 rounded-md border border-dashed border-input text-[0.6875rem] text-muted-foreground outline-none hover:border-[#5e5e66] hover:text-white focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-3" aria-hidden="true" />{headers > NARROW_HEADERS ? "Add layer" : null}</button>
                      </AddLayer>
                    </div>
                  </div>
                </SurfaceContext>
              ) : null}
              <div ref={origin} className="pointer-events-none absolute inset-y-0 z-[45] w-0" style={{ left: headers + PAD_START }} aria-hidden="true">
                <Markers ppf={ppf} />
                <div ref={guide} className="absolute inset-y-0 left-0 w-px bg-[#ff5fd2] opacity-0" />
                <div ref={razor} className={cn("absolute inset-y-0 left-0 w-px bg-white opacity-0", tool === "razor" && "group-hover/lanes:opacity-90")} />
                <div ref={playhead} data-testid="playhead" className="absolute inset-y-0 left-0 z-10 w-px bg-value">
                  <span className="absolute top-[5px] left-1/2 h-4 w-3 -translate-x-1/2 rounded-t-[3px] bg-value [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)]" />
                </div>
              </div>
              <div ref={insert} aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-[60] -mt-px h-0.5 bg-white opacity-0" />
              <div ref={marquee} aria-hidden="true" className="pointer-events-none absolute z-[44] rounded-[3px] border border-value bg-value/15 opacity-0" />
            </div>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent><BlockMenu /></ContextMenuContent>
      </ContextMenu>
      <div ref={tip} aria-hidden="true" className="pointer-events-none fixed top-0 left-0 z-[100] rounded-md bg-white px-2 py-1 font-mono text-[0.6875rem] leading-none whitespace-pre text-black opacity-0 shadow-lg" />
      <ZoomBar header={headers} scroller={scroller} ppf={ppf} total={total} viewport={viewport} fit={fit / fps} max={max / fps} onZoom={(next, at) => zoomTo(next * fps, at)} />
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

function Ruler({ scale, seconds, onScrub }: { scale: number; seconds: number; onScrub: (event: PointerEvent<HTMLElement>) => void }) {
  const step = STEPS.find((candidate) => candidate * scale >= 72) ?? 300;
  const labels = useMemo(() => Array.from({ length: Math.floor(seconds / step) + 1 }, (_, i) => i * step), [seconds, step]);
  const slider = useRef<HTMLDivElement>(null);
  const fps = useProjectStore((state) => state.project!.fps);
  const told = useRef(0);
  usePlayhead((frame) => {
    // While it plays, once a second is plenty for anything that reads it out.
    if (usePlaybackStore.getState().playing && Math.abs(frame - told.current) < fps) return;
    told.current = frame;
    slider.current?.setAttribute("aria-valuenow", String(frame));
    slider.current?.setAttribute("aria-valuetext", formatTimecode(frame, fps));
  }, [fps]);
  return (
    <div ref={slider} role="slider" tabIndex={0} aria-label="Playhead. Left and right step one frame, up and down go to the cuts" aria-valuemin={0} aria-valuemax={Math.round(seconds * fps) - 1} aria-valuenow={0} onPointerDown={onScrub} title="Drag to move through the video" className="relative flex-1 cursor-ew-resize touch-none outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
      <div className="absolute inset-y-0" style={{ left: PAD_START, width: seconds * scale }} aria-hidden="true">
        <span className="absolute inset-x-0 bottom-0 h-1" style={{ backgroundImage: "linear-gradient(to right, #4a4a52 1px, transparent 1px)", backgroundSize: `${(step / 10) * scale}px 100%` }} />
        {labels.map((at) => (
          <span key={at} className="absolute top-0 bottom-0 border-l border-[#4a4a52] pl-1 font-mono text-[0.625rem] leading-4 text-muted-foreground tabular select-none" style={{ left: at * scale }}>
            {step < 1 && at % 1 !== 0 ? "" : formatClock(at)}
          </span>
        ))}
      </div>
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
    <div className="flex h-4 shrink-0 items-center border-t">
      <div className="h-full shrink-0 border-r" style={{ width: header }} />
      <div ref={track} className="relative mx-2 h-2 min-w-0 flex-1">
        <div ref={thumb} onPointerDown={drag("body")} title="Drag to scroll. Drag an end to zoom." className="absolute inset-y-0 min-w-7 cursor-grab touch-none rounded-full bg-[#35353b] hover:bg-[#46464d] active:cursor-grabbing">
          <span onPointerDown={drag("start")} className="absolute top-0 left-0 size-2 cursor-ew-resize touch-none rounded-full bg-[#8d8d96] after:absolute after:-inset-1.5" />
          <span onPointerDown={drag("end")} className="absolute top-0 right-0 size-2 cursor-ew-resize touch-none rounded-full bg-[#8d8d96] after:absolute after:-inset-1.5" />
        </div>
      </div>
    </div>
  );
}

export const zoomTimeline = (direction: "in" | "out" | "fit") => window.dispatchEvent(new CustomEvent("edith:timeline-zoom", { detail: direction }));
