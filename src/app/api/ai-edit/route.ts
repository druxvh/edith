import { randomUUID } from "node:crypto";
import { dressSample } from "@/data/sample-project";
import { directEdit, type Direction } from "@/lib/director";
import { buildProject } from "@/lib/edl/applyPlan";
import { tightenTranscript } from "@/lib/edl/segments";
import { FPS } from "@/lib/edl/time";
import { apiError } from "@/lib/server/media";
import { AiEditRequestSchema, type AiEditResponse } from "@/types/timeline";

/** Transcript in, sanitized project out: trim, direct, assemble, then enforce pacing. */
export async function POST(request: Request) {
  const body = AiEditRequestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return apiError("Send { transcript, activePresetId, durationInFrames }.", 400);
  const { transcript, activePresetId, durationInFrames, aRollSrc, title, trim, cut, graphics, director, brief, loudness, sourceAspect, subject } = body.data;

  const { segments, stats } = tightenTranscript(transcript, { fps: FPS, durationInFrames, trim, cut });

  try {
    const directed: Direction = graphics
      ? await directEdit(transcript, { title, request: director, brief, signal: request.signal })
      : { plan: { title: title ?? "Untitled edit", beats: [] }, director: "none", notes: [] };
    const { project, notes: pacing } = buildProject({
      id: randomUUID(),
      plan: directed.plan,
      transcript,
      segments,
      fps: FPS,
      sourceDurationInFrames: durationInFrames,
      activePresetId,
      aRollSrc,
      title,
      loudness,
      sourceAspect,
      subject,
    });
    const finished = directed.director === "sample" ? dressSample(project) : project;
    return Response.json({ project: finished, director: directed.director, model: directed.model, stats, notes: [...directed.notes, ...pacing] } satisfies AiEditResponse);
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error("AI edit failed", error instanceof Error ? error.message : error);
    return apiError("The edit could not be built. Try again.", 500);
  }
}
