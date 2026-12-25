"use client";

import { Captions, Copy, Eye, EyeOff, Film, Headphones, Lock, LockOpen, Mic, MicOff, Music, Pencil, Shapes, Trash2, Volume2, VolumeX } from "lucide-react";
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { newId, newLayer, removeLayer, shiftLayer } from "@/components/studio/actions";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { canDeleteLayer, depthOf, duplicateLayer, isLayerOn, labelOf, moveLayer, renameLayer, updateLayer } from "@/lib/edl/layers";
import { cn } from "@/lib/utils";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, setUi, useUiStore } from "@/store/ui-store";
import { LABELS, type Label, type Layer, type LayerKind } from "@/types/timeline";

export const LAYER_ICONS: Record<LayerKind, typeof Film> = { graphics: Shapes, captions: Captions, video: Film, sound: Music };
export const LABEL_NAMES: Record<Label, string> = { violet: "Violet", blue: "Blue", cyan: "Cyan", green: "Green", amber: "Amber", orange: "Orange", rose: "Rose", grey: "Grey" };

/** A small switch in a layer's row. It stays quiet until it is on or the row is pointed at. */
export function LayerToggle({ label, on, warn, onClick, children }: { label: string; on: boolean; warn?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={on}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onClick();
          }}
          className={cn(
            "flex size-5.5 shrink-0 items-center justify-center rounded-[5px] outline-none hover:bg-white/12 hover:text-white focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3.5",
            on ? (warn ? "bg-[#ffb84d]/18 text-[#ffc56b]" : "bg-white/12 text-white") : "text-muted-foreground",
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** What is switched on, always in view. Pointing at the row covers it with the switches themselves. */
function LayerState({ layer }: { layer: Layer }) {
  const marks = [layer.muted ? MicOff : null, layer.solo ? Headphones : null, layer.locked ? Lock : null, layer.hidden ? (layer.kind === "sound" ? VolumeX : EyeOff) : null].filter((mark) => mark !== null);
  if (marks.length === 0) return null;
  return <span className="flex shrink-0 items-center gap-1 pr-1 text-[#ffc56b] group-focus-within/layer:invisible group-hover/layer:invisible">{marks.map((Mark, i) => <Mark key={i} className="size-3" aria-hidden="true" />)}</span>;
}

/** The switches every layer has: solo, lock, and shown or heard. They wait at the right edge until the row is pointed at. */
export function LayerSwitches({ layer }: { layer: Layer }) {
  return (
    <>
      <LayerState layer={layer} />
      <span className="absolute inset-y-0 right-1 flex items-center gap-px rounded-md bg-raised pl-1 opacity-0 shadow-[-10px_0_10px_-2px_var(--raised)] group-hover/layer:opacity-100 focus-within:opacity-100"><Switches layer={layer} /></span>
    </>
  );
}

function Switches({ layer }: { layer: Layer }) {
  const { id, name, kind } = layer;
  const set = (patch: Partial<Layer>) => editProject((p) => updateLayer(p, id, patch));
  const sound = kind === "sound";
  return (
    <>
      {kind === "video" ? (
        <LayerToggle label={layer.muted ? "Turn the voice on" : "Mute the voice"} on={layer.muted ?? false} warn onClick={() => set({ muted: layer.muted ? undefined : true })}>{layer.muted ? <MicOff /> : <Mic />}</LayerToggle>
      ) : (
        <LayerToggle label={layer.solo ? `Stop showing only ${name}` : sound ? `Hear only ${name}` : `Show only ${name}`} on={layer.solo ?? false} warn onClick={() => set({ solo: layer.solo ? undefined : true })}><Headphones /></LayerToggle>
      )}
      <LayerToggle label={layer.locked ? `Unlock ${name}` : `Lock ${name}`} on={layer.locked ?? false} warn onClick={() => set({ locked: layer.locked ? undefined : true })}>{layer.locked ? <Lock /> : <LockOpen />}</LayerToggle>
      <LayerToggle label={sound ? (layer.hidden ? `Unmute ${name}` : `Mute ${name}`) : layer.hidden ? `Show ${name}` : `Hide ${name}`} on={layer.hidden ?? false} warn onClick={() => set({ hidden: layer.hidden ? undefined : true })}>
        {sound ? layer.hidden ? <VolumeX /> : <Volume2 /> : layer.hidden ? <EyeOff /> : <Eye />}
      </LayerToggle>
    </>
  );
}

/** A name that turns into a field on a double-click, or from the menu. */
export function LayerName({ layer, className }: { layer: Layer; className?: string }) {
  const editing = useUiStore((state) => state.renaming === layer.id);
  const dim = useProjectStore((state) => !isLayerOn(state.project!, layer));
  const cancelled = useRef(false);
  if (!editing) {
    return (
      <span className={cn("min-w-0 flex-1 truncate text-xs", dim && "text-muted-foreground line-through decoration-white/30", className)} title={`${layer.name}. Double-click to rename`}>
        {layer.name}
      </span>
    );
  }
  return (
    <input
      autoFocus
      defaultValue={layer.name}
      aria-label="Layer name"
      maxLength={60}
      onFocus={(event) => event.target.select()}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        cancelled.current = event.key === "Escape";
        if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
      }}
      onBlur={(event) => {
        const { value } = event.target;
        if (!cancelled.current) editProject((p) => renameLayer(p, layer.id, value));
        cancelled.current = false;
        setUi({ renaming: null });
      }}
      className="h-6 min-w-0 flex-1 rounded-[5px] bg-field px-1.5 text-xs text-white ring-1 ring-ring outline-none"
    />
  );
}

export function LayerMenu({ layer }: { layer: Layer }) {
  const project = useProjectStore((state) => state.project)!;
  const { id } = layer;
  const at = depthOf(project, id);
  const fixed = !canDeleteLayer(layer);
  const kind = layer.kind === "sound" ? "sound" : "graphics";
  return (
    <>
      <ContextMenuItem onSelect={() => setTimeout(() => setUi({ renaming: id }))}><Pencil />Rename</ContextMenuItem>
      <ContextMenuSub label="Colour">
        {LABELS.map((label) => (
          <ContextMenuItem key={label} onSelect={() => editProject((p) => updateLayer(p, id, { label }))}>
            <span data-label={label} className="size-3 rounded-full bg-label ring-1 ring-label-ink" />{LABEL_NAMES[label]}
          </ContextMenuItem>
        ))}
      </ContextMenuSub>
      <ContextMenuSeparator />
      <ContextMenuItem disabled={at === 0} onSelect={() => shiftLayer(id, -1)}>Move up</ContextMenuItem>
      <ContextMenuItem disabled={at === project.layers.length - 1} onSelect={() => shiftLayer(id, 1)}>Move down</ContextMenuItem>
      <ContextMenuItem onSelect={() => newLayer(kind, at)}>Add a layer above</ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem disabled={fixed} onSelect={() => editProject((p) => duplicateLayer(p, id, newId("layer"), () => newId("copy")))}><Copy />Duplicate with contents</ContextMenuItem>
      <ContextMenuItem disabled={fixed} onSelect={() => removeLayer(id)}><Trash2 />Delete layer</ContextMenuItem>
    </>
  );
}

/** Drags a row to another place in the stack. Rows are found by `data-layer`, wherever they are listed. */
export function dragLayer(event: PointerEvent<HTMLElement>, id: string, container: HTMLElement | null, onLine: (y: number | null) => void): void {
  if (event.button !== 0 || !container) return;
  const target = event.currentTarget;
  const originY = event.clientY;
  let moved = false;
  let to: number | null = null;
  target.setPointerCapture(event.pointerId);
  const move = (e: globalThis.PointerEvent) => {
    if (!moved && Math.abs(e.clientY - originY) < 5) return;
    moved = true;
    const rows = [...container.querySelectorAll<HTMLElement>("[data-layer]")].map((row) => row.getBoundingClientRect());
    let index = rows.findIndex((box) => e.clientY < box.top + box.height / 2);
    if (index === -1) index = rows.length;
    to = index;
    onLine(index < rows.length ? rows[index].top : rows.at(-1)!.bottom);
  };
  const stop = (e: globalThis.PointerEvent) => {
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", stop);
    target.removeEventListener("pointercancel", stop);
    onLine(null);
    if (!moved || to === null || e.type !== "pointerup") return;
    const index = to;
    // Dropping below itself counts one place too many, because the row leaves its old place first.
    editProject((p) => moveLayer(p, id, index > depthOf(p, id) ? index - 1 : index));
  };
  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", stop);
  target.addEventListener("pointercancel", stop);
}

const MIN_ROW = 24;
const MAX_ROW = 160;

/** The left end of a timeline row: what it is, what it is called, and its switches. */
export function LayerHeader({ layer, width, height, container, onLine }: { layer: Layer; width: number; height: number; container: () => HTMLElement | null; onLine: (y: number | null) => void }) {
  const selected = useUiStore((state) => state.selection?.track === "layer" && state.selection.id === layer.id);
  const [resizing, setResizing] = useState(false);
  const Icon = LAYER_ICONS[layer.kind];
  const narrow = width < 110;
  const on = useProjectStore((state) => isLayerOn(state.project!, layer));

  const resize = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const target = event.currentTarget;
    const from = { y: event.clientY, height };
    target.setPointerCapture(event.pointerId);
    setResizing(true);
    const move = (e: globalThis.PointerEvent) => editProject((p) => updateLayer(p, layer.id, { height: Math.round(Math.min(MAX_ROW, Math.max(MIN_ROW, from.height + e.clientY - from.y))) }), { mergeKey: `row:${layer.id}`, mergeWindow: Infinity });
    const stop = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
      target.removeEventListener("pointercancel", stop);
      setResizing(false);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild onContextMenu={() => select({ track: "layer", id: layer.id })}>
        <div
          data-layer-header={layer.id}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            select({ track: "layer", id: layer.id });
            dragLayer(event, layer.id, container(), onLine);
          }}
          onDoubleClick={(event) => !(event.target as Element).closest("button") && setUi({ renaming: layer.id })}
          className={cn("group/layer sticky left-0 z-40 flex shrink-0 cursor-grab touch-none items-center gap-1.5 border-r border-b border-b-black/50 pr-1 pl-2 select-none active:cursor-grabbing", selected ? "bg-[#26262b]" : "bg-panel hover:bg-raised")}
          style={{ width }}
        >
          <span className="absolute inset-y-0 left-0 w-[3px] bg-label" />
          <Icon className={cn("size-3.5 shrink-0", on ? "text-label-ink" : "text-muted-foreground")} aria-hidden="true" />
          {narrow ? <span className="sr-only">{layer.name}</span> : <LayerName layer={layer} />}
          {narrow ? null : <LayerSwitches layer={layer} />}
          <span onPointerDown={resize} title="Drag to change the row height" className={cn("absolute inset-x-0 -bottom-[3px] z-10 h-1.5 cursor-row-resize touch-none", resizing && "bg-value/60")} />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent><LayerMenu layer={layer} /></ContextMenuContent>
    </ContextMenu>
  );
}
export const layerLabel = labelOf;
