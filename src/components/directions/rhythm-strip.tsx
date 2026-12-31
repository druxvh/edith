"use client";

import { useMemo, useState } from "react";
import { seconds as inSeconds } from "@/lib/direction/words";
import { formatClock } from "@/lib/edl/time";
import { cn } from "@/lib/utils";
import type { Measured, Shot } from "@/types/direction";

const COMES = { cut: "comes in with a hard cut", melt: "melts in", move: "moves in" } as const;

/** Where each shot stands on the strip. Parts of a long video that nobody looked at are left out. */
function laidOut(measured: Measured): { placed: { shot: Shot; from: number; before?: Shot }[]; total: number } {
  let x = 0;
  const placed: { shot: Shot; from: number; before?: Shot }[] = [];
  for (const [i, shot] of measured.shots.entries()) {
    const before = measured.shots[i - 1];
    if (before && shot.at - (before.at + before.seconds) > 1) x += (measured.seen ?? 0) * 0.012;
    placed.push({ shot, from: x, before });
    x += shot.seconds;
  }
  return { placed, total: x || 1 };
}

/**
 * Every shot of a reference in its own colour, as long as it lasts. Hard cuts leave a gap, soft ones run
 * into each other, and moving ones are cut at a slant, so the rhythm can be read at a glance.
 */
export function RhythmStrip({ measured, onPick, className }: { measured: Measured; /** Seconds of a shot that was clicked. */ onPick?: (at: number) => void; className?: string }) {
  const [over, setOver] = useState<Shot | null>(null);
  const { placed, total } = useMemo(() => laidOut(measured), [measured]);
  const find = (event: React.PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * total;
    return placed.findLast((p) => p.from <= at)?.shot ?? null;
  };
  return (
    <figure className={cn("min-w-0", className)}>
      <div className="relative h-9 overflow-hidden rounded-md bg-field" onPointerMove={(event) => setOver(find(event))} onPointerLeave={() => setOver(null)} onClick={() => over && onPick?.(over.at + over.seconds / 2)}>
        {placed.map(({ shot, from, before }, i) => (
          <span
            key={i}
            className="absolute inset-y-0 origin-bottom animate-in fill-mode-backwards duration-500 fade-in-0"
            style={{
              left: `${(from / total) * 100}%`,
              width: `calc(${(shot.seconds / total) * 100}% - ${shot.by === "melt" ? 0 : 1}px)`,
              background: shot.by === "melt" && before ? `linear-gradient(90deg, ${before.color}, ${shot.color} min(60%, 14px))` : shot.color,
              ...(shot.by === "move" && { clipPath: "polygon(min(5px, 40%) 0, 100% 0, 100% 100%, 0 100%)" }),
              outline: shot === over ? "1px solid #fff" : undefined,
              zIndex: shot === over ? 1 : undefined,
              animationDelay: `${Math.min(700, i * 12)}ms`,
            }}
          />
        ))}
      </div>
      <figcaption className="mt-1 flex h-4 justify-between text-[0.6875rem] text-muted-foreground tabular">
        {over ? <span>{formatClock(over.at)}, {inSeconds(over.seconds)}{over.by ? `, ${COMES[over.by]}` : ""}</span> : <span>{measured.shots.length === 1 ? "One shot" : `${measured.shots.length} shots, as long as they last`}</span>}
        {measured.seconds && measured.seen && measured.seen < measured.seconds - 2 ? <span>Beginning, middle and end of {formatClock(measured.seconds)}</span> : null}
      </figcaption>
    </figure>
  );
}

/** The numbers worth knowing, large. */
export function Numbers({ measured }: { measured: Measured }) {
  const list = [
    measured.changesPerMinute !== undefined && [String(Math.round(measured.changesPerMinute)), "changes a minute"],
    measured.shot !== undefined && [`${measured.shot < 10 ? measured.shot.toFixed(1) : Math.round(measured.shot)} s`, "a usual shot"],
    measured.soft !== undefined && [`${Math.round(measured.soft * 100)}%`, "of them soft"],
    measured.captions && [measured.captions.y > 0.78 ? "Low" : measured.captions.y > 0.6 ? "Raised" : "Centre", "captions"],
    measured.sound && [measured.sound.bed ? "Yes" : "No", "music under talk"],
  ].filter((item): item is [string, string] => Array.isArray(item));
  if (list.length === 0) return null;
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2">
      {list.map(([value, label], i) => (
        <div key={label} className="flex animate-in flex-col-reverse fill-mode-backwards duration-500 fade-in-0 slide-in-from-bottom-1" style={{ animationDelay: `${i * 70}ms` }}>
          <dt className="text-[0.6875rem] text-muted-foreground">{label}</dt>
          <dd className="text-xl leading-tight font-semibold tracking-[-0.02em] text-white tabular">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
