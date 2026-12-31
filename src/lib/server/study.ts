import "server-only";
import type { DirectorRequest } from "../ai/providers";
import { READER_PROMPT, readerQuestion, readReading, ReadingSchema, withReading } from "../direction/ask";
import { manualFrom } from "../direction/settings";
import { plainSummary } from "../direction/words";
import { linkId, linkOf, PARTS, type EditDirection, type Reference, type StudyLine } from "../../types/direction";
import type { z } from "zod";
import type { StudyRequestSchema } from "../../types/direction";
import { ProviderError } from "./connect";
import { ask, type Question } from "./llm";
import { fileSize, uploadPathFromSrc } from "./media";
import { runMediaTool } from "./media-tool";
import { sheetOf, watchPicture, watchVideo, type Watched } from "./watch";

type Files = NonNullable<Question<unknown>["files"]>;

/** Only Google's models watch video. Everybody else gets stills. */
const watches = (request: DirectorRequest | null | undefined): boolean => request?.provider === "google";
/** How much of a video goes along in small. */
const SMALL_SECONDS = 180;
/** A request with more than this in it is refused. */
const SMALL_BYTES = 13 * 1024 * 1024;

/** The first minutes of a video, small enough to send along. */
async function smallCopy(file: string, signal?: AbortSignal): Promise<Buffer | null> {
  try {
    const copy = await runMediaTool("ffmpeg", ["-v", "error", "-t", String(SMALL_SECONDS), "-i", file, "-map", "0:v:0", "-map", "0:a:0?", "-vf", "scale=640:640:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=area", "-r", "12", "-c:v", "libx264", "-preset", "veryfast", "-crf", "31", "-maxrate", "420k", "-bufsize", "840k", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "48k", "-ac", "1", "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1"], signal);
    return copy.length > 1000 && copy.length < SMALL_BYTES ? copy : null;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}

/** Studies references one after the other, and then all of them together. */
export async function study({ references, look, parts = [...PARTS] }: z.output<typeof StudyRequestSchema>, send: (line: StudyLine) => void, signal: AbortSignal): Promise<Extract<StudyLine, { type: "done" }>> {
  const seen: Reference[] = [];
  const watched: { reference: Reference; pictures: Watched["pictures"]; file?: string }[] = [];
  const links = references.filter((r) => r.kind === "link");
  if (links.length > 0 && !watches(look)) throw new ProviderError("Only Google’s models can watch a link. Add a Google key under “Look” in Settings, or drop the video itself in here.");
  if (links.length > 1) throw new ProviderError("One link at a time. Google’s models watch a single link per question.");

  for (const [i, { id, kind, name, src }] of references.entries()) {
    signal.throwIfAborted();
    if (kind === "link") {
      const video = linkId(src);
      if (!video) throw new ProviderError("That is not the address of a YouTube video.");
      const reference: Reference = { id, kind, name, url: linkOf(video), frames: [], moments: [] };
      seen.push(reference);
      watched.push({ reference, pictures: [] });
      send({ type: "reference", reference });
      continue;
    }
    const file = uploadPathFromSrc(src);
    if (!file || (await fileSize(file)) === null) throw new ProviderError(`“${name}” is no longer there. Add it again.`);
    const text = kind === "video" ? `Watching “${name}”` : `Looking at “${name}”`;
    send({ type: "doing", text, share: 0 });
    let result: Watched;
    try {
      result = kind === "video" ? await watchVideo(file, { signal, onShare: (share) => send({ type: "doing", text, share: (i + share) / references.length }) }) : await watchPicture(file);
    } catch (error) {
      if (signal.aborted) throw error;
      console.error("A reference could not be studied", error instanceof Error ? error.message.slice(0, 300) : error);
      throw new ProviderError(`“${name}” could not be read. Export it as an H.264 MP4, or a JPG or PNG, and try again.`);
    }
    const reference: Reference = { id, kind, name, moments: [], ...result.reference };
    seen.push(reference);
    watched.push({ reference, pictures: result.pictures, file });
    send({ type: "reference", reference });
  }

  const manual = manualFrom(seen);
  const { name, summary } = plainSummary(seen);
  const base: Omit<EditDirection, "id" | "updatedAt"> = { name, summary, references: seen, readBy: null, manual, parts, shape: [], rules: [], avoid: [] };
  if (!look) return { type: "done", direction: base };

  send({ type: "doing", text: `${look.model} is reading the style` });
  try {
    const home = look.provider === "ollama";
    const files: Files = [];
    const sheets: Parameters<typeof readerQuestion>[1] = [];
    for (const [i, { reference, pictures, file }] of watched.entries()) {
      if (reference.kind === "link") {
        files.push({ mediaType: "video/mp4", data: new URL(reference.url!) });
        sheets.push({ reference: i + 1, times: [], video: true });
        continue;
      }
      if (reference.kind === "video" && watches(look) && file) {
        const copy = await smallCopy(file, signal);
        if (copy) { files.push({ mediaType: "video/mp4", data: new Uint8Array(copy) }); sheets.push({ reference: i + 1, times: [], video: true }); }
      }
      if (pictures.length === 1) { files.push({ mediaType: "image/jpeg", data: new Uint8Array(pictures[0].data) }); sheets.push({ reference: i + 1, times: [undefined] }); continue; }
      // A small model at home loses its way in more than a page of pictures.
      const each = home ? 12 : 16;
      const shown = home ? pictures.filter((_, k) => k % Math.ceil(pictures.length / each) === 0).slice(0, each) : pictures;
      const tall = (reference.height ?? 9) > (reference.width ?? 16);
      for (let k = 0; k < shown.length; k += each) {
        const part = shown.slice(k, k + each);
        files.push({ mediaType: "image/jpeg", data: new Uint8Array(await sheetOf(part, tall ? 8 : 4, tall ? 270 : home ? 400 : 480)) });
        sheets.push({ reference: i + 1, times: part.map((p) => p.at) });
      }
    }
    const reading = await ask(look, { system: READER_PROMPT, prompt: readerQuestion(seen, sheets, parts), files, schema: ReadingSchema, name: "direction", read: readReading, careful: true }, signal);
    const told = seen.map((r, i) => ({ ...r, moments: (reading.moments ?? []).filter((m) => m.reference === i + 1).map(({ at, what }) => ({ what, ...(at !== undefined && at !== null && { at }) })) }));
    return { type: "done", direction: { ...base, name: reading.name ?? name, summary: reading.summary ?? summary, references: told, readBy: look.model, manual: withReading(manual, reading, seen), shape: reading.shape ?? [], rules: reading.rules ?? [], avoid: reading.avoid ?? [] } };
  } catch (error) {
    if (signal.aborted) throw error;
    // What was measured is worth having even when nobody could read it, unless there is nothing but a link.
    if (!(error instanceof ProviderError) || seen.every((r) => !r.measured)) throw error;
    return { type: "done", direction: base, problem: error.message };
  }
}
