import { ProviderError } from "@/lib/server/connect";
import { apiError } from "@/lib/server/media";
import { jsonOf, own } from "@/lib/server/own";
import { study } from "@/lib/server/study";
import { StudyRequestSchema, type StudyLine } from "@/types/direction";

/** Studies videos and pictures someone likes. The answer comes in lines, so that what is found can be shown at once. */
export const POST = own(async (request: Request) => {
  const body = StudyRequestSchema.safeParse(await jsonOf(request));
  if (!body.success) return apiError("Send { references }.", 400);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: StudyLine) => { if (!request.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)); };
      try {
        send(await study(body.data, send, request.signal));
      } catch (error) {
        if (!request.signal.aborted) {
          if (!(error instanceof ProviderError)) console.error("Studying references failed", error instanceof Error ? error.message.slice(0, 300) : error);
          send({ type: "error", message: error instanceof ProviderError ? error.message : "The references could not be studied. Try again." });
        }
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
});
