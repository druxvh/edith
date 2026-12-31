import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, type WriteStream } from "node:fs";
import { readdir, rename, rm, stat, truncate } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import path from "node:path";
import { apiError, ensureDir, extensionFor, fileSize, MEDIA_ROUTE, UPLOAD_DIR } from "@/lib/server/media";
import { own } from "@/lib/server/own";

const MB = 1024 * 1024;
/** A four-hour podcast in Full HD is a few gigabytes, and it only goes from one folder of this computer to another. */
const LIMITS = { video: 8192 * MB, audio: 300 * MB, image: 20 * MB };

class TooLarge extends Error {}

/** Named after what is in it: the same recording brought in twice is stored, and listened to, once. */
const nameFor = (digest: string, extension: string) => `${digest.slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5")}.${extension}`;
const wholeNumber = (value: string | null): number | null => (value !== null && /^\d{1,13}$/.test(value) ? Number(value) : null);
const DAY_MS = 86_400_000;

/** Beginnings of files whose end never came. */
async function clearAbandoned(): Promise<void> {
  for (const name of (await readdir(UPLOAD_DIR).catch(() => [])).filter((n) => n.endsWith(".part"))) {
    const file = path.join(/* turbopackIgnore: true */ UPLOAD_DIR, name);
    const found = await stat(file).catch(() => null);
    if (found && Date.now() - found.mtimeMs > 2 * DAY_MS) await rm(file, { force: true });
  }
}

/** Streams the raw request body to disk, so a long clip never has to fit in memory. Large files come in slices, see `receive`. */
export const POST = own(async (request: Request) => {
  const contentType = request.headers.get("content-type") ?? "";
  const extension = extensionFor(contentType);
  if (!extension) return apiError("Use an MP4, MOV or WebM video, a JPG, PNG, WebP or SVG image, or an MP3, WAV, M4A or OGG sound.", 415);
  if (!request.body) return apiError("The upload was empty.", 400);

  const limit = LIMITS[contentType.split("/")[0] as keyof typeof LIMITS] ?? LIMITS.image;
  const tooLarge = () => apiError(`Files can be up to ${limit / MB} MB.`, 413);
  const id = request.headers.get("x-upload-id");
  const size = id ? wholeNumber(request.headers.get("x-upload-size")) : Number(request.headers.get("content-length") ?? 0);
  if ((size ?? 0) > limit) return tooLarge();

  await ensureDir(UPLOAD_DIR);
  const body = Readable.fromWeb(request.body as unknown as NodeReadableStream);
  try {
    if (id) {
      const from = wholeNumber(request.headers.get("x-upload-from"));
      if (!/^[0-9a-f-]{36}$/.test(id) || from === null || !size || from >= size) return apiError("That part of the upload does not fit.", 400);
      return await receive(body, { id, extension, from, size });
    }
    const partial = path.join(/* turbopackIgnore: true */ UPLOAD_DIR, `${randomUUID()}.${extension}.part`);
    const content = createHash("sha256");
    try {
      const received = await store(body, createWriteStream(partial), limit, (chunk) => content.update(chunk));
      if (received === 0) throw new Error("empty");
      const name = nameFor(content.digest("hex"), extension);
      await rename(partial, path.join(/* turbopackIgnore: true */ UPLOAD_DIR, name));
      return Response.json({ src: `${MEDIA_ROUTE}${name}` }, { status: 201 });
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  } catch (error) {
    if (error instanceof TooLarge) return tooLarge();
    console.error("Upload failed", error instanceof Error ? error.message : error);
    return apiError("The upload was interrupted. Try again.", 400);
  }
});

/** Writes what comes in, no more than `most` bytes of it, and says how much that was. */
async function store(body: Readable, target: WriteStream, most: number, see: (chunk: Buffer) => void = () => undefined): Promise<number> {
  let received = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      see(chunk);
      if (received > most) done(new TooLarge());
      else done(null, chunk);
    },
  });
  await pipeline(body, counter, target);
  return received;
}

/**
 * One slice of a large file. Servers hang up on whoever is still sending after five minutes, and connections break,
 * so a long recording comes in slices, and goes on where it stopped. The answer to each but the last says how much is here.
 */
async function receive(body: Readable, { id, extension, from, size }: { id: string; extension: string; from: number; size: number }): Promise<Response> {
  const partial = path.join(/* turbopackIgnore: true */ UPLOAD_DIR, `${id}.${extension}.part`);
  if (from === 0) await clearAbandoned();
  const here = (await fileSize(partial)) ?? 0;
  if (from > here) return Response.json({ error: "A part of the upload is missing.", at: here }, { status: 409 });
  // The end of a slice that broke off on the way is sent again.
  if (from < here) await truncate(partial, from);
  await store(body, createWriteStream(partial, { flags: "a" }), size - from);
  const at = (await fileSize(partial)) ?? 0;
  if (at < size) return Response.json({ at }, { status: 202 });
  const content = createHash("sha256");
  for await (const chunk of createReadStream(partial, { highWaterMark: 4 * MB })) content.update(chunk as Buffer);
  const name = nameFor(content.digest("hex"), extension);
  await rename(partial, path.join(/* turbopackIgnore: true */ UPLOAD_DIR, name));
  return Response.json({ src: `${MEDIA_ROUTE}${name}` }, { status: 201 });
}
