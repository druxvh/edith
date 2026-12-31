import { z } from "zod";
import { answered } from "@/lib/server/answer";
import { listVoices } from "@/lib/server/make";

export const POST = answered(z.object({ provider: z.enum(["elevenlabs", "mistral", "google"]), apiKey: z.string().trim().max(400).optional() }), async ({ provider, apiKey }) => ({ voices: await listVoices(provider, apiKey) }), { what: "The list of voices" });
