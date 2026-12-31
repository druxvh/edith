import { z } from "zod";

/** What the services behind the map studio answer with. */
const lng = z.number().min(-180).max(180);
const lat = z.number().min(-90).max(90);

export const PlaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Where that is, such as "Maharashtra, India". */
  detail: z.string(),
  lng,
  lat,
  /** How close the camera has to go to see it. */
  zoom: z.number(),
  kind: z.enum(["country", "region", "city", "district", "street", "building"]),
});
export type Place = z.infer<typeof PlaceSchema>;
export const PlacesRequestSchema = z.object({ query: z.string().trim().min(2).max(160) });
export const PlacesResponseSchema = z.object({ places: z.array(PlaceSchema) });

const spot = z.object({ lng, lat });
export const WAYS = ["car", "bike", "foot"] as const;
export const RouteRequestSchema = z.object({ from: spot, to: spot, by: z.enum(WAYS).default("car") });
export const RouteResponseSchema = z.object({ path: z.string().max(8000), metres: z.number(), seconds: z.number() });
export type RouteResponse = z.infer<typeof RouteResponseSchema>;

export const PHOTO_SOURCES = ["panoramax", "mapillary"] as const;
export const StreetPhotoSchema = z.object({
  id: z.string().max(80),
  source: z.enum(PHOTO_SOURCES),
  lng,
  lat,
  thumb: z.string(),
  /** Who took it, and on what terms it may be shown. */
  by: z.string(),
  licence: z.string(),
  year: z.string().optional(),
  /** Metres from where was asked. */
  away: z.number(),
});
export type StreetPhoto = z.infer<typeof StreetPhotoSchema>;
export const StreetSearchSchema = z.object({ lng, lat, mapillary: z.string().trim().max(400).optional() });
export const StreetSearchResponseSchema = z.object({ photos: z.array(StreetPhotoSchema), /** Said when a source could not be asked. */ problem: z.string().optional() });
export const StreetTakeSchema = z.object({ source: z.enum(PHOTO_SOURCES), id: z.string().regex(/^[\w-]{4,80}$/), mapillary: z.string().trim().max(400).optional() });
export const StreetTakeResponseSchema = z.object({ src: z.string(), credit: z.string(), /** Degrees from north of the middle of the photo. */ facing: z.number() });
export type StreetTakeResponse = z.infer<typeof StreetTakeResponseSchema>;
