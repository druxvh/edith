"use client";

import { Trash2 } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { Field, Switch } from "@/components/bench/fields";
import { snap, SNAP_PX, snapPoints } from "@/components/timeline/drag";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { updateMarker } from "@/lib/edl/edit";
import { clamp, formatClock } from "@/lib/edl/time";
import { cn } from "@/lib/utils";
import { seekTo } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { setUi, useUiStore } from "@/store/ui-store";
import type { Marker } from "@/types/timeline";

/** The lines markers draw through every row. */
export function MarkerLines({ ppf }: { ppf: number }) {
  const markers = useProjectStore((state) => state.project!.markers);
  return markers?.map((marker) => <span key={marker.id} className={cn("absolute inset-y-0 w-px", marker.chapter ? "bg-white/40" : "bg-[#5fd38d]/45")} style={{ left: marker.frame * ppf }} />);
}

/** What stands in the ruler: a diamond for a marker, a flag with its title for a chapter. Both can be dragged, named and removed. */
export function MarkerFlags({ ppf, start }: { ppf: number; start: number }) {
  const markers = useProjectStore((state) => state.project!.markers) ?? [];
  const chapters = markers.filter((m) => m.chapter);
  return markers.map((marker) => {
    const next = chapters[chapters.indexOf(marker) + 1];
    // A title gives way to the one after it.
    const room = marker.chapter ? (next ? (next.frame - marker.frame) * ppf - 6 : 180) : 0;
    return <Flag key={marker.id} marker={marker} left={start + marker.frame * ppf} ppf={ppf} room={clamp(room, 14, 180)} />;
  });
}

const CLICK_SLOP_PX = 3;

function Flag({ marker, left, ppf, room }: { marker: Marker; left: number; ppf: number; room: number }) {
  const open = useUiStore((state) => state.marker === marker.id);
  const fps = useProjectStore((state) => state.project!.fps);
  const [dragging, setDragging] = useState(false);
  const moved = useRef(false);
  const what = marker.chapter ? `Chapter “${marker.label || "without a title"}”` : marker.label ? `Marker “${marker.label}”` : "Marker";

  const drag = (event: PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    const target = event.currentTarget;
    const origin = event.clientX;
    const from = marker.frame;
    moved.current = false;
    target.setPointerCapture(event.pointerId);
    const move = (e: globalThis.PointerEvent) => {
      const distance = e.clientX - origin;
      if (!moved.current && Math.abs(distance) < CLICK_SLOP_PX) return;
      moved.current = true;
      setDragging(true);
      const project = useProjectStore.getState().project!;
      const wanted = from + distance / ppf;
      const near = useUiStore.getState().snapping && !e.altKey ? snap([wanted], snapPoints({ ...project, markers: project.markers?.filter((m) => m.id !== marker.id) }), SNAP_PX / ppf) : null;
      const frame = clamp(Math.round(near?.at ?? wanted), 0, project.durationInFrames - 1);
      editProject((p) => updateMarker(p, marker.id, { frame }), { mergeKey: `marker:${marker.id}:move` });
    };
    const stop = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
      target.removeEventListener("pointercancel", stop);
      setDragging(false);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  };
  const set = (patch: Partial<Marker>, key?: string) => editProject((p) => updateMarker(p, marker.id, patch), key ? { mergeKey: `marker:${marker.id}:${key}` } : undefined);

  return (
    <Popover open={open} onOpenChange={(next) => setUi({ marker: next && !moved.current ? marker.id : null })}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${what} at ${formatClock(marker.frame / fps)}`}
          title={`${what}. Click to name it, drag to move it`}
          onPointerDown={drag}
          className={cn("absolute z-[1] touch-none outline-none focus-visible:ring-2 focus-visible:ring-ring", dragging ? "cursor-grabbing" : "cursor-pointer", marker.chapter ? "group/flag top-0 flex h-6 min-w-6 items-center" : "top-0 flex size-6 -translate-x-1/2 items-center justify-center")}
          style={{ left, ...(marker.chapter && { maxWidth: room }) }}
        >
          {marker.chapter ? <span className="flex h-[18px] min-w-0 items-center rounded-r-[5px] border-l-2 border-white bg-[#3a3a42] pr-1.5 pl-1 text-[0.6875rem] leading-none text-white group-hover/flag:bg-[#50505a]"><span className="truncate">{marker.label || "Chapter"}</span></span> : <span className="size-2 rotate-45 rounded-[1px] bg-[#5fd38d]" />}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-3" onPointerDown={(event) => event.stopPropagation()}>
        <Field label={marker.chapter ? "Title of the chapter" : "Name"} htmlFor={`marker-${marker.id}`}>
          <Input id={`marker-${marker.id}`} autoFocus value={marker.label} maxLength={80} placeholder={marker.chapter ? "What it is about" : "A note to yourself"} onChange={(event) => set({ label: event.target.value }, "label")} onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Enter") setUi({ marker: null }); }} />
        </Field>
        <Switch label="A chapter starts here" hint="Cards and topic bars show its title" checked={marker.chapter === true} onChange={(on) => set({ chapter: on || undefined })} />
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => { seekTo(marker.frame); setUi({ marker: null }); }}>Go there</Button>
          <span className="flex-1" />
          <Button variant="ghost" size="sm" onClick={() => editProject((p) => ({ ...p, markers: p.markers?.filter((m) => m.id !== marker.id) }))}><Trash2 aria-hidden="true" />Remove</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
