"use client";

import { ChevronLeft, ChevronRight, Timer } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { usePlayhead } from "@/hooks/use-playhead";
import { keyAt, removeKey, setKey } from "@/lib/edl/animate";
import { cn } from "@/lib/utils";
import { currentFrame, seekTo } from "@/store/playback-store";
import type { Keyframe } from "@/types/timeline";

export interface KeyedProperty {
  keys: Keyframe[] | undefined;
  /** Value on a frame of the block. */
  valueAt: (frame: number) => number;
  setKeys: (keys: Keyframe[]) => void;
}

/**
 * A property row that can be animated. The stopwatch turns animation on; the diamond adds or
 * removes a keyframe at the playhead. Properties that belong together, like X and Y, share one.
 */
export function KeyframeRow({ label, start, length, properties, onToggle, children }: { label: string; start: number; length: number; properties: KeyedProperty[]; onToggle: (frame: number) => void; children: ReactNode }) {
  const diamond = useRef<HTMLButtonElement>(null);
  const keyed = properties.some((p) => p.keys);
  const frames = [...new Set(properties.flatMap((p) => p.keys?.map((k) => k.frame) ?? []))].sort((a, b) => a - b);
  const local = () => Math.min(length - 1, Math.max(0, currentFrame() - start));

  usePlayhead(
    (frame) => {
      const on = frames.includes(frame - start);
      if (!diamond.current) return;
      diamond.current.dataset.on = String(on);
      diamond.current.setAttribute("aria-label", on ? `Remove ${label.toLowerCase()} keyframe` : `Add ${label.toLowerCase()} keyframe`);
    },
    [frames.join(), start, keyed],
  );

  const toggleKey = () => {
    const at = local();
    const present = frames.includes(at);
    for (const { keys, valueAt, setKeys } of properties) {
      if (!keys) continue;
      if (present) setKeys(removeKey(keys, at));
      else if (!keyAt(keys, at)) setKeys(setKey(keys, at, valueAt(at)));
    }
  };
  const jump = (direction: 1 | -1) => {
    const at = currentFrame() - start;
    const next = direction > 0 ? frames.find((f) => f > at) : frames.findLast((f) => f < at);
    if (next !== undefined) seekTo(start + next);
  };

  return (
    <div className="-ml-5 flex min-h-6 items-center gap-1">
      <button
        type="button"
        aria-pressed={keyed}
        aria-label={keyed ? `Stop animating ${label.toLowerCase()}` : `Animate ${label.toLowerCase()}`}
        title={keyed ? "Stop animating" : "Animate"}
        onClick={() => onToggle(local())}
        className={cn("flex size-4 shrink-0 items-center justify-center rounded-sm outline-none hover:text-white focus-visible:ring-1 focus-visible:ring-ring", keyed ? "text-value" : "text-[#6f6f6f]")}
      >
        <Timer className="size-3.5" aria-hidden="true" />
      </button>
      <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
      <div className="ml-2 flex min-w-0 flex-1 items-center gap-1.5">{children}</div>
      {keyed ? (
        <div className="flex shrink-0 items-center text-muted-foreground">
          <button type="button" aria-label="Previous keyframe" onClick={() => jump(-1)} className="rounded-sm outline-none hover:text-white focus-visible:ring-1 focus-visible:ring-ring"><ChevronLeft className="size-3.5" /></button>
          <button ref={diamond} type="button" onClick={toggleKey} className="group/key flex size-4 items-center justify-center rounded-sm outline-none focus-visible:ring-1 focus-visible:ring-ring">
            <span className="size-2 rotate-45 border border-[#b5b5b5] group-hover/key:border-white group-data-[on=true]/key:border-value group-data-[on=true]/key:bg-value" />
          </button>
          <button type="button" aria-label="Next keyframe" onClick={() => jump(1)} className="rounded-sm outline-none hover:text-white focus-visible:ring-1 focus-visible:ring-ring"><ChevronRight className="size-3.5" /></button>
        </div>
      ) : null}
    </div>
  );
}
