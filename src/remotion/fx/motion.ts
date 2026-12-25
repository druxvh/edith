import type { CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import type { Ease, LoopKind, Motion, MotionEdge, MotionKind } from "../../types/timeline";
import { hash, jitter } from "./noise";

/** Entrances, exits and loops for anything placed on the timeline. */

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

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
