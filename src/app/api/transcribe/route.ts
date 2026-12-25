import { mockTranscriptFor, SAMPLE_CLIP, SAMPLE_TRANSCRIPT } from "@/data/sample";
import { DeepgramError, transcribeFile } from "@/lib/server/deepgram";
import { apiError, fileSize, MEDIA_TYPES, uploadPathFromSrc } from "@/lib/server/media";
import { TranscribeRequestSchema, type TranscribeResponse } from "@/types/timeline";

export async function POST(request: Request) {
  const body = TranscribeRequestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return apiError("Send { src, durationInSeconds }.", 400);
  const { src, durationInSeconds, deepgramKey } = body.data;
  const reply = (response: TranscribeResponse) => Response.json(response);

  if (src === SAMPLE_CLIP.src) return reply({ transcript: SAMPLE_TRANSCRIPT, source: "sample" });

  // Only files this app stored are read, so the route cannot be pointed at other URLs or paths.
  const file = uploadPathFromSrc(src);
  if (!file || (await fileSize(file)) === null) return apiError("That upload no longer exists.", 404);

  const apiKey = deepgramKey || process.env.DEEPGRAM_API_KEY;
  if (!apiKey) return reply({ transcript: mockTranscriptFor(durationInSeconds), source: "mock" });

  try {
    const contentType = MEDIA_TYPES[file.split(".").pop() ?? ""];
    return reply({ transcript: await transcribeFile(file, contentType, apiKey), source: "deepgram" });
  } catch (error) {
    if (error instanceof DeepgramError) return apiError(error.message, error.status);
    console.error("Transcription failed", error);
    return apiError("Could not reach Deepgram. Check your connection and try again.", 502);
  }
}
