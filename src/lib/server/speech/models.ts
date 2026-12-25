import "server-only";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { SPEECH_MODEL_IDS, SPEECH_MODELS, type SpeechModelId, type SpeechStatus } from "../../speech";
import { localModelsAllowed } from "../llm";
import { DATA_DIR } from "../media";

export const MODEL_DIR = path.join(DATA_DIR, "models");
export const modelPath = (id: SpeechModelId) => path.join(MODEL_DIR, id);
const SOURCE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/";

interface Download {
  progress: number;
  step: "download" | "unpack";
  error: string | null;
  abort: AbortController;
}
/** On globalThis, so a hot reload in development does not lose a running download. */
const store = globalThis as typeof globalThis & { __edithSpeech?: Map<SpeechModelId, Download> };
const downloads = (store.__edithSpeech ??= new Map());

export async function isInstalled(id: SpeechModelId): Promise<boolean> {
  const files = await readdir(modelPath(id)).catch(() => [] as string[]);
  return ["encoder.int8.onnx", "tokens.txt"].every((name) => files.includes(name));
}

export async function speechStatus(): Promise<SpeechStatus> {
  const entries = await Promise.all(
    SPEECH_MODEL_IDS.map(async (id) => {
      const download = downloads.get(id);
      const running = download && !download.error;
      return [id, { installed: !running && (await isInstalled(id)), progress: running ? download.progress : null, step: running ? download.step : null, error: download?.error ?? null }] as const;
    }),
  );
  return { allowed: localModelsAllowed(), models: Object.fromEntries(entries) as SpeechStatus["models"] };
}

const run = (command: string, args: string[], signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { signal, stdio: ["ignore", "ignore", "pipe"] });
    let complaint = "";
    child.stderr.on("data", (chunk) => (complaint = (complaint + chunk).slice(-400)));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(complaint || `${command} stopped with code ${code}`))));
  });

async function checksum(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

async function fetchModel(id: SpeechModelId, job: Download): Promise<void> {
  const { archive, sha256, megabytes } = SPEECH_MODELS[id];
  const { signal } = job.abort;
  const work = path.join(MODEL_DIR, `.${id}-${Date.now()}`);
  await mkdir(work, { recursive: true });
  try {
    const file = path.join(work, "model.tar.bz2");
    const response = await fetch(SOURCE + archive, { signal, headers: { "User-Agent": "edith" } });
    if (!response.ok || !response.body) throw new Error(`The download site answered ${response.status}`);
    const total = Number(response.headers.get("content-length")) || megabytes * 1e6;
    let received = 0;
    const count = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        received += chunk.length;
        job.progress = Math.min(1, received / total);
        done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), count, createWriteStream(file), { signal });
    job.step = "unpack";
    // Nothing is opened until it is exactly the file that was tested.
    if ((await checksum(file)) !== sha256) throw new Error("The download arrived damaged");
    const unpacked = path.join(work, "files");
    await mkdir(unpacked);
    await run("tar", ["-xjf", file, "-C", unpacked], signal);
    // The files sit a folder or two down, and not at the same depth in every archive.
    const home = (await readdir(unpacked, { recursive: true, withFileTypes: true })).find((entry) => entry.name === "tokens.txt")?.parentPath;
    if (!home) throw new Error("The download did not contain a model");
    await rm(path.join(home, "test_wavs"), { recursive: true, force: true });
    await rm(modelPath(id), { recursive: true, force: true });
    await rename(home, modelPath(id));
    if (!(await isInstalled(id))) throw new Error("The model is missing some of its files");
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export function startDownload(id: SpeechModelId): void {
  const running = downloads.get(id);
  if (running && !running.error) return;
  const job: Download = { progress: 0, step: "download", error: null, abort: new AbortController() };
  downloads.set(id, job);
  fetchModel(id, job)
    .then(() => downloads.delete(id))
    .catch((error: unknown) => {
      if (job.abort.signal.aborted) {
        downloads.delete(id);
        return;
      }
      console.error("Speech model download failed", error);
      job.error = `${error instanceof Error ? error.message : "The download stopped"}. Check your connection and try again.`;
    });
}
export const cancelDownload = (id: SpeechModelId) => downloads.get(id)?.abort.abort();

export async function removeModel(id: SpeechModelId): Promise<void> {
  cancelDownload(id);
  downloads.delete(id);
  await rm(modelPath(id), { recursive: true, force: true });
}

/** Rough free space check is left to the system: a full disk fails the download with its own message. */
export const modelBytes = async (id: SpeechModelId) => (await stat(path.join(modelPath(id), "encoder.int8.onnx")).catch(() => null))?.size ?? 0;
