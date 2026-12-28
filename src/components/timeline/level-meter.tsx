"use client";

import { useRef } from "react";
import { peaksFor, PEAKS_PER_SECOND } from "@/components/timeline/use-waveform";
import { usePlayhead } from "@/hooks/use-playhead";
import { chaptersOf } from "@/lib/edl/chapters";
import { isLayerOn, isVoiceOn, layerById, videoLayer } from "@/lib/edl/layers";
import { roundsOf } from "@/lib/edl/rounds";
import { segmentAt, speedOf } from "@/lib/edl/segments";
import { usePlaybackStore } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";

const FLOOR_DB = -48;
const MARKS = [0, -12, -24, -48];
const share = (level: number) => Math.min(1, Math.max(0, 1 - (20 * Math.log10(Math.max(level, 1e-5))) / FLOOR_DB));

/** Level at the playhead, worked out from the same loudness data the waveforms use. */
function levelAt(frame: number): number {
  const { project } = useProjectStore.getState();
  if (!project) return 0;
  const { fps } = project;
  const read = (src: string, sourceFrame: number) => peaksFor(src)?.[Math.floor((sourceFrame / fps) * PEAKS_PER_SECOND)] ?? 0;
  let level = 0;
  const segment = segmentAt(project.aRollSegments, frame);
  if (segment && isVoiceOn(project)) level += read(project.aRollSrc, segment.sourceStartFrame + (frame - segment.startFrame) * speedOf(segment)) * (segment.volume ?? 1) * (videoLayer(project).volume ?? 1);
  const chapters = chaptersOf(project).map((c) => c.from);
  for (const block of project.audio ?? []) {
    const at = frame - block.startFrame;
    const layer = layerById(project, block.layer);
    if (!layer || !isLayerOn(project, layer)) continue;
    if (frame >= block.startFrame && frame < block.startFrame + block.durationInFrames) for (const round of roundsOf(block, chapters)) if (at >= round.from && at < round.from + round.length) level += read(round.src, round.trim + at - round.from) * round.gain(at) * block.volume * (layer.volume ?? 1);
  }
  return level;
}

export function LevelMeter() {
  const playing = usePlaybackStore((state) => state.playing);
  const bar = useRef<HTMLSpanElement>(null);
  const hold = useRef<HTMLSpanElement>(null);
  const shown = useRef({ level: 0, peak: 0 });

  usePlayhead(
    (frame) => {
      const now = playing ? share(levelAt(frame)) : 0;
      // Falls back gently, the way a hardware meter does, so speech is readable.
      const level = Math.max(now, playing ? shown.current.level - 0.05 : 0);
      const peak = Math.max(now, playing ? shown.current.peak - 0.012 : 0);
      shown.current = { level, peak };
      if (bar.current) bar.current.style.clipPath = `inset(${(1 - level) * 100}% 0 0 0)`;
      if (hold.current) {
        hold.current.style.bottom = `${peak * 100}%`;
        hold.current.style.opacity = peak > 0.02 ? "1" : "0";
      }
    },
    [playing],
  );

  return (
    <div role="img" aria-label="Sound level" className="flex w-9 shrink-0 gap-1 border-l px-1.5 py-2">
      <div className="relative w-2 overflow-hidden rounded-[2px] bg-black">
        <span ref={bar} className="absolute inset-0 bg-[linear-gradient(to_top,#2fae6b_0_62%,#d9c33a_82%,#ef4b3f_96%)]" style={{ clipPath: "inset(100% 0 0 0)" }} />
        <span ref={hold} className="absolute inset-x-0 h-0.5 bg-white opacity-0" />
      </div>
      <div className="relative flex-1 text-[0.5625rem] leading-none text-muted-foreground tabular" aria-hidden="true">
        {MARKS.map((db, i) => <span key={db} className="absolute right-0" style={i === 0 ? { top: 0 } : { bottom: `${(1 - db / FLOOR_DB) * 100}%`, transform: db === FLOOR_DB ? undefined : "translateY(50%)" }}>{db}</span>)}
      </div>
    </div>
  );
}
