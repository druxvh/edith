"use client";

import { ArrowDownToLine, ArrowUpToLine, CopyPlus, Lock, MapPinned, Palette, Sparkles, TextCursorInput, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { isMapKind, openStudio } from "@/components/maps/actions";
import { boxOf, dragOnCanvas, type Guides } from "@/components/monitor/canvas-drag";
import { useSeen } from "@/components/monitor/use-seen";
import { bringForward, deleteSelection, duplicateSelection, openLibrary, openPanel } from "@/components/studio/actions";
import { usePlayhead } from "@/hooks/use-playhead";
import { isBlockLocked, updateOverlay } from "@/lib/edl/edit";
import { mainText } from "@/lib/library/main-text";
import { currentFrame, usePlaybackStore } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import type { OverlayBlock } from "@/types/timeline";

const CORNERS = [
  { id: "nw", x: 0, y: 0, cursor: "nwse-resize" },
  { id: "ne", x: 1, y: 0, cursor: "nesw-resize" },
  { id: "se", x: 1, y: 1, cursor: "nwse-resize" },
  { id: "sw", x: 0, y: 1, cursor: "nesw-resize" },
] as const;

/** Maps and 360° photos have a studio of their own. */
const mapOf = (overlay: OverlayBlock) => (overlay.type === "motion" && isMapKind(overlay.props.kind) ? overlay.props.kind : null);

/** Keeps an element over a drawn graphic, frame by frame, without React in between. */
function useBox(root: RefObject<HTMLElement | null>, id: string, scale: number, place: (box: NonNullable<ReturnType<typeof boxOf>> | null) => void) {
  const update = () => {
    const overlay = useProjectStore.getState().project?.overlays.find((o) => o.id === id);
    const local = currentFrame() - (overlay?.startFrame ?? 0);
    place(overlay && local >= 0 && local < overlay.durationInFrames ? boxOf(root.current, id, scale) : null);
  };
  // The player paints after React does, so the box waits for the next frame to measure.
  const later = () => requestAnimationFrame(() => requestAnimationFrame(update));
  usePlayhead(later, [id, scale]);
  // Every render means the graphic or the preview size changed. Fonts and springs can shift it once more.
  useEffect(() => {
    later();
    const settle = setTimeout(update, 260);
    return () => clearTimeout(settle);
  });
}

/** A thin outline over what the pointer is on, wherever it is pointed at. */
export function HoverBox({ id, name, canvas, scale }: { id: string; name: string; canvas: RefObject<HTMLDivElement | null>; scale: number }) {
  const box = useRef<HTMLDivElement>(null);
  useBox(canvas, id, scale, (next) => {
    const element = box.current;
    if (!element) return;
    element.style.visibility = next ? "visible" : "hidden";
    if (!next) return;
    element.style.width = `${next.width}px`;
    element.style.height = `${next.height}px`;
    element.style.transform = `translate(${next.x - next.width / 2}px, ${next.y - next.height / 2}px) rotate(${next.rotation}deg)`;
  });
  return (
    <div ref={box} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 rounded-[2px] outline-[1.5px] outline-value/90 outline-dashed" style={{ visibility: "hidden" }}>
      <span className="absolute -top-5 left-0 max-w-52 truncate rounded-[4px] bg-value px-1.5 py-0.5 text-[0.65625rem] leading-tight font-medium whitespace-nowrap text-black">{name}</span>
    </div>
  );
}

/**
 * Handles around the selected graphic. Drag to move, corners to scale, the knob to rotate.
 * What people reach for most sits in a bar beside it.
 */
export function TransformBox({ overlay, canvas, scale, onGuides, editing, onEditing }: { overlay: OverlayBlock; canvas: RefObject<HTMLDivElement | null>; scale: number; onGuides: (guides: Guides) => void; editing: boolean; onEditing: (editing: boolean) => void }) {
  const locked = useProjectStore((state) => isBlockLocked(state.project!, { track: "overlay", id: overlay.id }));
  const playing = usePlaybackStore((state) => state.playing);
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const { id } = overlay;
  const { seen } = useSeen({ track: "overlay", id });

  useBox(canvas, id, scale, (next) => {
    const element = box.current;
    if (!element) return;
    element.style.visibility = next ? "visible" : "hidden";
    if (bar.current) bar.current.style.visibility = next ? "visible" : "hidden";
    if (!next) return;
    element.style.width = `${next.width}px`;
    element.style.height = `${next.height}px`;
    element.style.transform = `translate(${next.x - next.width / 2}px, ${next.y - next.height / 2}px) rotate(${next.rotation}deg)`;
    const root = canvas.current;
    if (!bar.current || !root) return;
    // Above the graphic when there is room, below it otherwise, and always inside the picture.
    const [w, h] = [bar.current.offsetWidth, bar.current.offsetHeight];
    const reach = (Math.abs(Math.cos((next.rotation * Math.PI) / 180)) * next.height + Math.abs(Math.sin((next.rotation * Math.PI) / 180)) * next.width) / 2;
    const above = next.y - reach - h - 26;
    const below = next.y + reach + 12;
    const top = above >= 4 ? above : below + h <= root.clientHeight - 4 ? below : Math.max(4, root.clientHeight - h - 6);
    bar.current.style.transform = `translate(${Math.min(root.clientWidth - w - 4, Math.max(4, next.x - w / 2))}px, ${top}px)`;
  });

  const begin = (gesture: "move" | "scale" | "rotate") => (event: React.PointerEvent<HTMLElement>) => {
    event.stopPropagation();
    if (canvas.current) dragOnCanvas(event, { id, gesture, root: canvas.current, scale, onGuides });
  };

  return (
    <>
      <div
        ref={box}
        data-testid="transform-box"
        className={`absolute top-0 left-0 touch-none outline-[1.5px] outline-white ${locked ? "outline-dashed" : "cursor-move"}`}
        style={{ visibility: "hidden" }}
        onPointerDown={begin("move")}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={() => (mapOf(overlay) ? openStudio(overlay.id) : mainText(overlay) ? onEditing(true) : openPanel("properties"))}
      >
        {locked ? (
          <span className="absolute -top-6 left-0 flex items-center gap-1 rounded-[4px] bg-black/80 px-1.5 py-0.5 text-[0.6875rem] whitespace-nowrap text-white"><Lock className="size-3" aria-hidden="true" />Locked layer</span>
        ) : (
          <>
            {CORNERS.map((corner) => (
              <span
                key={corner.id}
                data-corner={corner.id}
                onPointerDown={begin("scale")}
                className="absolute size-3 -translate-1/2 touch-none rounded-full border-2 border-black bg-white after:absolute after:-inset-2.5"
                style={{ left: `${corner.x * 100}%`, top: `${corner.y * 100}%`, cursor: corner.cursor }}
              />
            ))}
            <span className="pointer-events-none absolute -top-5 left-1/2 h-5 w-px bg-white" />
            <span data-corner="rotate" title="Drag to turn" onPointerDown={begin("rotate")} className="absolute -top-5 left-1/2 size-3 -translate-1/2 cursor-grab touch-none rounded-full border-2 border-black bg-white after:absolute after:-inset-2.5" />
          </>
        )}
      </div>
      {/* While it is covered by something, a notice stands in the same place and offers what helps. */}
      {locked || playing || !seen ? null : <QuickBar key={editing ? "text" : "bar"} ref={bar} overlay={overlay} editing={editing} onEditing={onEditing} />}
    </>
  );
}

function QuickBar({ ref, overlay, editing, onEditing }: { ref: RefObject<HTMLDivElement | null>; overlay: OverlayBlock; editing: boolean; onEditing: (editing: boolean) => void }) {
  const text = mainText(overlay);
  const map = mapOf(overlay);
  const { id } = overlay;
  const [draft, setDraft] = useState(text?.value ?? "");
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();
  return (
    <div ref={ref} role="toolbar" aria-label="Quick changes" onPointerDown={stop} onClick={stop} onDoubleClick={stop} className="absolute top-0 left-0 z-20 rounded-[10px] bg-popover/95 p-0.5 shadow-2xl ring-1 ring-white/16 backdrop-blur" style={{ visibility: "hidden" }}>
      {editing && text ? (
        <div className="w-64 max-w-[70vw] p-1.5">
          <label className="mb-1 block text-xs text-muted-foreground" htmlFor={`quick-${id}`}>{text.label}</label>
          <textarea
            id={`quick-${id}`}
            autoFocus
            rows={text.lines ? 4 : 2}
            value={draft}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              const { value } = event.target;
              setDraft(value);
              editProject((p) => updateOverlay(p, id, (o) => mainText(o)?.set(value) ?? o), { mergeKey: `${id}:quick` });
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey && !text.lines)) {
                event.preventDefault();
                onEditing(false);
              }
            }}
            onBlur={() => onEditing(false)}
            className="block w-full resize-none rounded-md bg-field px-2 py-1.5 text-sm text-white ring-1 ring-ring outline-none"
          />
        </div>
      ) : (
        <div className="flex items-center">
          {map ? <IconButton label={map === "map_journey" ? "Open the map studio" : "Find a photo and look around"} onClick={() => openStudio(id)}><MapPinned /></IconButton> : null}
          {text ? <IconButton label="Change the words" onClick={() => onEditing(true)}><TextCursorInput /></IconButton> : null}
          <IconButton label="Choose an animation" onClick={() => openLibrary("animations")}><Sparkles /></IconButton>
          <IconButton label="Colours and settings" onClick={() => openPanel("properties")}><Palette /></IconButton>
          <IconButton label="Bring to the front" onClick={() => bringForward(id, "front")}><ArrowUpToLine /></IconButton>
          <IconButton label="Send back" onClick={() => bringForward(id, "back")}><ArrowDownToLine /></IconButton>
          <IconButton label="Duplicate" shortcut="duplicate" onClick={duplicateSelection}><CopyPlus /></IconButton>
          <IconButton label="Delete" shortcut="delete" onClick={deleteSelection}><Trash2 /></IconButton>
        </div>
      )}
    </div>
  );
}
