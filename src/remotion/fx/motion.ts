import type { CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import type { Ease, LoopKind, Motion, MotionEdge, MotionKind } from "../../types/timeline";
import { hash, jitter } from "./noise";

/** Entrances, exits and loops for anything placed on the timeline. */

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

/** A soft-edged mask that reaches past the box, so shadows are not cut off. */
const soft = (image: string): CSSProperties => ({ maskImage: image, WebkitMaskImage: image, maskSize: "150% 150%", WebkitMaskSize: "150% 150%", maskPosition: "50% 50%", WebkitMaskPosition: "50% 50%", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat", maskClip: "no-clip" });

export interface MotionSettings {
  /** How far it moves, turns or blurs, where 1 is as designed. */
  amount?: number;
  /** From the other side. */
  flip?: boolean;
}

/**
 * How a block looks part of the way through an entrance. `t` runs from 0 (gone) to 1 (at rest);
 * exits play it backwards. `unit` is one pixel of the 1080px design.
 */
export function motionLook(kind: MotionKind, t: number, easing: Ease, unit: number, { amount: a = 1, flip = false }: MotionSettings = {}): CSSProperties {
  if (kind === "none" || t >= 1) return {};
  const p = ease(easing, t);
  const q = 1 - p;
  const seen = clamp01(t * 2.4);
  const s = flip ? -1 : 1;
  /** A distance, which grows with the strength, and a fixed length, which does not. */
  const px = (n: number) => `${(n * unit * a).toFixed(2)}px`;
  const fixed = (n: number) => `${(n * unit).toFixed(2)}px`;
  const deg = (n: number) => `${(n * a).toFixed(2)}deg`;
  const size = (change: number) => Math.max(0, 1 + change * a).toFixed(4);
  const blur = (n: number) => `blur(${px(Math.max(0, n))})`;
  /** Cuts away a share of the box from one side. It reaches past the box, so shadows are whole once it has landed. */
  const cut = (side: "top" | "right" | "bottom" | "left", hidden: number) => {
    const other = { top: "bottom", right: "left", bottom: "top", left: "right" } as const;
    const at = flip ? other[side] : side;
    return `inset(${(["top", "right", "bottom", "left"] as const).map((edge) => (edge === at ? pct(hidden * 1.2 - 0.2) : "-20%")).join(" ")})`;
  };
  switch (kind) {
    case "fade":
      return { opacity: clamp01(p) };
    case "rise":
      return { opacity: seen, transform: `translateY(${px(q * 90 * s)})` };
    case "blur_rise":
      return { opacity: clamp01(p * 1.3), filter: blur(q * 26), transform: `translateY(${px(q * 110 * s)}) scale(${size(-q * 0.05)})` };
    // Slides out from behind a line. The part that is still past the line is cut off.
    case "mask_up":
      return { transform: `translateY(${pct(q * s)})`, clipPath: cut("bottom", q) };
    case "mask_side":
      return { transform: `translateX(${pct(-q * s)})`, clipPath: cut("left", q) };
    case "glide_in":
      return { opacity: clamp01(p * 1.6), transform: `translateX(${px(q * 560 * s)}) scale(${size(-q * 0.06)})`, filter: blur(q * 14) };
    case "float_3d":
      return { opacity: seen, transform: `perspective(${fixed(1500)}) translate3d(${px(q * 90 * s)}, ${px(q * 150)}, ${px(q * -420)}) rotateX(${deg(q * 34)}) rotateY(${deg(q * -42 * s)}) rotateZ(${deg(q * 5 * s)})` };
    case "zoom_blur":
      return { opacity: clamp01(p * 1.5), transform: `scale(${flip ? (1 / (1 + q * 1.5 * a)).toFixed(4) : size(q * 1.5)})`, filter: blur(q * 30) };
    case "soft_wipe":
      return soft(`linear-gradient(${flip ? 280 : 100}deg, #000 ${pct(p * 1.45 - 0.45)}, transparent ${pct(p * 1.45)})`);
    case "soft_circle":
      return { ...soft(`radial-gradient(circle at 50% 50%, #000 ${pct(p * 1.1 - 0.3)}, transparent ${pct(p * 1.1)})`), transform: `scale(${size(q * 0.1)})` };
    case "flash_in":
      return { opacity: clamp01(t * 4), filter: `brightness(${(1 + Math.max(0, q) * 4 * a).toFixed(3)}) ${blur(q * 20)}`, transform: `scale(${size(q * 0.14)})` };
    case "squash": {
      // Falls, flattens as it lands, and springs back to its own shape.
      const fall = ease("ease_in", clamp01(t / 0.36));
      const after = clamp01((t - 0.36) / 0.64);
      const give = (t > 0.36 ? Math.cos(after * 15) * (1 - after) ** 2.4 * 0.26 : (1 - fall) * -0.1) * Math.min(2, a);
      return { opacity: clamp01(t * 8), transformOrigin: flip ? "50% 0%" : "50% 100%", transform: `translateY(${px((1 - fall) * -460 * s)}) scale(${(1 + give).toFixed(4)}, ${(1 - give).toFixed(4)})` };
    }
    case "page_open":
      return { opacity: seen, transformOrigin: flip ? "100% 50%" : "0% 50%", transform: `perspective(${fixed(1700)}) rotateY(${deg(q * -105 * s)})`, filter: `brightness(${(1 - clamp01(q) * 0.4).toFixed(3)})` };
    case "slant": {
      const edge = p * 1.9 - 0.45;
      const x = (at: number) => pct(flip ? 1 - at : at);
      return { clipPath: `polygon(${x(-0.2)} -20%, ${x(edge + 0.25)} -20%, ${x(edge - 0.25)} 120%, ${x(-0.2)} 120%)`, transform: `translateX(${px(q * -70 * s)})` };
    }
    case "halftone": {
      const dot = p * 78;
      const image = `radial-gradient(circle, #000 ${Math.max(0, dot).toFixed(1)}%, transparent ${(dot + 6).toFixed(1)}%)`;
      const cell = fixed(26 * Math.max(0.3, a));
      return { opacity: clamp01(t * 5), maskImage: image, WebkitMaskImage: image, maskSize: `${cell} ${cell}`, WebkitMaskSize: `${cell} ${cell}`, maskClip: "no-clip" };
    }
    case "drop":
      return { opacity: seen, transform: `translateY(${px(q * -90 * s)})` };
    case "from_left":
      return { opacity: seen, transform: `translateX(${px(q * -420 * s)})` };
    case "from_right":
      return { opacity: seen, transform: `translateX(${px(q * 420 * s)})` };
    case "zoom":
      return { opacity: seen, transform: `scale(${size(-0.45 * q)})` };
    case "pop":
      return { opacity: clamp01(t * 6), transform: `scale(${size(-q)})` };
    case "shrink":
      return { opacity: seen, transform: `scale(${size(q * 0.7)})` };
    case "blur":
      return { opacity: seen, filter: blur(q * 34), transform: `scale(${size(q * 0.08)})` };
    case "wipe_right":
      return { clipPath: cut("right", q) };
    case "wipe_up":
      return { clipPath: cut("top", q) };
    case "center_out":
      return { clipPath: flip ? `inset(${pct(q * 0.7 - 0.2)} -20%)` : `inset(-20% ${pct(q * 0.7 - 0.2)})` };
    case "circle":
      return { clipPath: `circle(${pct(clamp01(p) * 1.1)} at 50% 50%)` };
    case "flip_x":
      return { opacity: seen, transform: `perspective(${fixed(1100)}) rotateX(${deg(q * -95 * s)})` };
    case "flip_y":
      return { opacity: seen, transform: `perspective(${fixed(1100)}) rotateY(${deg(q * 95 * s)})` };
    case "swing":
      return { opacity: seen, transformOrigin: "50% -20%", transform: `rotate(${deg(q * -38 * s)})` };
    case "roll":
      return { opacity: seen, transform: `translateX(${px(q * -360 * s)}) rotate(${deg(q * -200 * s)})` };
    case "stamp":
      return { opacity: clamp01(t * 5), transform: `scale(${size(q * 1.9)}) rotate(${deg(q * -9 * s)})` };
    case "elastic_drop":
      return { opacity: clamp01(t * 5), transform: `translateY(${px(q * -520 * s)})` };
    case "glitch": {
      const step = Math.floor(t * 9);
      return {
        opacity: hash(step + 2) > 0.3 - t * 0.3 ? 1 : 0,
        transform: `translate(${px(jitter(step) * 70 * (1 - t))}, ${px(jitter(step + 40) * 16 * (1 - t))}) skewX(${deg(jitter(step + 80) * 16 * (1 - t))})`,
        clipPath: `inset(${pct(hash(step + 7) * 0.4 * (1 - t))} -20% ${pct(hash(step + 11) * 0.4 * (1 - t))} -20%)`,
      };
    }
    case "unfold":
      return { opacity: seen, transformOrigin: flip ? "50% 100%" : "50% 0%", transform: `perspective(${fixed(1000)}) rotateX(${deg(q * -100 * s)}) scaleY(${(0.6 + Math.min(1.08, p) * 0.4).toFixed(4)})` };
    case "slam": {
      // Falls from the camera, squashes as it lands, and shakes off the hit.
      const hit = clamp01(t / 0.45);
      const after = clamp01((t - 0.45) / 0.55);
      const shake = Math.sin(after * 30) * (1 - after) ** 2 * (t > 0.45 ? 1 : 0);
      return { opacity: clamp01(t * 8), transform: `translate(${px(shake * 16)}, ${px(shake * 9)}) scale(${size((1 - ease("ease_in", hit)) * 2.4 - (1 - after) * (t > 0.45 ? 0.07 : 0))})`, filter: blur((1 - hit) * 16) };
    }
    case "spiral":
      return { opacity: seen, transform: `rotate(${deg(q * -420 * s)}) scale(${Math.max(0, p).toFixed(4)})` };
    case "skate":
      return { opacity: seen, transform: `translateX(${px(q * 620 * s)}) skewX(${deg(Math.min(1, q * 1.4) * -26 * s)})`, filter: blur(q * 12) };
    case "drift":
      return { opacity: seen, transform: `translate(${px(q * -70 * s)}, ${px(q * 46)}) scale(${size(q * 0.12)}) rotate(${deg(q * -4 * s)})`, filter: blur(q * 9) };
    case "jelly": {
      const wobble = Math.sin(t * 19) * (1 - t) ** 1.6 * 0.34 * a;
      const grown = ease("ease_out", clamp01(t * 2.6));
      return { opacity: clamp01(t * 6), transform: `scale(${(grown * (1 + wobble)).toFixed(4)}, ${(grown * (1 - wobble)).toFixed(4)})` };
    }
    case "scan":
      return { clipPath: cut("bottom", q), filter: `brightness(${(1 + Math.max(0, q) * 1.8 * a).toFixed(3)}) contrast(${(1 + Math.max(0, q) * 0.5 * a).toFixed(3)})` };
    case "flicker": {
      const step = Math.floor(t * 12);
      return { opacity: hash(step + 21) < 0.25 + t * 0.85 ? 1 : 0.12, filter: `brightness(${(1 + (1 - t) * 0.9 * a).toFixed(3)})` };
    }
    case "hinge":
      return { opacity: seen, transformOrigin: flip ? "100% 0%" : "0% 0%", transform: `rotate(${deg(q * 82 * s)})` };
    case "diamond": {
      const r = clamp01(p) * 1.35;
      return { clipPath: `polygon(50% ${pct(0.5 - r)}, ${pct(0.5 + r)} 50%, 50% ${pct(0.5 + r)}, ${pct(0.5 - r)} 50%)` };
    }
    case "tilt_up":
      return { opacity: seen, transformOrigin: flip ? "50% 0%" : "50% 100%", transform: `perspective(${fixed(900)}) translateY(${px(q * 120 * s)}) rotateX(${deg(q * 62 * s)})` };
    case "whip":
      return { opacity: seen, transform: `translateX(${px(q * -900 * s)}) scaleX(${(1 + Math.abs(q) * 0.5).toFixed(4)})`, filter: blur(q * 30) };
    case "blinds": {
      const open = clamp01(p);
      const image = `linear-gradient(${flip ? 90 : 180}deg, #000 ${pct(open)}, transparent ${pct(open)})`;
      const slat = fixed(44 * Math.max(0.3, a));
      const tile = flip ? `${slat} 100%` : `100% ${slat}`;
      return { maskImage: image, WebkitMaskImage: image, maskSize: tile, WebkitMaskSize: tile, maskClip: "no-clip" };
    }
    case "checker": {
      // Every other square comes first, then the ones between them.
      const [first, rest] = [clamp01(t * 2.2), clamp01(t * 2.2 - 1.1)];
      const image = `conic-gradient(rgba(0,0,0,${first.toFixed(3)}) 25%, rgba(0,0,0,${rest.toFixed(3)}) 0 50%, rgba(0,0,0,${first.toFixed(3)}) 0 75%, rgba(0,0,0,${rest.toFixed(3)}) 0)`;
      const cell = fixed(76 * Math.max(0.3, a));
      return { maskImage: image, WebkitMaskImage: image, maskSize: `${cell} ${cell}`, WebkitMaskSize: `${cell} ${cell}`, maskClip: "no-clip", transform: `scale(${size(q * -0.06)})` };
    }
    case "line_open": {
      // A bright line draws itself, then opens like an old screen.
      const wide = ease(easing, clamp01(t / 0.45));
      const tall = ease(easing, clamp01((t - 0.4) / 0.6));
      const [long, short] = [Math.max(0, wide).toFixed(4), Math.max(0.015, tall).toFixed(4)];
      return { transform: flip ? `scale(${short}, ${long})` : `scale(${long}, ${short})`, filter: `brightness(${(1 + (1 - clamp01(tall)) * 3 * a).toFixed(3)})` };
    }
    case "stretch_in": {
      const [long, flat] = [size(q * 1.7), Math.max(0.05, 1 - q * 0.75 * Math.min(1.2, a)).toFixed(4)];
      return { opacity: seen, transform: flip ? `scale(${flat}, ${long})` : `scale(${long}, ${flat})`, filter: blur(q * 16) };
    }
    case "somersault":
      return { opacity: clamp01(t * 5), transform: `perspective(${fixed(1300)}) translateY(${px(q * 190 * s)}) rotateX(${deg(q * -360 * s)}) scale(${size(-q * 0.4)})` };
    case "pendulum": {
      const swing = Math.cos(t * 13) * (1 - t) ** 1.7 * 52 * s;
      return { opacity: clamp01(t * 6), transformOrigin: "50% -90%", transform: `rotate(${deg(swing)})` };
    }
    case "parachute": {
      const down = 1 - ease("ease_out", t);
      const sway = Math.sin(t * 10.5) * (1 - t) * s;
      return { opacity: seen, transformOrigin: "50% -60%", transform: `translate(${px(sway * 90)}, ${px(down * -430)}) rotate(${deg(sway * -13)})` };
    }
    case "rocket": {
      const rush = Math.max(0, q);
      return { opacity: clamp01(t * 6), transform: `translateY(${px(q * 1100 * s)}) scale(${Math.max(0.4, 1 - rush * 0.3).toFixed(4)}, ${(1 + rush * 0.9 * a).toFixed(4)})`, filter: blur(rush * 12) };
    }
    case "stop_motion": {
      // A handful of poses, held for a moment each, as if someone moved it between photos.
      const steps = 6;
      const at = Math.floor(t * steps) / (steps - 1);
      const left = 1 - ease("ease_out", clamp01(at));
      const pose = Math.floor(t * steps);
      return at >= 1 ? {} : { opacity: 1, transform: `translate(${px(left * -330 * s)}, ${px(jitter(pose + 3) * 22 * left)}) rotate(${deg(jitter(pose + 8) * 15 * left + left * -7 * s)})` };
    }
    case "ghosts": {
      const far = q * 74;
      const ghost = (x: number, color: string) => `drop-shadow(${px(x)} 0 0 ${color})`;
      return { opacity: clamp01(p * 1.4), filter: `${ghost(far * s, "rgba(255,40,90,0.7)")} ${ghost(-far * 2 * s, "rgba(0,220,255,0.6)")}`, transform: `translateX(${px(far * 0.4 * s)})` };
    }
    case "corner_grow":
      return { opacity: clamp01(t * 5), transformOrigin: flip ? "100% 100%" : "0% 100%", transform: `rotate(${deg(q * 24 * s)}) scale(${Math.max(0, p).toFixed(4)})` };
    case "barrel_roll":
      return { opacity: seen, transform: `perspective(${fixed(1400)}) translateX(${px(q * -520 * s)}) rotateY(${deg(q * 340 * s)}) rotateZ(${deg(q * -24 * s)})` };
    case "ta_da": {
      const size0 = ease("back", clamp01(t * 3));
      const wave = Math.sin(t * 27) * (1 - t) ** 0.8 * (t > 0.2 ? 1 : 0);
      return { opacity: clamp01(t * 8), transform: `scale(${(Math.max(0, size0) * (1 + (1 - t) * 0.14 * a)).toFixed(4)}) rotate(${deg(wave * 7)})` };
    }
    case "double_pop": {
      const beat = (at: number, wide: number) => Math.exp(-(((t - at) / wide) ** 2));
      return { opacity: clamp01(t * 8), transform: `scale(${(ease("ease_out", clamp01(t * 4)) * (1 + (beat(0.24, 0.09) * 0.22 + beat(0.6, 0.1) * 0.13) * a)).toFixed(4)})` };
    }
    case "land_and_grow": {
      // Travels in small, then steps up to its own size.
      const land = ease(easing, clamp01(t / 0.62));
      const grow = ease("back", clamp01((t - 0.55) / 0.45));
      return { opacity: seen, transform: `translateY(${px((1 - land) * -640 * s)}) scale(${size(-0.38 * (1 - grow))})` };
    }
  }
}

/** Which settings mean something for an animation, and what its strength is called. Every one has a length. */
export const MOTION_USES: Record<MotionKind, { amount?: string; flip?: string; ease?: boolean }> = {
  none: {}, fade: { ease: true },
  rise: { amount: "Distance", flip: "From above", ease: true }, blur_rise: { amount: "Distance", flip: "From above", ease: true },
  mask_up: { flip: "From above", ease: true }, mask_side: { flip: "From the right", ease: true },
  glide_in: { amount: "Distance", flip: "From the left", ease: true }, float_3d: { amount: "Strength", flip: "From the other side", ease: true }, zoom_blur: { amount: "Strength", flip: "Grow instead of shrink", ease: true },
  soft_wipe: { flip: "From the right", ease: true }, soft_circle: { amount: "Zoom", ease: true }, flash_in: { amount: "Strength", ease: true }, squash: { amount: "Height", flip: "Fall upwards" }, page_open: { amount: "Turn", flip: "Hinge on the right", ease: true },
  slant: { amount: "Slide", flip: "From the right", ease: true }, halftone: { amount: "Dot size", ease: true },
  drop: { amount: "Distance", flip: "From below", ease: true }, from_left: { amount: "Distance", flip: "From the right", ease: true }, from_right: { amount: "Distance", flip: "From the left", ease: true },
  zoom: { amount: "Zoom", ease: true }, pop: { amount: "Zoom", ease: true }, shrink: { amount: "Zoom", ease: true }, blur: { amount: "Blur", ease: true },
  wipe_right: { flip: "From the right", ease: true }, wipe_up: { flip: "From above", ease: true }, center_out: { flip: "Up and down", ease: true }, circle: { ease: true },
  flip_x: { amount: "Turn", flip: "The other way", ease: true }, flip_y: { amount: "Turn", flip: "The other way", ease: true }, swing: { amount: "Turn", flip: "The other way", ease: true }, roll: { amount: "Distance", flip: "From the right", ease: true },
  stamp: { amount: "Force", flip: "Tilt the other way", ease: true }, glitch: { amount: "Strength" }, elastic_drop: { amount: "Height", flip: "From below", ease: true },
  unfold: { amount: "Turn", flip: "From the bottom", ease: true }, slam: { amount: "Force" }, spiral: { amount: "Turns", flip: "The other way", ease: true }, skate: { amount: "Distance", flip: "From the left", ease: true },
  drift: { amount: "Distance", flip: "From the right", ease: true }, jelly: { amount: "Wobble" }, scan: { amount: "Light", flip: "From below", ease: true }, flicker: { amount: "Light" },
  hinge: { amount: "Turn", flip: "Hang from the right", ease: true }, diamond: { ease: true }, tilt_up: { amount: "Turn", flip: "From above", ease: true }, whip: { amount: "Distance", flip: "From the right", ease: true },
  blinds: { amount: "Slat size", flip: "Upright slats", ease: true }, checker: { amount: "Square size", ease: true }, line_open: { amount: "Light", flip: "Upright line", ease: true }, stretch_in: { amount: "Stretch", flip: "Up and down", ease: true },
  somersault: { amount: "Turn", flip: "From above", ease: true }, pendulum: { amount: "Swing", flip: "The other way" }, parachute: { amount: "Height", flip: "Sway the other way" }, rocket: { amount: "Distance", flip: "From above", ease: true },
  stop_motion: { amount: "Distance", flip: "From the right" }, ghosts: { amount: "Distance", flip: "Swap the colours", ease: true }, corner_grow: { amount: "Turn", flip: "From the right", ease: true }, barrel_roll: { amount: "Turns", flip: "From the right", ease: true },
  ta_da: { amount: "Strength" }, double_pop: { amount: "Strength" }, land_and_grow: { amount: "Distance", flip: "From below", ease: true },
};

/** Natural defaults, so picking an animation gives a good result before anything is tuned. */
export const MOTION_DEFAULTS: Record<MotionKind, { ease: Ease; seconds: number }> = {
  none: { ease: "smooth", seconds: 0.1 },
  fade: { ease: "smooth", seconds: 0.4 },
  rise: { ease: "ease_out", seconds: 0.5 },
  blur_rise: { ease: "swift", seconds: 0.9 },
  mask_up: { ease: "swift", seconds: 0.8 },
  mask_side: { ease: "glide", seconds: 0.7 },
  glide_in: { ease: "swift", seconds: 0.9 },
  float_3d: { ease: "swift", seconds: 1 },
  zoom_blur: { ease: "swift", seconds: 0.7 },
  soft_wipe: { ease: "smooth", seconds: 0.8 },
  soft_circle: { ease: "smooth", seconds: 0.8 },
  flash_in: { ease: "swift", seconds: 0.7 },
  squash: { ease: "linear", seconds: 0.9 },
  page_open: { ease: "swift", seconds: 0.9 },
  slant: { ease: "glide", seconds: 0.7 },
  halftone: { ease: "ease_out", seconds: 0.7 },
  drop: { ease: "ease_out", seconds: 0.5 },
  from_left: { ease: "snappy", seconds: 0.6 },
  from_right: { ease: "snappy", seconds: 0.6 },
  zoom: { ease: "ease_out", seconds: 0.45 },
  pop: { ease: "back", seconds: 0.5 },
  shrink: { ease: "ease_out", seconds: 0.45 },
  blur: { ease: "ease_out", seconds: 0.6 },
  wipe_right: { ease: "smooth", seconds: 0.55 },
  wipe_up: { ease: "smooth", seconds: 0.55 },
  center_out: { ease: "smooth", seconds: 0.55 },
  circle: { ease: "smooth", seconds: 0.6 },
  flip_x: { ease: "back", seconds: 0.6 },
  flip_y: { ease: "back", seconds: 0.6 },
  swing: { ease: "elastic", seconds: 1 },
  roll: { ease: "ease_out", seconds: 0.7 },
  stamp: { ease: "ease_in", seconds: 0.3 },
  glitch: { ease: "linear", seconds: 0.45 },
  elastic_drop: { ease: "bounce", seconds: 0.8 },
  unfold: { ease: "back", seconds: 0.6 },
  slam: { ease: "linear", seconds: 0.6 },
  spiral: { ease: "back", seconds: 0.75 },
  skate: { ease: "back", seconds: 0.6 },
  drift: { ease: "ease_out", seconds: 0.9 },
  jelly: { ease: "linear", seconds: 0.8 },
  scan: { ease: "smooth", seconds: 0.6 },
  flicker: { ease: "linear", seconds: 0.6 },
  hinge: { ease: "bounce", seconds: 0.9 },
  diamond: { ease: "smooth", seconds: 0.55 },
  tilt_up: { ease: "snappy", seconds: 0.7 },
  whip: { ease: "snappy", seconds: 0.55 },
  blinds: { ease: "smooth", seconds: 0.6 },
  checker: { ease: "ease_out", seconds: 0.6 },
  line_open: { ease: "ease_out", seconds: 0.7 },
  stretch_in: { ease: "back", seconds: 0.6 },
  somersault: { ease: "back", seconds: 0.9 },
  pendulum: { ease: "linear", seconds: 1.4 },
  parachute: { ease: "linear", seconds: 1.8 },
  rocket: { ease: "back", seconds: 0.7 },
  stop_motion: { ease: "linear", seconds: 0.8 },
  ghosts: { ease: "swift", seconds: 0.8 },
  corner_grow: { ease: "back", seconds: 0.6 },
  barrel_roll: { ease: "swift", seconds: 1 },
  ta_da: { ease: "linear", seconds: 1 },
  double_pop: { ease: "linear", seconds: 0.8 },
  land_and_grow: { ease: "swift", seconds: 1 },
};

export const edgeFor = (kind: MotionKind, fps: number): MotionEdge => ({
  kind,
  ease: MOTION_DEFAULTS[kind].ease,
  durationInFrames: Math.max(1, Math.round(MOTION_DEFAULTS[kind].seconds * fps)),
});

/** Loops that follow how loud the speaker is, not the clock. */
export const VOICE_LOOPS: ReadonlySet<LoopKind> = new Set<LoopKind>(["voice_grow", "voice_glow", "voice_shake"]);

/** `voice` is how loud it is, from 0 to 1, on this frame or a few away from it. */
export function loopLook(kind: LoopKind, frame: number, fps: number, amount: number, unit: number, { speed = 1, voice = () => 0 }: { speed?: number; voice?: (offset?: number) => number } = {}): CSSProperties {
  if (kind === "none" || amount === 0) return {};
  const t = (frame / fps) * speed;
  /** Recent loudness counts most, so it rises at once and settles slowly. A higher speed settles sooner. */
  const loud = () => {
    const length = Math.max(1, Math.round(6 / speed));
    let [sum, weight] = [0, 0];
    for (let i = 0; i < length; i++) {
      sum += voice(-i) * (1 - i / length);
      weight += 1 - i / length;
    }
    return sum / weight;
  };
  const px = (n: number) => `${(n * unit * amount * 2).toFixed(2)}px`;
  const deg = (n: number) => `${(n * amount * 2).toFixed(3)}deg`;
  const wave = (perSecond: number) => Math.sin(t * Math.PI * 2 * perSecond);
  switch (kind) {
    case "levitate": {
      const up = (wave(0.28) + 1) / 2;
      return { transform: `perspective(${(1200 * unit).toFixed(0)}px) translateY(${px(-up * 20)}) rotateX(${deg((up - 0.5) * 3)})`, filter: `drop-shadow(0 ${px(16 + up * 26)} ${px(14 + up * 16)} rgba(0,0,0,${(0.34 - up * 0.12).toFixed(3)}))` };
    }
    case "sway_3d":
      return { transform: `perspective(${(1300 * unit).toFixed(0)}px) rotateY(${deg(wave(0.2) * 15)}) rotateX(${deg(Math.cos(t * Math.PI * 0.52) * 5)}) translateY(${px(wave(0.26) * 5)})` };
    case "shimmer": {
      // A band of light is a band of shade the other way round, and shade needs nothing to be drawn on top.
      const image = `linear-gradient(108deg, #000 40%, rgba(0,0,0,${(1 - amount * 0.62).toFixed(3)}) 50%, #000 60%)`;
      const at = `${(130 - ((t * 0.5) % 1) * 160).toFixed(2)}% 50%`;
      return { maskImage: image, WebkitMaskImage: image, maskSize: "300% 100%", WebkitMaskSize: "300% 100%", maskPosition: at, WebkitMaskPosition: at, maskClip: "no-clip", filter: `brightness(${(1 + amount * 0.16).toFixed(3)})` };
    }
    case "push_in":
      return { transform: `scale(${(1 + (1 - Math.exp(-t * 0.16)) * 0.22 * amount * 2).toFixed(5)})` };
    case "nudge": {
      const beat = t % 2.4;
      const force = Math.exp(-beat * 5.5) * Math.sin(beat * 26);
      return { transform: `rotate(${deg(force * 5)}) scale(${(1 + Math.exp(-beat * 6) * 0.05 * amount * 2).toFixed(4)})` };
    }
    case "boil": {
      const step = Math.floor(t * 8);
      return { transform: `translate(${px(jitter(step) * 2.4)}, ${px(jitter(step + 17) * 2.4)}) rotate(${deg(jitter(step + 5) * 0.7)})` };
    }
    case "hue":
      return { filter: `hue-rotate(${((t * 70 * amount * 2) % 360).toFixed(1)}deg)` };
    case "float":
      return { transform: `translateY(${px(wave(0.35) * 14)})` };
    case "pulse": {
      const beat = (t * 1.2) % 1;
      return { transform: `scale(${1 + Math.exp(-beat * 6) * 0.09 * amount * 2})` };
    }
    case "breathe":
      return { transform: `scale(${1 + wave(0.25) * 0.03 * amount * 2})` };
    case "sway":
      return { transform: `rotate(${deg(wave(0.4) * 2.6)})` };
    case "wiggle":
      return { transform: `rotate(${deg(wave(3.2) * 2.2)})` };
    case "shake": {
      const step = Math.floor((frame * speed) / 2);
      return { transform: `translate(${px(jitter(step) * 7)}, ${px(jitter(step + 31) * 7)})` };
    }
    case "tilt":
      return { transform: `perspective(${(1100 * unit).toFixed(0)}px) rotateY(${deg(wave(0.3) * 11)}) rotateX(${deg(Math.cos(t * Math.PI * 0.6) * 5)})` };
    case "spin":
      return { transform: `rotate(${(t * 180 * amount * 2) % 360}deg)` };
    case "blink":
      return { opacity: wave(1.2) > 0 ? 1 : 1 - amount };
    case "bob":
      return { transform: `translateY(${px(-Math.abs(wave(0.8)) * 26)})` };
    case "orbit":
      return { transform: `translate(${px(wave(0.3) * 16)}, ${px(Math.cos(t * Math.PI * 0.6) * 12)})` };
    case "heartbeat": {
      const beat = (t * 1.1) % 1;
      const thump = Math.exp(-(((beat - 0.08) * 14) ** 2)) + Math.exp(-(((beat - 0.3) * 14) ** 2)) * 0.65;
      return { transform: `scale(${(1 + thump * 0.13 * amount * 2).toFixed(4)})` };
    }
    case "swing":
      return { transformOrigin: "50% -30%", transform: `rotate(${deg(wave(0.55) * 5)})` };
    case "glow": {
      const lift = (wave(0.6) + 1) / 2;
      return { filter: `brightness(${(1 + lift * 0.28 * amount * 2).toFixed(3)}) drop-shadow(0 0 ${px(lift * 22)} rgba(255,255,255,0.55))` };
    }
    case "flicker":
      return { opacity: hash(Math.floor((frame * speed) / 3)) > 0.86 ? 1 - amount * 0.8 : 1 };
    case "drift":
      return { transform: `translate(${px(t * 9)}, ${px(t * -3)})` };
    case "stutter": {
      const step = Math.floor(t * 2.5);
      const hop = hash(step) > 0.55 && t * 2.5 - step < 0.16;
      return hop ? { transform: `translate(${px(jitter(step + 4) * 16)}, 0) skewX(${deg(jitter(step + 9) * 5)})` } : {};
    }
    case "voice_grow":
      return { transform: `scale(${(1 + loud() * 0.34 * amount * 2).toFixed(4)})` };
    case "voice_glow": {
      const lift = loud();
      return { filter: `brightness(${(1 + lift * 0.45 * amount * 2).toFixed(3)}) drop-shadow(0 0 ${px(lift * 40)} rgba(255,255,255,${(lift * 0.8).toFixed(3)}))` };
    }
    case "voice_shake": {
      const step = Math.floor((frame * speed) / 2);
      const force = loud() ** 1.6 * 26;
      return { transform: `translate(${px(jitter(step) * force)}, ${px(jitter(step + 31) * force)}) rotate(${deg(jitter(step + 12) * force * 0.09)})` };
    }
    case "hop": {
      // Crouches, jumps, and squashes as it lands.
      const beat = (t * 0.9) % 1;
      const air = beat < 0.55 ? Math.sin((beat / 0.55) * Math.PI) : 0;
      const land = beat >= 0.55 ? Math.exp(-(beat - 0.55) * 14) * Math.cos((beat - 0.55) * 30) : 0;
      const squash = (land * 0.13 - air * 0.05) * amount * 2;
      return { transformOrigin: "50% 100%", transform: `translateY(${px(-air * 46)}) scale(${(1 + squash).toFixed(4)}, ${(1 - squash).toFixed(4)})` };
    }
    case "rubber": {
      const pull = wave(0.7) * 0.07 * amount * 2;
      return { transform: `scale(${(1 + pull).toFixed(4)}, ${(1 - pull).toFixed(4)})` };
    }
    case "spin_3d":
      return { transform: `perspective(${(1300 * unit).toFixed(0)}px) rotateY(${((t * 120 * amount * 2) % 360).toFixed(2)}deg)` };
    case "tick": {
      // Like a clock hand: a step, a tiny overshoot, and still until the next one.
      const beat = t * 1.5;
      const settled = 1 - Math.exp(-(beat % 1) * 16) * Math.cos((beat % 1) * 34);
      return { transform: `rotate(${(((Math.floor(beat) + settled) * 30 * amount * 2) % 360).toFixed(2)}deg)` };
    }
    case "jello": {
      const beat = t % 2;
      const lean = Math.sin(beat * 17) * Math.exp(-beat * 3.2);
      return { transform: `skewX(${deg(lean * 9)}) skewY(${deg(lean * 3.5)})` };
    }
    case "stomp": {
      const beat = t % 1.8;
      const hit = Math.exp(-beat * 9);
      return { transform: `scale(${(1 + hit * 0.18 * amount * 2).toFixed(4)}) translate(${px(jitter(Math.floor(beat * 26)) * hit * 16)}, ${px(jitter(Math.floor(beat * 26) + 7) * hit * 16)})` };
    }
    case "lean":
      return { transform: `skewX(${deg(wave(0.32) * 5)}) translateX(${px(wave(0.32) * -8)})` };
    case "dance": {
      const step = Math.sin(t * Math.PI * 2);
      const bounce = Math.abs(Math.sin(t * Math.PI * 2 + 0.6));
      return { transformOrigin: "50% 100%", transform: `translate(${px(step * 16)}, ${px(-bounce * 13)}) rotate(${deg(step * 4)})` };
    }
    case "soft_focus": {
      const soft0 = ((wave(0.3) + 1) / 2) ** 2;
      return { filter: `blur(${px(soft0 * 9)})`, opacity: Number((1 - soft0 * 0.25 * amount).toFixed(3)) };
    }
    case "slow_pan":
      return { transform: `scale(${(1 + 0.11 * amount * 2).toFixed(4)}) translate(${px(Math.sin(t * 0.32) * 26)}, ${px(Math.cos(t * 0.24) * 14)})` };
    case "ghosts": {
      const far = wave(0.45) * 9 + jitter(Math.floor(t * 5)) * 3;
      return { filter: `drop-shadow(${px(far)} 0 0 rgba(255,40,90,0.55)) drop-shadow(${px(-far * 2)} 0 0 rgba(0,220,255,0.5))` };
    }
  }
}

/** The entrance, exit and loop of a block on one of its frames, as nested wrapper styles. */
export function motionStyles(motion: Motion | undefined, frame: number, length: number, fps: number, unit: number, voice?: (offset?: number) => number): { edge: CSSProperties; loop: CSSProperties } {
  if (!motion) return { edge: {}, loop: {} };
  let edge: CSSProperties = {};
  if (motion.in) {
    // While it waits, it is as gone as it was before it began.
    const at = frame - (motion.in.wait ?? 0);
    if (at < 0) edge = { opacity: 0 };
    else if (at < motion.in.durationInFrames) edge = motionLook(motion.in.kind, (at + 1) / (motion.in.durationInFrames + 1), motion.in.ease, unit, motion.in);
  }
  if (motion.out) {
    const left = length - 1 - frame - (motion.out.wait ?? 0);
    if (left < 0) edge = { opacity: 0 };
    else if (left < motion.out.durationInFrames) edge = motionLook(motion.out.kind, left / motion.out.durationInFrames, motion.out.ease, unit, motion.out);
  }
  return { edge, loop: motion.loop ? loopLook(motion.loop.kind, frame, fps, motion.loop.amount, unit, { speed: motion.loop.speed, voice }) : {} };
}
