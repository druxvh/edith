import { answered } from "@/lib/server/answer";
import { findPlaces } from "@/lib/server/places";
import { PlacesRequestSchema } from "@/types/map";

/** Places by name, for maps. */
export const POST = answered(PlacesRequestSchema, async ({ query }, signal) => ({ places: await findPlaces(query, signal) }), { what: "The place search" });
