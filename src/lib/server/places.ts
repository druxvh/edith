import "server-only";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { overview } from "../../remotion/maps/camera";
import { packLine, simplify, unpackLine } from "../../remotion/maps/line";
import type { Place, RouteResponse, StreetPhoto, StreetTakeResponse } from "../../types/map";
import { keyForId, ProviderError, statusMessage } from "./connect";
import { ensureDir, MEDIA_ROUTE, UPLOAD_DIR } from "./media";

/**
 * Finds places, roads and street photos with open services. Requests go out from here and not from the
 * page, so they can be remembered, kept slow enough for services that are run for everybody, and so that
 * those services only ever see this server.
 */
const AGENT = { "User-Agent": "Edith video editor (open source)" };
const remembered = new Map<string, { at: number; value: unknown }>();
const DAY = 86_400_000;
const queues = new Map<string, Promise<unknown>>();

/** Asks a service, one question after the other, and remembers the answer for a day. */
async function ask<S extends z.ZodType>(name: string, url: string, schema: S, { headers = {}, pause = 220, signal }: { headers?: Record<string, string>; pause?: number; signal?: AbortSignal } = {}): Promise<z.output<S>> {
  const known = remembered.get(url);
  if (known && Date.now() - known.at < DAY) return known.value as z.output<S>;
  const before = queues.get(name) ?? Promise.resolve();
  const turn = before.catch(() => undefined).then(async () => {
    signal?.throwIfAborted();
    let response: Response;
    try {
      response = await fetch(url, { headers: { ...AGENT, ...headers }, redirect: "error", signal: AbortSignal.any([AbortSignal.timeout(12_000), ...(signal ? [signal] : [])]), cache: "no-store" });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ProviderError(`Could not reach ${name}. Check your connection and try again.`);
    }
    if (!response.ok) throw new ProviderError(response.status === 429 ? `${name} is busy. Try again in a moment.` : statusMessage(name, response.status));
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new ProviderError(`${name} sent something Edith could not read.`);
    if (remembered.size > 400) remembered.clear();
    remembered.set(url, { at: Date.now(), value: parsed.data });
    return parsed.data;
  });
  queues.set(name, turn.catch(() => undefined).then(() => new Promise((resolve) => setTimeout(resolve, pause))));
  return turn as Promise<z.output<S>>;
}

/* ------------------------------------------------------------------ */
/* Places                                                              */
/* ------------------------------------------------------------------ */

const Found = z.object({
  features: z.array(z.object({
    geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]).rest(z.number()) }),
    properties: z.object({ osm_type: z.string().optional(), osm_id: z.number().optional(), osm_value: z.string().optional(), type: z.string().optional(), name: z.string().optional(), street: z.string().optional(), housenumber: z.string().optional(), district: z.string().optional(), city: z.string().optional(), state: z.string().optional(), country: z.string().optional(), extent: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional() }).loose(),
  })),
});
const KINDS: Record<string, [Place["kind"], usual: number, closest: number]> = {
  country: ["country", 4, 6.6], state: ["region", 6, 8.4], county: ["region", 8.4, 10.4], city: ["city", 11.4, 13], district: ["district", 13.2, 14.6], locality: ["district", 14, 15.4], street: ["street", 15.4, 16.4], house: ["building", 16.2, 17],
};

export async function findPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const { features } = await ask("the place search", `https://geocode.versatiles.org/api?q=${encodeURIComponent(query)}&limit=8&lang=en`, Found, { signal });
  const seen = new Set<string>();
  return features.flatMap(({ geometry, properties: p }): Place[] => {
    const [kind, usual, closest] = KINDS[p.type ?? ""] ?? KINDS.house;
    const name = p.name ?? ([p.housenumber, p.street].filter(Boolean).join(" ") || p.city || p.state || p.country);
    const [lng, lat] = geometry.coordinates;
    if (!name || Math.abs(lat) > 85 || Math.abs(lng) > 180) return [];
    const detail = [...new Set([kind === "building" || kind === "street" ? p.district : undefined, p.city, p.state, p.country].filter((part): part is string => Boolean(part) && part !== name))].slice(-3).join(", ");
    // The same monument is often in there as a building, a monument and a stop.
    const key = `${name}|${detail}|${lng.toFixed(2)}|${lat.toFixed(2)}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const { extent } = p;
    // A building is looked at from close by, however small it is on the map.
    const whole = extent && kind !== "building" && kind !== "street" ? overview([{ lng: extent[0], lat: extent[1] }, { lng: extent[2], lat: extent[3] }], { width: 1920, height: 1080 }).zoom : usual;
    return [{ id: `${p.osm_type ?? ""}${p.osm_id ?? key}`, name, detail, lng, lat, kind, zoom: Number(Math.min(closest, Math.max(kind === "country" ? 2.4 : usual - 2.4, whole)).toFixed(2)) }];
  }).slice(0, 6);
}

/* ------------------------------------------------------------------ */
/* Roads                                                               */
/* ------------------------------------------------------------------ */

const Routed = z.object({ code: z.string(), routes: z.array(z.object({ geometry: z.string(), distance: z.number(), duration: z.number() })).default([]) });

export async function findRoute(from: { lng: number; lat: number }, to: { lng: number; lat: number }, by: "car" | "bike" | "foot", signal?: AbortSignal): Promise<RouteResponse> {
  const at = ({ lng, lat }: { lng: number; lat: number }) => `${lng.toFixed(5)},${lat.toFixed(5)}`;
  // Shared by everyone who uses OpenStreetMap, so it is asked no more than once in a while.
  const { code, routes } = await ask("the road search", `https://routing.openstreetmap.de/routed-${by}/route/v1/driving/${at(from)};${at(to)}?overview=full&geometries=polyline`, Routed, { pause: 1200, signal });
  const [best] = routes;
  if (code !== "Ok" || !best) throw new ProviderError("There is no road between these two places.");
  return { path: packLine(simplify(unpackLine(best.geometry), 260)), metres: Math.round(best.distance), seconds: Math.round(best.duration) };
}

/* ------------------------------------------------------------------ */
/* Street photos                                                       */
/* ------------------------------------------------------------------ */

const PANORAMAX = "https://api.panoramax.xyz/api";
const PanoramaxFeature = z.object({
  id: z.string(),
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]).rest(z.number()) }),
  properties: z.object({ license: z.string().optional(), "geovisio:producer": z.string().optional(), datetime: z.string().optional(), "view:azimuth": z.number().optional() }).loose(),
  assets: z.record(z.string(), z.object({ href: z.string() }).loose()),
});
const PanoramaxAnswer = z.object({ features: z.array(PanoramaxFeature) });

const MAPILLARY = "https://graph.mapillary.com";
const MapillaryImage = z.object({
  id: z.string(),
  computed_geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]).rest(z.number()) }).optional(),
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]).rest(z.number()) }).optional(),
  computed_compass_angle: z.number().optional(),
  captured_at: z.number().optional(),
  thumb_256_url: z.string().optional(),
  thumb_original_url: z.string().optional(),
  creator: z.object({ username: z.string().optional() }).loose().optional(),
});
const MAPILLARY_FIELDS = "id,geometry,computed_geometry,computed_compass_angle,captured_at,thumb_256_url,thumb_original_url,creator";

const LICENCES: Record<string, string> = { "CC-BY-SA-4.0": "CC BY-SA 4.0", "etalab-2.0": "Etalab 2.0", "CC-BY-4.0": "CC BY 4.0", "CC0-1.0": "CC0" };
const creditOf = (by: string, source: string, licence: string) => `Photo: ${by}, ${source}, ${licence}`;
const metresBetween = (a: [number, number], b: [number, number]) => Math.round(Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]) * 111_320);
/** A box of so many metres round a place, as west, south, east, north. */
const boxOf = (lng: number, lat: number, metres: number) => { const [dy, dx] = [metres / 111_320, metres / 111_320 / Math.max(0.05, Math.cos((lat * Math.PI) / 180))]; return [lng - dx, lat - dy, lng + dx, lat + dy].map((v) => v.toFixed(6)).join(","); };

export async function findStreetPhotos(lng: number, lat: number, token: string | undefined, signal?: AbortSignal): Promise<{ photos: StreetPhoto[]; problem?: string }> {
  const near = async (metres: number): Promise<{ photos: StreetPhoto[]; problems: string[] }> => {
    const box = boxOf(lng, lat, metres);
    const open = ask("Panoramax", `${PANORAMAX}/search?bbox=${box}&filter=field_of_view=360&limit=24`, PanoramaxAnswer, { signal }).then(({ features }) => features.flatMap((f): StreetPhoto[] => {
      const { assets, properties: p, geometry } = f;
      const thumb = assets.thumb?.href ?? assets.sd?.href;
      const [x, y] = geometry.coordinates;
      return thumb && mayFetch(thumb) ? [{ id: f.id, source: "panoramax", lng: x, lat: y, thumb, by: p["geovisio:producer"] ?? "a contributor", licence: LICENCES[p.license ?? ""] ?? p.license ?? "an open licence", ...(p.datetime && { year: p.datetime.slice(0, 4) }), away: metresBetween([lng, lat], [x, y]) }] : [];
    }));
    const key = token ? keyForId("mapillary", token) : process.env.MAPILLARY_TOKEN;
    const mapillary = key ? ask("Mapillary", `${MAPILLARY}/images?is_pano=true&bbox=${box}&limit=24&fields=${MAPILLARY_FIELDS}`, z.object({ data: z.array(MapillaryImage) }), { headers: { Authorization: `OAuth ${key}` }, signal }).then(({ data }) => data.flatMap((i): StreetPhoto[] => {
      const at = (i.computed_geometry ?? i.geometry)?.coordinates;
      return at && i.thumb_256_url && mayFetch(i.thumb_256_url) ? [{ id: i.id, source: "mapillary", lng: at[0], lat: at[1], thumb: i.thumb_256_url, by: i.creator?.username ?? "a contributor", licence: "CC BY-SA 4.0", ...(i.captured_at && { year: String(new Date(i.captured_at).getUTCFullYear()) }), away: metresBetween([lng, lat], [at[0], at[1]]) }] : [];
    })) : Promise.resolve([]);
    const answers = await Promise.allSettled([open, mapillary]);
    signal?.throwIfAborted();
    return { photos: answers.flatMap((a) => (a.status === "fulfilled" ? a.value : [])), problems: answers.flatMap((a) => (a.status === "rejected" ? [a.reason instanceof Error ? a.reason.message : "A photo service did not answer."] : [])) };
  };
  let found = await near(180);
  if (found.photos.length === 0) found = await near(900);
  if (found.photos.length === 0 && found.problems.length > 0) throw new ProviderError(found.problems[0]);
  return { photos: found.photos.sort((a, b) => a.away - b.away).slice(0, 18), ...(found.problems.length > 0 && { problem: found.problems[0] }) };
}

/** Where photos may be fetched from. The addresses come out of the answers of services, and those are not ours to trust. */
const PHOTO_HOSTS = [".panoramax.xyz", "panoramax.xyz", ".openstreetmap.fr", ".ign.fr", ".fbcdn.net", ".mapillary.com"];
function mayFetch(address: string): boolean {
  try {
    const { protocol, hostname, port, username } = new URL(address);
    return protocol === "https:" && port === "" && username === "" && PHOTO_HOSTS.some((host) => (host.startsWith(".") ? hostname.endsWith(host) : hostname === host));
  } catch {
    return false;
  }
}
const MOST_BYTES = 60 * 1024 * 1024;

async function fetchPhoto(address: string, signal?: AbortSignal): Promise<Buffer> {
  let url = address;
  for (let hop = 0; hop < 4; hop++) {
    if (!mayFetch(url)) throw new ProviderError("That photo is kept somewhere Edith does not fetch from.");
    const response = await fetch(url, { headers: AGENT, redirect: "manual", signal: AbortSignal.any([AbortSignal.timeout(90_000), ...(signal ? [signal] : [])]) });
    const next = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && next) { url = new URL(next, url).toString(); continue; }
    if (!response.ok || !response.body) throw new ProviderError("That photo is no longer there.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MOST_BYTES) throw new ProviderError("That photo is too large.");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw new ProviderError("That photo could not be fetched.");
}

/** Copies a street photo into the app, so that a video does not depend on someone else's server, and says whom to credit. */
export async function takeStreetPhoto(source: StreetPhoto["source"], id: string, token: string | undefined, signal?: AbortSignal): Promise<StreetTakeResponse> {
  let [address, credit, facing] = ["", "", 0];
  if (source === "panoramax") {
    const { features } = await ask("Panoramax", `${PANORAMAX}/search?ids=${encodeURIComponent(id)}`, PanoramaxAnswer, { signal });
    const found = features.find((f) => f.id === id);
    address = found?.assets.hd?.href ?? found?.assets.sd?.href ?? "";
    credit = creditOf(found?.properties["geovisio:producer"] ?? "a contributor", "Panoramax", LICENCES[found?.properties.license ?? ""] ?? found?.properties.license ?? "open licence");
    facing = found?.properties["view:azimuth"] ?? 0;
  } else {
    const found = await ask("Mapillary", `${MAPILLARY}/${id}?fields=${MAPILLARY_FIELDS}`, MapillaryImage, { headers: { Authorization: `OAuth ${keyForId("mapillary", token)}` }, signal });
    address = found.thumb_original_url ?? "";
    credit = creditOf(found.creator?.username ?? "a contributor", "Mapillary", "CC BY-SA 4.0");
    facing = found.computed_compass_angle ?? 0;
  }
  if (!address) throw new ProviderError("That photo is no longer there.");
  const data = await fetchPhoto(address, signal);
  const photo = await sharp(data, { limitInputPixels: 180_000_000 }).rotate().resize({ width: 8192, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer().catch(() => { throw new ProviderError("That photo could not be read."); });
  await ensureDir(UPLOAD_DIR);
  const name = `${randomUUID()}.jpg`;
  await writeFile(path.join(/* turbopackIgnore: true */ UPLOAD_DIR, name), photo);
  return { src: `${MEDIA_ROUTE}${name}`, credit, facing };
}
