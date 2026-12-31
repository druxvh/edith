import { answered } from "@/lib/server/answer";
import { findRoute } from "@/lib/server/places";
import { RouteRequestSchema } from "@/types/map";

/** The road between two places, for maps. */
export const POST = answered(RouteRequestSchema, ({ from, to, by }, signal) => findRoute(from, to, by, signal), { what: "The road search" });
