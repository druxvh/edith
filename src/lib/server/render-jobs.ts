import "server-only";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { TimelineProject } from "../../types/timeline";
import { ensureDir, RENDER_DIR } from "./media";

export interface RenderJob {
  id: string;
  status: "preparing" | "rendering" | "done" | "error" | "cancelled";
  progress: number;
  file: string;
  error?: string;
  cancel: () => void;
}

/** Kept on globalThis so hot reloads in development do not lose running jobs. */
const store = globalThis as typeof globalThis & {
  __edithJobs?: Map<string, RenderJob>;
  __edithBundle?: Promise<string>;
};
const jobs = (store.__edithJobs ??= new Map());

/** The Remotion bundle takes seconds to build, so production reuses one per process. */
async function bundleComposition(): Promise<string> {
  if (process.env.NODE_ENV === "production" && store.__edithBundle) return store.__edithBundle;
  const { bundle } = await import("@remotion/bundler");
  const pending = bundle({
    entryPoint: path.join(process.cwd(), "src/remotion/index.ts"),
    // The composition loads media over HTTP; copying public/ into the bundle would be wasted work.
    publicDir: null,
  });
  store.__edithBundle = pending;
  pending.catch(() => {
    store.__edithBundle = undefined;
  });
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
    overlays: project.overlays.map((overlay) =>
      overlay.type === "broll_card" && overlay.props.imageSrc
        ? { ...overlay, props: { ...overlay.props, imageSrc: absolute(overlay.props.imageSrc) } }
        : overlay,
    ),
  };
}

export function startRender(project: TimelineProject, origin: string): RenderJob {
  const id = randomUUID();
  let cancelRender: (() => void) | null = null;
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
    const { ensureBrowser, makeCancelSignal, renderMedia, selectComposition } = await import("@remotion/renderer");
    const { cancelSignal, cancel } = makeCancelSignal();
    cancelRender = cancel;
    await ensureDir(RENDER_DIR);
    await ensureBrowser();
    const serveUrl = await bundleComposition();
    if (cancelled()) return;
    const inputProps = { project: withAbsoluteMedia(project, origin) };
    const composition = await selectComposition({ serveUrl, id: "Main", inputProps });
    if (cancelled()) return;
    job.status = "rendering";
    await renderMedia({
      serveUrl,
      composition,
      inputProps,
      codec: "h264",
      outputLocation: job.file,
      cancelSignal,
      onProgress: ({ progress }) => {
        job.progress = progress;
      },
    });
    job.progress = 1;
    job.status = "done";
  })().catch(async (error: unknown) => {
    await rm(job.file, { force: true });
    if (cancelled()) return;
    console.error("Render failed", error);
    job.status = "error";
    job.error = "The render failed. The server log has the details.";
  });

  return job;
}
