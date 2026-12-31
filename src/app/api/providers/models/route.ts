import { ConnectionSchema } from "@/lib/ai/providers";
import { listModels, ProviderError } from "@/lib/server/llm";
import { apiError } from "@/lib/server/media";
import { jsonOf, own } from "@/lib/server/own";

/** Lists the models a connection can use, which also proves the key or address works. */
export const POST = own(async (request: Request) => {
  const body = ConnectionSchema.safeParse(await jsonOf(request));
  if (!body.success) return apiError("Send { provider, apiKey?, baseUrl? }.", 400);
  try {
    return Response.json({ models: await listModels(body.data) });
  } catch (error) {
    if (error instanceof ProviderError) return apiError(error.message, 502);
    console.error("Listing models failed", error instanceof Error ? error.message : error);
    return apiError("The models could not be listed. Try again.", 500);
  }
});
