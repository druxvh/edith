import { z } from "zod";

/** What a model may answer when it is asked for the best parts of a talk. */
export const AiMomentsSchema = z.object({
  moments: z
    .array(
      z.object({
        first: z.number().int().describe("Number of the first sentence to keep."),
        last: z.number().int().describe("Number of the last sentence to keep."),
        title: z.string().describe("What it is about, at most six words, in the language of the talk."),
        why: z.string().describe("Why a viewer should hear it, in one short plain sentence."),
        score: z.number().describe("From 1 to 10. Ten is something people would quote to a friend."),
      }),
    )
    .describe("In the order they are said, without overlaps."),
  hook: z.number().int().describe("Number of the one sentence that would make a stranger keep watching and makes sense on its own, or -1."),
});
export type AiMoments = z.infer<typeof AiMomentsSchema>;
