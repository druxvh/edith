"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Segmented } from "@/components/bench/fields";
import { PresetThumb } from "@/components/library/preset-thumb";
import { RecipeThumb } from "@/components/library/thumbs";
import { Holding } from "@/components/monitor/holding";
import { sampleProject } from "@/data/sample-project";
import { useElementSize } from "@/hooks/use-element-size";
import { RECIPES } from "@/lib/library/recipes";
import { cn } from "@/lib/utils";
import { MainComposition } from "@/remotion/MainComposition";
import { DEFAULT_PRESET_ID, PRESETS } from "@/remotion/presets";
import type { PresetId, TimelineProject } from "@/types/timeline";

/**
 * A finished edit, drawn by the real renderer. It waits on a telling frame until someone
 * presses play, so opening the page never starts sound or movement nobody asked for.
 */
export function EditPreview({ project, still, poster, className, label }: { project: TimelineProject; still: number; /** A picture of that frame, for as long as the recording takes to arrive. */ poster?: string; className?: string; label: string }) {
  const player = useRef<PlayerRef>(null);
  const picture = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const [stage, size] = useElementSize<HTMLDivElement>();
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [arrived, setArrived] = useState(false);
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

  useEffect(() => {
    if (!ready || !poster || arrived) return;
    const look = () => {
      const video = picture.current?.querySelector("video");
      if (video && video.readyState >= 2 && !video.seeking) setArrived(true);
    };
    const timer = setInterval(look, 150);
    return () => clearInterval(timer);
  }, [ready, poster, arrived]);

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
        <div ref={picture} className="group/play absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden rounded-xl bg-black" style={{ width: Math.floor(width * fit), height: Math.floor(height * fit) }}>
          <Player ref={player} component={MainComposition} inputProps={inputProps} durationInFrames={durationInFrames} fps={fps} compositionWidth={width} compositionHeight={height} initialFrame={Math.min(still, durationInFrames - 1)} loop clickToPlay={false} style={{ width: "100%", height: "100%" }} />
          <Holding player={player} />
          {/* eslint-disable-next-line @next/next/no-img-element -- a still of this app's own, shown for a moment */}
          {poster && !arrived && !started ? <img src={poster} alt="" className="absolute inset-0 size-full object-cover" /> : null}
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

/** How an edit is dressed: one of the looks alone, or a finished style built on one. */
export interface Style {
  look: PresetId;
  recipe?: string;
}

/** Looks change type, cards and colour. Finished styles add captions, camera, transitions and sound. */
export function StylePicker({ value, onChange }: { value: Style; onChange: (style: Style) => void }) {
  const [group, setGroup] = useState<"looks" | "styles">(value.recipe ? "styles" : "looks");
  const recipe = RECIPES.find((r) => r.id === value.recipe);
  const about = recipe ? recipe.does.join(", ") : PRESETS.find((p) => p.id === value.look)!.description;
  return (
    <div className="shrink-0">
      <div className="mb-2 flex items-center gap-3 px-1">
        <Segmented label="Kind of style" value={group} onChange={setGroup} className="w-56 shrink-0" options={[{ value: "looks", label: "Looks" }, { value: "styles", label: "Finished styles" }]} />
        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground max-lg:hidden" title={about}>{about}</p>
      </div>
      <div role="radiogroup" aria-label="Style" className="grid auto-cols-[minmax(7.6rem,1fr)] grid-flow-col gap-2 overflow-x-auto p-1 [scrollbar-width:none]">
        {group === "looks"
          ? PRESETS.map((preset) => <StyleTile key={preset.id} name={preset.name} active={!recipe && preset.id === value.look} onChoose={() => onChange({ look: preset.id })}>{(playing) => <PresetThumb presetId={preset.id} playing={playing} />}</StyleTile>)
          : STYLES.map(({ recipe: r, result }) => <StyleTile key={r.id} name={r.name} active={r.id === value.recipe} onChoose={() => onChange({ look: result.activePresetId, recipe: r.id })}>{(playing) => <span className="absolute inset-0 flex scale-[1.13] items-center"><span className="relative block aspect-video w-full"><RecipeThumb presetId={result.activePresetId} style={result.captionStyle} grade={result.aRollSegments[0]?.grade} playing={playing} /></span></span>}</StyleTile>)}
      </div>
    </div>
  );
}

/** "Bare" takes things off an edit that has them, so it means nothing before there is one. */
const STYLES = (() => {
  const plain = { ...sampleProject(DEFAULT_PRESET_ID), overlays: [], transitions: [], audio: [] };
  return RECIPES.filter((r) => r.id !== "clean").map((recipe) => ({ recipe, result: recipe.apply(plain, (prefix) => `${prefix}-tile`) }));
})();

function StyleTile({ name, active, onChoose, children }: { name: string; active: boolean; onChoose: () => void; children: (playing: boolean) => ReactNode }) {
  const [pointed, setPointed] = useState(false);
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onChoose} onPointerEnter={(event) => event.pointerType === "mouse" && setPointed(true)} onPointerLeave={() => setPointed(false)} className="min-w-0 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className={cn("relative block aspect-[16/9.9] overflow-hidden rounded-lg bg-black ring-1 ring-white/12 hover:ring-white/45", active && "ring-2 ring-white hover:ring-white")}>{children(pointed)}</span>
      <span className={cn("mt-1.5 block truncate px-0.5 text-xs", active ? "text-white" : "text-muted-foreground")}>{name}</span>
    </button>
  );
}
