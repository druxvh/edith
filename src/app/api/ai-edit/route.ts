import { randomUUID } from "node:crypto";
import { directEdit } from "@/lib/director";
import { buildProject } from "@/lib/edl/applyPlan";
import { tightenTranscript } from "@/lib/edl/segments";
import { FPS } from "@/lib/edl/time";
import { apiError } from "@/lib/server/media";
import { AiEditRequestSchema, type AiEditResponse } from "@/types/timeline";

/** Transcript in, sanitized project out: trim, direct, assemble, then enforce pacing. */
export async function POST(request: Request) {
  const body = AiEditRequestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return apiError("Send { transcript, activePresetId, durationInFrames }.", 400);
  const { transcript, activePresetId, durationInFrames, aRollSrc, title, trim } = body.data;

  const { segments, stats } = tightenTranscript(transcript, { fps: FPS, durationInFrames, trim });

  try {
    const { plan, director, notes } = await directEdit(transcript, { title, signal: request.signal });
    const { project, notes: pacing } = buildProject({
      id: randomUUID(),
      plan,
      transcript,
      segments,
      fps: FPS,
      sourceDurationInFrames: durationInFrames,
      activePresetId,
      aRollSrc,
      title,
    });
    return Response.json({ project, director, stats, notes: [...notes, ...pacing] } satisfies AiEditResponse);
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error("AI edit failed", error);
    return apiError("The edit could not be built. Try again.", 500);
  }
}
