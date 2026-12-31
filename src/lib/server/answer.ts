import "server-only";
import type { z } from "zod";
import { ProviderError } from "./connect";
import { apiError } from "./media";
import { jsonOf, own } from "./own";

/**
 * A route that takes JSON, checks it, does one thing and answers with JSON. What a provider said is passed
 * on in plain words. Anything else that goes wrong is logged here and stays vague outside.
 */
export function answered<S extends z.ZodType>(schema: S, work: (body: z.output<S>, signal: AbortSignal) => Promise<object>, { what, status = 200 }: { what: string; status?: number }) {
  return own(async (request: Request): Promise<Response> => {
    const body = schema.safeParse(await jsonOf(request));
    if (!body.success) return apiError(`That request was not complete: ${body.error.issues[0]?.path.join(".") || "no JSON"}.`, 400);
    try {
      return Response.json(await work(body.data, request.signal), { status, headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (request.signal.aborted) return new Response(null, { status: 499 });
      if (error instanceof ProviderError) return apiError(error.message, 502);
      console.error(`${what} failed`, error instanceof Error ? error.message : error);
      return apiError(`${what} did not work. Try again.`, 500);
    }
  });
}
