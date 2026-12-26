"use client";

import { useEffect, useRef } from "react";
import { bayer, fbm, noise2 } from "@/remotion/fx/shapes";
import { hash } from "@/remotion/fx/noise";
import { prefersLessMotion } from "@/store/comfort-store";

/**
 * A night landscape whose hills are a real conversation: every ridge is the loudness of the
 * sample podcast, and the light on them is the playhead moving through it. Drawn on a small
 * grid and dithered to six tones, so it costs a few milliseconds a frame.
 */
interface Props {
  /** Loudness of the recording, one value from 0 to 1 for every 1/30 s. */
  levels: string;
  seconds: number;
  /** Called for every picture with the time under the playhead and where it stands, from 0 to 1. */
  onMove?: (seconds: number, x: number) => void;
  className?: string;
}

const TONES: [number, number, number][] = [[7, 7, 8], [19, 20, 26], [40, 43, 56], [86, 93, 116], [171, 180, 204], [250, 251, 255]];
/** How many seconds of talk fit across the picture. */
const SPAN = 30;
/** Kept in the lower part of the picture, so the sky is free for words. */
const RIDGES = [
  { base: 0.735, height: 0.1, stretch: 0.72, drift: 0.35, dim: 0.55, seed: 5 },
  { base: 0.815, height: 0.14, stretch: 0.86, drift: 0.62, dim: 0.78, seed: 11 },
  { base: 0.92, height: 0.2, stretch: 1, drift: 1, dim: 1, seed: 23 },
  { base: 1.02, height: 0.13, stretch: 1.25, drift: 1.45, dim: 0.62, seed: 31 },
] as const;
/** Where the playhead's line starts. */
export const PLAYHEAD_TOP = 0.655;

/** Loudness as smooth hills: averaged over most of a second, so words merge into phrases. */
function smooth(packed: string): Float32Array {
  const text = atob(packed);
  const raw = Float32Array.from(text, (c) => c.charCodeAt(0) / 255);
  let out = raw;
  for (const radius of [16, 11, 8]) {
    const next = new Float32Array(out.length);
    let sum = 0;
    for (let i = -radius; i < out.length; i++) {
      sum += out[Math.min(out.length - 1, i + radius)] - (i - radius - 1 >= 0 ? out[i - radius - 1] : 0);
      if (i >= 0) next[i] = sum / (radius * 2 + 1);
    }
    out = next;
  }
  return out;
}

export function VoiceHills({ levels, seconds, onMove, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const report = useRef(onMove);
  useEffect(() => {
    report.current = onMove;
  });

  useEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext("2d", { alpha: false })!;
    const voice = smooth(levels);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pointer = { x: 0.62, y: 0, on: 0 };
    let image: ImageData | null = null;
    let columns = 0;
    let rows = 0;
    let raf = 0;
    let visible = true;
    let last = 0;
    let clock = 0;

    const at = (t: number) => {
      const i = ((((t * 30) % voice.length) + voice.length) % voice.length);
      const a = Math.floor(i);
      const b = (a + 1) % voice.length;
      return voice[a] + (voice[b] - voice[a]) * (i - a);
    };

    const draw = (time: number) => {
      if (!image) return;
      const { data } = image;
      const aspect = columns / rows;
      // The playhead crosses the picture slowly while the hills slide beneath it.
      const head = 0.5 + Math.sin(time * 0.07) * 0.3;
      const now = time + 4;
      report.current?.(now % seconds, head);
      const tops = RIDGES.map(() => new Float32Array(columns));
      const lights = RIDGES.map(() => new Float32Array(columns));
      // On a phone the same pool of light covers more of the picture.
      const focus = aspect > 1 ? 2.6 / Math.min(1.6, aspect) : 1.35;
      for (let x = 0; x < columns; x++) {
        const u = x / columns;
        RIDGES.forEach((ridge, k) => {
          const spoken = at(now * ridge.drift + (u - head) * SPAN * Math.min(1, aspect / 1.6) * ridge.stretch + ridge.seed * 7);
          const land = fbm(u * aspect * 1.5 + time * 0.012 * (k + 1) + ridge.seed, ridge.seed, 3);
          tops[k][x] = ridge.base - ridge.height * (0.25 * land + 0.95 * spoken * (0.55 + land * 0.6));
          const near = Math.exp(-(((u - head - (k - 2) * 0.03) * focus) ** 2) * 6);
          const hover = pointer.on * Math.exp(-(((u - pointer.x) * 5) ** 2));
          lights[k][x] = ridge.dim * (0.17 + 0.95 * near + 0.45 * hover + 0.2 * noise2(u * 3 - time * 0.09, ridge.seed + time * 0.03, 9));
        });
      }
      const horizon = 0.72;
      const headColumn = Math.round(head * columns);
      for (let y = 0; y < rows; y++) {
        const v = y / rows;
        for (let x = 0; x < columns; x++) {
          const u = x / columns;
          // The sky carries a glow that rises behind the hills where the playhead is.
          const dx = (u - head) * aspect;
          const dy = (v - horizon) * 1.5;
          const far = Math.sqrt(dx * dx + dy * dy);
          let lit = 0.36 * Math.exp(-far * 3.4) + 0.05 * Math.max(0, Math.sin(far * 17 - time * 0.5)) * Math.exp(-far * 1.9);
          const star = hash(x * 1.7 + y * 91.3);
          if (star > 0.9985 && v < 0.62) lit = 0.35 + 0.5 * noise2(x, time * 0.6, y);
          for (let k = 0; k < RIDGES.length; k++) {
            const depth = v - tops[k][x];
            if (depth < 0) continue;
            const crest = Math.exp(-depth * 46);
            lit = lights[k][x] * (crest * 1.05 + 0.34 * Math.exp(-depth * 11) + 0.09 * Math.max(0, Math.sin(depth * 60 + u * 9 + k * 2)) * Math.exp(-depth * 5));
          }
          if (x === headColumn && v > PLAYHEAD_TOP) lit = 1;
          const level = Math.min(TONES.length - 1, Math.floor(Math.max(0, lit) * (TONES.length - 1) + bayer(x, y)));
          const tone = TONES[level];
          const i = (y * columns + x) * 4;
          data[i] = tone[0];
          data[i + 1] = tone[1];
          data[i + 2] = tone[2];
        }
      }
      context.putImageData(image, 0, 0);
    };

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      if (box.width === 0) return;
      // Three points a dot on a laptop. Bigger screens get bigger dots, not more work.
      const dot = Math.max(3, Math.ceil(Math.sqrt((box.width * box.height) / 210_000)));
      columns = Math.ceil(box.width / dot);
      rows = Math.ceil(box.height / dot);
      canvas.width = columns;
      canvas.height = rows;
      image = context.createImageData(columns, rows);
      image.data.fill(255);
      draw(clock);
    };
    const tick = (stamp: number) => {
      raf = requestAnimationFrame(tick);
      // Twenty-four pictures a second is plenty for something this slow.
      if (stamp - last < 1000 / 25) return;
      clock += Math.min(0.1, (stamp - last) / 1000 || 0);
      last = stamp;
      pointer.on *= 0.985;
      draw(clock);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      if (visible && !document.hidden && !prefersLessMotion()) raf = requestAnimationFrame(tick);
    };
    const move = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      pointer.x = (event.clientX - box.left) / box.width;
      pointer.on = event.clientY < box.bottom ? 1 : 0;
    };

    const watching = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      run();
    });
    const sizing = new ResizeObserver(resize);
    sizing.observe(canvas);
    watching.observe(canvas);
    resize();
    run();
    still.addEventListener("change", run);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      sizing.disconnect();
      watching.disconnect();
      still.removeEventListener("change", run);
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("pointermove", move);
    };
  }, [levels, seconds]);

  return <canvas ref={ref} aria-hidden="true" className={className} style={{ imageRendering: "pixelated" }} />;
}
