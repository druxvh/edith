"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { LOGO, LOGO_ASPECT } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { bayer, noise2 } from "@/remotion/fx/shapes";
import { prefersLessMotion } from "@/store/comfort-store";

const TONES: [number, number, number][] = [[58, 63, 82], [118, 126, 154], [196, 204, 226], [255, 255, 255]];

interface Paint {
  /** Draws the solid shape in white on a clear canvas of this size. */
  shape: (context: CanvasRenderingContext2D, width: number, height: number, element: HTMLElement) => void;
  /** Points on screen for one dot. */
  dot: (element: HTMLElement) => number;
  /** How bright each spot is, from 0 to 1. Both coordinates run from 0 to 1. */
  light: (x: number, y: number, time: number) => number;
  /** Moves a row sideways, in dots, for the moment the shape is cut. */
  slip?: (x: number, y: number, time: number) => number;
}

/** Keeps a dithered copy of a shape on a canvas, and stops while nobody can see it. */
function useDither(paint: Paint) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let mask: Uint8ClampedArray | null = null;
    let image: ImageData | null = null;
    let raf = 0;
    let last = 0;
    let clock = 1.2;
    let visible = false;

    const draw = () => {
      if (!mask || !image) return;
      const { width, height, data } = image;
      data.fill(0);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const from = x - Math.round(paint.slip?.(x / width, y / height, clock) ?? 0);
          if (from < 0 || from >= width || mask[(y * width + from) * 4 + 3] < 118) continue;
          const level = Math.max(0, paint.light(x / width, y / height, clock)) * (TONES.length - 0.4) + bayer(x, y) - 0.5;
          if (level < 0) continue;
          const tone = TONES[Math.min(TONES.length - 1, Math.floor(level))];
          const i = (y * width + x) * 4;
          data[i] = tone[0];
          data[i + 1] = tone[1];
          data[i + 2] = tone[2];
          data[i + 3] = 255;
        }
      }
      context.putImageData(image, 0, 0);
    };
    const resize = () => {
      const box = canvas.getBoundingClientRect();
      if (box.width === 0) return;
      const dot = paint.dot(canvas);
      const width = Math.max(1, Math.round(box.width / dot));
      const height = Math.max(1, Math.round(box.height / dot));
      canvas.width = width;
      canvas.height = height;
      paint.shape(context, width, height, canvas);
      mask = context.getImageData(0, 0, width, height).data;
      image = context.createImageData(width, height);
      draw();
    };
    const tick = (stamp: number) => {
      raf = requestAnimationFrame(tick);
      if (stamp - last < 40) return;
      clock += Math.min(0.1, (stamp - last) / 1000 || 0);
      last = stamp;
      draw();
    };
    const run = () => {
      cancelAnimationFrame(raf);
      if (visible && !document.hidden && !prefersLessMotion()) raf = requestAnimationFrame(tick);
    };
    const watching = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      run();
    });
    const sizing = new ResizeObserver(resize);
    sizing.observe(canvas);
    watching.observe(canvas);
    void document.fonts.ready.then(resize);
    still.addEventListener("change", run);
    document.addEventListener("visibilitychange", run);
    return () => {
      cancelAnimationFrame(raf);
      sizing.disconnect();
      watching.disconnect();
      still.removeEventListener("change", run);
      document.removeEventListener("visibilitychange", run);
    };
  }, [paint]);
  return ref;
}

const sweep = (x: number, y: number, time: number) => 0.5 + 0.5 * Math.sin((x * 1.4 - y * 0.25) * Math.PI - time * 0.9) * 0.9 + (noise2(x * 5 - time * 0.4, y * 3, 2) - 0.5) * 0.5;

const WORD: Paint = {
  shape: (context, width, height, element) => {
    const style = getComputedStyle(element.parentElement!);
    const scale = width / element.getBoundingClientRect().width;
    const size = Number.parseFloat(style.fontSize) * scale;
    context.clearRect(0, 0, width, height);
    context.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    context.letterSpacing = `${Number.parseFloat(style.letterSpacing) * scale || 0}px`;
    context.fillStyle = "#fff";
    context.textBaseline = "alphabetic";
    // The canvas reaches a little past the word on every side, so a cut has somewhere to slip to.
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = context.measureText("x");
    context.fillText(element.dataset.word ?? "", size * 0.12, height / 2 + (up - down) / 2);
  },
  dot: (element) => Math.max(2, Math.round(Number.parseFloat(getComputedStyle(element.parentElement!).fontSize) / 34)),
  light: (x, y, time) => 0.3 + sweep(x, y, time) * 0.8,
  // Every few seconds a slanted blade goes through, and the two halves part for a moment.
  slip: (x, y, time) => {
    const t = time % 5.2;
    if (t > 0.75) return 0;
    const open = Math.sin(Math.min(1, t / 0.75) * Math.PI);
    return (y + (x - 0.5) * 0.16 < 0.52 ? 1 : -1) * open * 3.4;
  },
};

/** A word in the headline, set in dots and cut now and then. Screen readers get plain text. */
export function DitherWord({ children }: { children: string }) {
  const ref = useDither(WORD);
  return (
    <span className="relative inline-block">
      <span className="opacity-0">{children}</span>
      <canvas ref={ref} data-word={children} aria-hidden="true" className="pointer-events-none absolute top-1/2 h-[1.3em] -translate-y-1/2" style={{ left: "-0.12em", width: "calc(100% + 0.24em)", imageRendering: "pixelated" }} />
    </span>
  );
}

const MARK: Paint = {
  shape: (context, width) => {
    const [x, y, w] = LOGO.viewBox.split(" ").map(Number);
    context.save();
    context.scale(width / w, width / w);
    context.translate(-x, -y);
    context.fillStyle = "#fff";
    for (const path of [LOGO.letters, LOGO.dot]) context.fill(new Path2D(path));
    context.restore();
  },
  dot: (element) => Math.max(3, Math.round(element.getBoundingClientRect().width / 330)),
  light: (x, y, time) => (0.24 + sweep(x, y, time * 0.55) * 0.85) * (1.08 - y * 0.95),
};

/** The wordmark as wide as the page, its feet lost in the dark. */
export function DitherMark({ className }: { className?: string }) {
  const ref = useDither(MARK);
  return <canvas ref={ref} aria-hidden="true" className={cn("block w-full", className)} style={{ aspectRatio: LOGO_ASPECT, imageRendering: "pixelated" }} />;
}

/** Fades and lifts its contents in as they scroll into view, once. */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current!;
    const watching = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      element.dataset.seen = "true";
      watching.disconnect();
    }, { rootMargin: "0px 0px -12% 0px" });
    watching.observe(element);
    return () => watching.disconnect();
  }, []);
  return <div ref={ref} className={cn("reveal", className)} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}
