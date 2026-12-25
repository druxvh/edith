"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { Camera, ChevronFirst, ChevronLast, Grid3x3, Loader2, MapPin, Maximize, Pause, Play, StepBack, StepForward, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type SyntheticEvent } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { Panel, PanelTitle } from "@/components/bench/panel";
import { exportStill } from "@/components/export/still";
import { TransformBox } from "@/components/monitor/transform-box";
import { addMarker, jumpToEdit, reveal } from "@/components/studio/actions";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useElementSize } from "@/hooks/use-element-size";
import { usePlayhead } from "@/hooks/use-playhead";
import { framingAt, isLocked, setFraming } from "@/lib/edl/edit";
import { clamp, formatTimecode } from "@/lib/edl/time";
import { MainComposition } from "@/remotion/MainComposition";
import { attachPlayer, currentFrame, pausePlayback, seekTo, stepBy, togglePlayback, usePlaybackStore } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, setUi, useUiStore } from "@/store/ui-store";

const ZOOMS = ["fit", "0.25", "0.5", "0.75", "1", "1.5"] as const;

export function ProgramMonitor() {
  const project = useProjectStore((state) => state.project)!;
  const selection = useUiStore((state) => state.selection);
  const zoom = useUiStore((state) => state.zoom);
  const safeMargins = useUiStore((state) => state.safeMargins);
  const player = useRef<PlayerRef>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [stage, stageSize] = useElementSize<HTMLDivElement>();
  const [footage, setFootage] = useState<"loading" | "ready" | "failed">(project.aRollSrc ? "loading" : "ready");
  const inputProps = useMemo(() => ({ project }), [project]);
  const { width, height, durationInFrames, fps } = project;

  const fit = stageSize ? Math.min((stageSize.width - 16) / width, (stageSize.height - 16) / height) : 0;
  const scale = zoom ?? fit;
  const ready = fit > 0;
  const overlay = selection?.track === "overlay" ? project.overlays.find((o) => o.id === selection.id) : undefined;
  const segment = selection?.track === "aroll" ? project.aRollSegments.find((s) => s.id === selection.id) : undefined;

  useEffect(() => {
    if (ready && player.current) return attachPlayer(player.current);
  }, [ready]);

  // Cutting footage can leave the playhead past the new end.
  useEffect(() => {
    if (usePlaybackStore.getState().currentFrame >= durationInFrames) seekTo(durationInFrames - 1);
  }, [durationInFrames]);

  /** Graphics and captions are picked from the picture itself, topmost first. */
  const pick = (event: MouseEvent) => {
    const hits = document.elementsFromPoint(event.clientX, event.clientY);
    for (const hit of hits) {
      const id = hit.closest("[data-hit]") ? hit.closest("[data-overlay-id]")?.getAttribute("data-overlay-id") : null;
      if (id) return reveal({ track: "overlay", id });
      if (hit.closest("[data-captions]")) {
        const now = currentFrame();
        const caption = project.captions.find((c) => now >= c.startFrame && now < c.startFrame + c.durationInFrames);
        if (caption) return select({ track: "caption", id: caption.id });
      }
    }
    const under = project.aRollSegments.find((s) => currentFrame() >= s.startFrame && currentFrame() < s.startFrame + s.durationInFrames);
    if (useUiStore.getState().selection === null && under) select({ track: "aroll", id: under.id });
    else select(null);
  };

  /** With a clip selected, dragging the picture reframes it. */
  const reframe = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !segment || isLocked(project, "video")) return;
    const element = event.currentTarget;
    const frame = clamp(currentFrame() - segment.startFrame, 0, segment.durationInFrames - 1);
    const from = framingAt(segment, frame);
    const at = { x: event.clientX, y: event.clientY };
    // How far the picture can travel at this zoom; at 1x only a cropped side has any slack.
    const slack = Math.max(0.35, from.zoom - 1 + (height > width ? 1 : 0));
    let moved = false;
    const move = (e: globalThis.PointerEvent) => {
      const dx = e.clientX - at.x;
      const dy = e.clientY - at.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) element.setPointerCapture(event.pointerId);
      moved = true;
      editProject(
        (p) => setFraming(p, segment.id, { focusX: clamp(from.focusX - dx / (width * scale * slack), 0, 1), focusY: clamp(from.focusY - dy / (height * scale * slack), 0, 1) }, frame),
        { mergeKey: `${segment.id}:reframe` },
      );
    };
    const stop = () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", stop);
      element.removeEventListener("pointercancel", stop);
      if (moved) element.addEventListener("click", (e) => e.stopPropagation(), { capture: true, once: true });
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", stop);
    element.addEventListener("pointercancel", stop);
  };

  return (
    <Panel label="Program monitor">
      <PanelTitle
        actions={
          <>
            <IconButton label={safeMargins ? "Hide safe margins" : "Show safe margins"} active={safeMargins} onClick={() => setUi({ safeMargins: !safeMargins })}><Grid3x3 /></IconButton>
            <IconButton label="Full screen" onClick={() => player.current?.requestFullscreen()}><Maximize /></IconButton>
          </>
        }
      >
        Program: {project.title}
      </PanelTitle>

      <div ref={stage} className="thin-scroll relative min-h-0 flex-1 overflow-auto bg-[#0a0a0a]">
        {ready ? (
          <div className="grid min-h-full w-max min-w-full place-items-center p-2">
            <div className="relative" style={{ width: Math.floor(width * scale), height: Math.floor(height * scale) }}>
              <div
                ref={canvas}
                className="edith-canvas absolute inset-0 overflow-hidden bg-black"
                onClick={pick}
                onPointerDown={reframe}
                // Media events do not bubble, but they can be caught on the way down. The player also
                // holds silent audio tags and card images, so only the video counts.
                onLoadedDataCapture={(event: SyntheticEvent) => event.target instanceof HTMLVideoElement && setFootage("ready")}
                onErrorCapture={(event: SyntheticEvent) => event.target instanceof HTMLVideoElement && !(event.target as HTMLElement).closest("[data-hit]") && setFootage("failed")}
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
                  errorFallback={({ error }) => (
                    <div className="flex size-full items-center justify-center p-8 text-center text-muted-foreground">The preview stopped: {error.message}</div>
                  )}
                  style={{ width: "100%", height: "100%" }}
                />
                {safeMargins ? (
                  <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                    <span className="absolute inset-[5%] border border-white/45" />
                    <span className="absolute inset-[10%] border border-white/30" />
                    <span className="absolute top-1/2 left-1/2 h-3 w-px -translate-1/2 bg-white/60" />
                    <span className="absolute top-1/2 left-1/2 h-px w-3 -translate-1/2 bg-white/60" />
                  </div>
                ) : null}
                {footage === "loading" ? (
                  <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2.5 bg-black/80 text-white">
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Loading the clip
                  </div>
                ) : null}
                {footage === "failed" ? (
                  <p role="alert" className="pointer-events-none absolute inset-x-3 top-3 rounded-md bg-black/85 px-3 py-2 text-center text-xs text-pretty text-white ring-1 ring-white/20">
                    The original clip could not be loaded, so only the graphics will play. Add it again from Home to make a new edit.
                  </p>
                ) : null}
              </div>
              {overlay ? <TransformBox key={overlay.id} overlay={overlay} canvas={canvas} scale={scale} /> : null}
              {segment ? <span className="pointer-events-none absolute inset-0 border border-value" /> : null}
            </div>
          </div>
        ) : null}
      </div>

      <Transport durationInFrames={durationInFrames} fps={fps} player={player} />
    </Panel>
  );
}

function Transport({ durationInFrames, fps, player }: { durationInFrames: number; fps: number; player: React.RefObject<PlayerRef | null> }) {
  const playing = usePlaybackStore((state) => state.playing);
  const zoom = useUiStore((state) => state.zoom);
  const markers = useProjectStore((state) => state.project!.markers);
  const [muted, setMuted] = useState(false);
  const timecode = useRef<HTMLSpanElement>(null);
  const head = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const last = Math.max(1, durationInFrames - 1);

  usePlayhead(
    (frame) => {
      if (timecode.current) timecode.current.textContent = formatTimecode(frame, fps);
      if (head.current) head.current.style.left = `${(frame / last) * 100}%`;
      track.current?.setAttribute("aria-valuenow", String(frame));
      track.current?.setAttribute("aria-valuetext", formatTimecode(frame, fps));
    },
    [last, fps],
  );

  const scrub = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const element = event.currentTarget;
    const wasPlaying = usePlaybackStore.getState().playing;
    pausePlayback();
    element.setPointerCapture(event.pointerId);
    const seek = (x: number) => {
      const box = element.getBoundingClientRect();
      seekTo(clamp((x - box.left) / box.width, 0, 1) * last);
    };
    const move = (e: globalThis.PointerEvent) => seek(e.clientX);
    const stop = (e: globalThis.PointerEvent) => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", stop);
      element.removeEventListener("pointercancel", stop);
      if (wasPlaying) togglePlayback(e);
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", stop);
    element.addEventListener("pointercancel", stop);
    seek(event.clientX);
  };

  return (
    <div className="shrink-0 border-t px-3 pb-2">
      <div className="flex h-8 items-center gap-2">
        <span ref={timecode} data-testid="timecode" className="w-20 font-semibold text-value tabular">{formatTimecode(0, fps)}</span>
        <Select value={zoom === null ? "fit" : String(zoom)} onValueChange={(value) => setUi({ zoom: value === "fit" ? null : Number(value) })}>
          <SelectTrigger size="sm" aria-label="Preview size" className="w-18"><SelectValue /></SelectTrigger>
          <SelectContent>{ZOOMS.map((z) => <SelectItem key={z} value={z}>{z === "fit" ? "Fit" : `${Number(z) * 100}%`}</SelectItem>)}</SelectContent>
        </Select>
        <span className="ml-auto text-muted-foreground tabular">{formatTimecode(durationInFrames, fps)}</span>
      </div>

      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Position"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={0}
        onPointerDown={scrub}
        className="group/scrub relative h-5 cursor-pointer touch-none outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="absolute inset-x-0 bottom-1 h-2" style={{ backgroundImage: "linear-gradient(to right, #6a6a6a 1px, transparent 1px)", backgroundSize: "calc((100% - 1px) / 60) 100%" }} />
        {markers?.map((marker) => <span key={marker.id} className="pointer-events-none absolute top-0.5 size-1.5 -translate-x-1/2 rotate-45 bg-[#5fd38d]" style={{ left: `${(marker.frame / last) * 100}%` }} />)}
        <span ref={head} aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-value">
          <span className="absolute top-0 left-1/2 h-3 w-2.5 -translate-x-1/2 rounded-t-[2px] bg-value [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)]" />
        </span>
      </div>

      <div className="flex items-center justify-center gap-0.5">
        <IconButton label="Add or remove a marker" shortcut="M" onClick={addMarker}><MapPin /></IconButton>
        <IconButton label="Save this frame as a picture" onClick={() => void exportStill()}><Camera /></IconButton>
        <span className="mx-1 h-4 w-px bg-line" />
        <IconButton label="Previous edit" shortcut="↑" onClick={() => jumpToEdit(-1)}><ChevronFirst /></IconButton>
        <IconButton label="Back one frame" shortcut="←" onClick={() => stepBy(-1)}><StepBack /></IconButton>
        <IconButton label={playing ? "Pause" : "Play"} shortcut="Space" size="icon" onClick={togglePlayback}>
          {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
        </IconButton>
        <IconButton label="Forward one frame" shortcut="→" onClick={() => stepBy(1)}><StepForward /></IconButton>
        <IconButton label="Next edit" shortcut="↓" onClick={() => jumpToEdit(1)}><ChevronLast /></IconButton>
        <span className="mx-1 h-4 w-px bg-line" />
        <IconButton
          label={muted ? "Turn sound on" : "Turn sound off"}
          onClick={() => {
            if (muted) player.current?.unmute();
            else player.current?.mute();
            setMuted(!muted);
          }}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </IconButton>
        <span className="size-7" />
      </div>
    </div>
  );
}
