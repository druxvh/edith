"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { Loader2, Maximize, Pause, Play, StepBack, StepForward, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type SyntheticEvent } from "react";
import { reveal } from "@/components/editor/actions";
import { IconButton } from "@/components/editor/icon-button";
import { useElementSize } from "@/hooks/use-element-size";
import { usePlayhead } from "@/hooks/use-playhead";
import { formatTimecode } from "@/lib/edl/time";
import { MainComposition } from "@/remotion/MainComposition";
import { attachPlayer, seekTo, stepBy, togglePlayback, usePlaybackStore } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";
import { select, useUiStore } from "@/store/ui-store";

export function Canvas() {
  const project = useProjectStore((state) => state.project)!;
  const selectedOverlay = useUiStore((state) => (state.selection?.track === "overlay" ? state.selection.id : null));
  const player = useRef<PlayerRef>(null);
  const [stage, stageSize] = useElementSize<HTMLDivElement>();
  const [footage, setFootage] = useState<"loading" | "ready" | "failed">(project.aRollSrc ? "loading" : "ready");
  const inputProps = useMemo(() => ({ project }), [project]);
  const { width, height, durationInFrames, fps } = project;

  const scale = stageSize ? Math.min(stageSize.width / width, stageSize.height / height) : 0;
  const ready = scale > 0;

  useEffect(() => {
    if (ready && player.current) return attachPlayer(player.current);
  }, [ready]);

  // Cutting footage can leave the playhead past the new end.
  useEffect(() => {
    if (usePlaybackStore.getState().currentFrame >= durationInFrames) seekTo(durationInFrames - 1);
  }, [durationInFrames]);

  const click = (event: MouseEvent) => {
    const hit = (event.target as Element).closest?.("[data-overlay-id]");
    const id = hit?.getAttribute("data-overlay-id");
    if (id) reveal({ track: "overlay", id });
    else if (useUiStore.getState().selection) select(null);
    else togglePlayback(event);
  };

  return (
    <section aria-label="Preview" className="flex min-h-0 min-w-0 flex-1 flex-col bg-well">
      <div className="min-h-0 flex-1 p-4 pb-3 max-md:p-0">
        <div ref={stage} className="relative size-full">
          {ready ? (
            <div
              className="edith-canvas absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden rounded-[3px] bg-black ring-1 ring-white/10"
              style={{ width: Math.floor(width * scale), height: Math.floor(height * scale) }}
              onClick={click}
              // Media events do not bubble, but they can be caught on the way down. The player also
              // holds silent audio tags and card images, so only the video counts.
              onLoadedDataCapture={(event: SyntheticEvent) => event.target instanceof HTMLVideoElement && setFootage("ready")}
              onErrorCapture={(event: SyntheticEvent) => event.target instanceof HTMLVideoElement && setFootage("failed")}
            >
              {selectedOverlay ? (
                <style>{`.edith-canvas [data-overlay-id="${CSS.escape(selectedOverlay)}"] [data-hit]{outline:${2 / scale}px solid #fff;outline-offset:${5 / scale}px;border-radius:${3 / scale}px}`}</style>
              ) : null}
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
                  <div className="flex size-full items-center justify-center p-8 text-center text-sm text-muted-foreground">
                    The preview stopped: {error.message}
                  </div>
                )}
                style={{ width: "100%", height: "100%" }}
              />
              {footage === "loading" ? (
                <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2.5 bg-black/80 text-sm text-white">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Loading the clip
                </div>
              ) : null}
              {footage === "failed" ? (
                <p role="alert" className="pointer-events-none absolute inset-x-3 top-3 rounded-md bg-black/85 px-3 py-2 text-center text-xs text-pretty text-white ring-1 ring-white/20">
                  The original clip could not be loaded, so only the graphics will play. Add it again from the start page to make a new edit.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      <Transport durationInFrames={durationInFrames} fps={fps} player={player} />
    </section>
  );
}

function Transport({ durationInFrames, fps, player }: { durationInFrames: number; fps: number; player: React.RefObject<PlayerRef | null> }) {
  const playing = usePlaybackStore((state) => state.playing);
  const [muted, setMuted] = useState(false);
  const timecode = useRef<HTMLSpanElement>(null);
  const scrubber = useRef<HTMLInputElement>(null);
  const last = durationInFrames - 1;

  usePlayhead(
    (frame) => {
      if (timecode.current) timecode.current.textContent = formatTimecode(frame, fps);
      if (scrubber.current) {
        scrubber.current.value = String(frame);
        scrubber.current.style.setProperty("--progress", `${(frame / Math.max(1, last)) * 100}%`);
        scrubber.current.setAttribute("aria-valuetext", formatTimecode(frame, fps));
      }
    },
    [last, fps],
  );

  return (
    <div className="flex h-12 shrink-0 items-center gap-1 px-4 max-md:h-auto max-md:flex-wrap max-md:pb-2">
      <IconButton label="Back one frame" shortcut="←" onClick={() => stepBy(-1)}><StepBack /></IconButton>
      <IconButton label={playing ? "Pause" : "Play"} shortcut="Space" onClick={togglePlayback} variant="default">
        {playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
      </IconButton>
      <IconButton label="Forward one frame" shortcut="→" onClick={() => stepBy(1)}><StepForward /></IconButton>
      <span className="ml-2 shrink-0 font-mono text-xs whitespace-nowrap tabular">
        <span ref={timecode} data-testid="timecode">{formatTimecode(0, fps)}</span>
        <span className="text-muted-foreground"> / {formatTimecode(durationInFrames, fps)}</span>
      </span>
      <input
        ref={scrubber}
        type="range"
        min={0}
        max={last}
        step={1}
        defaultValue={0}
        aria-label="Scrub"
        className="edith-scrubber mx-3 min-w-0 flex-1 max-md:order-first max-md:mx-0 max-md:basis-full"
        onChange={(event) => seekTo(event.target.valueAsNumber)}
      />
      <IconButton
        className="max-md:ml-auto"
        label={muted ? "Unmute" : "Mute"}
        onClick={() => {
          if (muted) player.current?.unmute();
          else player.current?.mute();
          setMuted(!muted);
        }}
      >
        {muted ? <VolumeX /> : <Volume2 />}
      </IconButton>
      <IconButton label="Full screen" onClick={() => player.current?.requestFullscreen()}><Maximize /></IconButton>
    </div>
  );
}
