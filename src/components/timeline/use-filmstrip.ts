import { useEffect, useState } from "react";

export const THUMB = { width: 64, height: 36 } as const;
const COUNT = 48;

export interface Filmstrip {
  url: string;
  count: number;
}

const cache = new Map<string, Filmstrip>();

/** Samples the source video into one sprite. Purely decorative, so any failure just leaves plain clips. */
async function buildFilmstrip(src: string, signal: AbortSignal): Promise<Filmstrip | null> {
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
    for (let i = 0; i < COUNT; i++) {
      const seeked = next("seeked");
      video.currentTime = ((i + 0.5) / COUNT) * video.duration;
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
    return blob && { url: URL.createObjectURL(blob), count: COUNT };
  } catch {
    return null;
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

export function useFilmstrip(src: string): Filmstrip | null {
  const [strip, setStrip] = useState<{ src: string; strip: Filmstrip } | null>(null);
  useEffect(() => {
    if (!src || cache.has(src)) return;
    const controller = new AbortController();
    void buildFilmstrip(src, controller.signal).then((built) => {
      if (!built) return;
      cache.set(src, built);
      if (!controller.signal.aborted) setStrip({ src, strip: built });
    });
    return () => controller.abort();
  }, [src]);
  return cache.get(src) ?? (strip?.src === src ? strip.strip : null);
}
