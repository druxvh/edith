import { answered } from "@/lib/server/answer";
import { makePicture, PictureRequestSchema } from "@/lib/server/make";

/** Has a still picture made with the person's own key, and keeps it with their other media. */
export const POST = answered(PictureRequestSchema, (body, signal) => makePicture(body, signal), { what: "The picture", status: 201 });
