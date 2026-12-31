import "server-only";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import type { TranscriptWord } from "../../../types/timeline";
import { evenLevels, LOUDNESS_RATE, packLoudness } from "../../edl/loudness";
import { isFillerWord } from "../../fillers";
import { spokenNumbers } from "../../numbers";
import type { SpeechModelId } from "../../speech";
import { DATA_DIR, ensureDir } from "../media";
import { modelPath } from "./models";
import { NO_TAGS, soundStart } from "./wav";

const WORK = path.join(DATA_DIR, "tmp");
export const RATE = 16000;

/** Pulls the sound out of an upload as 16 kHz mono, which is what speech models want. Null when there is none. */
export async function extractSound(file: string, signal?: AbortSignal): Promise<string | null> {
  const { RenderInternals } = await import("@remotion/renderer");
  await ensureDir(WORK);
  const wav = path.join(WORK, `${randomUUID()}.wav`);
  const task = RenderInternals.callFf({ bin: "ffmpeg", args: ["-y", "-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", String(RATE), "-c:a", "pcm_s16le", ...NO_TAGS, wav], indent: false, logLevel: "error", binariesDirectory: null, cancelSignal: undefined });
  const stop = () => task.kill();
  signal?.addEventListener("abort", stop, { once: true });
  try {
    await task;
    return existsSync(wav) ? wav : null;
  } catch (error) {
    await rm(wav, { force: true });
    if (signal?.aborted) throw error;
    // A clip without an audio track makes ffmpeg fail, and that is not worth stopping an edit for.
    return null;
  } finally {
    signal?.removeEventListener("abort", stop);
  }
}

/** How loud the recording is, 30 times a second. Read bit by bit: four hours of sound would not fit in a small computer. */
export async function soundLevels(wav: string): Promise<string> {
  const levels: number[] = [];
  const size = RATE / LOUDNESS_RATE;
  let [sum, taken, next] = [0, 0, size];
  let skip = -1;
  let odd: number | null = null;
  for await (const piece of createReadStream(wav, { highWaterMark: 1 << 20 }) as AsyncIterable<Buffer>) {
    let at = 0;
    if (skip === -1) {
      at = soundStart(piece) ?? 44;
      skip = 0;
    }
    if (odd !== null && at < piece.length) {
      const sample = ((piece[at] << 8) | odd) << 16 >> 16;
      sum += (sample / 32768) ** 2;
      taken += 1;
      at += 1;
      odd = null;
    }
    for (; at + 1 < piece.length; at += 2) {
      if (taken >= next) {
        levels.push(Math.sqrt(sum / size));
        [sum, next] = [0, next + size];
      }
      sum += (piece.readInt16LE(at) / 32768) ** 2;
      taken += 1;
    }
    if (at < piece.length) odd = piece[at];
  }
  return packLoudness(evenLevels(Float32Array.from(levels)));
}

const LineSchema = z.union([
  z.object({ progress: z.number() }),
  z.object({ words: z.array(z.object({ word: z.string(), start: z.number(), end: z.number() })) }),
  z.object({ error: z.string() }),
]);

/** One recording at a time: two models in memory would push an 8 GB computer into swapping. */
const store = globalThis as typeof globalThis & { __edithListening?: Promise<unknown> };

export async function listen(wav: string, model: SpeechModelId, options: { signal?: AbortSignal; onProgress?: (share: number) => void }): Promise<TranscriptWord[]> {
  const turn = (store.__edithListening ?? Promise.resolve()).catch(() => undefined).then(() => runWorker(wav, model, options));
  store.__edithListening = turn;
  return turn;
}

function runWorker(wav: string, model: SpeechModelId, { signal, onProgress }: { signal?: AbortSignal; onProgress?: (share: number) => void }): Promise<TranscriptWord[]> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    // Half the cores leaves the computer usable, and more than six stops helping.
    const threads = Math.max(2, Math.min(6, Math.floor(os.cpus().length / 2)));
    const libraries = path.join(process.cwd(), "node_modules", `sherpa-onnx-${process.platform === "win32" ? "win" : process.platform}-${process.arch}`);
    const child = spawn(process.execPath, [path.join(process.cwd(), "scripts", "speech-worker.mjs"), JSON.stringify({ wav, dir: modelPath(model), threads })], {
      signal,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, LD_LIBRARY_PATH: [libraries, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") },
    });
    let words: TranscriptWord[] | null = null;
    let problem = "";
    let complaint = "";
    child.stderr.on("data", (chunk) => (complaint = (complaint + chunk).slice(-2000)));
    createInterface({ input: child.stdout }).on("line", (line) => {
      const parsed = LineSchema.safeParse(JSON.parse(line));
      if (!parsed.success) return;
      if ("progress" in parsed.data) onProgress?.(parsed.data.progress);
      else if ("error" in parsed.data) problem = parsed.data.error;
      else words = parsed.data.words.map((w) => ({ ...w, confidence: 1, isFiller: isFillerWord(w.word) }));
    });
    child.on("error", (error) => reject(signal?.aborted ? new DOMException("Cancelled", "AbortError") : error));
    child.on("close", () => {
      if (words) return resolve(spokenNumbers(words));
      if (complaint) console.error("Speech worker:", complaint);
      reject(new Error(problem || "The speech model stopped unexpectedly. If memory is short, try the smaller model in Settings."));
    });
  });
}
