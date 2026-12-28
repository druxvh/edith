"use client";

import { Plus, Shuffle, Snowflake, SquareDashed } from "lucide-react";
import { createContext, memo, use, useEffect, useMemo, useRef, type KeyboardEvent, type ReactNode } from "react";
import { addTransitionInto, replay, reveal } from "@/components/studio/actions";
import { overlayIcon } from "@/components/studio/overlay-meta";
import { beginDrag, dragKeyframe, type DragMode, type DragSurface } from "@/components/timeline/drag";
import { keptOf, pictureAt, THUMB, useFilmstrip, type Filmstrip } from "@/components/timeline/use-filmstrip";
import { PEAKS_PER_SECOND, peaksFromLoudness, useWaveform } from "@/components/timeline/use-waveform";
import { chaptersOf } from "@/lib/edl/chapters";
import { canTransitionInto, isBlockLocked, keyframeFrames, type BlockRef } from "@/lib/edl/edit";
import { isLocked, videoLayer } from "@/lib/edl/layers";
import { turnsOf, type Turn } from "@/lib/edl/rounds";
import { speedOf } from "@/lib/edl/segments";
import { formatTimecode } from "@/lib/edl/time";
import { resolveTransitions } from "@/lib/edl/transitions";
import { blockLabel, clipName, overlayKindName, overlayLabel } from "@/lib/library/names";
import { TRANSITION_NAMES } from "@/lib/library/transitions";
import { cn } from "@/lib/utils";
import { getPreset } from "@/remotion/presets";
import { showPanel } from "@/store/layout-store";
import { useProjectStore } from "@/store/project-store";
import { isTabStop, sameRef, setHover, setUi, toggleSelected, useUiStore } from "@/store/ui-store";
import type { ARollSegment, AudioBlock, Layer } from "@/types/timeline";

export const SurfaceContext = createContext<() => DragSurface | null>(() => null);

/** Narrower than this, trim handles inside a block would leave nothing to move it by. */
const ROOM_FOR_HANDLES = 36;

/** Goes up each time an edit touches this block, which replays its glow. */
const usePulse = (ref: BlockRef): number =>
  useProjectStore((state) => (state.change?.refs.some((r) => sameRef(r, ref)) ? state.change.count : 0));

const Block = memo(function Block({ track, id, start, frames, ppf, label, description, icon, badges, keys, first = false, minWidth = 4, className, children }: {
  track: BlockRef["track"];
  id: string;
  start: number;
  frames: number;
  ppf: number;
  label: string;
  description: string;
  icon?: ReactNode;
  /** Short words for what has been done to it, such as "150%" or "fx". */
  badges?: string;
  keys?: string;
  /** Where Tab goes in the timeline while nothing is selected. */
  first?: boolean;
  minWidth?: number;
  className?: string;
  children?: ReactNode;
}) {
  const selected = useUiStore((state) => (state.selection?.id === id && state.selection.track === track) || state.extra.some((r) => r.id === id && r.track === track));
  const hovered = useUiStore((state) => state.hover?.id === id && state.hover.track === track);
  const locked = useProjectStore((state) => isBlockLocked(state.project!, { track, id }));
  const surfaceOf = use(SurfaceContext);
  const ref = useMemo((): BlockRef => ({ track, id }), [track, id]);
  const pulse = usePulse(ref);
  const stop = useUiStore((state) => isTabStop(state, ref, first));
  // One pixel of air so neighbouring blocks read as separate.
  const natural = frames * ppf - 1;
  const width = Math.max(minWidth, natural);
  const left = start * ppf - (width - natural) / 2;
  // A short block keeps its whole body for moving, and wears its handles on the outside.
  const tight = width < ROOM_FOR_HANDLES;
  const handles = !locked && (!tight || selected);

  const drag = (mode: DragMode) => (event: React.PointerEvent<HTMLElement>) => {
    if (locked && useUiStore.getState().tool !== "select") return;
    const surface = surfaceOf();
    if (!surface) return;
    if (locked) {
      // A locked block can still be picked and read, just not changed.
      event.stopPropagation();
      if (event.button === 0) reveal(ref);
      return;
    }
    beginDrag(event, { ref, mode, ppf, surface });
  };

  return (
    <div
      role="button"
      tabIndex={stop ? 0 : -1}
      aria-pressed={selected}
      aria-label={`${description}${locked ? ", locked" : ""}`}
      data-block={`${track}:${id}`}
      onPointerDown={drag("move")}
      onPointerEnter={() => setHover(ref)}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={() => (track === "transition" ? replay(ref) : showPanel("properties"))}
      onFocus={() => setUi({ cursor: ref })}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        if (event.shiftKey) toggleSelected(ref);
        else reveal(ref);
      }}
      className={cn(
        "group/block absolute inset-y-0.5 touch-none rounded-[5px] in-data-folded:rounded-[3px] text-left outline-none select-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring",
        "bg-label",
        locked ? "cursor-default opacity-55" : "cursor-grab active:cursor-grabbing",
        selected ? "z-10 ring-2 ring-white" : hovered && "z-10 ring-1 ring-white/70",
        className,
      )}
      style={{ left, width }}
    >
      {pulse > 0 ? <span key={pulse} className="edith-pulse pointer-events-none absolute inset-0 rounded-[5px]" /> : null}
      <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-[5px]">
        {children}
        {width > 18 && (label || icon) ? (
          <span className={cn("absolute inset-x-0 top-0 flex items-center in-data-folded:hidden gap-1 px-1.5 text-[0.6875rem] leading-none text-white", track === "aroll" ? "h-[1.125rem] bg-black/45" : "h-full")}>
            {icon ? <span className="shrink-0 text-label-ink [&_svg]:size-3">{icon}</span> : null}
            {width > 34 ? <span className="min-w-0 flex-1 truncate">{label}</span> : null}
            {badges && width > 84 ? <span className="shrink-0 text-[0.625rem] text-label-ink">{badges}</span> : null}
          </span>
        ) : null}
      </span>
      {handles
        ? (["start", "end"] as const).map((edge) => (
            <span
              key={edge}
              data-handle={edge}
              title={edge === "start" ? "Drag to change where it starts" : "Drag to change where it ends"}
              onPointerDown={drag(edge)}
              className={cn(
                "absolute inset-y-0 w-2.5 cursor-ew-resize after:absolute after:inset-y-[18%] after:w-[3px] after:rounded-full after:bg-white after:opacity-0 group-hover/block:after:opacity-90",
                selected && "after:opacity-90",
                tight ? (edge === "start" ? "right-full after:right-1" : "left-full after:left-1") : edge === "start" ? "-left-0.5 after:left-1" : "-right-0.5 after:right-1",
              )}
            />
          ))
        : null}
      {selected && keys && (track === "overlay" || track === "aroll")
        ? keys.split(",").map(Number).map((frame) => (
            <span
              key={frame}
              title="Keyframe. Drag to move, Alt-click to delete"
              onPointerDown={(event) => dragKeyframe(event, { track, id, frame, start, ppf })}
              className="absolute bottom-0.5 z-10 size-2 -translate-x-1/2 rotate-45 cursor-ew-resize rounded-[1px] border border-black/60 bg-value hover:bg-white"
              style={{ left: Math.min(width - 5, Math.max(5, frame * ppf)) }}
            />
          ))
        : null}
    </div>
  );
});

const keysOf = (block: Parameters<typeof keyframeFrames>[0]) => keyframeFrames(block).join(",") || undefined;

/* ------------------------------------------------------------------ */
/* Video                                                               */
/* ------------------------------------------------------------------ */

export const TRANSITION_STRIP = 20;

export function VideoRow({ layer, ppf, height }: { layer: Layer; ppf: number; height: number }) {
  const segments = useProjectStore((state) => state.project!.aRollSegments);
  const fps = useProjectStore((state) => state.project!.fps);
  const src = useProjectStore((state) => state.project!.aRollSrc);
  const loudness = useProjectStore((state) => state.project!.loudness);
  const strip = useFilmstrip(src, () => keptOf({ aRollSegments: segments, fps }));
  const decoded = useWaveform(src);
  // A recording too large to decode here was still measured when it was heard.
  const measured = useMemo(() => (loudness ? peaksFromLoudness(loudness) : null), [loudness]);
  const peaks = decoded ?? measured;
  const room = layer.folded ? height : height - TRANSITION_STRIP;
  const wave = Math.round(room * 0.38);
  return (
    <>
      {layer.folded ? null : <div className="absolute inset-x-0 top-0" style={{ height: TRANSITION_STRIP }}><Transitions ppf={ppf} /></div>}
      <div className="absolute inset-x-0 bottom-0" style={{ height: room }}>
        {segments.map((segment, i) => {
          const speed = speedOf(segment);
          const name = clipName(segments, segment);
          const blank = segment.still !== undefined && segment.still.frame === undefined;
          const treated = segment.grade !== undefined || segment.move !== undefined || segment.stage !== undefined || segment.keyframes !== undefined || segment.effects !== undefined || segment.zoom > 1;
          return (
            <Block
              key={segment.id}
              track="aroll"
              id={segment.id}
              start={segment.startFrame}
              frames={segment.durationInFrames}
              ppf={ppf}
              first={i === 0}
              label={name}
              icon={blank ? <SquareDashed /> : segment.still ? <Snowflake /> : undefined}
              badges={[speed !== 1 ? `${Math.round(speed * 100)}%` : null, treated ? "fx" : null].filter(Boolean).join("  ")}
              keys={keysOf(segment)}
              description={`${name}, starts at ${formatTimecode(segment.startFrame, fps)}`}
            >
              {blank ? <span className="absolute inset-0" style={{ background: segment.still!.color ?? "repeating-linear-gradient(135deg, #2f3038 0 6px, #26272e 6px 12px)" }} aria-hidden="true" /> : null}
              {strip && !blank ? <Thumbs segment={segment} strip={strip} ppf={ppf} fps={fps} /> : null}
              {peaks && !layer.folded && !segment.still ? (
                <span className={cn("absolute inset-x-0 bottom-0 bg-black/55", layer.muted && "opacity-30")} style={{ height: wave }}>
                  <Wave peaks={peaks} from={segment.sourceStartFrame / fps} span={(segment.durationInFrames * speed) / fps} width={segment.durationInFrames * ppf} height={wave} gain={(segment.volume ?? 1) * (layer.volume ?? 1)} color="#8fe3f5" />
                </span>
              ) : null}
            </Block>
          );
        })}
      </div>
    </>
  );
}

const Thumbs = memo(function Thumbs({ segment, strip, ppf, fps }: { segment: ARollSegment; strip: Filmstrip; ppf: number; fps: number }) {
  const tiles = Math.ceil((segment.durationInFrames * ppf) / THUMB.width);
  const speed = speedOf(segment);
  return (
    <span className="absolute inset-x-0 top-0 bottom-0 flex opacity-90" aria-hidden="true">
      {Array.from({ length: tiles }, (_, i) => {
        const at = segment.still?.frame ?? segment.sourceStartFrame + Math.min(segment.durationInFrames, ((i + 0.5) * THUMB.width) / ppf) * speed;
        const index = pictureAt(strip, at / fps);
        return (
          <span
            key={i}
            className="h-full shrink-0"
            style={{ width: THUMB.width, backgroundImage: `url(${strip.url})`, backgroundSize: `${THUMB.width * strip.count}px auto`, backgroundPosition: `${-index * THUMB.width}px 30%` }}
          />
        );
      })}
    </span>
  );
});

/** Draws part of a file's loudness, mirrored around the middle. */
const Wave = memo(function Wave({ peaks, from, span, width, height, gain, color, round }: { peaks: Float32Array; from: number; span: number; width: number; height: number; gain: number; color: string; /** Seconds after which a sound that repeats starts over. */ round?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pixels = Math.min(4000, Math.max(1, Math.round(width)));
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, pixels, height);
    context.fillStyle = color;
    for (let x = 0; x < pixels; x++) {
      const at = from + (x / pixels) * span;
      const a = Math.floor((round ? at % round : at) * PEAKS_PER_SECOND);
      const b = Math.max(a + 1, a + Math.floor((span / pixels) * PEAKS_PER_SECOND));
      let peak = 0;
      for (let i = a; i < b && i < peaks.length; i++) peak = Math.max(peak, peaks[i]);
      // Quiet speech would be a flat line on a linear scale.
      const size = Math.max(1, Math.min(1, Math.sqrt(peak * gain)) * (height - 2));
      context.fillRect(x, (height - size) / 2, 1, size);
    }
  }, [peaks, from, span, pixels, height, gain, color, round]);
  return <canvas ref={canvas} width={pixels} height={height} className="absolute inset-0 size-full" aria-hidden="true" />;
});

/* ------------------------------------------------------------------ */
/* Transitions                                                         */
/* ------------------------------------------------------------------ */

const ADD_ROOM = 18;
const CHIP = 22;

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

function Transitions({ ppf }: { ppf: number }) {
  const segments = useProjectStore((state) => state.project!.aRollSegments);
  const transitions = useProjectStore((state) => state.project!.transitions);
  const sourceFrames = useProjectStore((state) => state.project!.sourceDurationInFrames);
  const fps = useProjectStore((state) => state.project!.fps);
  const presetId = useProjectStore((state) => state.project!.activePresetId);
  const locked = useProjectStore((state) => isLocked(state.project!, videoLayer(state.project!).id));

  const open = useMemo(() => {
    const project = useProjectStore.getState().project!;
    const taken = new Set(transitions.map((t) => t.toSegmentId));
    return segments.filter((segment) => !taken.has(segment.id) && canTransitionInto(project, segment.id));
  }, [segments, transitions]);
  const resolved = resolveTransitions(segments, transitions, sourceFrames);

  return (
    <>
      {locked ? null : spaced(open, resolved.map((t) => t.cutFrame), ADD_ROOM / ppf).map((segment) => (
        <button
          key={segment.id}
          type="button"
          // One of these stands on every cut. The keyboard has them in the clip's own menu and in the library.
          tabIndex={-1}
          aria-label={`Add a transition at ${formatTimecode(segment.startFrame, fps)}`}
          title="Add a transition here"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => addTransitionInto(segment.id)}
          className="absolute top-1/2 z-[5] flex size-4 -translate-1/2 items-center justify-center rounded-full bg-white/8 text-white/55 outline-none hover:z-10 hover:scale-125 hover:bg-white hover:text-black focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring"
          style={{ left: segment.startFrame * ppf }}
        >
          <Plus className="size-2.5" strokeWidth={3} aria-hidden="true" />
        </button>
      ))}
      {resolved.map((transition, i) => {
        const kind = transition.kind === "preset" ? getPreset(presetId).defaultTransition : transition.kind;
        const name = TRANSITION_NAMES[kind];
        // The name is written out whenever the neighbours leave room for it.
        const before = i > 0 ? transition.cutFrame - resolved[i - 1].cutFrame : transition.cutFrame;
        const after = i < resolved.length - 1 ? resolved[i + 1].cutFrame - transition.cutFrame : Infinity;
        const wide = Math.min(before * 2, after, 1e6) * ppf > 92;
        return (
          <div key={transition.id} data-label="grey" className="contents">
            <Block
              track="transition"
              id={transition.id}
              start={transition.cutFrame - transition.effectiveFrames / 2}
              frames={transition.effectiveFrames}
              ppf={ppf}
              minWidth={wide ? 78 : CHIP}
              className="rounded-full bg-[#e9e9ee] [&_span]:rounded-full [&_span]:text-black"
              label=""
              description={`Transition ${name} at ${formatTimecode(transition.cutFrame, fps)}`}
            >
              <span className="absolute inset-0 flex items-center justify-center gap-1 px-1.5 text-[0.65625rem] leading-none font-medium text-black">
                <Shuffle className="size-2.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
                {wide ? <span className="truncate">{name}</span> : null}
              </span>
            </Block>
          </div>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Graphics, captions and sound                                        */
/* ------------------------------------------------------------------ */

export function GraphicsRow({ layer, ppf }: { layer: Layer; ppf: number }) {
  const overlays = useProjectStore((state) => state.project!.overlays);
  const fps = useProjectStore((state) => state.project!.fps);
  return overlays.filter((o) => o.layer === layer.id).map((overlay) => {
    const Icon = overlayIcon(overlay);
    const text = overlayLabel(overlay);
    return (
      <Block
        key={overlay.id}
        track="overlay"
        id={overlay.id}
        start={overlay.startFrame}
        frames={overlay.durationInFrames}
        ppf={ppf}
        icon={<Icon aria-hidden="true" />}
        label={text}
        badges={overlay.motion !== undefined || overlay.keyframes !== undefined || overlay.stage !== undefined || (overlay.effects !== undefined && overlay.type !== "adjustment") ? "fx" : undefined}
        keys={keysOf(overlay)}
        description={`${overlayKindName(overlay)}: ${text}, starts at ${formatTimecode(overlay.startFrame, fps)}`}
      />
    );
  });
}

export function CaptionsRow({ ppf }: { ppf: number }) {
  const captions = useProjectStore((state) => state.project!.captions);
  const speakers = useProjectStore((state) => state.project!.speakers);
  return captions.map((caption) => {
    const text = caption.words.map((word) => word.text).join(" ");
    const color = speakers?.find((s) => s.id === caption.speaker)?.color;
    return (
      <Block key={caption.id} track="caption" id={caption.id} start={caption.startFrame} frames={caption.durationInFrames} ppf={ppf} label={text} description={`Caption: ${text}`}>
        {color ? <span className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: color }} /> : null}
      </Block>
    );
  });
}

export function SoundRow({ layer, ppf, height }: { layer: Layer; ppf: number; height: number }) {
  const audio = useProjectStore((state) => state.project!.audio);
  return audio?.filter((a) => a.layer === layer.id).map((block) => <Sound key={block.id} block={block} ppf={ppf} height={height - 4} level={layer.volume ?? 1} />);
}

/** The part of a sound in which one track plays, with its name where it takes over. */
function TurnWave({ turn, fps, ppf, height, gain, repeat, named }: { turn: Turn; fps: number; ppf: number; height: number; gain: number; repeat: boolean; named: boolean }) {
  const peaks = useWaveform(turn.src);
  const width = (turn.to - turn.from) * ppf;
  return (
    <span className={cn("absolute inset-y-0 overflow-hidden", named && "border-l border-white/55")} style={{ left: turn.from * ppf, width }}>
      {peaks ? <Wave peaks={peaks} from={turn.trim / fps} span={(turn.to - turn.from) / fps} width={width} height={height} gain={gain} color="rgba(255,255,255,0.4)" round={repeat ? turn.frames / fps : undefined} /> : null}
      {named && width > 52 ? <span className="absolute top-0 left-1 truncate text-[0.625rem] leading-4 text-white/85" style={{ maxWidth: width - 8 }}>{turn.name}</span> : null}
    </span>
  );
}

function Sound({ block, ppf, height, level }: { block: AudioBlock; ppf: number; height: number; level: number }) {
  const project = useProjectStore((state) => state.project!);
  const turns = turnsOf(block, block.turns ? chaptersOf(project).map((c) => c.from) : []);
  const width = block.durationInFrames * ppf;
  const fade = (frames: number) => Math.min(width, frames * ppf);
  return (
    <Block track="audio" id={block.id} start={block.startFrame} frames={block.durationInFrames} ppf={ppf} label={blockLabel(project, { track: "audio", id: block.id })} description={`Sound: ${block.name}, starts at ${formatTimecode(block.startFrame, project.fps)}`} badges={[block.repeat ? "repeats" : null, block.turns ? "changes with the chapters" : null, block.duck ? "dips under speech" : null].filter(Boolean).join(", ") || undefined}>
      {turns.map((turn, i) => <TurnWave key={i} turn={turn} fps={project.fps} ppf={ppf} height={height} gain={block.volume * level * turn.level} repeat={block.repeat ?? false} named={i > 0} />)}
      {block.fadeInFrames > 0 ? <span className="absolute inset-y-0 left-0 bg-black/45 [clip-path:polygon(0_0,100%_0,0_100%)]" style={{ width: fade(block.fadeInFrames) }} /> : null}
      {block.fadeOutFrames > 0 ? <span className="absolute inset-y-0 right-0 bg-black/45 [clip-path:polygon(0_0,100%_0,100%_100%)]" style={{ width: fade(block.fadeOutFrames) }} /> : null}
    </Block>
  );
}
