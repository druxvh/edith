import type { CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import type { Ease, LoopKind, Motion, MotionEdge, MotionKind } from "../../types/timeline";
import { hash, jitter } from "./noise";

/** Entrances, exits and loops for anything placed on the timeline. */

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

/** A soft-edged mask that reaches past the box, so shadows are not cut off. */
const soft = (image: string): CSSProperties => ({ maskImage: image, WebkitMaskImage: image, maskSize: "150% 150%", WebkitMaskSize: "150% 150%", maskPosition: "50% 50%", WebkitMaskPosition: "50% 50%", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat", maskClip: "no-clip" });

/**
 * How a block looks part of the way through an entrance. `t` runs from 0 (gone) to 1 (at rest);
 * exits play it backwards. `unit` is one pixel of the 1080px design.
 */
export function motionLook(kind: MotionKind, t: number, easing: Ease, unit: number): CSSProperties {
  if (kind === "none" || t >= 1) return {};
  const p = ease(easing, t);
  const q = 1 - p;
  const seen = clamp01(t * 2.4);
  const px = (n: number) => `${(n * unit).toFixed(2)}px`;
  switch (kind) {
    case "fade":
      return { opacity: clamp01(p) };
    case "rise":
      return { opacity: seen, transform: `translateY(${px(q * 90)})` };
    case "blur_rise":
      return { opacity: clamp01(p * 1.3), filter: `blur(${px(Math.max(0, q) * 26)})`, transform: `translateY(${px(q * 110)}) scale(${(1 - q * 0.05).toFixed(4)})` };
    // Slides out from behind a line. The part that is still past the line is cut off.
    case "mask_up":
      return { transform: `translateY(${pct(q)})`, clipPath: `inset(-20% -20% ${pct(q * 1.2 - 0.2)} -20%)` };
    case "mask_side":
      return { transform: `translateX(${pct(-q)})`, clipPath: `inset(-20% -20% -20% ${pct(q * 1.2 - 0.2)})` };
    case "glide_in":
      return { opacity: clamp01(p * 1.6), transform: `translateX(${px(q * 560)}) scale(${(1 - q * 0.06).toFixed(4)})`, filter: `blur(${px(Math.max(0, q) * 14)})` };
    case "float_3d":
      return { opacity: seen, transform: `perspective(${px(1500)}) translate3d(${px(q * 90)}, ${px(q * 150)}, ${px(q * -420)}) rotateX(${(q * 34).toFixed(2)}deg) rotateY(${(q * -42).toFixed(2)}deg) rotateZ(${(q * 5).toFixed(2)}deg)` };
    case "zoom_blur":
      return { opacity: clamp01(p * 1.5), transform: `scale(${(1 + q * 1.5).toFixed(4)})`, filter: `blur(${px(Math.max(0, q) * 30)})` };
    case "soft_wipe":
      return soft(`linear-gradient(100deg, #000 ${pct(p * 1.45 - 0.45)}, transparent ${pct(p * 1.45)})`);
    case "soft_circle":
      return { ...soft(`radial-gradient(circle at 50% 50%, #000 ${pct(p * 1.1 - 0.3)}, transparent ${pct(p * 1.1)})`), transform: `scale(${(1 + q * 0.1).toFixed(4)})` };
    case "flash_in":
      return { opacity: clamp01(t * 4), filter: `brightness(${(1 + Math.max(0, q) * 4).toFixed(3)}) blur(${px(Math.max(0, q) * 20)})`, transform: `scale(${(1 + q * 0.14).toFixed(4)})` };
    case "squash": {
      // Falls, flattens as it lands, and springs back to its own shape.
      const fall = ease("ease_in", clamp01(t / 0.36));
      const after = clamp01((t - 0.36) / 0.64);
      const give = t > 0.36 ? Math.cos(after * 15) * (1 - after) ** 2.4 * 0.26 : (1 - fall) * -0.1;
      return { opacity: clamp01(t * 8), transformOrigin: "50% 100%", transform: `translateY(${px((1 - fall) * -460)}) scale(${(1 + give).toFixed(4)}, ${(1 - give).toFixed(4)})` };
    }
    case "page_open":
      return { opacity: seen, transformOrigin: "0% 50%", transform: `perspective(${px(1700)}) rotateY(${(q * -105).toFixed(2)}deg)`, filter: `brightness(${(1 - Math.min(1, Math.max(0, q)) * 0.4).toFixed(3)})` };
    case "slant": {
      const edge = p * 1.9 - 0.45;
      return { clipPath: `polygon(-20% -20%, ${pct(edge + 0.25)} -20%, ${pct(edge - 0.25)} 120%, -20% 120%)`, transform: `translateX(${px(q * -70)})` };
    }
    case "halftone": {
      const dot = p * 78;
      const image = `radial-gradient(circle, #000 ${Math.max(0, dot).toFixed(1)}%, transparent ${(dot + 6).toFixed(1)}%)`;
      return { opacity: clamp01(t * 5), maskImage: image, WebkitMaskImage: image, maskSize: `${px(26)} ${px(26)}`, WebkitMaskSize: `${px(26)} ${px(26)}`, maskClip: "no-clip" };
    }
    case "drop":
      return { opacity: seen, transform: `translateY(${px(q * -90)})` };
    case "from_left":
      return { opacity: seen, transform: `translateX(${px(q * -420)})` };
    case "from_right":
      return { opacity: seen, transform: `translateX(${px(q * 420)})` };
    case "zoom":
      return { opacity: seen, transform: `scale(${0.55 + p * 0.45})` };
    case "pop":
      return { opacity: clamp01(t * 6), transform: `scale(${Math.max(0, p)})` };
    case "shrink":
      return { opacity: seen, transform: `scale(${1 + q * 0.7})` };
    case "blur":
      return { opacity: seen, filter: `blur(${px(Math.max(0, q) * 34)})`, transform: `scale(${1 + q * 0.08})` };
    // Clips reach past the box so shadows and outlines are not cut off once it has landed.
    case "wipe_right":
      return { clipPath: `inset(-20% ${pct(q * 1.2 - 0.2)} -20% -20%)` };
    case "wipe_up":
      return { clipPath: `inset(${pct(q * 1.2 - 0.2)} -20% -20% -20%)` };
    case "center_out":
      return { clipPath: `inset(-20% ${pct(q * 0.7 - 0.2)})` };
    case "circle":
      return { clipPath: `circle(${pct(clamp01(p) * 1.1)} at 50% 50%)` };
    case "flip_x":
      return { opacity: seen, transform: `perspective(${px(1100)}) rotateX(${(q * -95).toFixed(2)}deg)` };
    case "flip_y":
      return { opacity: seen, transform: `perspective(${px(1100)}) rotateY(${(q * 95).toFixed(2)}deg)` };
    case "swing":
      return { opacity: seen, transformOrigin: "50% -20%", transform: `rotate(${(q * -38).toFixed(2)}deg)` };
    case "roll":
      return { opacity: seen, transform: `translateX(${px(q * -360)}) rotate(${(q * -200).toFixed(2)}deg)` };
    case "stamp":
      return { opacity: clamp01(t * 5), transform: `scale(${1 + q * 1.9}) rotate(${(q * -9).toFixed(2)}deg)` };
    case "elastic_drop":
      return { opacity: clamp01(t * 5), transform: `translateY(${px(q * -520)})` };
    case "glitch": {
      const step = Math.floor(t * 9);
      return {
        opacity: hash(step + 2) > 0.3 - t * 0.3 ? 1 : 0,
        transform: `translate(${px(jitter(step) * 70 * (1 - t))}, ${px(jitter(step + 40) * 16 * (1 - t))}) skewX(${(jitter(step + 80) * 16 * (1 - t)).toFixed(2)}deg)`,
        clipPath: `inset(${pct(hash(step + 7) * 0.4 * (1 - t))} -20% ${pct(hash(step + 11) * 0.4 * (1 - t))} -20%)`,
      };
    }
    case "unfold":
      return { opacity: seen, transformOrigin: "50% 0%", transform: `perspective(${px(1000)}) rotateX(${(q * -100).toFixed(2)}deg) scaleY(${(0.6 + Math.min(1.08, p) * 0.4).toFixed(4)})` };
    case "slam": {
      // Falls from the camera, squashes as it lands, and shakes off the hit.
      const hit = clamp01(t / 0.45);
      const after = clamp01((t - 0.45) / 0.55);
      const shake = Math.sin(after * 30) * (1 - after) ** 2 * (t > 0.45 ? 1 : 0);
      return { opacity: clamp01(t * 8), transform: `translate(${px(shake * 16)}, ${px(shake * 9)}) scale(${(1 + (1 - ease("ease_in", hit)) * 2.4 - (1 - after) * (t > 0.45 ? 0.07 : 0)).toFixed(4)})`, filter: `blur(${px((1 - hit) * 16)})` };
    }
    case "spiral":
      return { opacity: seen, transform: `rotate(${(q * -420).toFixed(2)}deg) scale(${Math.max(0, p).toFixed(4)})` };
    case "skate":
      return { opacity: seen, transform: `translateX(${px(q * 620)}) skewX(${(Math.min(1, q * 1.4) * -26).toFixed(2)}deg)`, filter: `blur(${px(Math.max(0, q) * 12)})` };
    case "drift":
      return { opacity: seen, transform: `translate(${px(q * -70)}, ${px(q * 46)}) scale(${1 + q * 0.12}) rotate(${(q * -4).toFixed(2)}deg)`, filter: `blur(${px(Math.max(0, q) * 9)})` };
    case "jelly": {
      const wobble = Math.sin(t * 19) * (1 - t) ** 1.6 * 0.34;
      const size = ease("ease_out", clamp01(t * 2.6));
      return { opacity: clamp01(t * 6), transform: `scale(${(size * (1 + wobble)).toFixed(4)}, ${(size * (1 - wobble)).toFixed(4)})` };
    }
    case "scan":
      return { clipPath: `inset(-20% -20% ${pct(q * 1.2 - 0.2)} -20%)`, filter: `brightness(${(1 + q * 1.8).toFixed(3)}) contrast(${(1 + q * 0.5).toFixed(3)})` };
    case "flicker": {
      const step = Math.floor(t * 12);
      return { opacity: hash(step + 21) < 0.25 + t * 0.85 ? 1 : 0.12, filter: `brightness(${(1 + (1 - t) * 0.9).toFixed(3)})` };
    }
    case "hinge":
      return { opacity: seen, transformOrigin: "0% 0%", transform: `rotate(${(q * 82).toFixed(2)}deg)` };
    case "diamond": {
      const r = clamp01(p) * 1.35;
      return { clipPath: `polygon(50% ${pct(0.5 - r)}, ${pct(0.5 + r)} 50%, 50% ${pct(0.5 + r)}, ${pct(0.5 - r)} 50%)` };
    }
    case "tilt_up":
      return { opacity: seen, transformOrigin: "50% 100%", transform: `perspective(${px(900)}) translateY(${px(q * 120)}) rotateX(${(q * 62).toFixed(2)}deg)` };
    case "whip":
      return { opacity: seen, transform: `translateX(${px(q * -900)}) scaleX(${1 + Math.abs(q) * 0.5})`, filter: `blur(${px(Math.max(0, q) * 30)})` };
  }
}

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
};

export const edgeFor = (kind: MotionKind, fps: number): MotionEdge => ({
  kind,
  ease: MOTION_DEFAULTS[kind].ease,
  durationInFrames: Math.max(1, Math.round(MOTION_DEFAULTS[kind].seconds * fps)),
});

export function loopLook(kind: LoopKind, frame: number, fps: number, amount: number, unit: number): CSSProperties {
  if (kind === "none" || amount === 0) return {};
  const t = frame / fps;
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
      const step = Math.floor(frame / 2);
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
      return { opacity: hash(Math.floor(frame / 3)) > 0.86 ? 1 - amount * 0.8 : 1 };
    case "drift":
      return { transform: `translate(${px(t * 9)}, ${px(t * -3)})` };
    case "stutter": {
      const step = Math.floor(t * 2.5);
      const hop = hash(step) > 0.55 && t * 2.5 - step < 0.16;
      return hop ? { transform: `translate(${px(jitter(step + 4) * 16)}, 0) skewX(${deg(jitter(step + 9) * 5)})` } : {};
    }
  }
}

/** The entrance, exit and loop of a block on one of its frames, as nested wrapper styles. */
export function motionStyles(motion: Motion | undefined, frame: number, length: number, fps: number, unit: number): { edge: CSSProperties; loop: CSSProperties } {
  if (!motion) return { edge: {}, loop: {} };
  let edge: CSSProperties = {};
  if (motion.in && frame < motion.in.durationInFrames) {
    edge = motionLook(motion.in.kind, (frame + 1) / (motion.in.durationInFrames + 1), motion.in.ease, unit);
  }
  if (motion.out) {
    const left = length - 1 - frame;
    if (left < motion.out.durationInFrames) edge = motionLook(motion.out.kind, left / motion.out.durationInFrames, motion.out.ease, unit);
  }
  return { edge, loop: motion.loop ? loopLook(motion.loop.kind, frame, fps, motion.loop.amount, unit) : {} };
}
