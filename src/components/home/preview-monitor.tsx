"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { Panel, PanelTitle } from "@/components/bench/panel";
import { PresetThumb } from "@/components/library/preset-thumb";
import { previewProject } from "@/data/preview-project";
import { sampleProject } from "@/data/sample-project";
import { useElementSize } from "@/hooks/use-element-size";
import { useReducedMotion } from "@/hooks/use-media-query";
import { ASPECTS, type AspectRatio } from "@/lib/edl/edit";
import { cn } from "@/lib/utils";
import { MainComposition } from "@/remotion/MainComposition";
import { getPreset, PRESETS } from "@/remotion/presets";
import type { PresetId } from "@/types/timeline";
import type { Clip } from "@/components/home/clip";

/** The finished look, playing on the chosen clip. This is the real renderer, not a recording. */
export function PreviewMonitor({ clip, presetId, aspect, busy, onPreset }: { clip: Clip | null; presetId: PresetId; aspect: AspectRatio; busy: boolean; onPreset: (id: PresetId) => void }) {
  const player = useRef<PlayerRef>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const [stage, size] = useElementSize<HTMLDivElement>();
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const reducedMotion = useReducedMotion();
  const own = clip?.kind === "upload" ? clip : null;

  const project = useMemo(
    () => (own ? previewProject(own.previewUrl, own.durationInSeconds, presetId, aspect) : { ...sampleProject(presetId), ...ASPECTS[aspect] }),
    [own, presetId, aspect],
  );
  const inputProps = useMemo(() => ({ project }), [project]);
  const { width, height, durationInFrames, fps } = project;
  const fit = size ? Math.min(size.width / width, size.height / height) : 0;
  const ready = fit > 0;

  useEffect(() => {
    const current = player.current;
    if (!ready || !current) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onFrame = (event: { detail: { frame: number } }) => {
      if (progress.current) progress.current.style.transform = `scaleX(${event.detail.frame / durationInFrames})`;
    };
    current.addEventListener("play", onPlay);
    current.addEventListener("pause", onPause);
    current.addEventListener("frameupdate", onFrame);
    if (!reducedMotion && !busy) current.play();
    else current.pause();
    return () => {
      current.removeEventListener("play", onPlay);
      current.removeEventListener("pause", onPause);
      current.removeEventListener("frameupdate", onFrame);
      // Next keeps this page mounted behind the studio, where it must not keep playing.
      current.pause();
    };
  }, [ready, reducedMotion, busy, durationInFrames, own]);

  return (
    <Panel label="Preview">
      <PanelTitle
        actions={
          <IconButton label={muted ? "Turn sound on" : "Turn sound off"} onClick={() => { if (muted) player.current?.unmute(); else player.current?.mute(); setMuted(!muted); }}>
            {muted ? <VolumeX /> : <Volume2 />}
          </IconButton>
        }
      >
        {getPreset(presetId).name} <span className="text-muted-foreground">on {own ? "your clip" : "the sample clip"}</span>
      </PanelTitle>
      <div className="flex min-h-0 flex-1 bg-[#0a0a0a] p-3">
        <div ref={stage} className="relative min-w-0 flex-1">
          {ready ? (
            <button
              type="button"
              onClick={(event) => player.current?.toggle(event)}
              aria-label={playing ? "Pause the preview" : "Play the preview"}
              className="group/play absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden bg-black text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{ width: Math.floor(width * fit), height: Math.floor(height * fit) }}
            >
              <Player ref={player} component={MainComposition} inputProps={inputProps} durationInFrames={durationInFrames} fps={fps} compositionWidth={width} compositionHeight={height} initialFrame={reducedMotion ? Math.min(330, durationInFrames - 1) : 0} initiallyMuted loop clickToPlay={false} style={{ width: "100%", height: "100%" }} />
              <span className={cn("absolute inset-0 flex items-center justify-center transition-opacity", playing ? "opacity-0 group-hover/play:opacity-100" : "opacity-100")}>
                <span className="flex size-12 items-center justify-center rounded-full bg-black/60 text-white">{playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 translate-x-px fill-current" />}</span>
              </span>
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-white/20"><span ref={progress} className="block h-full origin-left scale-x-0 bg-value" /></span>
            </button>
          ) : null}
        </div>
      </div>
      <div role="radiogroup" aria-label="Look" className="grid shrink-0 auto-cols-[minmax(8.5rem,1fr)] grid-flow-col gap-2 overflow-x-auto border-t p-3 [scrollbar-width:thin]">
        {PRESETS.map((preset) => <LookTile key={preset.id} presetId={preset.id} name={preset.name} active={preset.id === presetId} onChoose={() => onPreset(preset.id)} />)}
      </div>
    </Panel>
  );
}

function LookTile({ presetId, name, active, onChoose }: { presetId: PresetId; name: string; active: boolean; onChoose: () => void }) {
  const [pointed, setPointed] = useState(false);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onChoose}
      onPointerEnter={(event) => event.pointerType === "mouse" && setPointed(true)}
      onPointerLeave={() => setPointed(false)}
      className="min-w-0 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className={cn("relative block aspect-[16/10] overflow-hidden rounded-md bg-black ring-1 ring-white/12 hover:ring-white/40", active && "ring-2 ring-value hover:ring-value")}><PresetThumb presetId={presetId} playing={pointed} /></span>
      <span className={cn("mt-1.5 block truncate px-0.5 text-xs", active ? "text-white" : "text-muted-foreground")}>{name}</span>
    </button>
  );
}
