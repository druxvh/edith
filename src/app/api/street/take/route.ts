import { answered } from "@/lib/server/answer";
import { takeStreetPhoto } from "@/lib/server/places";
import { StreetTakeSchema } from "@/types/map";

/** Copies one of them into the app. */
export const POST = answered(StreetTakeSchema, ({ source, id, mapillary }, signal) => takeStreetPhoto(source, id, mapillary, signal), { what: "Fetching the photo", status: 201 });
