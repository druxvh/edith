import "server-only";

type Tool = "ffmpeg" | "ffprobe";

/** Starts the ffmpeg or ffprobe that comes with Remotion. What it prints stays bytes. */
async function start(bin: Tool, args: string[], signal: AbortSignal | undefined, streaming: boolean) {
  const { RenderInternals } = await import("@remotion/renderer");
  signal?.throwIfAborted();
  // A last byte that looks like a line break is part of a picture, so nothing is trimmed.
  const options = { encoding: null, stripFinalNewline: false, buffer: !streaming, maxBuffer: 256 * 1024 * 1024 } as unknown as Parameters<typeof RenderInternals.callFf>[0]["options"];
  const task = RenderInternals.callFf({ bin, args, indent: false, logLevel: "error", binariesDirectory: null, cancelSignal: undefined, options });
  const stop = () => task.kill();
  signal?.addEventListener("abort", stop, { once: true });
  return { task, done: () => signal?.removeEventListener("abort", stop) };
}

export async function runMediaTool(bin: Tool, args: string[], signal?: AbortSignal): Promise<Buffer> {
  const { task, done } = await start(bin, args, signal, false);
  try {
    return (await task).stdout as unknown as Buffer;
  } finally {
    done();
  }
}

/** Hands over what ffmpeg prints in pieces of one size, so a long clip never has to fit in memory. */
export async function eachPiece(args: string[], bytes: number, take: (piece: Buffer, index: number) => void, signal?: AbortSignal): Promise<void> {
  const { task, done } = await start("ffmpeg", args, signal, true);
  // Handled at the end. Until then a failure must not count as nobody caring.
  task.catch(() => undefined);
  try {
    let rest: Buffer = Buffer.alloc(0);
    let index = 0;
    for await (const chunk of task.stdout as AsyncIterable<Buffer>) {
      rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
      let from = 0;
      for (; from + bytes <= rest.length; from += bytes) take(rest.subarray(from, from + bytes), index++);
      rest = rest.subarray(from);
    }
    await task;
  } finally {
    done();
  }
}
