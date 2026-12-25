"use client";

import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { usePlayhead } from "@/hooks/use-playhead";
import { IDENTITY, isLocked, setTransform, trackOf, transformAt } from "@/lib/edl/edit";
import { clamp } from "@/lib/edl/time";
import { currentFrame } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import type { Lane, OverlayBlock } from "@/types/timeline";

interface Box {
  /** Centre and size on screen, relative to the canvas. */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

const CORNERS = [
  { id: "nw", x: 0, y: 0, cursor: "nwse-resize" },
  { id: "ne", x: 1, y: 0, cursor: "nesw-resize" },
  { id: "se", x: 1, y: 1, cursor: "nwse-resize" },
  { id: "sw", x: 0, y: 1, cursor: "nesw-resize" },
] as const;
const SNAP = 7;

/**
 * Handles around the selected graphic. Drag to move, corners to scale, the knob to rotate.
 * The box is measured from the drawn graphic, so it fits whatever the look makes of it.
 */
export function TransformBox({ overlay, canvas, scale }: { overlay: OverlayBlock; canvas: RefObject<HTMLDivElement | null>; scale: number }) {
  const width = useProjectStore((state) => state.project!.width);
  const height = useProjectStore((state) => state.project!.height);
  const locked = useProjectStore((state) => isLocked(state.project!, `overlay-${trackOf(overlay)}` as Lane));
  const box = useRef<HTMLDivElement>(null);
  const [guides, setGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const unit = (Math.min(width, height) / 1080) * scale;
  const { id, startFrame } = overlay;
  const localFrame = () => clamp(currentFrame() - startFrame, 0, overlay.durationInFrames - 1);

  const measure = (): Box | null => {
    const root = canvas.current;
    const element = root?.querySelector<HTMLElement>(`[data-overlay-id="${CSS.escape(id)}"] [data-hit]`);
    if (!root || !element) return null;
    const outer = root.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || element.offsetWidth === 0) return null;
    const { rotation, scale: size } = transformAt(overlay, currentFrame() - startFrame);
    // The centre survives rotation; the bounding rectangle's size does not, so that comes from layout.
    return { x: rect.left - outer.left + rect.width / 2, y: rect.top - outer.top + rect.height / 2, width: element.offsetWidth * size * scale, height: element.offsetHeight * size * scale, rotation };
  };

  const place = () => {
    const element = box.current;
    if (!element) return;
    const next = measure();
    const local = currentFrame() - startFrame;
    const shown = next !== null && local >= 0 && local < overlay.durationInFrames;
    element.style.visibility = shown ? "visible" : "hidden";
    if (!shown) return;
    element.style.width = `${next.width}px`;
    element.style.height = `${next.height}px`;
    element.style.transform = `translate(${next.x - next.width / 2}px, ${next.y - next.height / 2}px) rotate(${next.rotation}deg)`;
  };

  // The player paints after React does, so the box waits for the next frame to measure.
  const later = () => requestAnimationFrame(() => requestAnimationFrame(place));
  usePlayhead(later);
  // Every render means the graphic or the preview size changed. Fonts and springs can shift it once more.
  useEffect(() => {
    later();
    const settle = setTimeout(place, 250);
    return () => clearTimeout(settle);
  });

  const begin = (event: PointerEvent<HTMLElement>, gesture: "move" | "scale" | "rotate") => {
    if (event.button !== 0 || locked) return;
    event.stopPropagation();
    const target = event.currentTarget;
    const from = measure();
    const root = canvas.current?.getBoundingClientRect();
    if (!from || !root) return;
    const start = transformAt(overlay, localFrame());
    const at = { x: event.clientX, y: event.clientY };
    const centre = { x: root.left + from.x, y: root.top + from.y };
    const reach = Math.hypot(at.x - centre.x, at.y - centre.y) || 1;
    const angle = Math.atan2(at.y - centre.y, at.x - centre.x);
    const frame = localFrame();
    target.setPointerCapture(event.pointerId);

    const move = (e: globalThis.PointerEvent) => {
      const dx = e.clientX - at.x;
      const dy = e.clientY - at.y;
      if (gesture === "scale") {
        const ratio = Math.hypot(e.clientX - centre.x, e.clientY - centre.y) / reach;
        commit({ scale: clamp(Number((start.scale * ratio).toFixed(3)), 0.05, 8) });
        return;
      }
      if (gesture === "rotate") {
        let turned = start.rotation + ((Math.atan2(e.clientY - centre.y, e.clientX - centre.x) - angle) * 180) / Math.PI;
        turned = ((turned + 540) % 360) - 180;
        const nearest = Math.round(turned / 45) * 45;
        commit({ rotation: Number((e.shiftKey ? Math.round(turned / 15) * 15 : Math.abs(turned - nearest) < 3 ? nearest : turned).toFixed(1)) });
        return;
      }
      // Snap the middle of the graphic to the middle of the frame.
      const offX = from.x + dx - root.width / 2;
      const offY = from.y + dy - root.height / 2;
      const snapX = !e.altKey && Math.abs(offX) < SNAP;
      const snapY = !e.altKey && Math.abs(offY) < SNAP;
      setGuides((g) => (g.x === snapX && g.y === snapY ? g : { x: snapX, y: snapY }));
      const alongX = e.shiftKey && Math.abs(dx) < Math.abs(dy) ? 0 : dx - (snapX ? offX : 0);
      const alongY = e.shiftKey && Math.abs(dy) <= Math.abs(dx) ? 0 : dy - (snapY ? offY : 0);
      commit({ x: Math.round(start.x + alongX / unit), y: Math.round(start.y + alongY / unit) });
    };
    const commit = (patch: Parameters<typeof setTransform>[2]) => editProject((p) => setTransform(p, id, patch, frame), { mergeKey: `${id}:canvas-${gesture}` });
    const stop = () => {
      setGuides({ x: false, y: false });
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
      target.removeEventListener("pointercancel", stop);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  };

  return (
    <>
      {guides.x ? <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-[#ff4fd8]" /> : null}
      {guides.y ? <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-[#ff4fd8]" /> : null}
      <div
        ref={box}
        data-testid="transform-box"
        className="absolute top-0 left-0 cursor-move touch-none border border-value"
        style={{ visibility: "hidden" }}
        onPointerDown={(event) => begin(event, "move")}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={() => editProject((p) => setTransform(p, id, IDENTITY, localFrame()))}
      >
        {CORNERS.map((corner) => (
          <span
            key={corner.id}
            data-corner={corner.id}
            onPointerDown={(event) => begin(event, "scale")}
            className="absolute size-2.5 -translate-1/2 touch-none rounded-full border border-value bg-white after:absolute after:-inset-2"
            style={{ left: `${corner.x * 100}%`, top: `${corner.y * 100}%`, cursor: corner.cursor }}
          />
        ))}
        <span className="pointer-events-none absolute -top-5 left-1/2 h-5 w-px bg-value" />
        <span data-corner="rotate" onPointerDown={(event) => begin(event, "rotate")} className="absolute -top-5 left-1/2 size-2.5 -translate-1/2 cursor-grab touch-none rounded-full border border-value bg-value after:absolute after:-inset-2" />
      </div>
    </>
  );
}
