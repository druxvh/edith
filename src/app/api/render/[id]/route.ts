import { apiError } from "@/lib/server/media";
import { own } from "@/lib/server/own";
import { getRenderJob } from "@/lib/server/render-jobs";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const job = getRenderJob((await params).id);
  if (!job) return apiError("That export was not found. The server may have restarted.", 404);
  return Response.json({ status: job.status, progress: job.progress, error: job.error, note: job.note });
}

export const DELETE = own(async (_request: Request, { params }: Context) => {
  const job = getRenderJob((await params).id);
  if (!job) return apiError("That export was not found.", 404);
  job.cancel();
  return new Response(null, { status: 204 });
});
