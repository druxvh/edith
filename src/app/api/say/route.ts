import { answered } from "@/lib/server/answer";
import { makeSound, SpeechRequestSchema } from "@/lib/server/make";

/** Has a line read out, or a sound effect made, with the person's own key. */
export const POST = answered(SpeechRequestSchema, (body, signal) => makeSound(body, signal), { what: "The sound", status: 201 });
