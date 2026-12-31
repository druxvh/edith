import { apiError } from "@/lib/server/media";
import { hasActiveRender, startRender } from "@/lib/server/render-jobs";
import { readProject } from "@/lib/server/render-request";
import { MapKeysSchema } from "@/remotion/maps/keys";
import { RenderOptionsSchema } from "@/types/timeline";

/** Starts an MP4 render on this machine. Poll `/api/render/:id` for progress. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const checked = readProject(body?.project);
  if ("problem" in checked) return apiError(checked.problem, 400);
  const options = RenderOptionsSchema.safeParse(body?.options ?? {});
  if (!options.success) return apiError("Those export settings are not valid.", 400);
  if (hasActiveRender()) return apiError("Another export is still running. Wait for it to finish.", 409);

  const maps = MapKeysSchema.safeParse(body?.maps ?? {});
  const job = startRender(checked.project, new URL(request.url).origin, options.data, maps.success ? maps.data : {});
  return Response.json({ id: job.id }, { status: 202 });
}
