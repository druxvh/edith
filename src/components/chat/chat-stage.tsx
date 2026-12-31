"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { AtSign, Maximize, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { Segmented } from "@/components/bench/fields";
import { TimeStrip } from "@/components/chat/time-strip";
import { pointAt, versionBefore } from "@/components/chat/use-chat";
import { FootageNotice, useFootage } from "@/components/monitor/footage";
import { Holding } from "@/components/monitor/holding";
import { HoverBox } from "@/components/monitor/transform-box";
import { useElementSize } from "@/hooks/use-element-size";
import { usePlayhead } from "@/hooks/use-playhead";
import { chaptersOf } from "@/lib/edl/chapters";
import type { BlockRef } from "@/lib/edl/edit";
import { formatClock } from "@/lib/edl/time";
import { overlayLabel, shorten } from "@/lib/library/names";
import { MainComposition } from "@/remotion/MainComposition";
import { attachPlayer, currentFrame, seekTo, togglePlayback, usePlaybackStore } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";
import { setHover, setUi, useUiStore } from "@/store/ui-store";

/**
 * The video on its own, large, with nothing to edit it by but words. Clicking something in the picture
 * points at it, so that the next message can say "this".
 */
export function ChatStage() {
  const current = useProjectStore((state) => state.project)!;
  const peek = useUiStore((state) => state.peek);
  const hover = useUiStore((state) => state.hover);
  const project = peek ?? current;
  const last = useProjectStore((state) => state.chat.messages.findLast((m) => m.by === "edith" && m.steps?.some((s) => !s.problem && !s.note))?.id);
  const earlier = last ? versionBefore(last) : undefined;
  const player = useRef<PlayerRef>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [footage, told] = useFootage(current.aRollSrc);
  const [stage, size] = useElementSize<HTMLDivElement>();
  const inputProps = useMemo(() => ({ project }), [project]);
  const { width, height, durationInFrames, fps } = project;
  const scale = size ? Math.min((size.width - 2) / width, (size.height - 2) / height) : 0;
  const ready = scale > 0;
  const hovered = hover?.track === "overlay" ? project.overlays.find((o) => o.id === hover.id) : undefined;

  useEffect(() => { if (ready && player.current) return attachPlayer(player.current); }, [ready]);
  useEffect(() => { if (usePlaybackStore.getState().currentFrame >= durationInFrames) seekTo(durationInFrames - 1); }, [durationInFrames]);
  useEffect(() => () => { setUi({ peek: null }); setHover(null); }, []);

  /** The graphic under a point of the picture. Dressing that covers everything is not what anyone means. */
  const at = (x: number, y: number): BlockRef | null => {
    for (const hit of document.elementsFromPoint(x, y)) {
      const id = hit.closest("[data-hit]") ? hit.closest("[data-overlay-id]")?.getAttribute("data-overlay-id") : null;
      const found = id ? project.overlays.find((o) => o.id === id) : undefined;
      if (found && !(found.lasts && found.type === "motion" && found.props.kind === "progress_bar")) return { track: "overlay", id: found.id };
    }
    return null;
  };
  const click = (event: MouseEvent) => {
    const hit = at(event.clientX, event.clientY);
    const overlay = hit && project.overlays.find((o) => o.id === hit.id);
    if (overlay && !peek) return pointAt({ kind: "item", track: "overlay", id: overlay.id, label: overlayLabel(overlay) });
    togglePlayback(event);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={stage} className="relative grid min-h-0 flex-1 place-items-center overflow-hidden rounded-xl bg-black">
        {ready ? (
          <div className="relative" style={{ width: Math.floor(width * scale), height: Math.floor(height * scale) }}>
            <div
              ref={canvas}
              data-testid="canvas"
              className={`edith-canvas absolute inset-0 overflow-hidden bg-black ${hovered ? "cursor-pointer" : ""}`}
              onClick={click}
              onPointerMove={(event: PointerEvent) => event.buttons === 0 && !peek && setHover(at(event.clientX, event.clientY))}
              onPointerLeave={() => setHover(null)}
              {...told}
            >
              <Player
                ref={player}
                component={MainComposition}
                inputProps={inputProps}
                durationInFrames={durationInFrames}
                fps={fps}
                compositionWidth={width}
                compositionHeight={height}
                controls={false}
                clickToPlay={false}
                spaceKeyToPlayOrPause={false}
                doubleClickToFullscreen={false}
                errorFallback={({ error }) => <div className="flex size-full items-center justify-center p-8 text-center text-muted-foreground">The preview stopped: {error.message}</div>}
                style={{ width: "100%", height: "100%" }}
              />
              {footage === "loading" ? null : <Holding player={player} />}
              <FootageNotice footage={footage} />
            </div>
            {hovered && !peek ? <HoverBox key={hovered.id} id={hovered.id} name={`Point at ${shorten(overlayLabel(hovered))}`} canvas={canvas} scale={scale} /> : null}
            {peek ? <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/80 px-2.5 py-1 text-xs text-white ring-1 ring-white/25">Before the last answer</span> : null}
          </div>
        ) : null}
        {earlier ? (
          <div className="absolute inset-x-0 bottom-3 flex justify-center">
            <div className="rounded-lg bg-black/70 p-0.5 opacity-85 backdrop-blur transition-opacity focus-within:opacity-100 hover:opacity-100">
              <Segmented label="Compare" value={peek ? "before" : "after"} onChange={(value) => setUi({ peek: value === "before" ? earlier : null })} options={[{ value: "before", label: "Before" }, { value: "after", label: "After" }]} />
            </div>
          </div>
        ) : null}
      </div>
      <div className="shrink-0 px-1 pt-2">
        <Bar player={player} />
        <TimeStrip project={project} />
      </div>
    </div>
  );
}

function Bar({ player }: { player: React.RefObject<PlayerRef | null> }) {
  const playing = usePlaybackStore((state) => state.playing);
  const project = useProjectStore((state) => state.project)!;
  const peek = useUiStore((state) => state.peek);
  const shown = peek ?? project;
  const [muted, setMuted] = useState(false);
  const clock = useRef<HTMLSpanElement>(null);
  const title = useRef<HTMLSpanElement>(null);
  const { fps, durationInFrames } = shown;
  const chapters = useMemo(() => chaptersOf(shown), [shown]);
  usePlayhead((frame) => {
    if (clock.current) clock.current.textContent = formatClock(Math.floor(frame / fps));
    if (title.current) title.current.textContent = chapters.findLast((c) => c.from <= frame)?.title ?? "";
  }, [fps, chapters]);
  return (
    <div className="flex h-10 items-center gap-2.5">
      <button type="button" aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause (Space)" : "Play (Space)"} onClick={togglePlayback} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-black outline-none hover:bg-[#dcdce2] focus-visible:ring-2 focus-visible:ring-ring">
        {playing ? <Pause className="size-4 fill-current" aria-hidden="true" /> : <Play className="size-4 translate-x-px fill-current" aria-hidden="true" />}
      </button>
      <span className="font-mono text-[0.78125rem] whitespace-nowrap tabular"><span ref={clock} data-testid="timecode" className="text-value">0:00</span><span className="text-muted-foreground"> / {formatClock(durationInFrames / fps)}</span></span>
      <span ref={title} className="min-w-0 flex-1 truncate text-muted-foreground" />
      <IconButton label="Point at this moment" onClick={() => { setUi({ peek: null }); pointAt({ kind: "moment", at: Math.round((currentFrame() / fps) * 10) / 10 }); }}><AtSign /></IconButton>
      <IconButton label={muted ? "Turn sound on" : "Turn sound off"} onClick={() => { if (muted) player.current?.unmute(); else player.current?.mute(); setMuted(!muted); }}>{muted ? <VolumeX /> : <Volume2 />}</IconButton>
      <IconButton label="Full screen" onClick={() => player.current?.requestFullscreen()}><Maximize /></IconButton>
    </div>
  );
}
