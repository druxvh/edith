import { z } from "zod";
import { SERVICE_IDS } from "@/lib/ai/providers";
import { answered } from "@/lib/server/answer";
import { checkService } from "@/lib/server/connect";

/** Says whether a service knows a key. Providers that hold a conversation are checked by listing their models. */
export const POST = answered(z.object({ id: z.enum(SERVICE_IDS), apiKey: z.string().trim().max(400).optional() }), async ({ id, apiKey }) => ({ message: await checkService(id, apiKey) }), { what: "The key" });
