import "server-only";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { TranscribeResponseSchema, type TranscribeResponse } from "../../types/timeline";
import { DATA_DIR, ensureDir } from "./media";

/**
 * What was heard in a recording, kept beside it. Listening to a long talk takes minutes, and a
 * second edit of it, with another length or another template, should not have to wait for that again.
 */
const HEARD_DIR = path.join(DATA_DIR, "heard");
/** Goes up when words, loudness or places are worked out differently, so old answers are not used. */
const VERSION = 3;
const placeOf = (file: string, engine: string) => path.join(/* turbopackIgnore: true */ HEARD_DIR, `${path.basename(file)}.${engine}.v${VERSION}.json`);

export async function recall(file: string, engine: string): Promise<TranscribeResponse | null> {
  const text = await readFile(placeOf(file, engine), "utf8").catch(() => null);
  if (text === null) return null;
  const known = TranscribeResponseSchema.safeParse(await Promise.resolve(text).then(JSON.parse).catch(() => null));
  return known.success ? known.data : null;
}

export async function remember(file: string, engine: string, heard: TranscribeResponse): Promise<void> {
  try {
    await ensureDir(HEARD_DIR);
    const target = placeOf(file, engine);
    // Written beside it first, so that nobody ever reads half of it.
    await writeFile(`${target}.part`, JSON.stringify(heard));
    await rename(`${target}.part`, target);
  } catch (error) {
    console.warn("What was heard could not be kept", error instanceof Error ? error.message : error);
  }
}
