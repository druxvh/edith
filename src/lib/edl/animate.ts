import type { Ease, Keyframe } from "../../types/timeline";

/** Easing and keyframe maths. No Remotion import, so the editor, the renderer and tests share it. */

const bounceOut = (t: number): number => {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t - 1.5 / d) ** 2 + 0.75;
  if (t < 2.5 / d) return n * (t - 2.25 / d) ** 2 + 0.9375;
  return n * (t - 2.625 / d) ** 2 + 0.984375;
};

/** A CSS cubic-bezier. The curve only ever moves forward in x, so a short bisection finds the moment. */
const bezier = (x1: number, y1: number, x2: number, y2: number) => {
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3;
  return (t: number): number => {
    if (t <= 0 || t >= 1) return t;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 22; i++) {
      const mid = (low + high) / 2;
      if (at(x1, x2, mid) < t) low = mid;
      else high = mid;
    }
    return at(y1, y2, (low + high) / 2);
  };
};

const CURVES: Record<Ease, (t: number) => number> = {
  linear: (t) => t,
  smooth: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  ease_in: (t) => t ** 3,
  ease_out: (t) => 1 - (1 - t) ** 3,
  snappy: (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t)),
  back: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  bounce: bounceOut,
  elastic: (t) => (t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  glide: bezier(0.76, 0, 0.18, 1),
  swift: bezier(0.16, 1, 0.3, 1),
  // One soft swing past the mark, the way interfaces settle now.
  spring: (t) => (t === 0 || t === 1 ? t : 1 - Math.exp(-5.4 * t) * Math.cos(t * 5.6) * (1 - t) ** 0.4),
  anticipate: bezier(0.6, -0.34, 0.2, 1.12),
};

/** Eases a 0–1 progress. Input is clamped; `back`, `bounce`, `elastic`, `spring` and `anticipate` may overshoot. */
export const ease = (kind: Ease, t: number): number => CURVES[kind](Math.min(1, Math.max(0, t)));

/** The value on a given frame of the block. Before the first and after the last key it holds. */
export function valueAt(base: number, keys: Keyframe[] | undefined, frame: number): number {
  if (!keys || keys.length === 0) return base;
  if (frame <= keys[0].frame) return keys[0].value;
  for (let i = 1; i < keys.length; i++) {
    const to = keys[i];
    if (frame > to.frame) continue;
    const from = keys[i - 1];
    return from.value + (to.value - from.value) * ease(from.ease, (frame - from.frame) / (to.frame - from.frame));
  }
  return keys[keys.length - 1].value;
}

export const keyAt = (keys: Keyframe[] | undefined, frame: number) => keys?.find((key) => key.frame === frame);

/** Adds a key, or changes the one already on that frame. */
export function setKey(keys: Keyframe[] | undefined, frame: number, value: number): Keyframe[] {
  const at = Math.max(0, Math.round(frame));
  const existing = keyAt(keys, at);
  if (existing) return keys!.map((key) => (key === existing ? { ...key, value } : key));
  const before = keys?.findLast((key) => key.frame < at);
  return [...(keys ?? []), { frame: at, value, ease: before?.ease ?? ("smooth" as const) }].sort((a, b) => a.frame - b.frame);
}

export const removeKey = (keys: Keyframe[], frame: number): Keyframe[] => keys.filter((key) => key.frame !== frame);

type KeyMap<K extends string> = Partial<Record<K, Keyframe[]>>;

const mapKeys = <K extends string>(map: KeyMap<K> | undefined, change: (keys: Keyframe[]) => Keyframe[]): KeyMap<K> | undefined => {
  if (!map) return undefined;
  const entries = (Object.entries(map) as [K, Keyframe[]][]).map(([key, keys]) => [key, change(keys)] as const).filter(([, keys]) => keys.length > 0);
  return entries.length > 0 ? (Object.fromEntries(entries) as KeyMap<K>) : undefined;
};

/**
 * Moves the block's start by `delta` frames while every key keeps its moment on the timeline.
 * What falls before the new start becomes one key on frame 0 with the value it had there.
 */
export function shiftKeys<K extends string>(map: KeyMap<K> | undefined, delta: number): KeyMap<K> | undefined {
  if (!map || delta === 0) return map;
  return mapKeys(map, (keys) => {
    const moved = keys.map((key) => ({ ...key, frame: key.frame - delta }));
    const kept = moved.filter((key) => key.frame >= 0);
    if (kept.length === moved.length || kept[0]?.frame === 0) return kept;
    const lastCut = moved.findLast((key) => key.frame < 0)!;
    return [{ frame: 0, value: valueAt(0, keys, delta), ease: lastCut.ease }, ...kept];
  });
}

/** Drops keys the block no longer reaches, holding the value it had at the new end. */
export function clipKeys<K extends string>(map: KeyMap<K> | undefined, length: number): KeyMap<K> | undefined {
  return mapKeys(map, (keys) => {
    const last = Math.max(0, length - 1);
    if (keys[keys.length - 1].frame <= last) return keys;
    return [...keys.filter((key) => key.frame < last), { frame: last, value: valueAt(0, keys, last), ease: "smooth" as const }];
  });
}

/** Stretches keys when a clip's speed changes. */
export function scaleKeys<K extends string>(map: KeyMap<K> | undefined, factor: number): KeyMap<K> | undefined {
  return mapKeys(map, (keys) => {
    const used = new Set<number>();
    return keys.flatMap((key) => {
      const frame = Math.round(key.frame * factor);
      if (used.has(frame)) return [];
      used.add(frame);
      return [{ ...key, frame }];
    });
  });
}
