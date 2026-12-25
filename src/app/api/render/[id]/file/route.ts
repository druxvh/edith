import { getRenderJob } from "@/lib/server/render-jobs";
import { streamFile } from "@/lib/server/stream-file";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const job = getRenderJob((await params).id);
  if (!job || job.status !== "done") return new Response("Not found", { status: 404 });
  const requested = new URL(request.url).searchParams.get("name") ?? "";
  const name = requested.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "edith-export";
  return streamFile(request, job.file, "video/mp4", {
    "Content-Disposition": `attachment; filename="${name}.mp4"`,
  });
}
