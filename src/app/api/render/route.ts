import { apiError } from "@/lib/server/media";
import { hasActiveRender, startRender } from "@/lib/server/render-jobs";
import { TimelineProjectSchema } from "@/types/timeline";

/** Starts an MP4 render on this machine. Poll `/api/render/:id` for progress. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const project = TimelineProjectSchema.safeParse(body?.project);
  if (!project.success) return apiError("That project is not valid.", 400);
  // Only media this app serves may be opened by the headless browser.
  const sources = [
    project.data.aRollSrc,
    ...project.data.overlays.flatMap((o) => (o.type === "broll_card" && o.props.imageSrc ? [o.props.imageSrc] : [])),
  ];
  if (sources.some((src) => src && !/^\/(sample|api\/media)\/[\w.-]+$/.test(src))) {
    return apiError("That project uses media this app did not store.", 400);
  }
  if (hasActiveRender()) return apiError("Another export is still running. Wait for it to finish.", 409);

  const job = startRender(project.data, new URL(request.url).origin);
  return Response.json({ id: job.id }, { status: 202 });
}
