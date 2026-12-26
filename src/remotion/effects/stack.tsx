import { useId, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, useCurrentFrame, useCurrentScale, useVideoConfig } from "remotion";
import { transformAt } from "../../lib/edl/edit";
import type { Blend, Effect, OverlayOf, PresetTheme } from "../../types/timeline";
import { tone, useVoiceAt } from "../graphics/kit";
import { useTheme } from "../theme";
import { effectDef, effectParams } from "./index";
import type { EffectFrame, Surface } from "./define";
import { n, parseColor } from "./filters";
import { strengthAt } from "./strength";

/** What a stack of effects comes to on one frame, ready to be put on elements. */
export interface DrawnEffects {
  filter: string;
  transform: string;
  /** Cut-outs, for the box around the picture and everything in `under`. */
  clip?: string;
  /** An earlier cut-out, for the picture alone. */
  innerClip?: string;
  mask?: CSSProperties;
  outer?: CSSProperties;
  inner?: CSSProperties;
  /** Drawn above the picture: first what a later cut-out also cuts, then what it leaves whole. */
  under: CSSProperties[];
  over: CSSProperties[];
  /** SVG filters that `filter` refers to. */
  defs: { id: string; markup: string }[];
}

export interface EffectScene {
  on: Surface;
  /** Frames since the block began, and how many it lasts. */
  at: number;
  length: number;
  fps: number;
  unit: number;
  width: number;
  height: number;
  /** Screen pixels for one pixel of the video. */
  screen: number;
  voice: (offset?: number) => number;
  palette: PresetTheme["palette"];
  /** Multiplies the strength of all of them. */
  share?: number;
}

/** Runs a stack of effects for one frame. A pure function, so the library's thumbnails use it too. */
export function drawEffects(effects: readonly Effect[] | undefined, scene: EffectScene, id: string): DrawnEffects | null {
  if (!effects || effects.length === 0) return null;
  const drawn: DrawnEffects = { filter: "", transform: "", under: [], over: [], defs: [] };
  const css = (color: string) => tone(scene.palette, color);
  let used = false;
  effects.forEach((effect, i) => {
    const def = effectDef(effect.kind);
    if (!def || !def.on.includes(scene.on)) return;
    const k = strengthAt(effect, scene.at, scene.length, scene.fps, scene.voice) * (scene.share ?? 1);
    if (k < 0.004) return;
    const frame: EffectFrame = { k, t: scene.at / scene.fps, frame: scene.at, on: scene.on, unit: scene.unit, width: scene.width, height: scene.height, screen: scene.screen, voice: scene.voice, css, rgb: (color) => parseColor(css(color)) };
    const look = def.draw(effectParams(def, effect.params) as never, frame);
    used = true;
    look.filter?.forEach((step, s) => {
      if (!step) return;
      if (step.startsWith("<")) {
        const name = `${id}-${i}-${s}`;
        drawn.defs.push({ id: name, markup: step });
        drawn.filter += `url(#${name}) `;
      } else drawn.filter += `${step} `;
    });
    // The later effect is the outer one, as if the picture had been through the earlier one first.
    if (look.transform) drawn.transform = `${look.transform} ${drawn.transform}`;
    if (look.clip || look.mask) {
      drawn.under.push(...drawn.over.splice(0));
      if (look.clip) [drawn.innerClip, drawn.clip] = [drawn.clip, look.clip];
      if (look.mask) drawn.mask = look.mask;
    }
    if (look.outer) drawn.outer = { ...drawn.outer, ...look.outer };
    if (look.inner) drawn.inner = { ...drawn.inner, ...look.inner };
    if (look.over) drawn.over.push(...look.over);
  });
  return used ? drawn : null;
}

/** The SVG filters of a stack. They take up no room. `spill` lets a glow or an outline reach past a graphic's own box. */
export function EffectDefs({ defs, spill }: { defs: DrawnEffects["defs"]; spill?: boolean }) {
  if (defs.length === 0) return null;
  const box = spill ? { x: "-60%", y: "-60%", width: "220%", height: "220%" } : { x: "0", y: "0", width: "100%", height: "100%" };
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      {/* The markup is written in this folder, from numbers and checked colours only. */}
      {defs.map(({ id, markup }) => <filter key={id} id={id} {...box} colorInterpolationFilters="sRGB" dangerouslySetInnerHTML={{ __html: markup }} />)}
    </svg>
  );
}

/** Styles for an element that carries a whole stack itself, such as a graphic. */
export function effectStyle(drawn: DrawnEffects | null): CSSProperties {
  if (!drawn) return {};
  return {
    ...drawn.outer,
    ...(drawn.filter && { filter: drawn.filter.trim() }),
    ...(drawn.transform && { transform: drawn.transform.trim() }),
    ...(drawn.clip && { clipPath: drawn.clip }),
    ...drawn.mask,
  };
}

const useScene = (at: number, length: number, timelineFrame: number, on: Surface): EffectScene => {
  const { fps, width, height } = useVideoConfig();
  const { palette } = useTheme();
  const voice = useVoiceAt(timelineFrame);
  // Phones and good screens put two or three of their own pixels in one of the page's.
  const screen = useCurrentScale({ dontThrowIfOutsideOfRemotion: true }) * (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);
  return { on, at, length, fps, width, height, screen: Math.max(0.05, screen), unit: Math.min(width, height) / 1080, voice, palette };
};
const useFilterId = () => `fx${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

/**
 * Puts effects on a picture. The same boxes are there with and without effects, because a video
 * that changes its place in the page has to load again.
 */
export function EffectStack({ effects, at, length, timelineFrame, children }: { effects: readonly Effect[] | undefined; at: number; length: number; timelineFrame: number; children: ReactNode }) {
  const drawn = drawEffects(effects, useScene(at, length, timelineFrame, "picture"), useFilterId());
  const veil = (style: CSSProperties, i: number) => <div key={i} style={{ position: "absolute", inset: 0, pointerEvents: "none", ...style }} />;
  return (
    <>
      {drawn ? <EffectDefs defs={drawn.defs} /> : null}
      <AbsoluteFill style={drawn ? { ...(drawn.clip && { clipPath: drawn.clip }), ...drawn.mask } : undefined}>
        <AbsoluteFill style={drawn?.outer}>
          <AbsoluteFill style={drawn ? { ...drawn.inner, ...(drawn.filter && { filter: drawn.filter.trim() }), ...(drawn.transform && { transform: drawn.transform.trim() }), ...(drawn.innerClip && { clipPath: drawn.innerClip }) } : undefined}>{children}</AbsoluteFill>
        </AbsoluteFill>
        {drawn?.under.map(veil)}
      </AbsoluteFill>
      {drawn?.over.map(veil)}
    </>
  );
}

/** Effects over a whole layer, for as long as the video. */
export function LayerEffects({ effects, children }: { effects: readonly Effect[] | undefined; children: ReactNode }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return <EffectStack effects={effects} at={frame} length={durationInFrames} timelineFrame={frame}>{children}</EffectStack>;
}

/** The effects of one graphic, as a style for the box that holds it and the filters it needs. */
export function useGraphicEffects(effects: readonly Effect[] | undefined, startFrame: number, length: number): { style: CSSProperties; defs: DrawnEffects["defs"] } {
  const frame = useCurrentFrame();
  const drawn = drawEffects(effects, useScene(frame, length, startFrame + frame, "graphic"), useFilterId());
  return { style: effectStyle(drawn), defs: drawn?.defs ?? [] };
}

/* ------------------------------------------------------------------ */
/* Blocks of effects                                                   */
/* ------------------------------------------------------------------ */

const px = (value: number) => `${value.toFixed(2)}px`;

/** Where a block of effects works, as styles for an element that covers it. */
export function areaStyle({ area, feather, inverted }: OverlayOf<"adjustment">["props"], box: { x: number; y: number; w: number; h: number; rotation: number }, width: number, height: number, unit: number): CSSProperties {
  if (area === "frame") return { position: "absolute", inset: 0 };
  const { x, y, w, h, rotation } = box;
  const soft = Math.max(0.5, feather * unit);
  if (inverted) {
    // Everything but the area. Measured on the whole frame, so it cannot be turned.
    const [left, right, top, bottom] = [width / 2 + x - w / 2, width / 2 + x + w / 2, height / 2 + y - h / 2, height / 2 + y + h / 2];
    const image =
      area === "ellipse"
        ? `radial-gradient(ellipse ${px(w / 2)} ${px(h / 2)} at ${px(width / 2 + x)} ${px(height / 2 + y)}, transparent ${n(Math.max(0, 100 - (soft / (Math.min(w, h) / 2)) * 100))}%, #000 100%)`
        : `linear-gradient(90deg, #000 ${px(left)}, transparent ${px(left + soft)}, transparent ${px(right - soft)}, #000 ${px(right)}), linear-gradient(#000 ${px(top)}, transparent ${px(top + soft)}, transparent ${px(bottom - soft)}, #000 ${px(bottom)})`;
    return { position: "absolute", inset: 0, maskImage: image, WebkitMaskImage: image };
  }
  const place: CSSProperties = { position: "absolute", left: width / 2 + x - w / 2, top: height / 2 + y - h / 2, width: w, height: h, transform: rotation ? `rotate(${rotation}deg)` : undefined };
  if (feather <= 0) return { ...place, ...(area === "ellipse" && { clipPath: "ellipse(50% 50% at 50% 50%)" }) };
  const image =
    area === "ellipse"
      ? `radial-gradient(closest-side, #000 ${n(Math.max(0, 100 - (soft / (Math.min(w, h) / 2)) * 100))}%, transparent 100%)`
      : `linear-gradient(90deg, transparent, #000 ${px(soft)}, #000 calc(100% - ${px(soft)}), transparent), linear-gradient(transparent, #000 ${px(soft)}, #000 calc(100% - ${px(soft)}), transparent)`;
  return { ...place, maskImage: image, WebkitMaskImage: image, maskSize: "100% 100%", ...(area === "box" && { maskComposite: "intersect", WebkitMaskComposite: "source-in" }) };
}

/**
 * Changes everything behind it, through a backdrop filter. Its parts sit straight in the page's
 * own stack instead of inside a layer, because blending cannot look out of a layer.
 */
export function Adjustment({ overlay, zIndex, share, blend }: { overlay: OverlayOf<"adjustment">; zIndex: number; share: number; blend?: Blend }) {
  const frame = useCurrentFrame();
  const { props, durationInFrames, startFrame, effects } = overlay;
  const scene = useScene(frame, durationInFrames, startFrame + frame, "area");
  const id = useFilterId();
  const { x, y, scale, rotation, opacity } = transformAt(overlay, frame);
  const { unit, width, height } = scene;
  const whole = props.area === "frame";
  const box = { x: x * unit, y: y * unit, w: props.width * scale * unit, h: props.height * scale * unit, rotation };
  const fade = Math.min(1, props.fadeInFrames > 0 ? (frame + 1) / (props.fadeInFrames + 1) : 1, props.fadeOutFrames > 0 ? (durationInFrames - frame) / (props.fadeOutFrames + 1) : 1);
  const drawn = drawEffects(effects, { ...scene, share: share * opacity * Math.max(0, fade), ...(!whole && !props.inverted && { width: box.w, height: box.h }) }, id);
  const place = areaStyle(props, box, width, height, unit);
  const filter = drawn?.filter.trim();
  const veils = drawn ? [...drawn.under, ...drawn.over] : [];
  return (
    <>
      {drawn ? <EffectDefs defs={drawn.defs} /> : null}
      {filter ? <div style={{ ...place, zIndex, backdropFilter: filter, WebkitBackdropFilter: filter, pointerEvents: "none", ...(blend && blend !== "normal" && { mixBlendMode: blend }) }} /> : null}
      {veils.map((style, i) => (
        // The outer box says where, the inner one what, so their sizes and masks do not fight.
        whole ? <div key={i} style={{ position: "absolute", inset: 0, zIndex, pointerEvents: "none", ...style }} /> : <div key={i} style={{ ...place, zIndex, overflow: "hidden", pointerEvents: "none" }}><div style={{ position: "absolute", inset: 0, ...style }} /></div>
      ))}
      {/* What the studio finds on the canvas. A whole frame lets clicks through to what it covers. */}
      <div data-overlay-id={overlay.id} style={{ position: "absolute", inset: 0, zIndex, pointerEvents: "none" }}>
        <div data-hit data-whole={whole || undefined} style={whole ? { position: "absolute", inset: 0 } : { position: "absolute", left: "50%", top: "50%", width: props.width * unit, height: props.height * unit, marginLeft: (-props.width * unit) / 2, marginTop: (-props.height * unit) / 2, transform: `translate(${box.x}px, ${box.y}px) rotate(${rotation}deg) scale(${scale})`, borderRadius: props.area === "ellipse" ? "50%" : 0 }} />
      </div>
    </>
  );
}
