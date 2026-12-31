import { rm } from "node:fs/promises";
import { SAMPLE_CLIP, SAMPLE_LOUDNESS, SAMPLE_SUBJECT, SAMPLE_TRANSCRIPT } from "@/data/sample";
import { listenOnline } from "@/lib/server/cloud-listen";
import { ProviderError } from "@/lib/server/connect";
import { DeepgramError, transcribeFile } from "@/lib/server/deepgram";
import { recall, remember } from "@/lib/server/heard";
import { apiError, fileSize, MEDIA_TYPES, videoFile } from "@/lib/server/media";
import { extractSound, listen, soundLevels } from "@/lib/server/speech/listen";
import { isInstalled, speechStatus } from "@/lib/server/speech/models";
import { findSubject } from "@/lib/server/subject";
import { SERVICES } from "@/lib/ai/providers";
import { CLOUD_ENGINES, isCloud, SPEECH_MODEL_IDS, type CloudEngine, type SpeechEngine } from "@/lib/speech";
import { TranscribeRequestSchema, type TranscribeLine, type TranscribeResponse } from "@/types/timeline";

const serverKey = (engine: CloudEngine) => process.env[engine === "xai" ? "XAI_API_KEY" : (SERVICES[engine].env ?? "")] || undefined;

/** What the person chose, else the best thing that is ready: a model here, then a service this server has a key for, then nobody. */
async function chooseEngine(asked: SpeechEngine | undefined): Promise<SpeechEngine | null> {
  if (asked) return asked;
  if ((await speechStatus()).allowed) for (const id of SPEECH_MODEL_IDS) if (await isInstalled(id)) return id;
  return CLOUD_ENGINES.find(serverKey) ?? null;
}

/** Answers line by line, because an hour of talking takes a while and people want to see it move. */
export async function POST(request: Request) {
  const body = TranscribeRequestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return apiError("Send { src, durationInSeconds }.", 400);
  const { src, durationInSeconds, engine: asked, apiKey: given } = body.data;
  const sample = src === SAMPLE_CLIP.src;
  // Only files this app stored are read, so the route cannot be pointed at other URLs or paths.
  const file = sample ? null : videoFile(src);
  if (!sample && (!file || (await fileSize(file)) === null)) return apiError("That upload no longer exists.", 404);

  const work = async (send: (line: TranscribeLine) => void): Promise<TranscribeResponse> => {
    if (!file) return { transcript: SAMPLE_TRANSCRIPT, source: "sample", loudness: SAMPLE_LOUDNESS, subject: SAMPLE_SUBJECT };
    const engine = await chooseEngine(asked);
    if (engine && !isCloud(engine)) {
      const { allowed } = await speechStatus();
      if (!allowed) throw new Error("Speech models are switched off on this server.");
      if (!(await isInstalled(engine))) throw new Error("That speech model is not on this computer yet. Download it in Settings first.");
    }
    const known = engine && (await recall(file, engine));
    if (known) return known;
    const apiKey = engine && isCloud(engine) ? given || serverKey(engine) : undefined;
    if (engine && isCloud(engine) && !apiKey) throw new Error("That service needs a key. Add one in Settings, or use a model on this computer.");
    // Looked for while someone listens, so it costs no time of its own.
    const looking = findSubject(file, durationInSeconds, request.signal);
    const wav = await extractSound(file, request.signal);
    if (!wav) return { transcript: [], source: "none", subject: await looking };
    try {
      const loudness = await soundLevels(wav);
      if (!engine) return { transcript: [], source: "none", loudness, subject: await looking };
      const transcript =
        engine === "deepgram" ? await transcribeFile(file, MEDIA_TYPES[file.split(".").pop() ?? ""], apiKey!)
        : isCloud(engine) ? await listenOnline(engine, wav, apiKey, request.signal)
        : await listen(wav, engine, { signal: request.signal, onProgress: (share) => send({ type: "progress", share }) });
      const heard: TranscribeResponse = { transcript, source: isCloud(engine) ? engine : "local", loudness, subject: await looking };
      await remember(file, engine, heard);
      return heard;
    } finally {
      await rm(wav, { force: true });
    }
  };

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: TranscribeLine) => !request.signal.aborted && controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      try {
        send({ type: "done", result: await work(send) });
      } catch (error) {
        if (!request.signal.aborted) {
          if (!(error instanceof DeepgramError) && !(error instanceof ProviderError)) console.error("Transcription failed", error instanceof Error ? error.message : error);
          send({ type: "error", message: error instanceof Error ? error.message : "The clip could not be transcribed." });
        }
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
