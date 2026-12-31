import { directorFromEnv, ProviderError } from "@/lib/server/llm";
import { askHighlights } from "@/lib/highlights/ask";
import { findHighlights } from "@/lib/highlights/find";
import { unpackLoudness } from "@/lib/edl/loudness";
import { apiError } from "@/lib/server/media";
import { jsonOf, own } from "@/lib/server/own";
import { HighlightsRequestSchema, type HighlightsResponse } from "@/types/highlights";

/** Which parts of a talk to keep for a cut of a certain length: chosen by a model if there is one, by built-in rules if not. */
export const POST = own(async (request: Request) => {
  const body = HighlightsRequestSchema.safeParse(await jsonOf(request));
  if (!body.success) return apiError("Send { transcript, seconds }.", 400);
  const { transcript, seconds, loudness, director, notes } = body.data;
  const options = { seconds, notes, levels: loudness ? Float32Array.from(unpackLoudness(loudness), (v) => v / 255) : undefined };
  const chosen = director === null ? null : (director ?? directorFromEnv());
  if (chosen && transcript.length > 0) {
    try {
      return Response.json({ ...(await askHighlights(chosen, transcript, options, request.signal)), by: "model", model: chosen.model, notes: [] } satisfies HighlightsResponse);
    } catch (error) {
      if (request.signal.aborted) return new Response(null, { status: 499 });
      if (!(error instanceof ProviderError)) console.error("Finding highlights failed", error instanceof Error ? error.message : error);
      return Response.json({ ...findHighlights(transcript, options), by: "rules", notes: [`${error instanceof ProviderError ? error.message : "The model could not finish."} Built-in rules chose the parts instead.`] } satisfies HighlightsResponse);
    }
  }
  return Response.json({ ...findHighlights(transcript, options), by: "rules", notes: [] } satisfies HighlightsResponse);
});
