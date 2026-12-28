import { z } from "zod";
import { DirectorRequestSchema } from "../lib/ai/providers";
import { TranscriptWordSchema } from "./timeline";

/** Asking for the best parts of a talk, and the answer. */
export const HighlightsRequestSchema = z.object({
  transcript: z.array(TranscriptWordSchema),
  /** Length of the cut they are for. */
  seconds: z.number().min(10).max(3 * 3600),
  loudness: z.string().optional(),
  director: DirectorRequestSchema.optional(),
  notes: z.string().max(2000).optional(),
});
export type HighlightsRequest = z.input<typeof HighlightsRequestSchema>;

const StretchSchema = z.object({ start: z.number().nonnegative(), end: z.number().nonnegative() });
export const MomentSchema = StretchSchema.extend({ id: z.string(), from: z.number().int(), to: z.number().int(), seconds: z.number(), score: z.number(), title: z.string(), why: z.string(), text: z.string() });
export const HighlightsResponseSchema = z.object({
  moments: z.array(MomentSchema),
  picked: z.array(z.string()),
  hook: StretchSchema.extend({ from: z.number().int(), to: z.number().int(), text: z.string() }).nullable(),
  by: z.enum(["model", "rules"]),
  model: z.string().optional(),
  notes: z.array(z.string()),
});
export type HighlightsResponse = z.infer<typeof HighlightsResponseSchema>;
