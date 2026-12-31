import { connection } from "next/server";
import { SpeechActionSchema } from "@/lib/speech";
import { apiError } from "@/lib/server/media";
import { jsonOf, own } from "@/lib/server/own";
import { cancelDownload, removeModel, speechStatus, startDownload } from "@/lib/server/speech/models";

/** Which speech models are on this computer, and how far a download has got. */
export async function GET() {
  await connection();
  return Response.json(await speechStatus());
}

export const POST = own(async (request: Request) => {
  const body = SpeechActionSchema.safeParse(await jsonOf(request));
  if (!body.success) return apiError("Send { model, action }.", 400);
  if (!(await speechStatus()).allowed) return apiError("Speech models are switched off on this server. Start it with EDITH_LOCAL_MODELS=1 to allow them.", 403);
  const { model, action } = body.data;
  if (action === "download") startDownload(model);
  else if (action === "cancel") cancelDownload(model);
  else await removeModel(model);
  return Response.json(await speechStatus());
});
