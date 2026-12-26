"use client";

import { ChevronRight, Eraser, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { SliderRow } from "@/components/bench/fields";
import { IconButton } from "@/components/bench/icon-button";
import { removeEmpty, reveal } from "@/components/studio/actions";
import { overlayIcon } from "@/components/studio/overlay-meta";
import { onLayerKey } from "@/components/studio/getting-around";
import { AddLayer } from "@/components/timeline/add-layer";
import { dragLayer, LayerMenu, LayerName, LayerSwitches } from "@/components/timeline/layer-header";
import { LayerIcon } from "@/components/timeline/layer-meta";
import { clock } from "@/components/timeline/drag";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { usePlayhead } from "@/hooks/use-playhead";
import { labelOf, layerItems, updateLayer } from "@/lib/edl/layers";
import { spanOf } from "@/lib/edl/visibility";
import { blockLabel } from "@/lib/library/names";
import { cn } from "@/lib/utils";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, setHover, setUi, useUiStore } from "@/store/ui-store";
import type { BlockRef } from "@/lib/edl/edit";
import type { Layer, OverlayBlock } from "@/types/timeline";

const TRACK = { graphics: "overlay", sound: "audio", captions: "caption", video: "aroll" } as const;

/** The stack as a list: front at the top, every item under its layer, with what is on screen now marked. */
export function LayersPanel() {
  const project = useProjectStore((state) => state.project)!;
  const list = useRef<HTMLDivElement>(null);
  const [line, setLine] = useState<number | null>(null);
  const [now, setNow] = useState<string>("");

  // Only changes when something appears or disappears, so playing does not re-render the list.
  usePlayhead((frame) => {
    const on: string[] = [];
    for (const layer of project.layers) for (const item of layerItems(project, layer)) if (frame >= item.startFrame && frame < item.startFrame + item.durationInFrames) on.push(item.id);
    const next = on.join();
    setNow((old) => (old === next ? old : next));
  }, [project]);
  const showing = new Set(now.split(","));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b px-2">
        <span className="flex-1 px-1 text-xs text-muted-foreground">Front at the top</span>
        <IconButton label="Remove empty layers" onClick={removeEmpty}><Eraser /></IconButton>
        <AddLayer align="end"><Button variant="ghost" size="xs"><Plus aria-hidden="true" />Add layer</Button></AddLayer>
      </div>
      <div ref={list} className="thin-scroll relative min-h-0 flex-1 overflow-y-auto py-1">
        {project.layers.map((layer) => <LayerItem key={layer.id} layer={layer} showing={showing} container={() => list.current} onLine={(y) => setLine(y === null || !list.current ? null : y - list.current.getBoundingClientRect().top + list.current.scrollTop)} />)}
        {line !== null ? <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-white" style={{ top: line - 1 }} /> : null}
        <AddLayer side="top" align="center"><button type="button" className="mx-2 mt-1 flex h-8 w-[calc(100%-1rem)] items-center justify-center gap-1.5 rounded-md border border-dashed border-input text-xs text-muted-foreground outline-none hover:border-[#5e5e66] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-3.5" aria-hidden="true" />Add layer</button></AddLayer>
      </div>
    </div>
  );
}

function LayerItem({ layer, showing, container, onLine }: { layer: Layer; showing: Set<string>; container: () => HTMLElement | null; onLine: (y: number | null) => void }) {
  const project = useProjectStore((state) => state.project)!;
  const selection = useUiStore((state) => state.selection);
  const extra = useUiStore((state) => state.extra);
  const items = layerItems(project, layer);
  const [open, setOpen] = useState(layer.kind === "graphics" || layer.kind === "sound");
  const selected = selection?.track === "layer" && selection.id === layer.id;
  const stop = useUiStore((state) => (state.layerCursor ?? (state.selection?.track === "layer" ? state.selection.id : project.layers[0].id)) === layer.id);
  const live = items.some((item) => showing.has(item.id));
  const set = (patch: Partial<Layer>, field: string) => editProject((p) => updateLayer(p, layer.id, patch), { mergeKey: `${layer.id}:${field}` });
  return (
    <div data-label={labelOf(layer)}>
      <ContextMenu>
        <ContextMenuTrigger asChild onContextMenu={() => select({ track: "layer", id: layer.id })}>
          <div
            data-layer={layer.id}
            data-kind={layer.kind}
            data-layer-row
            role="group"
            tabIndex={stop ? 0 : -1}
            aria-label={`Layer ${layer.name}, ${items.length === 1 ? "1 item" : `${items.length} items`}`}
            onFocus={(event) => event.target === event.currentTarget && setUi({ layerCursor: layer.id })}
            onKeyDown={(event) => onLayerKey(event, layer.id, "[data-layer-row]")}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              select({ track: "layer", id: layer.id });
              dragLayer(event, layer.id, container(), onLine);
            }}
            onDoubleClick={(event) => !(event.target as Element).closest("button") && setUi({ renaming: layer.id })}
            className={cn("group/layer relative mx-1 flex h-8 cursor-grab touch-none items-center gap-1.5 rounded-md pr-1 pl-1 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing", selected ? "bg-white/12" : "hover:bg-white/6")}
          >
            <button type="button" aria-label={open ? `Hide what is on ${layer.name}` : `Show what is on ${layer.name}`} aria-expanded={open} disabled={items.length === 0} onPointerDown={(event) => event.stopPropagation()} onClick={() => setOpen(!open)} className="flex size-5 shrink-0 items-center justify-center rounded-[5px] text-muted-foreground outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-25">
              <ChevronRight className={cn("size-3.5 transition-transform", open && items.length > 0 && "rotate-90")} aria-hidden="true" />
            </button>
            <span className="flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-label text-label-ink"><LayerIcon layer={layer} className="size-3" /></span>
            <LayerName layer={layer} className="text-[0.8125rem]" />
            <span className={cn("shrink-0 text-[0.6875rem] tabular", live ? "text-value" : "text-muted-foreground")} title={live ? "Something here is on screen now" : undefined}>{items.length || ""}</span>
            <LayerSwitches layer={layer} />
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent><LayerMenu layer={layer} /></ContextMenuContent>
      </ContextMenu>
      {selected && layer.kind !== "sound" ? <div className="px-3 pt-1 pb-2 pl-9"><SliderRow label="Opacity" value={layer.opacity ?? 1} min={0} max={1} neutral={1} suffix="%" onChange={(opacity) => set({ opacity: opacity >= 1 ? undefined : opacity }, "opacity")} /></div> : null}
      {selected && layer.kind === "sound" ? <div className="px-3 pt-1 pb-2 pl-9"><SliderRow label="Volume" value={layer.volume ?? 1} min={0} max={2} neutral={1} suffix="%" onChange={(volume) => set({ volume }, "volume")} /></div> : null}
      {open
        ? items.map((item) => {
            const ref: BlockRef = { track: TRACK[layer.kind], id: item.id };
            const on = (selection?.track === ref.track && selection.id === item.id) || extra.some((e) => e.id === item.id);
            const Kind = layer.kind === "graphics" ? overlayIcon(item as OverlayBlock) : null;
            const visible = showing.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={on}
                onClick={() => reveal(ref)}
                onPointerEnter={() => setHover(ref)}
                onPointerLeave={() => setHover(null)}
                className={cn("mx-1 flex h-7 w-[calc(100%-0.5rem)] items-center gap-2 rounded-md pr-2 pl-8 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-white/14 text-white" : "text-foreground/85 hover:bg-white/6")}
              >
                {Kind ? <Kind className="size-3.5 shrink-0 text-label-ink" aria-hidden="true" /> : <LayerIcon layer={layer} className="size-3.5 shrink-0 text-label-ink" />}
                <span className="min-w-0 flex-1 truncate">{blockLabel(project, ref)}</span>
                <span className="shrink-0 font-mono text-[0.65625rem] text-muted-foreground tabular">{clock(spanOf(project, ref)?.[0] ?? 0, project.fps)}</span>
                <span className={cn("size-1.5 shrink-0 rounded-full", visible ? "bg-value" : "bg-white/12")} title={visible ? "At the playhead now" : "Not at the playhead"} />
              </button>
            );
          })
        : null}
    </div>
  );
}
