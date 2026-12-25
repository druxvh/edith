"use client";

import { Plus } from "lucide-react";
import { createContext, memo, use, useEffect, useMemo, useRef, type KeyboardEvent, type ReactNode } from "react";
import { newId, reveal } from "@/components/studio/actions";
import { overlayLabel, OVERLAY_META } from "@/components/studio/overlay-meta";
import { beginDrag, dragKeyframe, type DragMode, type DragSurface } from "@/components/timeline/drag";
import { THUMB, useFilmstrip, type Filmstrip } from "@/components/timeline/use-filmstrip";
import { PEAKS_PER_SECOND, useWaveform } from "@/components/timeline/use-waveform";
import { addTransition, canTransitionInto, isLocked, keyframeFrames, trackOf } from "@/lib/edl/edit";
import { speedOf } from "@/lib/edl/segments";
import { formatTimecode } from "@/lib/edl/time";
import { resolveTransitions } from "@/lib/edl/transitions";
import { cn } from "@/lib/utils";
import { editProject, useProjectStore } from "@/store/project-store";
import { useUiStore, type TrackId } from "@/store/ui-store";
import type { ARollSegment, AudioBlock, Lane } from "@/types/timeline";

export const SurfaceContext = createContext<() => DragSurface | null>(() => null);

const TINTS: Record<string, string> = {
  aroll: "bg-clip-video",
  overlay: "bg-clip-graphic",
  caption: "bg-clip-caption",
  transition: "bg-clip-transition",
  music: "bg-clip-music",
  sfx: "bg-clip-sfx",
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
  lane,
  tint,
  fx,
  keys,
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
  lane: Lane;
  tint?: string;
  /** Shows the "fx" badge: something changes how this block looks or moves. */
  fx?: boolean;
  keys?: string;
  minWidth?: number;
  children?: ReactNode;
}) {
  const selected = useUiStore((state) => state.selection?.track === track && state.selection.id === id);
  const locked = useProjectStore((state) => isLocked(state.project!, lane));
  const surfaceOf = use(SurfaceContext);
  // One pixel of air so neighbouring blocks read as separate.
  const natural = frames * ppf - 1;
  const width = Math.max(minWidth, natural);
  const left = start * ppf - (width - natural) / 2;
  const handles = !locked && (width >= MIN_HANDLE_WIDTH || selected);

  const drag = (mode: DragMode) => (event: React.PointerEvent<HTMLElement>) => {
    if (locked) return;
    const surface = surfaceOf();
    if (surface) beginDrag(event, { track, id, mode, ppf, surface });
  };

  return (
    <div
      role="button"
      tabIndex={locked ? -1 : 0}
      aria-pressed={selected}
      aria-disabled={locked}
      aria-label={description}
      data-block={`${track}:${id}`}
      onPointerDown={drag("move")}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        reveal({ track, id });
      }}
      className={cn(
        "group/block absolute inset-y-px touch-none overflow-hidden rounded-[4px] text-left outline-none select-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring",
        TINTS[tint ?? track],
        locked && "opacity-60",
        selected ? "z-10 brightness-125 after:pointer-events-none after:absolute after:inset-0 after:rounded-[4px] after:border-2 after:border-white" : !locked && "hover:brightness-110",
      )}
      style={{ left, width }}
    >
      {children}
      {width > 34 && (label || fx) ? (
        <span className="pointer-events-none absolute inset-x-0 top-0 flex h-[17px] items-center gap-1 bg-black/25 px-1.5 text-[11px] leading-none text-white">
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {fx ? <span className="shrink-0 font-semibold text-[#ffe08a] italic">fx</span> : null}
        </span>
      ) : null}
      {handles
        ? (["start", "end"] as const).map((edge) => (
            <span
              key={edge}
              data-handle={edge}
              onPointerDown={drag(edge)}
              className={cn(
                "absolute inset-y-0 w-2 cursor-ew-resize after:absolute after:inset-y-1 after:w-0.5 after:rounded-full after:bg-white after:opacity-0 group-hover/block:after:opacity-80",
                edge === "start" ? "left-0 after:left-px" : "right-0 after:right-px",
              )}
            />
          ))
        : null}
      {selected && keys && (track === "overlay" || track === "aroll")
        ? keys.split(",").map(Number).map((frame) => (
            <span
              key={frame}
              title="Drag to move, Alt-click to delete"
              onPointerDown={(event) => dragKeyframe(event, { track, id, frame, start, ppf })}
              className="absolute bottom-1 z-10 size-2 -translate-x-1/2 rotate-45 cursor-ew-resize border border-black/60 bg-value hover:bg-white"
              style={{ left: Math.min(width - 5, Math.max(5, frame * ppf)) }}
            />
          ))
        : null}
    </div>
  );
});

const keysOf = (block: Parameters<typeof keyframeFrames>[0]) => keyframeFrames(block).join(",") || undefined;

export function VideoLane({ ppf }: { ppf: number }) {
  const segments = useProjectStore((state) => state.project!.aRollSegments);
  const fps = useProjectStore((state) => state.project!.fps);
  const src = useProjectStore((state) => state.project!.aRollSrc);
  const sourceFrames = useProjectStore((state) => state.project!.sourceDurationInFrames);
  const strip = useFilmstrip(src);
  return segments.map((segment, i) => {
    const speed = speedOf(segment);
    return (
      <Block
        key={segment.id}
        track="aroll"
        lane="video"
        id={segment.id}
        start={segment.startFrame}
        frames={segment.durationInFrames}
        ppf={ppf}
        label={`Clip ${i + 1}${speed !== 1 ? ` [${Math.round(speed * 100)}%]` : ""}`}
        fx={segment.zoom > 1 || segment.grade !== undefined || segment.move !== undefined || segment.keyframes !== undefined || Boolean(segment.rotation) || segment.mirrored}
        keys={keysOf(segment)}
        description={`Clip ${i + 1}, starts at ${formatTimecode(segment.startFrame, fps)}`}
      >
        {strip ? <Thumbs segment={segment} strip={strip} ppf={ppf} sourceFrames={sourceFrames} /> : null}
      </Block>
    );
  });
}

const Thumbs = memo(function Thumbs({ segment, strip, ppf, sourceFrames }: { segment: ARollSegment; strip: Filmstrip; ppf: number; sourceFrames: number }) {
  const tiles = Math.ceil((segment.durationInFrames * ppf) / THUMB.width);
  const speed = speedOf(segment);
  return (
    <span className="pointer-events-none absolute inset-x-0 top-[17px] bottom-0 flex" aria-hidden="true">
      {Array.from({ length: tiles }, (_, i) => {
        const at = segment.sourceStartFrame + Math.min(segment.durationInFrames, ((i + 0.5) * THUMB.width) / ppf) * speed;
        const index = Math.min(strip.count - 1, Math.floor((at / sourceFrames) * strip.count));
        return (
          <span
            key={i}
            className="h-full shrink-0"
            style={{ width: THUMB.width, backgroundImage: `url(${strip.url})`, backgroundSize: `${THUMB.width * strip.count}px 100%`, backgroundPosition: `${-index * THUMB.width}px 0` }}
          />
        );
      })}
    </span>
  );
});

/** Draws part of a file's loudness, mirrored around the middle. */
const Wave = memo(function Wave({ peaks, from, span, width, height, gain, color }: { peaks: Float32Array; from: number; span: number; width: number; height: number; gain: number; color: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pixels = Math.min(4000, Math.max(1, Math.round(width)));
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, pixels, height);
    context.fillStyle = color;
    for (let x = 0; x < pixels; x++) {
      const a = Math.floor((from + (x / pixels) * span) * PEAKS_PER_SECOND);
      const b = Math.max(a + 1, Math.floor((from + ((x + 1) / pixels) * span) * PEAKS_PER_SECOND));
      let peak = 0;
      for (let i = a; i < b && i < peaks.length; i++) peak = Math.max(peak, peaks[i]);
      // Quiet speech would be a flat line on a linear scale.
      const size = Math.max(1, Math.min(1, Math.sqrt(peak * gain)) * (height - 2));
      context.fillRect(x, (height - size) / 2, 1, size);
    }
  }, [peaks, from, span, pixels, height, gain, color]);
  return <canvas ref={canvas} width={pixels} height={height} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />;
});

/** The voice belongs to the clips above, so this lane follows them and has nothing of its own to drag. */
export function VoiceLane({ ppf }: { ppf: number }) {
  const segments = useProjectStore((state) => state.project!.aRollSegments);
  const fps = useProjectStore((state) => state.project!.fps);
  const src = useProjectStore((state) => state.project!.aRollSrc);
  const muted = useProjectStore((state) => state.project!.hiddenLanes?.includes("voice") ?? false);
  const peaks = useWaveform(src);
  return segments.map((segment) => (
    <div
      key={segment.id}
      onPointerDown={(event) => {
        if (event.button !== 0 || useUiStore.getState().tool !== "select") return;
        event.stopPropagation();
        reveal({ track: "aroll", id: segment.id });
      }}
      className={cn("absolute inset-y-px overflow-hidden rounded-[4px] bg-clip-voice", muted && "opacity-40")}
      style={{ left: segment.startFrame * ppf, width: Math.max(2, segment.durationInFrames * ppf - 1) }}
    >
      {peaks ? <Wave peaks={peaks} from={segment.sourceStartFrame / fps} span={(segment.durationInFrames * speedOf(segment)) / fps} width={segment.durationInFrames * ppf} height={32} gain={segment.volume ?? 1} color="#7fe0bb" /> : null}
    </div>
  ));
}

export const overlayLane = (track: number) =>
  function OverlayLane({ ppf }: { ppf: number }) {
    const overlays = useProjectStore((state) => state.project!.overlays);
    const fps = useProjectStore((state) => state.project!.fps);
    return overlays.filter((o) => trackOf(o) === track).map((overlay) => {
      const { name } = OVERLAY_META[overlay.type];
      const text = overlayLabel(overlay);
      return (
        <Block
          key={overlay.id}
          track="overlay"
          lane={`overlay-${track}` as Lane}
          id={overlay.id}
          start={overlay.startFrame}
          frames={overlay.durationInFrames}
          ppf={ppf}
          label={text}
          fx={overlay.motion !== undefined || overlay.keyframes !== undefined || overlay.style !== undefined}
          keys={keysOf(overlay)}
          description={`${name}: ${text}, starts at ${formatTimecode(overlay.startFrame, fps)}`}
        />
      );
    });
  };

export function CaptionLane({ ppf }: { ppf: number }) {
  const captions = useProjectStore((state) => state.project!.captions);
  return captions.map((caption) => {
    const text = caption.words.map((word) => word.text).join(" ");
    return <Block key={caption.id} track="caption" lane="captions" id={caption.id} start={caption.startFrame} frames={caption.durationInFrames} ppf={ppf} label={text} description={`Caption: ${text}`} />;
  });
}

export const audioLane = (track: 0 | 1) =>
  function AudioLane({ ppf }: { ppf: number }) {
    const audio = useProjectStore((state) => state.project!.audio);
    return audio?.filter((a) => a.track === track).map((block) => <SoundBlock key={block.id} block={block} ppf={ppf} />);
  };

function SoundBlock({ block, ppf }: { block: AudioBlock; ppf: number }) {
  const fps = useProjectStore((state) => state.project!.fps);
  const peaks = useWaveform(block.src);
  const width = block.durationInFrames * ppf;
  const fade = (frames: number) => Math.min(width, frames * ppf);
  return (
    <Block track="audio" lane={`audio-${block.track}` as Lane} tint={block.track === 0 ? "music" : "sfx"} id={block.id} start={block.startFrame} frames={block.durationInFrames} ppf={ppf} label={block.name} description={`Sound: ${block.name}, starts at ${formatTimecode(block.startFrame, fps)}`}>
      {peaks ? <Wave peaks={peaks} from={block.sourceStartFrame / fps} span={block.durationInFrames / fps} width={width} height={30} gain={block.volume} color={block.track === 0 ? "#9cc6ff" : "#ffb3c6"} /> : null}
      {block.fadeInFrames > 0 ? <span className="pointer-events-none absolute inset-y-0 left-0 bg-black/45 [clip-path:polygon(0_0,100%_0,0_100%)]" style={{ width: fade(block.fadeInFrames) }} /> : null}
      {block.fadeOutFrames > 0 ? <span className="pointer-events-none absolute inset-y-0 right-0 bg-black/45 [clip-path:polygon(0_0,100%_0,100%_100%)]" style={{ width: fade(block.fadeOutFrames) }} /> : null}
    </Block>
  );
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
  const locked = useProjectStore((state) => isLocked(state.project!, "transitions"));

  const openCuts = useMemo(() => {
    const project = useProjectStore.getState().project!;
    const taken = new Set(transitions.map((t) => t.toSegmentId));
    return segments.filter((segment) => !taken.has(segment.id) && canTransitionInto(project, segment.id));
  }, [segments, transitions]);
  const resolved = resolveTransitions(segments, transitions, sourceFrames);

  const add = (segmentId: string) => {
    const id = newId("transition");
    editProject((project) => addTransition(project, segmentId, id));
    reveal({ track: "transition", id });
  };

  return (
    <>
      {locked ? null : spaced(openCuts, resolved.map((t) => t.cutFrame), BUTTON_ROOM / ppf).map((segment) => (
        <button
          key={segment.id}
          type="button"
          aria-label={`Add a transition at ${formatTimecode(segment.startFrame, fps)}`}
          title="Add a transition"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => add(segment.id)}
          className="absolute top-1/2 flex size-3.5 -translate-1/2 items-center justify-center rounded-full bg-white/10 text-white/60 outline-none hover:z-10 hover:scale-125 hover:bg-blue hover:text-white focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring"
          style={{ left: segment.startFrame * ppf }}
        >
          <Plus className="size-2.5" aria-hidden="true" />
        </button>
      ))}
      {resolved.map((transition) => (
        <Block
          key={transition.id}
          track="transition"
          lane="transitions"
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
