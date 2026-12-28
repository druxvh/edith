import { useEffect, useState } from "react";
import { LOUDNESS_RATE, unpackLoudness } from "@/lib/edl/loudness";

/** Loudest sample in each slice of a file. Used for waveforms and for the level meter. */
export const PEAKS_PER_SECOND = 60;
const RATE = 8000;
/** Decoding needs the whole file in memory, so very large uploads go without a waveform. */
const MAX_BYTES = 250 * 1024 * 1024;

/** A waveform of sorts from the loudness that was measured on the server. */
export function peaksFromLoudness(packed: string): Float32Array {
  const levels = unpackLoudness(packed);
  const each = PEAKS_PER_SECOND / LOUDNESS_RATE;
  return Float32Array.from({ length: levels.length * each }, (_, i) => (levels[Math.floor(i / each)] / 255) ** 2 * 0.7);
}

const cache = new Map<string, Float32Array | null>();
const loading = new Map<string, Promise<Float32Array | null>>();

export const peaksFor = (src: string) => cache.get(src) ?? null;

async function load(src: string): Promise<Float32Array | null> {
  try {
    const response = await fetch(src);
    if (!response.ok || Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) {
      await response.body?.cancel();
      return null;
    }
    const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await response.arrayBuffer());
    const samples = buffer.getChannelData(0);
    const slice = RATE / PEAKS_PER_SECOND;
    const peaks = new Float32Array(Math.ceil(samples.length / slice));
    for (let i = 0; i < peaks.length; i++) {
      let peak = 0;
      const end = Math.min(samples.length, Math.floor((i + 1) * slice));
      for (let k = Math.floor(i * slice); k < end; k++) peak = Math.max(peak, Math.abs(samples[k]));
      peaks[i] = peak;
    }
    return peaks;
  } catch {
    // A clip with no sound cannot be decoded either. It simply shows no waveform.
    return null;
  }
}

export function useWaveform(src: string): Float32Array | null {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!src || cache.has(src)) return;
    let live = true;
    const pending = loading.get(src) ?? load(src);
    loading.set(src, pending);
    void pending.then((peaks) => {
      cache.set(src, peaks);
      loading.delete(src);
      if (live) refresh((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [src]);
  return cache.get(src) ?? null;
}
