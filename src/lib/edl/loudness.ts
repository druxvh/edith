import type { ARollSegment } from "../../types/timeline";
import { segmentAt, timelineToSource } from "./segments";

/**
 * Loudness of the recording, one byte for every 1/30 s, packed as base64 so an hour of speech
 * takes about 140 kB. Graphics that move with the voice read it; nothing else needs the sound.
 */
export const LOUDNESS_RATE = 30;

export function packLoudness(levels: ArrayLike<number>): string {
  let text = "";
  for (let i = 0; i < levels.length; i++) text += String.fromCharCode(Math.round(Math.min(1, Math.max(0, levels[i])) * 255));
  return btoa(text);
}
export function unpackLoudness(packed: string): Uint8Array {
  const text = atob(packed);
  const levels = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) levels[i] = text.charCodeAt(i);
  return levels;
}

/** Turns raw samples into even, eye-friendly levels: quiet rooms and loud studios both use the whole range. */
export function measureLoudness(samples: Float32Array, sampleRate: number): Float32Array {
  const size = sampleRate / LOUDNESS_RATE;
  const count = Math.floor(samples.length / size);
  const levels = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const from = Math.floor(i * size);
    const to = Math.floor((i + 1) * size);
    let sum = 0;
    for (let k = from; k < to; k++) sum += samples[k] * samples[k];
    levels[i] = Math.sqrt(sum / Math.max(1, to - from));
  }
  const sorted = Float32Array.from(levels).sort();
  const floor = sorted[Math.floor(count * 0.1)] ?? 0;
  const top = sorted[Math.floor(count * 0.985)] ?? 1;
  const range = Math.max(0.002, top - floor);
  return levels.map((level) => Math.min(1, Math.max(0, (level - floor) / range)) ** 0.7);
}

/** Loudness by timeline frame, following every cut, move and change of speed. */
export function timelineLevels(packed: string, segments: ARollSegment[], fps: number): (frame: number) => number {
  const levels = unpackLoudness(packed);
  return (frame) => {
    const segment = segmentAt(segments, frame);
    if (!segment) return 0;
    const at = Math.floor((timelineToSource(segments, frame) / fps) * LOUDNESS_RATE);
    return ((levels[at] ?? 0) / 255) * Math.min(1.5, segment.volume ?? 1);
  };
}
