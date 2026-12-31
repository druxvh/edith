import "server-only";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { cpus, totalmem } from "node:os";
import path from "node:path";
import type { Param, RenderOptions, TimelineProject } from "../../types/timeline";
import type { MapKeys } from "../../remotion/maps/keys";
import { DRAWN_BY_CARD, PICTURE_PARAMS } from "../library/pictures";
import { ensureDir, RENDER_DIR } from "./media";

export interface RenderJob {
  id: string;
  status: "preparing" | "rendering" | "done" | "error" | "cancelled";
  progress: number;
  file: string;
  error?: string;
  /** Something to know about a video that was made all the same. */
  note?: string;
  cancel: () => void;
}

/** Kept on globalThis so hot reloads in development do not lose running jobs. */
const store = globalThis as typeof globalThis & {
  __edithJobs?: Map<string, RenderJob>;
  __edithBundle?: Promise<string>;
};
const jobs = (store.__edithJobs ??= new Map());

/**
 * The Remotion bundle takes seconds to build, so production keeps one per process. In development
 * it is only shared while it is being made, and the next export sees the latest code. Two at once
 * would write the same cache and damage it, which makes every export after that start slowly.
 */
function bundleComposition(): Promise<string> {
  if (store.__edithBundle) return store.__edithBundle;
  const forget = () => {
    store.__edithBundle = undefined;
  };
  const pending = import("@remotion/bundler").then(({ bundle }) =>
    bundle({
      entryPoint: path.join(process.cwd(), "src/remotion/index.ts"),
      // The composition loads media over HTTP; copying public/ into the bundle would be wasted work.
      publicDir: null,
    }),
  );
  store.__edithBundle = pending;
  pending.then(process.env.NODE_ENV === "production" ? () => undefined : forget, forget);
  return pending;
}

export const getRenderJob = (id: string) => jobs.get(id);

export function hasActiveRender(): boolean {
  return [...jobs.values()].some((job) => job.status === "preparing" || job.status === "rendering");
}

/** Media paths are relative to the app; the headless browser needs full URLs. */
function withAbsoluteMedia(project: TimelineProject, origin: string): TimelineProject {
  const absolute = (src: string) => (src.startsWith("/") ? new URL(src, origin).toString() : src);
  return {
    ...project,
    aRollSrc: project.aRollSrc && absolute(project.aRollSrc),
    overlays: project.overlays.map((overlay) => {
      if (overlay.type === "broll_card" && overlay.props.imageSrc) return { ...overlay, props: { ...overlay.props, imageSrc: absolute(overlay.props.imageSrc) } };
      if (overlay.type === "media" && overlay.props.src) return { ...overlay, props: { ...overlay.props, src: absolute(overlay.props.src) } };
      if (overlay.type === "motion") {
        const pictures = PICTURE_PARAMS[overlay.props.kind] ?? [];
        const located = (value: Param): Param => (typeof value === "string" ? absolute(value) : Array.isArray(value) && value.every((item) => typeof item === "string") ? value.map(absolute) : value);
        const params = Object.fromEntries(Object.entries(overlay.props.params).map(([key, value]) => [key, pictures.includes(key) ? located(value) : value]));
        return { ...overlay, props: { ...overlay.props, params } };
      }
      return overlay;
    }),
    transitions: project.transitions.map((transition) => (transition.image ? { ...transition, image: absolute(transition.image) } : transition)),
    audio: project.audio?.map((sound) => ({ ...sound, src: absolute(sound.src), ...(sound.turns && { turns: sound.turns.map((track) => ({ ...track, src: absolute(track.src) })) }) })),
  };
}

/** Lower `crf` is better quality and a bigger file. A slower preset packs the same quality smaller. */
const ENCODING = {
  draft: { crf: 28, x264Preset: "ultrafast" },
  standard: { crf: 20, x264Preset: "veryfast" },
  high: { crf: 15, x264Preset: "medium" },
} as const satisfies Record<RenderOptions["quality"], object>;
/** Frames drawn at once: most of the processor, with a gigabyte and a half for each. */
const concurrency = Math.max(1, Math.min(Math.ceil(cpus().length * 0.75), Math.floor(totalmem() / 1.6e9)));
/** Left alone, decoded footage fills half of the memory, and a long export slows to a crawl on a small computer. */
const offthreadVideoCacheSizeInBytes = Math.round(Math.min(1e9, Math.max(2.5e8, totalmem() / 20)));

/** H.264 needs even sides, so the size is nudged to the nearest scale that gives them. */
function scaleFor(project: TimelineProject, shortSide: number): number {
  const side = Math.min(project.width, project.height);
  for (let wanted = shortSide; wanted < shortSide + 40; wanted += 2) {
    const scale = wanted / side;
    if (Math.round(project.width * scale) % 2 === 0 && Math.round(project.height * scale) % 2 === 0) return scale;
  }
  return 1;
}

/**
 * A long video is made in parts of this many seconds and put together at the end. A small computer that
 * runs out of memory then loses one part, which is made again, and not everything it has done so far.
 */
const PART_SECONDS = 30;
/** Fewer frames at once each time, because it is nearly always memory that a part has failed for. */
const TRIES = [concurrency, Math.max(1, Math.floor(concurrency / 2)), 1];

/** Where each part begins and ends, both frames included. All are the same length, and the last a little shorter, or the sound would not join up. */
export function partsOf(durationInFrames: number, fps: number): [first: number, last: number][] {
  const most = PART_SECONDS * fps;
  if (durationInFrames <= most * 1.5) return [[0, durationInFrames - 1]];
  const count = Math.ceil(durationInFrames / most);
  const length = Math.ceil(durationInFrames / count);
  return Array.from({ length: count }, (_, i) => [i * length, Math.min(durationInFrames, (i + 1) * length) - 1]);
}

/** A frame may take its time on a computer that is busy with other things. */
const PATIENCE_MS = 180_000;

/**
 * Where the parts of an export are kept, named after everything that decides what they look like. One that
 * broke off, because the computer went to sleep or ran out of memory, goes on where it stopped when it is started again.
 */
async function partsDirFor(project: TimelineProject, options: RenderOptions, sharp: boolean): Promise<string> {
  // While the code is being worked on, parts made a moment ago may already be out of date.
  const version = process.env.NODE_ENV === "production" ? await readFile(path.join(/* turbopackIgnore: true */ process.cwd(), ".next", "BUILD_ID"), "utf8").catch(() => randomUUID()) : randomUUID();
  return path.join(/* turbopackIgnore: true */ RENDER_DIR, `parts-${createHash("sha256").update(JSON.stringify([version, project, options, sharp])).digest("hex").slice(0, 24)}`);
}
const there = (file: string) => stat(file).then((found) => found.size > 0, () => false);
/** Parts nobody has come back for in two days. */
async function clearOldParts(): Promise<void> {
  const names = await readdir(RENDER_DIR).catch(() => []);
  await Promise.all(names.filter((name) => name.startsWith("parts-")).map(async (name) => {
    const dir = path.join(/* turbopackIgnore: true */ RENDER_DIR, name);
    const found = await stat(dir).catch(() => null);
    if (found && Date.now() - found.mtimeMs > 2 * 86_400_000) await rm(dir, { recursive: true, force: true });
  }));
}

/** Keeps a Mac from falling asleep in the middle of an export. Returns what lets it sleep again. */
function stayAwake(): () => void {
  if (process.platform !== "darwin") return () => undefined;
  // Ends by itself with this process, whatever happens.
  const keeper = spawn("/usr/bin/caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" });
  keeper.on("error", () => undefined);
  return () => void keeper.kill();
}

/** Whether something in a video needs the graphics card, such as a map. */
const needsCard = (project: TimelineProject) => project.overlays.some((o) => o.type === "motion" && DRAWN_BY_CARD.has(o.props.kind));
const CARDS = ["angle", "angle-egl", "egl", "swangle", "swiftshader", "vulkan"] as const;
/** How the browser reaches the graphics card. A server without one draws with the processor, which is slower and looks the same. */
const chromium = (project: TimelineProject) => {
  const wanted = CARDS.find((card) => card === process.env.EDITH_GL);
  return needsCard(project) ? { chromiumOptions: { gl: wanted ?? (process.platform === "linux" ? ("swangle" as const) : ("angle" as const)) } } : {};
};
/** Every page of a map keeps the ground it has seen, so there are fewer of them. */
const PAGES_WITH_MAPS = 3;

/** One frame as a PNG at full size. */
export async function renderFrame(project: TimelineProject, frame: number, origin: string, maps: MapKeys = {}): Promise<Buffer> {
  const { ensureBrowser, renderStill, selectComposition } = await import("@remotion/renderer");
  await ensureBrowser();
  const serveUrl = await bundleComposition();
  const inputProps = { project: withAbsoluteMedia(project, origin), maps };
  const composition = await selectComposition({ serveUrl, id: "Main", inputProps });
  const { buffer } = await renderStill({ serveUrl, composition, inputProps, frame, imageFormat: "png", timeoutInMilliseconds: PATIENCE_MS, ...chromium(project) });
  if (!buffer) throw new Error("The renderer returned no picture");
  return buffer;
}

export function startRender(project: TimelineProject, origin: string, options: RenderOptions, maps: MapKeys = {}): RenderJob {
  const id = randomUUID();
  let cancelRender: (() => void) | null = null;
  let partsDir = "";
  let finished = 0;
  const sleepAgain = stayAwake();
  const job: RenderJob = {
    id,
    status: "preparing",
    progress: 0,
    file: path.join(RENDER_DIR, `${id}.mp4`),
    cancel: () => {
      if (job.status === "done" || job.status === "error") return;
      job.status = "cancelled";
      cancelRender?.();
    },
  };
  jobs.set(id, job);
  const cancelled = () => job.status === "cancelled";

  void (async () => {
    const { combineChunks, ensureBrowser, makeCancelSignal, renderMedia, selectComposition } = await import("@remotion/renderer");
    const { cancelSignal, cancel } = makeCancelSignal();
    cancelRender = cancel;
    await ensureDir(RENDER_DIR);
    await clearOldParts();
    await ensureBrowser();
    const serveUrl = await bundleComposition();
    if (cancelled()) return;
    const inputProps = { project: withAbsoluteMedia(project, origin), maps };
    const composition = await selectComposition({ serveUrl, id: "Main", inputProps });
    if (cancelled()) return;
    job.status = "rendering";
    const { durationInFrames, fps } = composition;
    const parts = partsOf(durationInFrames, fps);
    const whole = parts.length === 1;
    // Players take video of this size to be in the colours of HD. Without saying so, an orange came out as another orange.
    const settings = { serveUrl, composition, inputProps, colorSpace: "bt709" as const, timeoutInMilliseconds: PATIENCE_MS, ...chromium(project), onBrowserLog: ({ text }: { text: string }) => { if (text.includes("Part of the map did not arrive")) job.note = "Some of the map could not be loaded in time. Check the connection and export again if you can see it."; }, ...ENCODING[options.quality], offthreadVideoCacheSizeInBytes, scale: scaleFor(project, options.shortSide), cancelSignal };
    if (!whole) {
      partsDir = await partsDirFor(project, options, Boolean(maps.maptiler));
      await ensureDir(partsDir);
    }
    const place = (i: number | string, extension: string) => path.join(/* turbopackIgnore: true */ partsDir, `${i}.${extension}`);
    for (const [i, frameRange] of parts.entries()) {
      // The picture is put in its place last, so where that is, the part is whole.
      if (!whole && (await there(place(i, "ts")))) {
        finished += 1;
        job.progress = (finished / parts.length) * 0.98;
        continue;
      }
      for (const [attempt, at] of TRIES.entries()) {
        try {
          await renderMedia({
            ...settings,
            concurrency: needsCard(project) ? Math.min(at, PAGES_WITH_MAPS) : at,
            // What each part needs so that its picture and its sound can be put behind the one before.
            ...(whole ? { codec: "h264", outputLocation: job.file } : { codec: "h264-ts", outputLocation: place(`new-${i}`, "ts"), separateAudioTo: place(`new-${i}`, "aac"), audioCodec: "aac", forSeamlessAacConcatenation: true, enforceAudioTrack: true, numberOfGifLoops: null, compositionStart: 0, frameRange }),
            onProgress: ({ progress }) => {
              job.progress = Math.max(job.progress, ((i + progress) / parts.length) * (whole ? 1 : 0.98));
            },
          });
          if (!whole) for (const extension of ["aac", "ts"]) await rename(place(`new-${i}`, extension), place(i, extension));
          finished += 1;
          break;
        } catch (error) {
          if (cancelled() || attempt === TRIES.length - 1) throw error;
          console.warn(`Part ${i + 1} of ${parts.length} failed and is made again`, error instanceof Error ? error.message : error);
          // A moment for the memory of what has just stopped to be given back.
          await new Promise((resolve) => setTimeout(resolve, 3000));
        }
      }
    }
    if (!whole) {
      await combineChunks({
        outputLocation: job.file, codec: "h264", audioCodec: "aac", fps, preferLossless: false, cancelSignal,
        videoFiles: parts.map((_, i) => place(i, "ts")), audioFiles: parts.map((_, i) => place(i, "aac")),
        framesPerChunk: parts[0][1] + 1, compositionDurationInFrames: durationInFrames,
      }).catch((error: unknown) => {
        // Parts that do not fit together would not do so the next time either.
        finished = 0;
        throw error;
      });
      await rm(partsDir, { recursive: true, force: true });
    }
    job.progress = 1;
    job.status = "done";
  })().catch(async (error: unknown) => {
    await rm(job.file, { force: true });
    if (partsDir && (cancelled() || finished === 0)) await rm(partsDir, { recursive: true, force: true });
    if (cancelled()) return;
    console.error("Render failed", error);
    job.status = "error";
    job.error = partsDir && finished > 0 ? `The export broke off at ${Math.round(job.progress * 100)}%. Start it again and it goes on from there.` : "The render failed. The server log has the details.";
  }).finally(sleepAgain);

  return job;
}
