"use client";

import { Plus } from "lucide-react";
import { createContext, memo, use, useMemo, type KeyboardEvent, type ReactNode } from "react";
import { addTransitionInto, reveal } from "@/components/editor/actions";
import { OVERLAY_META, overlayLabel } from "@/components/editor/overlay-meta";
import { beginDrag, type DragMode, type DragSurface } from "@/components/editor/timeline/drag";
import { THUMB, useFilmstrip, type Filmstrip } from "@/components/editor/timeline/use-filmstrip";
import { canTransitionInto } from "@/lib/edl/edit";
import { formatTimecode } from "@/lib/edl/time";
import { resolveTransitions } from "@/lib/edl/transitions";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/project-store";
import { useUiStore, type TrackId } from "@/store/ui-store";
import type { ARollSegment } from "@/types/timeline";

export const SurfaceContext = createContext<() => DragSurface | null>(() => null);

const TINTS: Record<TrackId, string> = {
  aroll: "bg-track-aroll",
  overlay: "bg-track-overlay",
  caption: "bg-track-caption",
  transition: "bg-track-transition",
};

/** Narrower than this and the trim handles would leave nothing to grab. */
const MIN_HANDLE_WIDTH = 22;

const Block = memo(function Block({
  track,
  id,
  start,
  frames,
  ppf,
  label,
  description,
  minWidth = 3,
  children,
}: {
  track: TrackId;
  id: string;
  start: number;
  frames: number;
  ppf: number;
  label: string;
  description: string;
  minWidth?: number;
  children?: ReactNode;
}) {
  const selected = useUiStore((state) => state.selection?.track === track && state.selection.id === id);
  const surfaceOf = use(SurfaceContext);
  // One pixel of air so neighbouring blocks read as separate.
  const natural = frames * ppf - 1;
  const width = Math.max(minWidth, natural);
  const left = start * ppf - (width - natural) / 2;
  const handles = width >= MIN_HANDLE_WIDTH || selected;

  const drag = (mode: DragMode) => (event: React.PointerEvent<HTMLElement>) => {
    const surface = surfaceOf();
    if (surface) beginDrag(event, { track, id, mode, ppf, surface });
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={description}
      data-block={`${track}:${id}`}
      onPointerDown={drag("move")}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        reveal({ track, id });
      }}
      className={cn(
        "group/block absolute inset-y-0 touch-none overflow-hidden rounded-[4px] text-left outline-none select-none",
        "focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring",
        track === "aroll" ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
        TINTS[track],
        selected ? "z-10 ring-2 ring-white" : "hover:brightness-115",
      )}
      style={{ left, width }}
    >
      {children}
      {label && width > 44 ? (
        <span className={cn("pointer-events-none absolute inset-y-0 left-0 flex max-w-full items-center px-2 text-[11px] leading-none font-medium text-white", track === "aroll" && "items-end pb-1 [text-shadow:0_0_4px_#000]")}>
          <span className="truncate">{label}</span>
        </span>
      ) : null}
      {handles
        ? (["start", "end"] as const).map((edge) => (
            <span
              key={edge}
              data-handle={edge}
              onPointerDown={drag(edge)}
              className={cn(
                "absolute inset-y-0 w-2 cursor-ew-resize",
                edge === "start" ? "left-0" : "right-0",
                "after:absolute after:inset-y-1.5 after:w-0.5 after:rounded-full after:bg-white after:opacity-0 group-hover/block:after:opacity-70",
                edge === "start" ? "after:left-0.5" : "after:right-0.5",
                selected && "after:opacity-90",
              )}
            />
          ))
        : null}
    </div>
  );
});

export function ARollLane({ ppf }: { ppf: number }) {
  const segments = useProjectStore((state) => state.project!.aRollSegments);
  const fps = useProjectStore((state) => state.project!.fps);
  const src = useProjectStore((state) => state.project!.aRollSrc);
  const sourceFrames = useProjectStore((state) => state.project!.sourceDurationInFrames);
  const strip = useFilmstrip(src);
  return segments.map((segment, i) => (
    <Block
      key={segment.id}
      track="aroll"
      id={segment.id}
      start={segment.startFrame}
      frames={segment.durationInFrames}
      ppf={ppf}
      label={segment.zoom > 1 ? `${segment.zoom.toFixed(2)}×` : ""}
      description={`Clip ${i + 1}, starts at ${formatTimecode(segment.startFrame, fps)}`}
    >
      {strip ? <Thumbs segment={segment} strip={strip} ppf={ppf} sourceFrames={sourceFrames} /> : null}
    </Block>
  ));
}

const Thumbs = memo(function Thumbs({ segment, strip, ppf, sourceFrames }: { segment: ARollSegment; strip: Filmstrip; ppf: number; sourceFrames: number }) {
  const tiles = Math.ceil((segment.durationInFrames * ppf) / THUMB.width);
  return (
    <span className="pointer-events-none absolute inset-0 flex opacity-80" aria-hidden="true">
      {Array.from({ length: tiles }, (_, i) => {
        const at = segment.sourceStartFrame + Math.min(segment.durationInFrames, ((i + 0.5) * THUMB.width) / ppf);
        const index = Math.min(strip.count - 1, Math.floor((at / sourceFrames) * strip.count));
        return (
          <span
            key={i}
            className="h-full shrink-0"
            style={{
              width: THUMB.width,
              backgroundImage: `url(${strip.url})`,
              backgroundSize: `${THUMB.width * strip.count}px 100%`,
              backgroundPosition: `${-index * THUMB.width}px 0`,
            }}
          />
        );
      })}
    </span>
  );
});

export function OverlayLane({ ppf }: { ppf: number }) {
  const overlays = useProjectStore((state) => state.project!.overlays);
  const fps = useProjectStore((state) => state.project!.fps);
  return overlays.map((overlay) => {
    const { name } = OVERLAY_META[overlay.type];
    const text = overlayLabel(overlay);
    return (
      <Block
        key={overlay.id}
        track="overlay"
        id={overlay.id}
        start={overlay.startFrame}
        frames={overlay.durationInFrames}
        ppf={ppf}
        label={text}
        description={`${name}: ${text}, starts at ${formatTimecode(overlay.startFrame, fps)}`}
      />
    );
  });
}

export function CaptionLane({ ppf }: { ppf: number }) {
  const captions = useProjectStore((state) => state.project!.captions);
  return captions.map((caption) => {
    const text = caption.words.map((word) => word.text).join(" ");
    return (
      <Block
        key={caption.id}
        track="caption"
        id={caption.id}
        start={caption.startFrame}
        frames={caption.durationInFrames}
        ppf={ppf}
        label={text}
        description={`Caption: ${text}`}
      />
    );
  });
}

const BUTTON_ROOM = 16;

/**
 * Zoomed out, neighbouring cuts sit closer than a button is wide. Keeps the ones that fit,
 * clear of each other and of existing transitions; zooming in reveals the rest.
 */
function spaced(cuts: ARollSegment[], occupied: number[], room: number): ARollSegment[] {
  const kept: ARollSegment[] = [];
  for (const cut of cuts) {
    const previous = kept.at(-1)?.startFrame ?? -Infinity;
    const clear = occupied.every((frame) => Math.abs(frame - cut.startFrame) >= room);
    if (clear && cut.startFrame - previous >= room) kept.push(cut);
  }
  return kept;
}

export function TransitionLane({ ppf }: { ppf: number }) {
  const segments = useProjectStore((state) => state.project!.aRollSegments);
  const transitions = useProjectStore((state) => state.project!.transitions);
  const sourceFrames = useProjectStore((state) => state.project!.sourceDurationInFrames);
  const fps = useProjectStore((state) => state.project!.fps);

  const openCuts = useMemo(() => {
    const project = useProjectStore.getState().project!;
    const taken = new Set(transitions.map((t) => t.toSegmentId));
    return segments.filter((segment) => !taken.has(segment.id) && canTransitionInto(project, segment.id));
  }, [segments, transitions]);

  const resolved = resolveTransitions(segments, transitions, sourceFrames);
  const buttons = spaced(openCuts, resolved.map((t) => t.cutFrame), BUTTON_ROOM / ppf);

  return (
    <>
      {buttons.map((segment) => (
        <button
          key={segment.id}
          type="button"
          aria-label={`Add a transition at ${formatTimecode(segment.startFrame, fps)}`}
          title="Add a transition"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => addTransitionInto(segment.id)}
          className="absolute top-1/2 flex size-3.5 -translate-1/2 items-center justify-center rounded-full bg-white/12 text-white/70 outline-none hover:z-10 hover:scale-125 hover:bg-track-transition hover:text-white focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring"
          style={{ left: segment.startFrame * ppf }}
        >
          <Plus className="size-2.5" aria-hidden="true" />
        </button>
      ))}
      {resolved.map((transition) => (
        <Block
          key={transition.id}
          track="transition"
          id={transition.id}
          start={transition.cutFrame - transition.effectiveFrames / 2}
          frames={transition.effectiveFrames}
          ppf={ppf}
          minWidth={16}
          label=""
          description={`Transition at ${formatTimecode(transition.cutFrame, fps)}`}
        >
          <svg viewBox="0 0 16 10" className="pointer-events-none absolute inset-0 m-auto h-2 w-3 text-white/90" aria-hidden="true">
            <path d="M0 0 L8 5 L0 10 Z M16 0 L8 5 L16 10 Z" fill="currentColor" />
          </svg>
        </Block>
      ))}
    </>
  );
}
