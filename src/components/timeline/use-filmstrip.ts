import { useEffect, useRef, useState } from "react";
import { sourceEnd } from "@/lib/edl/segments";
import type { TimelineProject } from "@/types/timeline";

export const THUMB = { width: 64, height: 36 } as const;
const COUNT = 48;

export interface Filmstrip {
  url: string;
  count: number;
  /** Second of the recording each picture was taken at, in order. */
  at: number[];
}

/** Which picture is closest to a moment of the recording. */
export function pictureAt({ at }: Filmstrip, seconds: number): number {
  let [low, high] = [0, at.length - 1];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (at[middle] < seconds) low = middle + 1;
    else high = middle;
  }
  return low > 0 && seconds - at[low - 1] < at[low] - seconds ? low - 1 : low;
}

const cache = new Map<string, Filmstrip>();

/** Samples the source video into one sprite. Purely decorative, so any failure just leaves plain clips. */
async function buildFilmstrip(src: string, moments: (length: number) => number[], signal: AbortSignal): Promise<Filmstrip | null> {
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.src = src;
  const next = (event: string) =>
    new Promise<void>((resolve, reject) => {
      const stop = () => reject(new Error("Filmstrip stopped"));
      video.addEventListener(event, () => resolve(), { once: true });
      video.addEventListener("error", stop, { once: true });
      signal.addEventListener("abort", stop, { once: true });
    });
  try {
    await next("loadeddata");
    const canvas = document.createElement("canvas");
    const ratio = 2;
    canvas.width = THUMB.width * COUNT * ratio;
    canvas.height = THUMB.height * ratio;
    const context = canvas.getContext("2d");
    if (!context || !video.videoWidth) return null;
    // Cover, matching how the composition crops the picture.
    const scale = Math.max(THUMB.width / video.videoWidth, THUMB.height / video.videoHeight) * ratio;
    const width = video.videoWidth * scale;
    const height = video.videoHeight * scale;
    const at = moments(video.duration);
    for (let i = 0; i < COUNT; i++) {
      const seeked = next("seeked");
      video.currentTime = at[i];
      await seeked;
      const x = i * THUMB.width * ratio;
      context.save();
      context.beginPath();
      context.rect(x, 0, THUMB.width * ratio, canvas.height);
      context.clip();
      context.drawImage(video, x + (THUMB.width * ratio - width) / 2, (canvas.height - height) * 0.35, width, height);
      context.restore();
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72));
    return blob && { url: URL.createObjectURL(blob), count: COUNT, at };
  } catch {
    return null;
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

/**
 * Pictures from all over the recording, or, when only a little of a long one is used, from the
 * pieces that are. Five minutes out of four hours would otherwise all wear the same picture.
 */
export function momentsOf(kept: { from: number; to: number }[], length: number): number[] {
  const total = kept.reduce((sum, { from, to }) => sum + to - from, 0);
  if (total <= 0 || total > length * 0.5) return Array.from({ length: COUNT }, (_, i) => ((i + 0.5) / COUNT) * length);
  const pieces = [...kept].sort((a, b) => a.from - b.from);
  return Array.from({ length: COUNT }, (_, i) => {
    let left = ((i + 0.5) / COUNT) * total;
    for (const { from, to } of pieces) {
      if (left <= to - from) return from + left;
      left -= to - from;
    }
    return pieces.at(-1)!.to;
  });
}

/** The stretches of the recording a video uses, in seconds. */
export const keptOf = ({ aRollSegments, fps }: Pick<TimelineProject, "aRollSegments" | "fps">) => aRollSegments.filter((s) => !s.still).map((s) => ({ from: s.sourceStartFrame / fps, to: sourceEnd(s) / fps }));

export function useFilmstrip(src: string, kept: () => { from: number; to: number }[]): Filmstrip | null {
  const [strip, setStrip] = useState<{ src: string; strip: Filmstrip } | null>(null);
  const pieces = useRef(kept);
  useEffect(() => {
    pieces.current = kept;
  });
  useEffect(() => {
    if (!src || cache.has(src)) return;
    const controller = new AbortController();
    void buildFilmstrip(src, (length) => momentsOf(pieces.current(), length), controller.signal).then((built) => {
      if (!built) return;
      cache.set(src, built);
      if (!controller.signal.aborted) setStrip({ src, strip: built });
    });
    return () => controller.abort();
  }, [src]);
  return cache.get(src) ?? (strip?.src === src ? strip.strip : null);
}
