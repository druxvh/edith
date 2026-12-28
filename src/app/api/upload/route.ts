import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import path from "node:path";
import { apiError, ensureDir, extensionFor, MEDIA_ROUTE, UPLOAD_DIR } from "@/lib/server/media";

const MB = 1024 * 1024;
/** A four-hour podcast in Full HD is a few gigabytes, and it only goes from one folder of this computer to another. */
const LIMITS = { video: 8192 * MB, audio: 300 * MB, image: 20 * MB };

class TooLarge extends Error {}

/** Streams the raw request body to disk, so a long clip never has to fit in memory. */
export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  const extension = extensionFor(contentType);
  if (!extension) return apiError("Use an MP4, MOV or WebM video, a JPG, PNG, WebP or SVG image, or an MP3, WAV, M4A or OGG sound.", 415);
  if (!request.body) return apiError("The upload was empty.", 400);

  const limit = LIMITS[contentType.split("/")[0] as keyof typeof LIMITS] ?? LIMITS.image;
  const tooLarge = () => apiError(`Files can be up to ${limit / MB} MB.`, 413);
  if (Number(request.headers.get("content-length") ?? 0) > limit) return tooLarge();

  await ensureDir(UPLOAD_DIR);
  const partial = path.join(/* turbopackIgnore: true */ UPLOAD_DIR, `${randomUUID()}.${extension}.part`);
  const content = createHash("sha256");
  let received = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      content.update(chunk);
      if (received > limit) done(new TooLarge());
      else done(null, chunk);
    },
  });

  let name: string;
  try {
    await pipeline(
      Readable.fromWeb(request.body as unknown as NodeReadableStream),
      counter,
      createWriteStream(partial),
    );
    if (received === 0) throw new Error("empty");
    // Named after what is in it: the same recording brought in twice is stored, and listened to, once.
    name = `${content.digest("hex").slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5")}.${extension}`;
    await rename(partial, path.join(/* turbopackIgnore: true */ UPLOAD_DIR, name));
  } catch (error) {
    await rm(partial, { force: true });
    if (error instanceof TooLarge) return tooLarge();
    console.error("Upload failed", error);
    return apiError("The upload was interrupted. Try again.", 400);
  }
  return Response.json({ src: `${MEDIA_ROUTE}${name}` }, { status: 201 });
}
