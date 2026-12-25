"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { motionName, SpringCurve } from "@/components/preset-details";
import { useReducedMotion } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { PresetPreview, PREVIEW, PREVIEW_STILL_FRAME } from "@/remotion/PresetPreview";
import type { PresetTheme } from "@/types/timeline";

export function PresetCard({
  preset,
  selected,
  ready,
  onChoose,
}: {
  preset: PresetTheme;
  selected: boolean;
  /** Whether a clip is loaded, so choosing a look starts the edit. */
  ready: boolean;
  onChoose: () => void;
}) {
  const player = useRef<PlayerRef>(null);
  const frame = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const inputProps = useMemo(() => ({ presetId: preset.id }), [preset.id]);

  // Three looping players are only worth their cost while they can be seen.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const preview = player.current;
    const observer = new IntersectionObserver(([entry]) => {
      if (reducedMotion || !entry.isIntersecting) preview?.pause();
      else preview?.play();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      preview?.pause();
    };
  }, [reducedMotion]);

  const { fonts, palette } = preset;
  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-border transition-shadow duration-200",
        "focus-within:ring-2 focus-within:ring-foreground/70 hover:ring-foreground/40",
        selected && "ring-2 ring-foreground/80 hover:ring-foreground/80",
      )}
    >
      <div ref={frame} className="pointer-events-none aspect-[16/10] overflow-hidden bg-well" aria-hidden="true">
        <Player
          ref={player}
          component={PresetPreview}
          inputProps={inputProps}
          durationInFrames={PREVIEW.durationInFrames}
          fps={PREVIEW.fps}
          compositionWidth={PREVIEW.width}
          compositionHeight={PREVIEW.height}
          initialFrame={PREVIEW_STILL_FRAME}
          initiallyMuted
          loop
          clickToPlay={false}
          style={{ width: "100%", height: "100%" }}
        />
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3
          className="text-[1.6rem] leading-none"
          style={{
            fontFamily: fonts.heading,
            fontWeight: fonts.headingWeight,
            letterSpacing: fonts.headingTracking,
            textTransform: fonts.uppercaseHeadings ? "uppercase" : undefined,
            fontSize: fonts.uppercaseHeadings ? "1.25rem" : undefined,
          }}
        >
          {preset.name}
        </h3>
        <p className="mt-2.5 text-sm text-pretty text-muted-foreground">{preset.description}</p>

        <dl className="mt-5 grid grid-cols-[1.1fr_1fr_1fr] gap-4 border-t border-border pt-4 text-xs">
          <div>
            <dt className="text-muted-foreground">Type</dt>
            <dd className="mt-1.5 text-[0.8125rem] leading-tight" style={{ fontFamily: fonts.heading }}>
              {fonts.heading}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Palette</dt>
            <dd className="mt-1.5 flex gap-1.5">
              {[palette.background, palette.text, palette.accent].map((color) => (
                <span key={color} className="size-4 rounded-full ring-1 ring-white/20" style={{ background: color }} title={color} />
              ))}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Motion</dt>
            <dd className="mt-0.5 flex items-center gap-2">
              <SpringCurve preset={preset} className="h-6 w-14 shrink-0" />
              <span className="sr-only">{motionName(preset)}</span>
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex items-center justify-between text-sm font-medium">
          <span>{ready ? "Edit with this look" : selected ? "Selected. Now add a clip." : "Choose this look"}</span>
          <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
        </div>
      </div>

      <button
        type="button"
        onClick={onChoose}
        aria-pressed={selected}
        className="absolute inset-0 cursor-pointer outline-none"
      >
        <span className="sr-only">
          {ready ? `Edit the clip in ${preset.name}` : `Choose ${preset.name}`}
        </span>
      </button>
    </article>
  );
}
