import { z } from "zod";

/** Asking who says what, from a few examples of each voice. Times are seconds of the recording. */
const StretchSchema = z.object({ from: z.number().nonnegative(), to: z.number().nonnegative() });
export const VoiceExampleSchema = StretchSchema.extend({ speaker: z.string().min(1).max(60) });
export const VoicesRequestSchema = z.object({ src: z.string().max(300), examples: z.array(VoiceExampleSchema).min(2).max(400), stretches: z.array(StretchSchema).max(20_000) });
export type VoicesRequest = z.input<typeof VoicesRequestSchema>;
export const VoicesResponseSchema = z.object({ matches: z.array(z.object({ speaker: z.string(), sure: z.number() })) });
export type VoicesResponse = z.infer<typeof VoicesResponseSchema>;
