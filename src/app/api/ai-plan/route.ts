import { directEdit } from "@/lib/director";
import { ProviderError } from "@/lib/server/llm";
import { apiError } from "@/lib/server/media";
import { jsonOf, own } from "@/lib/server/own";
import { AiPlanRequestSchema, type AiPlanResponse } from "@/types/timeline";

/** Directs an edit that is already open. Says why it failed instead of quietly using rules. */
export const POST = own(async (request: Request) => {
  const body = AiPlanRequestSchema.safeParse(await jsonOf(request));
  if (!body.success) return apiError("Send { transcript, brief }.", 400);
  const { transcript, director, brief } = body.data;
  try {
    const { plan, model, notes } = await directEdit(transcript, { request: director, brief, strict: true, signal: request.signal });
    return Response.json({ plan, model, notes } satisfies AiPlanResponse);
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    if (error instanceof ProviderError) return apiError(error.message, 502);
    console.error("AI plan failed", error instanceof Error ? error.message : error);
    return apiError("The director could not finish. Try again.", 500);
  }
});
