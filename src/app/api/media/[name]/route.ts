import { MEDIA_TYPES, uploadPath } from "@/lib/server/media";
import { streamFile } from "@/lib/server/stream-file";

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const file = uploadPath(name);
  if (!file) return new Response("Not found", { status: 404 });
  return streamFile(request, file, MEDIA_TYPES[name.split(".").pop() ?? ""], {
    "Cache-Control": "private, max-age=31536000, immutable",
  });
}
