"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { PresetThumb } from "@/components/library/preset-thumb";
import { useElementSize } from "@/hooks/use-element-size";
import { cn } from "@/lib/utils";
import { MainComposition } from "@/remotion/MainComposition";
import { PRESETS } from "@/remotion/presets";
import type { PresetId, TimelineProject } from "@/types/timeline";

/**
 * A finished edit, drawn by the real renderer. It waits on a telling frame until someone
 * presses play, so opening the page never starts sound or movement nobody asked for.
 */
export function EditPreview({ project, still, className, label }: { project: TimelineProject; still: number; className?: string; label: string }) {
  const player = useRef<PlayerRef>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const [stage, size] = useElementSize<HTMLDivElement>();
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const inputProps = useMemo(() => ({ project }), [project]);
  const { width, height, durationInFrames, fps } = project;
  const fit = size ? Math.min(size.width / width, size.height / height) : 0;
  const ready = fit > 0;

  useEffect(() => {
    const current = player.current;
    if (!ready || !current) return;
    const onPlay = () => { setPlaying(true); setStarted(true); };
    const onPause = () => setPlaying(false);
    const onFrame = (event: { detail: { frame: number } }) => {
      if (bar.current) bar.current.style.width = `${(event.detail.frame / durationInFrames) * 100}%`;
    };
    current.addEventListener("play", onPlay);
    current.addEventListener("pause", onPause);
    current.addEventListener("frameupdate", onFrame);
    return () => {
      current.removeEventListener("play", onPlay);
      current.removeEventListener("pause", onPause);
      current.removeEventListener("frameupdate", onFrame);
      // Next keeps this page mounted behind the editor, where it must not keep playing.
      current.pause();
    };
  }, [ready, durationInFrames]);

  const toggle = (event: React.SyntheticEvent) => {
    const current = player.current;
    if (!current) return;
    // The first press starts from the beginning, not from the frame it was resting on.
    if (!started) current.seekTo(0);
    current.toggle(event as React.MouseEvent);
  };

  return (
    <div ref={stage} className={cn("relative min-h-0 min-w-0", className)}>
      {ready ? (
        <div className="group/play absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden rounded-xl bg-black" style={{ width: Math.floor(width * fit), height: Math.floor(height * fit) }}>
          <Player ref={player} component={MainComposition} inputProps={inputProps} durationInFrames={durationInFrames} fps={fps} compositionWidth={width} compositionHeight={height} initialFrame={Math.min(still, durationInFrames - 1)} loop clickToPlay={false} style={{ width: "100%", height: "100%" }} />
          <button type="button" onClick={toggle} aria-label={playing ? `Pause ${label}` : `Play ${label}`} className="absolute inset-0 flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
            <span className={cn("flex size-14 items-center justify-center rounded-full bg-white text-black shadow-2xl transition-[opacity,transform] duration-200", playing ? "scale-90 opacity-0 group-hover/play:opacity-100" : "scale-100 opacity-100")}>
              {playing ? <Pause className="size-6 fill-current" aria-hidden="true" /> : <Play className="size-6 translate-x-px fill-current" aria-hidden="true" />}
            </span>
          </button>
          {started ? (
            <>
              <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/20"><span ref={bar} className="block h-full bg-white" /></span>
              <button type="button" aria-label={muted ? "Turn sound on" : "Turn sound off"} onClick={() => { if (muted) player.current?.unmute(); else player.current?.mute(); setMuted(!muted); }} className="absolute right-3 bottom-3 flex size-8 items-center justify-center rounded-full bg-black/60 text-white opacity-0 outline-none group-hover/play:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">{muted ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />}</button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function LookPicker({ value, onChange }: { value: PresetId; onChange: (id: PresetId) => void }) {
  return (
    <div role="radiogroup" aria-label="Look" className="grid shrink-0 auto-cols-[minmax(7.4rem,1fr)] grid-flow-col gap-2 overflow-x-auto p-1 [scrollbar-width:none]">
      {PRESETS.map((preset) => <LookTile key={preset.id} presetId={preset.id} name={preset.name} active={preset.id === value} onChoose={() => onChange(preset.id)} />)}
    </div>
  );
}

function LookTile({ presetId, name, active, onChoose }: { presetId: PresetId; name: string; active: boolean; onChoose: () => void }) {
  const [pointed, setPointed] = useState(false);
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onChoose} onPointerEnter={(event) => event.pointerType === "mouse" && setPointed(true)} onPointerLeave={() => setPointed(false)} className="min-w-0 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className={cn("relative block aspect-[16/9.5] overflow-hidden rounded-lg bg-black ring-1 ring-white/12 hover:ring-white/45", active && "ring-2 ring-white hover:ring-white")}><PresetThumb presetId={presetId} playing={pointed} /></span>
      <span className={cn("mt-1.5 block truncate px-0.5 text-xs", active ? "text-white" : "text-muted-foreground")}>{name}</span>
    </button>
  );
}
