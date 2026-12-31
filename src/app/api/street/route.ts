import { answered } from "@/lib/server/answer";
import { findStreetPhotos } from "@/lib/server/places";
import { StreetSearchSchema } from "@/types/map";

/** 360° photos taken near a place. */
export const POST = answered(StreetSearchSchema, ({ lng, lat, mapillary }, signal) => findStreetPhotos(lng, lat, mapillary, signal), { what: "The photo search" });
