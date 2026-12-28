import { open, rm } from "node:fs/promises";
import path from "node:path";
import { SAMPLE_CLIP } from "@/data/sample";
import { apiError, fileSize, uploadPathFromSrc } from "@/lib/server/media";
import { extractSound } from "@/lib/server/speech/listen";
import { findSubject } from "@/lib/server/subject";
import { tellApart, VOICE_RATE, type ReadSound } from "@/lib/voices";
import { VoicesRequestSchema, type VoicesResponse } from "@/types/voices";

/** Finds the rest of what each person says, on this computer, from a few sentences someone has labelled. */
export async function POST(request: Request) {
  const body = VoicesRequestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return apiError("Send { src, durationInSeconds, examples, stretches }.", 400);
  const { src, durationInSeconds, examples, stretches } = body.data;
  if (new Set(examples.map((e) => e.speaker)).size < 2) return apiError("Say who is talking for at least two people first.", 400);
  // The bundled clip, or a file this app has stored. Nothing else is read.
  const file = src === SAMPLE_CLIP.src ? path.join(process.cwd(), "public", SAMPLE_CLIP.src) : uploadPathFromSrc(src);
  if (!file || (await fileSize(file)) === null) return apiError("That recording is no longer there.", 404);

  const wav = await extractSound(file, request.signal).catch(() => null);
  if (!wav) return apiError("This recording has no sound to listen to.", 422);
  const handle = await open(wav);
  try {
    const head = Buffer.alloc(4096);
    await handle.read(head, 0, head.length, 0);
    const start = head.indexOf("data", 12, "latin1") + 8;
    // Read where it is needed, so hours of sound never have to fit in memory.
    const read: ReadSound = async (from, to) => {
      request.signal.throwIfAborted();
      const bytes = Buffer.alloc(Math.max(0, Math.round((to - from) * VOICE_RATE)) * 2);
      const { bytesRead } = await handle.read(bytes, 0, bytes.length, start + Math.round(from * VOICE_RATE) * 2);
      return new Int16Array(bytes.buffer, bytes.byteOffset, bytesRead >> 1);
    };
    const matches = await tellApart(read, examples, stretches);
    // The camera sees two people where the ear hears one, so the picture is looked at again with that in mind.
    const talking = (seconds: number) => { const i = stretches.findLastIndex((s) => s.from <= seconds + 0.05); return i === -1 || seconds > stretches[i].to + 0.6 ? undefined : matches[i]?.speaker; };
    return Response.json({ matches, subject: await findSubject(file, durationInSeconds, request.signal, talking) } satisfies VoicesResponse);
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error("Telling voices apart failed", error instanceof Error ? error.message : error);
    return apiError("The voices could not be told apart. Try again.", 500);
  } finally {
    await handle.close();
    await rm(wav, { force: true });
  }
}
