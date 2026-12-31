import { placeFrom } from "../../remotion/graphics/land";
import { flightSeconds } from "../../remotion/maps/camera";
import { MapStopSchema, MAX_STOPS, type MapStop } from "../../types/timeline";

/** Places for a map, made from however someone, or a model, wrote them down. */

const number = (value: unknown): number | undefined => { const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN; return Number.isFinite(n) ? n : undefined; };
const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** How close the camera goes for a kind of place. */
export const CLOSENESS = { world: 1.8, country: 4.2, region: 6.4, city: 11.6, district: 13.6, street: 15.6, building: 16.6 } as const;
export type Closeness = keyof typeof CLOSENESS;

/** A stop with everything a camera needs. Neighbours are looked at from different sides, so that arriving feels like arriving. */
export function makeStop(place: { name: string; lng: number; lat: number; note?: string; zoom?: number; pitch?: number; bearing?: number; hold?: number; travel?: number; path?: string }, index = 0): MapStop {
  const zoom = within(place.zoom ?? CLOSENESS.city, 0, 20);
  // Whole countries are seen from straight above, streets from the side.
  const tilt = zoom < 3 ? 0 : zoom < 6 ? 14 : zoom < 9 ? 34 : zoom < 13 ? 48 : 60;
  return {
    name: place.name.slice(0, 80),
    ...(place.note && { note: place.note.slice(0, 120) }),
    lng: Number(within(((place.lng + 540) % 360) - 180, -180, 180).toFixed(5)),
    lat: Number(within(place.lat, -85, 85).toFixed(5)),
    zoom,
    pitch: within(place.pitch ?? tilt, 0, 80),
    bearing: within(place.bearing ?? (zoom < 6 ? 0 : index % 2 ? -22 : 18), -360, 360),
    hold: within(place.hold ?? 2.6, 0, 120),
    travel: within(place.travel ?? 3, 0, 120),
    ...(place.path && { path: place.path }),
  };
}

/** Reads one place: a stop, an object with a position, or the name of a well-known city. Null when it cannot be found. */
export function stopFrom(value: unknown, index = 0): MapStop | null {
  const whole = MapStopSchema.safeParse(value);
  if (whole.success) return whole.data;
  if (typeof value === "string") { const known = placeFrom(value); return known ? makeStop({ name: known.name, lng: known.lon, lat: known.lat }, index) : null; }
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const name = typeof v.name === "string" ? v.name : typeof v.place === "string" ? v.place : "";
  const [lng, lat] = [number(v.lng ?? v.lon ?? v.longitude), number(v.lat ?? v.latitude)];
  const known = lng === undefined || lat === undefined ? placeFrom(name) : null;
  if (!known && (lng === undefined || lat === undefined || Math.abs(lat) > 90)) return null;
  return makeStop({
    name, lng: known ? known.lon : lng!, lat: known ? known.lat : lat!, zoom: number(v.zoom), pitch: number(v.pitch), bearing: number(v.bearing), hold: number(v.hold ?? v.seconds), travel: number(v.travel),
    ...(typeof v.note === "string" && { note: v.note }),
  }, index);
}
const paced = (value: unknown) => typeof value === "object" && value !== null && number((value as Record<string, unknown>).travel) !== undefined;
/** All places that could be read. Null when there was none. The way to each takes as long as its distance asks for, unless that was said. */
export function stopsFrom(value: unknown): MapStop[] | null {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(/\s*(?:;|\n|→|->)\s*/) : null;
  const found = (list ?? []).flatMap((item, i) => { const stop = stopFrom(item, i); return stop ? [{ stop, own: paced(item) }] : []; }).slice(0, MAX_STOPS);
  const stops = found.map(({ stop, own }, i) => (own || i === 0 ? stop : { ...stop, travel: flightSeconds(found[i - 1].stop, stop) }));
  return stops.length > 0 ? stops : null;
}
