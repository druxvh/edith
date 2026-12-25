import "server-only";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { fileSize } from "./media";

/** Serves a file with byte ranges, which browsers need to seek inside a video. */
export async function streamFile(
  request: Request,
  file: string,
  contentType: string,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  const size = await fileSize(file);
  if (size === null) return new Response("Not found", { status: 404 });

  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  };
  const body = (start: number, end: number) =>
    Readable.toWeb(createReadStream(file, { start, end })) as unknown as ReadableStream;

  const range = request.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (!range || (!range[1] && !range[2])) {
    return new Response(size > 0 ? body(0, size - 1) : null, {
      headers: { ...headers, "Content-Length": String(size) },
    });
  }
  // "bytes=-500" asks for the last 500 bytes.
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  return new Response(body(start, end), {
    status: 206,
    headers: {
      ...headers,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1),
    },
  });
}
