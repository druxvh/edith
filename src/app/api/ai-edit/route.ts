import { randomUUID } from "node:crypto";
import { dressSample } from "@/data/sample-project";
import { directEdit, type Direction } from "@/lib/director";
import { buildProject } from "@/lib/edl/applyPlan";
import { tightenTranscript, totalDuration } from "@/lib/edl/segments";
import { FPS } from "@/lib/edl/time";
import { clipsFor } from "@/lib/highlights/cut";
import { apiError } from "@/lib/server/media";
import { jsonOf, own } from "@/lib/server/own";
import { AiEditRequestSchema, type AiEditResponse } from "@/types/timeline";

/** Transcript in, sanitized project out: trim, direct, assemble, then enforce pacing. */
export const POST = own(async (request: Request) => {
  const body = AiEditRequestSchema.safeParse(await jsonOf(request));
  if (!body.success) return apiError("Send { transcript, activePresetId, durationInFrames }.", 400);
  const { transcript, activePresetId, durationInFrames, aRollSrc, title, trim, cut, graphics, keep, director, brief, loudness, sourceAspect, subject } = body.data;

  const whole = tightenTranscript(transcript, { fps: FPS, durationInFrames, trim, cut });
  const chosen = keep ? clipsFor(transcript, keep.stretches, { fps: FPS, durationInFrames, cut: trim ? cut : { pauses: false, fillers: false }, hook: keep.hook }) : [];
  const segments = chosen.length > 0 ? chosen : whole.segments;
  // Someone who is not in the cut should not be in the graphics either.
  const heard = keep && chosen.length > 0 ? transcript.filter((word) => keep.stretches.some(({ start, end }) => word.start >= start - 0.01 && word.end <= end + 0.01)) : transcript;
  const stats = { ...whole.stats, secondsRemoved: Math.max(0, (durationInFrames - totalDuration(segments)) / FPS) };

  try {
    const directed: Direction = graphics
      ? await directEdit(heard, { title, request: director, brief, signal: request.signal })
      : { plan: { title: title ?? "Untitled edit", beats: [] }, director: "none", notes: [] };
    const { project, notes: pacing } = buildProject({
      id: randomUUID(),
      plan: directed.plan,
      transcript: heard,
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
});
