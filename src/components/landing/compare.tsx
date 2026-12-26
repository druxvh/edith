"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { prefersLessMotion } from "@/store/comfort-store";

/** The same seconds twice: the footage under the finished edit, with a playhead to pull between them. */
export function Compare({ before, after, poster, posterBefore, label }: { before: string; after: string; poster: string; posterBefore: string; label: string }) {
  const [split, setSplit] = useState(46);
  const [playing, setPlaying] = useState(false);
  const first = useRef<HTMLVideoElement>(null);
  const second = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stopped = useRef(false);

  useEffect(() => {
    const [a, b] = [first.current!, second.current!];
    const calm = prefersLessMotion();
    // Two files never keep time on their own, so the footage follows the edit.
    const follow = () => {
      if (Math.abs(a.currentTime - b.currentTime) > 0.06) a.currentTime = b.currentTime;
      if (b.paused !== a.paused) void (b.paused ? a.pause() : a.play().catch(() => {}));
      setPlaying(!b.paused);
    };
    const watching = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !calm && !stopped.current) void b.play().catch(() => {});
      else if (!entry.isIntersecting) b.pause();
    }, { threshold: 0.35 });
    watching.observe(box.current!);
    for (const event of ["play", "pause", "seeked", "timeupdate"]) b.addEventListener(event, follow);
    return () => {
      watching.disconnect();
      for (const event of ["play", "pause", "seeked", "timeupdate"]) b.removeEventListener(event, follow);
      a.pause();
      b.pause();
    };
  }, []);

  const toggle = () => {
    const video = second.current!;
    stopped.current = !video.paused;
    void (video.paused ? video.play().catch(() => {}) : video.pause());
  };
  const video = "absolute inset-0 size-full object-cover";
  return (
    <figure>
      <div ref={box} className="group/compare relative aspect-video overflow-hidden rounded-2xl bg-panel ring-1 ring-white/12 select-none has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring">
        <video ref={first} src={before} poster={posterBefore} muted loop playsInline preload="metadata" className={video} aria-hidden="true" />
        <div className="absolute inset-0" style={{ clipPath: `polygon(calc(${split}% + 4%) 0, 100% 0, 100% 100%, calc(${split}% - 4%) 100%)` }}>
          <video ref={second} src={after} poster={poster} muted loop playsInline preload="metadata" className={video} aria-label={label} />
        </div>
        <span aria-hidden="true" className={cn("absolute bottom-4 left-4 rounded-full bg-black/70 px-3 py-1 text-[13px] text-white transition-opacity", split < 16 && "opacity-0")}>Footage</span>
        <span aria-hidden="true" className={cn("absolute right-4 bottom-4 rounded-full bg-white px-3 py-1 text-[13px] text-black transition-opacity", split > 84 && "opacity-0")}>Edit</span>
        {/* The handle and the slant are the playhead from the wordmark. */}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full"><line x1={split + 4} y1="0" x2={split - 4} y2="100" stroke="#fff" strokeWidth="2.5" vectorEffect="non-scaling-stroke" /></svg>
        <span aria-hidden="true" className="pointer-events-none absolute top-1/2 size-9 -translate-1/2 bg-white shadow-xl" style={{ left: `${split}%` }}><span className="absolute inset-0 flex items-center justify-center text-[15px] tracking-[0.12em] text-black">‹›</span></span>
        <input type="range" min={0} max={100} step={0.5} value={split} onChange={(event) => setSplit(Number(event.target.value))} aria-label="How much of the finished edit to show" aria-valuetext={`${Math.round(100 - split)}% edit`} className="absolute inset-0 size-full cursor-ew-resize appearance-none bg-transparent opacity-0" />
        <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="absolute top-4 right-4 flex size-9 items-center justify-center rounded-full bg-black/70 text-white outline-none hover:bg-black focus-visible:ring-2 focus-visible:ring-ring">{playing ? <Pause className="size-4 fill-current" aria-hidden="true" /> : <Play className="size-4 translate-x-px fill-current" aria-hidden="true" />}</button>
      </div>
    </figure>
  );
}
