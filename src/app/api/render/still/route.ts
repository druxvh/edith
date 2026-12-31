import { apiError } from "@/lib/server/media";
import { here, jsonOf, own } from "@/lib/server/own";
import { renderFrame } from "@/lib/server/render-jobs";
import { readProject } from "@/lib/server/render-request";
import { MapKeysSchema } from "@/remotion/maps/keys";

/** Renders one frame as a PNG. */
export const POST = own(async (request: Request) => {
  const body = (await jsonOf(request)) as { project?: unknown; frame?: unknown; maps?: unknown } | null;
  const checked = readProject(body?.project);
  if ("problem" in checked) return apiError(checked.problem, 400);
  const { project } = checked;
  const frame = Number(body?.frame);
  if (!Number.isInteger(frame) || frame < 0 || frame >= project.durationInFrames) return apiError("That frame is outside the video.", 400);
  try {
    const maps = MapKeysSchema.safeParse(body?.maps ?? {});
    const picture = await renderFrame(project, frame, here(request), maps.success ? maps.data : {});
    return new Response(new Uint8Array(picture), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Still failed", error);
    return apiError("The frame could not be rendered. The server log has the details.", 500);
  }
});
