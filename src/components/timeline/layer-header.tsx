"use client";

import { ChevronDown, ChevronsDownUp, ChevronsUpDown, ClipboardPaste, Copy, Eye, EyeOff, Headphones, Lock, LockOpen, Mic, MicOff, Pencil, Plus, Trash2, Volume2, VolumeX, WandSparkles } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { foldLayer, mergeLayer, newId, newLayer, openLibrary, removeLayer, selectContents, sendLayerTo, shiftLayer } from "@/components/studio/actions";
import { copyEffects, pasteEffects } from "@/components/studio/effect-actions";
import { onLayerKey } from "@/components/studio/getting-around";
import { LayerIcon } from "@/components/timeline/layer-meta";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { canDeleteLayer, depthOf, duplicateLayer, isLayerOn, mergeTargets, moveLayer, renameLayer, updateLayer, videoLayer } from "@/lib/edl/layers";
import { cn } from "@/lib/utils";
import { adjustView, editProject, useProjectStore } from "@/store/project-store";
import { select, setUi, useUiStore } from "@/store/ui-store";
import { LABELS, type Label, type Layer } from "@/types/timeline";

export const LABEL_NAMES: Record<Label, string> = { violet: "Violet", blue: "Blue", cyan: "Cyan", green: "Green", amber: "Amber", orange: "Orange", rose: "Rose", grey: "Grey" };

/** A small switch in a layer's row. It stays quiet until it is on or the row is pointed at. */
export function LayerToggle({ label, on, warn, reachable = true, onClick, children }: { label: string; on: boolean; warn?: boolean; reachable?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          tabIndex={reachable ? 0 : -1}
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
  const treated = layer.effects?.some((effect) => !effect.off) ?? false;
  const marks = [layer.muted ? MicOff : null, layer.solo ? Headphones : null, layer.locked ? Lock : null, layer.hidden ? (layer.kind === "sound" ? VolumeX : EyeOff) : null].filter((mark) => mark !== null);
  if (marks.length === 0 && !treated) return null;
  return <span className="flex shrink-0 items-center gap-1 pr-1 text-[#ffc56b] group-focus-within/layer:invisible group-hover/layer:invisible">{treated ? <WandSparkles className="size-3 text-label-ink" aria-hidden="true" /> : null}{marks.map((Mark, i) => <Mark key={i} className="size-3" aria-hidden="true" />)}</span>;
}

/** The switches every layer has: solo, lock, and shown or heard. They wait at the right edge until the row is pointed at. */
export function LayerSwitches({ layer, reachable = true }: { layer: Layer; /** Whether Tab stops at them. */ reachable?: boolean }) {
  return (
    <>
      <LayerState layer={layer} />
      <span className="absolute inset-y-0 right-1 flex items-center gap-px rounded-md bg-raised pl-1 opacity-0 shadow-[-10px_0_10px_-2px_var(--raised)] group-hover/layer:opacity-100 focus-within:opacity-100"><Switches layer={layer} reachable={reachable} /></span>
    </>
  );
}

function Switches({ layer, reachable }: { layer: Layer; reachable: boolean }) {
  const { id, name, kind } = layer;
  const set = (patch: Partial<Layer>) => editProject((p) => updateLayer(p, id, patch));
  const sound = kind === "sound";
  return (
    <>
      {kind === "video" ? (
        <LayerToggle reachable={reachable} label={layer.muted ? "Turn the voice on" : "Mute the voice"} on={layer.muted ?? false} warn onClick={() => set({ muted: layer.muted ? undefined : true })}>{layer.muted ? <MicOff /> : <Mic />}</LayerToggle>
      ) : (
        <LayerToggle reachable={reachable} label={layer.solo ? `Stop showing only ${name}` : sound ? `Hear only ${name}` : `Show only ${name}`} on={layer.solo ?? false} warn onClick={() => set({ solo: layer.solo ? undefined : true })}><Headphones /></LayerToggle>
      )}
      <LayerToggle reachable={reachable} label={layer.locked ? `Unlock ${name}` : `Lock ${name}`} on={layer.locked ?? false} warn onClick={() => set({ locked: layer.locked ? undefined : true })}>{layer.locked ? <Lock /> : <LockOpen />}</LayerToggle>
      <LayerToggle reachable={reachable} label={sound ? (layer.hidden ? `Unmute ${name}` : `Mute ${name}`) : layer.hidden ? `Show ${name}` : `Hide ${name}`} on={layer.hidden ?? false} warn onClick={() => set({ hidden: layer.hidden ? undefined : true })}>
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
  const clipboard = useUiStore((state) => state.effectClipboard);
  const { id } = layer;
  const at = depthOf(project, id);
  const video = depthOf(project, videoLayer(project).id);
  const fixed = !canDeleteLayer(layer);
  const sound = layer.kind === "sound";
  const kind = sound ? "sound" : "graphics";
  const others = mergeTargets(project, id);
  const target = { on: "layer" as const, id };
  return (
    <>
      <ContextMenuItem shortcut="rename" onSelect={() => setTimeout(() => setUi({ renaming: id }))}><Pencil />Rename</ContextMenuItem>
      <ContextMenuSub label="Colour">
        {LABELS.map((label) => (
          <ContextMenuItem key={label} onSelect={() => editProject((p) => updateLayer(p, id, { label }))}>
            <span data-label={label} className="size-3 rounded-full bg-label ring-1 ring-label-ink" />{LABEL_NAMES[label]}
          </ContextMenuItem>
        ))}
      </ContextMenuSub>
      <ContextMenuItem onSelect={() => foldLayer(id, !layer.folded)}>{layer.folded ? <ChevronsUpDown /> : <ChevronsDownUp />}{layer.folded ? "Unfold" : "Fold"}</ContextMenuItem>
      <ContextMenuItem onSelect={() => selectContents(id)}>Select everything on it</ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={() => newLayer(kind, at)}><Plus />Add a layer above</ContextMenuItem>
      <ContextMenuItem onSelect={() => newLayer(kind, at + 1)}>Add a layer below</ContextMenuItem>
      <ContextMenuSub label="Move">
        <ContextMenuItem disabled={at === (sound ? video + 1 : 0)} onSelect={() => sendLayerTo(id, "front")}>{sound ? "To the top" : "To the very front"}</ContextMenuItem>
        <ContextMenuItem disabled={at === 0} onSelect={() => shiftLayer(id, -1)}>Up one</ContextMenuItem>
        <ContextMenuItem disabled={at === project.layers.length - 1} onSelect={() => shiftLayer(id, 1)}>Down one</ContextMenuItem>
        {layer.kind === "graphics" ? <ContextMenuItem onSelect={() => sendLayerTo(id, at < video ? "behind" : "ahead")}>{at < video ? "Behind the video" : "In front of the video"}</ContextMenuItem> : null}
      </ContextMenuSub>
      {others.length > 0 ? (
        <ContextMenuSub label="Merge into">
          {others.map((other) => <ContextMenuItem key={other.id} onSelect={() => mergeLayer(id, other.id)}>{other.name}</ContextMenuItem>)}
        </ContextMenuSub>
      ) : null}
      {sound ? null : (
        <>
          <ContextMenuSeparator />
          {layer.effects ? <ContextMenuItem onSelect={() => copyEffects(target)}><WandSparkles />Copy its effects</ContextMenuItem> : null}
          {clipboard ? <ContextMenuItem onSelect={() => pasteEffects([target])}><ClipboardPaste />Paste effects</ContextMenuItem> : null}
          <ContextMenuItem onSelect={() => { select({ track: "layer", id }); openLibrary("effects"); }}>{layer.effects ? null : <WandSparkles />}{layer.role === "effects" ? "Add an effect to it" : "Put an effect on all of it"}</ContextMenuItem>
        </>
      )}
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
  const narrow = width < 110;
  const { folded = false, name, id } = layer;
  const on = useProjectStore((state) => isLayerOn(state.project!, layer));
  const header = useRef<HTMLDivElement>(null);
  // Tab stops at one layer. Its own switches come next, and the arrow keys go to the other layers.
  const stop = useUiStore((state) => (state.layerCursor ?? (state.selection?.track === "layer" ? state.selection.id : useProjectStore.getState().project?.layers[0].id)) === id);
  // A layer that was just added, or picked in the Layers panel, may be below what fits.
  useEffect(() => {
    if (selected) header.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected]);

  const resize = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const target = event.currentTarget;
    const from = { y: event.clientY, height };
    target.setPointerCapture(event.pointerId);
    setResizing(true);
    const move = (e: globalThis.PointerEvent) => adjustView((p) => updateLayer(p, id, { height: Math.round(Math.min(MAX_ROW, Math.max(MIN_ROW, from.height + e.clientY - from.y))), folded: undefined }));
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
      <ContextMenuTrigger asChild onContextMenu={() => select({ track: "layer", id })}>
        <div
          ref={header}
          data-layer-header={id}
          role="group"
          tabIndex={stop ? 0 : -1}
          aria-label={`Layer ${name}${[layer.hidden && (layer.kind === "sound" ? "muted" : "hidden"), layer.locked && "locked", layer.solo && "solo", folded && "folded"].filter(Boolean).map((word) => `, ${word}`).join("")}`}
          onFocus={(event) => event.target === event.currentTarget && setUi({ layerCursor: id })}
          onKeyDown={(event) => onLayerKey(event, id, "[data-layer-header]")}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            select({ track: "layer", id });
            dragLayer(event, id, container(), onLine);
          }}
          onDoubleClick={(event) => !(event.target as Element).closest("button") && setUi({ renaming: id })}
          className={cn("group/layer sticky left-0 z-40 flex shrink-0 scroll-my-8 cursor-grab touch-none items-center gap-1 border-r border-b border-b-black/50 pr-1 pl-1.5 outline-none select-none focus-visible:z-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:cursor-grabbing", selected ? "bg-[#26262b]" : "bg-panel hover:bg-raised")}
          style={{ width }}
        >
          <span className="absolute inset-y-0 left-0 w-[3px] bg-label" />
          {/* The icon turns into the switch that folds the row, once the row is pointed at. */}
          <button
            type="button"
            tabIndex={stop ? 0 : -1}
            aria-label={folded ? `Unfold ${name}` : `Fold ${name}`}
            title={folded ? "Unfold" : "Fold to a thin strip"}
            aria-expanded={!folded}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => foldLayer(id, !folded)}
            className={cn("group/fold flex shrink-0 items-center justify-center rounded-[5px] outline-none hover:bg-white/12 hover:text-white focus-visible:ring-2 focus-visible:ring-ring", folded ? "h-3.5 w-5 [&_svg]:size-3" : "size-5 [&_svg]:size-3.5", on ? "text-label-ink" : "text-muted-foreground")}
          >
            <LayerIcon layer={layer} className={narrow ? undefined : "group-focus-visible/fold:hidden group-hover/layer:hidden"} />
            {narrow ? null : <ChevronDown className={cn("hidden transition-transform group-focus-visible/fold:block group-hover/layer:block", folded && "-rotate-90")} aria-hidden="true" />}
          </button>
          {narrow ? <span className="sr-only">{name}</span> : <LayerName layer={layer} className={folded ? "text-[0.65625rem] leading-none text-muted-foreground" : undefined} />}
          {narrow || folded ? null : <LayerSwitches layer={layer} reachable={stop} />}
          {/* It reaches over the row above, so it takes no clicks until it can be seen. */}
          <button
            type="button"
            tabIndex={stop ? 0 : -1}
            aria-label={`Add a layer above ${name}`}
            title="Add a layer here"
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onClick={() => newLayer(layer.kind === "sound" ? "sound" : "graphics", depthOf(useProjectStore.getState().project!, id))}
            className={cn("pointer-events-none absolute -top-[7px] left-1/2 z-20 flex size-3.5 -translate-x-1/2 items-center justify-center rounded-full bg-white text-black opacity-0 outline-none hover:scale-130 focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring", !folded && "group-hover/layer:pointer-events-auto group-hover/layer:opacity-100")}
          >
            <Plus className="size-2.5" strokeWidth={3.4} aria-hidden="true" />
          </button>
          {folded ? null : <span onPointerDown={resize} onDoubleClick={(event) => { event.stopPropagation(); adjustView((p) => updateLayer(p, id, { height: undefined })); }} title="Drag to change the row height. Double-click for the usual height" className={cn("absolute inset-x-0 -bottom-[3px] z-10 h-1.5 cursor-row-resize touch-none", resizing && "bg-value/60")} />}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent><LayerMenu layer={layer} /></ContextMenuContent>
    </ContextMenu>
  );
}
