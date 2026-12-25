import "server-only";

/** Enough for tiny pictures of a very long clip. */
const MOST_BYTES = 512 * 1024 * 1024;

/** Runs the ffmpeg or ffprobe that comes with Remotion and hands back what it prints, untouched. */
export async function runMediaTool(bin: "ffmpeg" | "ffprobe", args: string[], signal?: AbortSignal): Promise<Buffer> {
  const { RenderInternals } = await import("@remotion/renderer");
  signal?.throwIfAborted();
  // Without an encoding the output stays bytes. A last byte that looks like a line break is part of a picture.
  const options = { encoding: null, maxBuffer: MOST_BYTES, stripFinalNewline: false } as unknown as Parameters<typeof RenderInternals.callFf>[0]["options"];
  const task = RenderInternals.callFf({ bin, args, indent: false, logLevel: "error", binariesDirectory: null, cancelSignal: undefined, options });
  const stop = () => task.kill();
  signal?.addEventListener("abort", stop, { once: true });
  try {
    return (await task).stdout as unknown as Buffer;
  } finally {
    signal?.removeEventListener("abort", stop);
  }
}
