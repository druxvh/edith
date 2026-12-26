"use client";

import { useEffect, useRef, useState } from "react";
import { GraphicThumb, RecipeThumb, TransitionThumb } from "@/components/library/thumbs";
import { sampleProject } from "@/data/sample-project";
import { CAPTION_TEMPLATES } from "@/lib/library/animations";
import { MOTION_TEMPLATES } from "@/lib/library/motion";
import { RECIPES } from "@/lib/library/recipes";
import { TRANSITIONS } from "@/lib/library/transitions";
import { MOTION_GRAPHICS } from "@/remotion/graphics";
import { CAPTION_MODES, TRANSITION_KINDS, type PresetId } from "@/types/timeline";
import { prefersLessMotion } from "@/store/comfort-store";

/** Counted from the library itself, so this page cannot promise more than there is. */
const COUNTS = [
  [TRANSITION_KINDS.length, "transitions"],
  [Object.keys(MOTION_GRAPHICS).length, "motion graphics"],
  [CAPTION_MODES.length, "caption styles"],
  [RECIPES.length - 1, "finished styles"],
] as const;

type Item = { id: string; name: string; draw: (playing: boolean) => React.ReactNode };
const transition = (kind: string, presetId: PresetId): Item => {
  const template = TRANSITIONS.find((t) => t.kind === kind)!;
  return { id: kind, name: template.name, draw: (playing) => <TransitionThumb template={template} presetId={presetId} playing={playing} /> };
};
const graphic = (kind: string, presetId: PresetId): Item => {
  const template = MOTION_TEMPLATES.find((t) => t.block.type === "motion" && t.block.props.kind === kind)!;
  return { id: kind, name: template.name, draw: (playing) => <GraphicThumb template={template} presetId={presetId} playing={playing} /> };
};
const recipe = (id: string): Item => {
  const found = RECIPES.find((r) => r.id === id)!;
  const { activePresetId, captionStyle, aRollSegments } = found.apply({ ...sampleProject("editorial-dark"), overlays: [], transitions: [], audio: [] }, (prefix) => `${prefix}-wall`);
  return { id, name: found.name, draw: (playing) => <RecipeThumb presetId={activePresetId} style={captionStyle} grade={aRollSegments[0]?.grade} playing={playing} /> };
};

const ITEMS: Item[] = [
  transition("dither", "editorial-dark"), graphic("versus", "editorial-dark"), recipe("viral-short"), transition("liquid", "editorial-dark"),
  graphic("timeline", "clean-saas-light"), transition("film_roll", "editorial-dark"), graphic("neon_sign", "editorial-dark"), recipe("explainer"),
  recipe("retro"), graphic("definition", "swiss-grid"), transition("hexagons", "high-energy-creator"), graphic("browser", "soft-studio"),
  transition("ink", "editorial-dark"), graphic("stacked_type", "high-energy-creator"), transition("cube", "editorial-dark"), graphic("gauge", "broadcast"),
];

/** Pieces of the library, running by turns so that there is always something moving but never everything. */
export function Wall() {
  const [turn, setTurn] = useState(-1);
  const [pointed, setPointed] = useState(-1);
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (prefersLessMotion()) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const watching = new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry.isIntersecting) timer = setInterval(() => setTurn((t) => (t + 1) % ITEMS.length), 1700);
      else setTurn(-1);
    });
    watching.observe(ref.current!);
    return () => {
      watching.disconnect();
      clearInterval(timer);
    };
  }, []);
  // Three at a time, far apart. The others rest half way through what they do.
  const playing = (i: number) => i === pointed || (turn >= 0 && [0, 5, 11].some((step) => (turn + step) % ITEMS.length === (i * 7) % ITEMS.length));
  return (
    <>
      <dl className="mb-9 flex flex-wrap gap-x-10 gap-y-4">
        {COUNTS.map(([count, name]) => (
          <div key={name} className="flex flex-col-reverse">
            <dt className="text-[15px] text-[#aab0c2]">{name}</dt>
            <dd className="text-[clamp(2.4rem,5vw,3.6rem)] leading-none font-semibold tracking-[-0.05em] text-white tabular">{count}</dd>
          </div>
        ))}
      </dl>
      <ul ref={ref} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {ITEMS.map((item, i) => (
          <li key={item.id} onPointerEnter={() => setPointed(i)} onPointerLeave={() => setPointed(-1)} className="max-sm:nth-[n+9]:hidden sm:max-lg:nth-[n+16]:hidden">
            <span className="relative block aspect-video overflow-hidden rounded-xl bg-panel ring-1 ring-white/10">{item.draw(playing(i))}</span>
            <span className="mt-1.5 block px-0.5 text-[13px] text-[#aab0c2]">{item.name}</span>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[15px] text-[#aab0c2]">Captions alone come in {CAPTION_TEMPLATES.length} ready-made settings. Every one of these has its own controls.</p>
    </>
  );
}
