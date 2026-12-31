import { MEDIA_TYPES, uploadPath } from "@/lib/server/media";
import { streamFile } from "@/lib/server/stream-file";

const fromHere = (request: Request) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.get("origin") ?? "");

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const file = uploadPath(name);
  if (!file) return new Response("Not found", { status: 404 });
  return streamFile(request, file, MEDIA_TYPES[name.split(".").pop() ?? ""], {
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    // The browser that makes a video runs on this computer under another address, and may read pictures for a map or a 360° view.
    ...(/\.(jpg|png|webp)$/.test(name) && fromHere(request) && { "Access-Control-Allow-Origin": request.headers.get("origin")!, Vary: "Origin" }),
    // A drawing can hold a script. Shown as a picture it never runs, and opened on its own it may not either.
    ...(name.endsWith(".svg") && { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox" }),
  });
}
