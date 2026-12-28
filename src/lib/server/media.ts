import "server-only";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";

/** Uploads and renders live beside the app, outside `public`, and are never committed. */
export const DATA_DIR = path.join(process.cwd(), ".data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
export const RENDER_DIR = path.join(DATA_DIR, "renders");

export const MEDIA_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  svg: "image/svg+xml",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
};
/** Other names browsers use for the same formats. */
const ALIASES: Record<string, string> = { "audio/x-wav": "audio/wav", "audio/wave": "audio/wav", "audio/x-m4a": "audio/mp4", "audio/aac": "audio/mp4", "audio/mp3": "audio/mpeg" };

export const extensionFor = (contentType: string) => {
  const type = contentType.split(";")[0].trim().toLowerCase();
  return Object.entries(MEDIA_TYPES).find(([, known]) => known === (ALIASES[type] ?? type))?.[0];
};

const FILE_NAME = /^[0-9a-f-]{36}\.(mp4|mov|webm|jpg|png|webp|svg|mp3|wav|m4a|ogg)$/;
export const MEDIA_ROUTE = "/api/media/";

/** Resolves a stored file name to a path. Anything but our own generated names is refused. */
export function uploadPath(name: string): string | null {
  return FILE_NAME.test(name) ? path.join(UPLOAD_DIR, name) : null;
}

/** Turns `/api/media/<file>` into a path on disk, or null when it is not one of ours. */
export function uploadPathFromSrc(src: string): string | null {
  return src.startsWith(MEDIA_ROUTE) ? uploadPath(src.slice(MEDIA_ROUTE.length)) : null;
}

/** The file behind a video this app may read: one that was uploaded, or one that came with it. */
export function videoFile(src: string): string | null {
  return /^\/(sample|demo)\/[\w-]+\.mp4$/.test(src) ? path.join(/* turbopackIgnore: true */ process.cwd(), "public", src) : uploadPathFromSrc(src);
}

export const ensureDir = (dir: string) => mkdir(dir, { recursive: true });

export async function fileSize(file: string): Promise<number | null> {
  try {
    const info = await stat(file);
    return info.isFile() ? info.size : null;
  } catch {
    return null;
  }
}

export const apiError = (message: string, status: number) =>
  Response.json({ error: message }, { status });
