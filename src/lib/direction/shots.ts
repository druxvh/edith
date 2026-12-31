import type { Measured, Shot } from "../../types/direction";

/**
 * Finds where one shot ends and the next begins, and how: at once, by melting, or by moving. It works on
 * tiny pictures, thirty for every second, so a few minutes of video fit in memory and are read in a moment.
 */
export const TINY = { width: 64, height: 36, fps: 30 } as const;
const PIXELS = TINY.width * TINY.height;
/** Brightness, blue and red, one plane after another. */
export const TINY_BYTES = PIXELS * 3;

/** A change of picture is at least this far from what was there before. */
const FAR = 12;
/** Lengths a melting change can have, in frames. */
const MELTS = [8, 14, 22, 34] as const;

type Pictures = Uint8Array;

/** How far apart two pictures are, on one scale for every video. */
function apart(pictures: Pictures, a: number, b: number): number {
  const [p, q] = [a * TINY_BYTES, b * TINY_BYTES];
  let sum = 0;
  for (let i = 0; i < PIXELS; i++) sum += Math.min(70, Math.abs(pictures[p + i] - pictures[q + i])) + Math.abs(pictures[p + 2 * PIXELS + i] - pictures[q + 2 * PIXELS + i]) * 1.5;
  return sum / PIXELS;
}
/** How far a picture is from a mixture of two others. Halfway through a melt it is next to nothing. */
function fromMix(pictures: Pictures, at: number, a: number, b: number, share: number): number {
  const [o, p, q] = [at * TINY_BYTES, a * TINY_BYTES, b * TINY_BYTES];
  let sum = 0;
  for (let i = 0; i < PIXELS; i++) {
    const c = 2 * PIXELS + i;
    sum += Math.min(70, Math.abs(pictures[o + i] - (pictures[p + i] * (1 - share) + pictures[q + i] * share))) + Math.abs(pictures[o + c] - (pictures[p + c] * (1 - share) + pictures[q + c] * share)) * 1.5;
  }
  return sum / PIXELS;
}

/** Brightness at a place between pixels. */
function bright(pictures: Pictures, frame: number, x: number, y: number): number {
  const [x0, y0] = [Math.max(0, Math.min(TINY.width - 2, Math.floor(x))), Math.max(0, Math.min(TINY.height - 2, Math.floor(y)))];
  const [fx, fy] = [Math.max(0, Math.min(1, x - x0)), Math.max(0, Math.min(1, y - y0))];
  const i = frame * TINY_BYTES + y0 * TINY.width + x0;
  return (pictures[i] * (1 - fx) + pictures[i + 1] * fx) * (1 - fy) + (pictures[i + TINY.width] * (1 - fx) + pictures[i + TINY.width + 1] * fx) * fy;
}
/** Share of the picture that is the same once the first one is enlarged by `scale`. */
function alike(pictures: Pictures, a: number, b: number, scale: number): number {
  let [same, all] = [0, 0];
  const [cx, cy] = [(TINY.width - 1) / 2, (TINY.height - 1) / 2];
  for (let y = 1; y < TINY.height - 1; y += 2) {
    for (let x = 1; x < TINY.width - 1; x++) {
      const [sx, sy] = [cx + (x - cx) / scale, cy + (y - cy) / scale];
      if (sx < 0 || sy < 0 || sx > TINY.width - 1 || sy > TINY.height - 1) continue;
      all += 1;
      if (Math.abs(bright(pictures, a, sx, sy) - pictures[b * TINY_BYTES + y * TINY.width + x]) < 14) same += 1;
    }
  }
  return all > 0 ? same / all : 0;
}
/** The enlargement that turns the first picture into the second, or 1 when none explains it better than standing still. */
function closerBy(pictures: Pictures, a: number, b: number): number {
  const [cx, cy] = [(TINY.width - 1) / 2, (TINY.height - 1) / 2];
  const error = (scale: number) => {
    let [sum, all] = [0, 0];
    for (let y = 1; y < TINY.height - 1; y += 1) {
      for (let x = 1; x < TINY.width - 1; x += 1) {
        const [sx, sy] = [cx + (x - cx) / scale, cy + (y - cy) / scale];
        if (sx < 0 || sy < 0 || sx > TINY.width - 1 || sy > TINY.height - 1) continue;
        // The outside moves most when a camera closes in, and people move least there.
        const weight = Math.max(Math.abs(x - cx) / cx, Math.abs(y - cy) / cy);
        sum += Math.min(40, Math.abs(bright(pictures, a, sx, sy) - pictures[b * TINY_BYTES + y * TINY.width + x])) * weight;
        all += weight;
      }
    }
    return sum / all;
  };
  const still = error(1);
  let best = { scale: 1, error: still };
  for (let step = -10; step <= 16; step++) {
    if (step === 0) continue;
    const scale = 1 + step / 100;
    const e = error(scale);
    if (e < best.error) best = { scale, error: e };
  }
  return best.error < still * 0.86 ? best.scale : 1;
}

/** The colour of a whole tiny picture. */
export function colorOf(pictures: Pictures, frame: number): string {
  const base = frame * TINY_BYTES;
  const mean = (plane: number) => { let sum = 0; for (let i = 0; i < PIXELS; i++) sum += pictures[base + plane * PIXELS + i]; return sum / PIXELS; };
  const [y, cb, cr] = [(mean(0) - 16) * 1.164, mean(1) - 128, mean(2) - 128];
  const hex = (value: number) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, "0");
  return `#${hex(y + 1.793 * cr)}${hex(y - 0.213 * cb - 0.533 * cr)}${hex(y + 2.112 * cb)}`;
}

interface Change { from: number; to: number; by: NonNullable<Shot["by"]> }

/** Every change of picture in a stretch, in frames. */
export function changesIn(pictures: Pictures, count: number): { changes: Change[]; steps: Float32Array } {
  const steps = new Float32Array(count);
  for (let t = 1; t < count; t++) steps[t] = apart(pictures, t - 1, t);
  const taken = new Uint8Array(count + 1);
  const changes: Change[] = [];
  const take = (change: Change) => { changes.push(change); taken.fill(1, Math.max(0, change.from), Math.min(count, change.to + 1)); };

  for (let t = 1; t < count; t++) {
    if (steps[t] < FAR) continue;
    const around = [-4, -3, -2, -1, 1, 2, 3, 4].map((d) => steps[t + d] ?? 0).sort((a, b) => a - b);
    // Something that keeps changing this much is a movement, not a cut.
    if ((around[3] + around[4]) / 2 < steps[t] * 0.45) take({ from: t - 1, to: t, by: "cut" });
  }

  const melts: { change: Change; score: number }[] = [];
  for (const length of MELTS) {
    for (let t = length; t < count; t += 2) {
      const from = t - length;
      let [way, free] = [0, true];
      for (let i = from + 1; i <= t; i++) { way += steps[i]; if (taken[i]) free = false; }
      if (!free || way < FAR) continue;
      const far = apart(pictures, from, t);
      // A melt goes straight from one picture to the other. Whatever moves takes a longer way.
      if (far < FAR || way > far * 2.3) continue;
      const off = [0.25, 0.5, 0.75].reduce((sum, share) => sum + fromMix(pictures, from + Math.round(length * share), from, t, share), 0) / 3 / far;
      if (off < 0.27) melts.push({ change: { from, to: t, by: "melt" }, score: off - Math.min(0.1, far / 600) });
    }
  }
  for (const { change } of melts.sort((a, b) => a.score - b.score)) if (!taken.slice(change.from, change.to + 1).includes(1)) take(change);

  for (let t = 1; t < count; t++) {
    if (steps[t] < 5.5 || taken[t]) continue;
    let to = t;
    while (to + 1 < count && !taken[to + 1] && (steps[to + 1] >= 4 || (steps[to + 2] ?? 0) >= 5.5)) to += 1;
    const length = to - t + 1;
    const calm = (a: number, b: number) => { let [sum, n] = [0, 0]; for (let i = Math.max(1, a); i <= Math.min(count - 1, b); i++) { sum += steps[i]; n += 1; } return n === 0 || sum / n < 3.6; };
    if (length >= 4 && length <= 45 && calm(t - 9, t - 2) && calm(to + 2, to + 9) && apart(pictures, Math.max(0, t - 1), to) > FAR) take({ from: t - 1, to, by: "move" });
    t = to;
  }

  // Two that touch are one: out to black and in again, or a cut inside a movement.
  const merged: Change[] = [];
  for (const change of changes.sort((a, b) => a.from - b.from)) {
    const last = merged.at(-1);
    if (last && change.from - last.to < (last.by === "cut" && change.by === "cut" ? 1 : 5)) {
      last.to = Math.max(last.to, change.to);
      if (last.by !== change.by) last.by = last.by === "move" || change.by === "move" ? "move" : "melt";
    } else merged.push({ ...change });
  }
  return { changes: merged, steps };
}

export interface Stretch { /** Where it starts in the video, in seconds. */ from: number; pictures: Pictures; count: number }

const median = (values: number[]): number | undefined => {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const round = (value: number, digits = 2) => Number(value.toFixed(digits));

/** Everything the changes of a video say about how it is cut and filmed. */
export function measureShots(stretches: Stretch[]): Pick<Measured, "shots" | "shot" | "changesPerMinute" | "soft" | "jumps" | "push" | "motion" | "seen"> {
  const shots: Shot[] = [];
  const whole: number[] = [];
  const pushes: number[] = [];
  const quiet: number[] = [];
  let [changesSeen, soft, cuts, jumps, frames] = [0, 0, 0, 0, 0];

  for (const { from, pictures, count } of stretches) {
    if (count < 2) continue;
    const { changes, steps } = changesIn(pictures, count);
    frames += count;
    changesSeen += changes.length;
    const during = new Uint8Array(count);
    for (const { from: a, to: b, by } of changes) {
      during.fill(1, a, b + 1);
      if (by !== "cut") { soft += 1; continue; }
      cuts += 1;
      const [before, after] = [Math.max(0, a - 1), Math.min(count - 1, b + 1)];
      if (Math.max(...[1, 1.08, 1.16, 1.25, 1 / 1.08, 1 / 1.16, 1 / 1.25].map((scale) => alike(pictures, before, after, scale))) > 0.52) jumps += 1;
    }
    for (let i = 1; i < count; i++) if (!during[i]) quiet.push(steps[i]);
    const edges = [0, ...changes.map((c) => Math.round((c.from + c.to + 1) / 2)), count];
    for (let i = 0; i + 1 < edges.length; i++) {
      const [start, end] = [edges[i], edges[i + 1]];
      const length = (end - start) / TINY.fps;
      if (end <= start) continue;
      shots.push({ at: round(from + start / TINY.fps), seconds: round(length), color: colorOf(pictures, Math.floor((start + end) / 2)), ...(i > 0 && { by: changes[i - 1].by }) });
      // The first and the last one of a stretch are cut off by where we looked, not by the edit.
      if (i > 0 && i + 2 < edges.length) whole.push(length);
      if (length >= 1.2 && length <= 25) {
        const inset = Math.max(3, Math.round((changes[i - 1] ? (changes[i - 1].to - changes[i - 1].from) / 2 : 0) + 2));
        const outset = Math.max(3, Math.round((changes[i] ? (changes[i].to - changes[i].from) / 2 : 0) + 2));
        if (end - outset > start + inset + 20) pushes.push(closerBy(pictures, start + inset, end - outset) - 1);
      }
    }
  }
  const minutes = frames / TINY.fps / 60;
  const usual = median(whole.length > 0 ? whole : shots.map((s) => s.seconds));
  const push = median(pushes);
  return {
    seen: round(frames / TINY.fps, 1),
    shots: shots.slice(0, 600),
    ...(usual !== undefined && { shot: round(usual) }),
    changesPerMinute: minutes > 0 ? round(changesSeen / minutes, 1) : 0,
    ...(changesSeen > 0 && { soft: round(soft / changesSeen) }),
    ...(cuts > 0 && { jumps: round(jumps / cuts) }),
    ...(push !== undefined && { push: round(push, 3) }),
    motion: round(Math.min(1, (median(quiet) ?? 0) / 4)),
  };
}
