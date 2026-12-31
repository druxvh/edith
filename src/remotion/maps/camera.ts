import type { MapStop } from "../../types/timeline";

/**
 * Where the camera is on every moment of a journey, and where a place on Earth lands in the picture. All
 * of it is plain arithmetic, the same as in the map library, so pins, names and lines can be drawn by the
 * look of the video and still sit on the map to the pixel.
 */
export interface MapCamera {
  lng: number;
  lat: number;
  /** 0 is the whole world, 10 a city, 16 a street. */
  zoom: number;
  /** Degrees from straight down. */
  pitch: number;
  /** Degrees from north, clockwise. */
  bearing: number;
  /** Metres above the sea of the ground it looks at, where mountains are drawn. */
  elevation?: number;
}
export interface Size { width: number; height: number }

const RAD = Math.PI / 180;
/** Width of the world at zoom 0, in pixels. */
const TILE = 512;
/** The map library's own angle of view. */
const FOV = 36.86989764584402;
/** Between these zooms the round earth turns into a flat map. */
const FLATTENS: [number, number] = [11, 12];
/** How much further away than the middle of the picture something can be before it is only a speck on the horizon. */
const SPECK = 40;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const mercatorX = (lng: number) => (180 + lng) / 360;
const mercatorY = (lat: number) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (clamp(lat, -85.051129, 85.051129) * RAD) / 2))) / 360;
export const latFromY = (y: number) => (360 / Math.PI) * Math.atan(Math.exp((180 - y * 360) * RAD)) - 90;

export type Vector = [x: number, y: number, z: number];
export const toVector = (lng: number, lat: number): Vector => [Math.cos(lat * RAD) * Math.cos(lng * RAD), Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD)];
export const toPlace = ([x, y, z]: Vector): { lng: number; lat: number } => ({ lng: Math.atan2(y, x) / RAD, lat: Math.atan2(z, Math.hypot(x, y)) / RAD });
/** Angle between two places seen from the middle of the Earth, in radians. */
export function angleBetween(a: { lng: number; lat: number }, b: { lng: number; lat: number }): number {
  const [p, q] = [toVector(a.lng, a.lat), toVector(b.lng, b.lat)];
  return Math.atan2(Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]), p[0] * q[0] + p[1] * q[1] + p[2] * q[2]);
}
/** A place part of the way along the shortest line between two others. */
export function between(a: { lng: number; lat: number }, b: { lng: number; lat: number }, share: number): { lng: number; lat: number } {
  const angle = angleBetween(a, b);
  if (angle < 1e-9) return { lng: a.lng + (b.lng - a.lng) * share, lat: a.lat + (b.lat - a.lat) * share };
  const [p, q] = [toVector(a.lng, a.lat), toVector(b.lng, b.lat)];
  const [s, t] = [Math.sin((1 - share) * angle) / Math.sin(angle), Math.sin(share * angle) / Math.sin(angle)];
  return toPlace([p[0] * s + q[0] * t, p[1] * s + q[1] * t, p[2] * s + q[2] * t]);
}

/* ------------------------------------------------------------------ */
/* From the Earth to the picture                                       */
/* ------------------------------------------------------------------ */

export interface Spot {
  x: number;
  y: number;
  /** In front of the camera, and not on the far side of the Earth. */
  seen: boolean;
  /** 1 where the camera looks, less further away. */
  scale: number;
}
/** Radius of the Earth in the picture, in pixels. */
export const earthRadius = ({ zoom, lat }: Pick<MapCamera, "zoom" | "lat">): number => (TILE * 2 ** zoom) / (2 * Math.PI) / Math.cos(clamp(lat, -85, 85) * RAD);
const distanceFor = ({ height }: Size) => 0.5 * height / Math.tan((FOV * RAD) / 2);

/** Pixels of the map for one metre of height, where the camera looks. */
const perMetre = ({ zoom, lat }: MapCamera) => (TILE * 2 ** zoom) / (2 * Math.PI * 6_371_008.8 * Math.cos(clamp(lat, -85, 85) * RAD));

/** Where a place lands in the picture. `rise` lifts it off the ground, in pixels of the map, and `height` is how high that ground is, in metres. */
export function project(camera: MapCamera, size: Size, place: { lng: number; lat: number }, { globe = true, rise: lifted = 0, height = 0 }: { globe?: boolean; rise?: number; height?: number } = {}): Spot {
  const rise = lifted + (height - (camera.elevation ?? 0)) * perMetre(camera);
  const [sinB, cosB] = [Math.sin(camera.bearing * RAD), Math.cos(camera.bearing * RAD)];
  const [sinP, cosP] = [Math.sin(camera.pitch * RAD), Math.cos(camera.pitch * RAD)];
  const far = distanceFor(size);
  /** From east, north and up around the middle of the picture to where it is seen. */
  const seen = (east: number, north: number, up: number): [number, number, number] => {
    const right = east * cosB - north * sinB;
    const ahead = east * sinB + north * cosB;
    return [right, ahead * cosP + up * sinP, far + ahead * sinP - up * cosP];
  };

  const world = TILE * 2 ** camera.zoom;
  let dx = mercatorX(place.lng) - mercatorX(camera.lng);
  dx -= Math.round(dx);
  const flat = seen(dx * world, (mercatorY(camera.lat) - mercatorY(place.lat)) * world, rise);
  const round = globe ? clamp((FLATTENS[1] - camera.zoom) / (FLATTENS[1] - FLATTENS[0]), 0, 1) : 0;
  if (round === 0) return { x: size.width / 2 + (flat[0] * far) / flat[2], y: size.height / 2 - (flat[1] * far) / flat[2], seen: flat[2] > far * 0.02 && flat[2] < far * SPECK, scale: far / flat[2] };

  const radius = earthRadius(camera);
  const [cLng, cLat] = [camera.lng * RAD, camera.lat * RAD];
  const [px, py, pz] = toVector(place.lng, place.lat);
  // The place as seen from the middle of the picture: how far east, north, and up from the ground there.
  const e = -Math.sin(cLng) * px + Math.cos(cLng) * py;
  const n = -Math.sin(cLat) * Math.cos(cLng) * px - Math.sin(cLat) * Math.sin(cLng) * py + Math.cos(cLat) * pz;
  const u = Math.cos(cLat) * Math.cos(cLng) * px + Math.cos(cLat) * Math.sin(cLng) * py + Math.sin(cLat) * pz;
  const r = radius + rise;
  const ball = seen(e * r, n * r, u * r - radius);
  const mixed = [0, 1, 2].map((i) => flat[i] * (1 - round) + ball[i] * round);
  // The horizon: what is past the edge of the ball cannot be seen, unless it is high enough above it.
  const eye: Vector = [0, 0, 0];
  const [ex, ey, ez] = [0, -far * sinP, radius + far * cosP];
  [eye[0], eye[1], eye[2]] = [ex * cosB + ey * sinB, -ex * sinB + ey * cosB, ez];
  const at: Vector = [e * r, n * r, u * r];
  const [vx, vy, vz] = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
  const long = vx * vx + vy * vy + vz * vz;
  const nearest = clamp(-(eye[0] * vx + eye[1] * vy + eye[2] * vz) / long, 0, 1);
  const closest = Math.hypot(eye[0] + vx * nearest, eye[1] + vy * nearest, eye[2] + vz * nearest);
  const hidden = round > 0.5 && nearest < 0.9995 && closest < radius * 0.9999;
  return { x: size.width / 2 + (mixed[0] * far) / mixed[2], y: size.height / 2 - (mixed[1] * far) / mixed[2], seen: mixed[2] > far * 0.02 && mixed[2] < far * SPECK && !hidden, scale: far / mixed[2] };
}

/* ------------------------------------------------------------------ */
/* The journey                                                         */
/* ------------------------------------------------------------------ */

/** How much of the world fits across the picture, in radians. */
const spanAt = (zoom: number, size: Size) => (2 * Math.PI * Math.min(size.width, size.height * 1.4)) / (TILE * 2 ** zoom);
const zoomFor = (span: number, size: Size) => Math.log2((2 * Math.PI * Math.min(size.width, size.height * 1.4)) / (TILE * span));

/** How the ground passes on a flight, from van Wijk and Nuij. Its length grows with the distance, but slowly, because long flights go higher. */
function arcOf(w0: number, w1: number, far: number, height: number) {
  const rho2 = height * height;
  const b = (sign: 1 | -1, w: number) => (w1 * w1 - w0 * w0 + sign * rho2 * rho2 * far * far) / (2 * w * rho2 * far);
  const r = (value: number) => Math.log(Math.sqrt(value * value + 1) - value);
  const [r0, r1] = [r(b(1, w0)), r(b(-1, w1))];
  return { r0, rho2, length: (r1 - r0) / height };
}
const HEIGHT = 1.35;
/** With mountains, a camera that is tilted more than this can end up inside of one. */
export const STEEPEST_OVER_MOUNTAINS = 66;
/** At the same zoom the ground is drawn larger the further north it lies. Taken off, this makes zooms of different places compare. */
const enlarged = (lat: number) => -Math.log2(Math.cos(clamp(lat, -85, 85) * RAD));
/** A camera that stays low over more ground than this, in widths of the picture, would only be a blur. */
const LOW_REACH = 5;

/** Seconds a flight should take so that the eye can follow: near ones are short, and none is endless. */
export function flightSeconds(from: { lng: number; lat: number; zoom: number }, to: { lng: number; lat: number; zoom: number }): number {
  const size = { width: 1920, height: 1080 };
  const far = angleBetween(from, to);
  const [w0, w1] = [spanAt(from.zoom + enlarged(from.lat), size), spanAt(to.zoom + enlarged(to.lat), size)];
  const length = far < Math.min(w0, w1) * 0.02 ? Math.abs(Math.log(w1 / w0)) / HEIGHT : arcOf(w0, w1, far, HEIGHT).length;
  return Number(clamp(1.1 + length / 2.7, 1.6, 6).toFixed(1));
}

/** Turns the short way round. */
const turned = (from: number, to: number, share: number) => from + ((((to - from) % 360) + 540) % 360 - 180) * share;

/**
 * The way a bird would fly: up until both places are in sight, across, and down again, with the ground passing
 * at an even pace all the while. After van Wijk and Nuij, "Smooth and efficient zooming and panning".
 */
export function flight(from: MapCamera, to: MapCamera, size: Size, share: number, { height = HEIGHT, flat = false }: { /** How high it goes. */ height?: number; /** Stays at the height of the two places. */ flat?: boolean } = {}): MapCamera {
  const far = angleBetween(from, to);
  const [w0, w1] = [spanAt(from.zoom + enlarged(from.lat), size), spanAt(to.zoom + enlarged(to.lat), size)];
  const place = (at: number) => between(from, to, at);
  const angles = { pitch: from.pitch + (to.pitch - from.pitch) * share, bearing: turned(from.bearing, to.bearing, share) };
  if ((flat && far < Math.min(w0, w1) * LOW_REACH) || far < 1e-7 || far < Math.min(w0, w1) * 0.02) return { ...place(share), zoom: from.zoom + (to.zoom - from.zoom) * share, ...angles };
  const { r0, rho2, length } = arcOf(w0, w1, far, height);
  const s = share * length;
  const across = (w0 / rho2) * (Math.cosh(r0) * Math.tanh(height * s + r0) - Math.sinh(r0));
  const span = (w0 * Math.cosh(r0)) / Math.cosh(height * s + r0);
  const seen = Math.max(0.4, zoomFor(span, size));
  // From far above, a tilted camera would only show the sky.
  const level = clamp((seen - 2) / 5, 0, 1);
  const most = 20 + 65 * level;
  const over = place(clamp(across / far, 0, 1));
  return { ...over, zoom: seen - enlarged(over.lat), pitch: Math.min(angles.pitch, Math.max(most, Math.min(from.pitch, to.pitch) * (share < 0.02 || share > 0.98 ? 1 : 0))), bearing: angles.bearing };
}

/** Starts and lands softly, and in between keeps a pace the eye can follow. Livelier curves make the ground race. */
const cruise = (t: number) => t * t * (3 - 2 * t);

export type Opening = "space" | "stop" | "slow";
export type Ending = "stay" | "whole" | "space";
export interface JourneyPlan {
  stops: MapStop[];
  opening: Opening;
  ending: Ending;
  /** Degrees the camera turns in a second while it stays. */
  drift: number;
  size: Size;
  /** Keeps to the ground between stops instead of going up. */
  low?: boolean;
  /** Seen from the side at the end, so that lines in an arc can be seen to rise. */
  tilted?: boolean;
  /** Ways along the ground, by stop. A camera that stays low follows them. */
  roads?: ({ lng: number; lat: number }[] | null)[];
  /** A flat map cannot be looked at from space. */
  globe: boolean;
}

export interface Leg { from: number; to: number; /** Stop it goes to, or the count of stops for the ending. */ index: number; kind: "travel" | "hold" }
const OPENS = 3.6;
const ENDS = 3;
/** Before it goes down, the Earth is seen for a moment. */
const IN_SPACE = 0.7;

/** What happens when, in seconds, before it is fitted to the length of the graphic. */
export function legsOf({ stops, opening, ending }: Pick<JourneyPlan, "stops" | "opening" | "ending">): Leg[] {
  const legs: Leg[] = [];
  let at = 0;
  if (opening === "space") at = IN_SPACE;
  const add = (seconds: number, index: number, kind: Leg["kind"]) => { if (seconds <= 0) return; legs.push({ from: at, to: at + seconds, index, kind }); at += seconds; };
  stops.forEach((stop, i) => {
    add(i > 0 ? (stop.travel ?? 2.6) : opening === "stop" ? 0 : (stop.travel ?? OPENS), i, "travel");
    add(Math.max(0.2, stop.hold), i, "hold");
  });
  if (ending !== "stay" && stops.length > 0) { add(ENDS, stops.length, "travel"); add(1.6, stops.length, "hold"); }
  return legs;
}
export const lengthOf = (plan: Pick<JourneyPlan, "stops" | "opening" | "ending">): number => legsOf(plan).at(-1)?.to ?? 4;

/** A camera that has all of the places in the picture, with room around them. */
export function overview(places: { lng: number; lat: number }[], size: Size, globe = true, pitch = 0): MapCamera {
  if (places.length === 0) return { lng: 10, lat: 20, zoom: 1.6, pitch: 0, bearing: 0 };
  const sum = places.map((p) => toVector(p.lng, p.lat)).reduce((a, b): Vector => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]);
  const middle = Math.hypot(...sum) < 1e-6 ? places[0] : toPlace(sum);
  const reach = Math.max(...places.map((p) => angleBetween(middle, p)));
  let camera: MapCamera = { ...middle, zoom: clamp(zoomFor(Math.max(0.0004, reach * 2.9), size), 1.1, 15), pitch, bearing: 0 };
  // Measured in the picture itself, because the Earth is round and pictures have different shapes.
  for (let i = 0; i < 24; i++) {
    const inside = places.every((p) => { const spot = project(camera, size, p, { globe }); return spot.seen && Math.abs(spot.x - size.width / 2) < size.width * 0.38 && Math.abs(spot.y - size.height / 2) < size.height * (pitch > 0 ? 0.28 : 0.34); });
    if (inside || camera.zoom < 1.05) break;
    camera = { ...camera, zoom: camera.zoom - 0.2 };
  }
  return camera;
}
const fromSpace = (stop: { lng: number; lat: number }, size: Size): MapCamera => ({ lng: stop.lng - 38, lat: clamp(stop.lat * 0.6, -35, 35), zoom: size.height > size.width ? 1.25 : 2.05, pitch: 0, bearing: 0 });

/** How a stop is looked at. */
export const cameraOf = ({ lng, lat, view, zoom, pitch, bearing }: MapStop): MapCamera => ({ lng: view?.lng ?? lng, lat: view?.lat ?? lat, zoom, pitch, bearing });

export interface JourneyMoment {
  camera: MapCamera;
  /** Stop that is on, or was reached last. */
  stop: number;
  /** Stop it is on its way to, how far in time, and how far on the ground, each from 0 to 1. Null while it stays. */
  toward: { index: number; share: number; way: number } | null;
  /** Seconds since each stop was reached, or null while it lies ahead. */
  since: (number | null)[];
  /** The longitude of the camera, counted on past 180°, so that what turns with the Earth does not jump at the date line. */
  turn: number;
}

/** A flat map ends at the poles. The picture stays inside of it, however tall it is. */
function onFlatMap(camera: MapCamera, { height }: Size): MapCamera {
  const zoom = Math.max(camera.zoom, Math.log2(height / TILE));
  const half = height / 2 / (TILE * 2 ** zoom);
  const y = mercatorY(camera.lat);
  const inside = clamp(y, half, 1 - half);
  return zoom === camera.zoom && inside === y ? camera : { ...camera, zoom, lat: latFromY(inside) };
}

/** Shares of a way that are looked at to know the ground it leads over. */
const LOOKS = [0.25, 0.5, 0.8];
/** Something the camera is going to see, and how many seconds into the journey. It `matters` where the camera stays. */
export interface View { camera: MapCamera; due: number; matters: boolean }
/** Views whose ground can be fetched ahead of time. `length` is how long the graphic lasts, which can be more or less than was planned. */
export function viewsAhead(plan: JourneyPlan, length = lengthOf(plan)): View[] {
  const total = lengthOf(plan);
  const at = (now: number) => journeyAt(plan, now / total, now).camera;
  const list = legsOf(plan).flatMap((leg): View[] => (leg.kind === "hold" ? [{ camera: at((leg.from + leg.to) / 2), due: leg.from, matters: true }] : LOOKS.map((share) => { const now = leg.from + (leg.to - leg.from) * share; return { camera: at(now), due: now, matters: false }; })));
  return [{ camera: at(0), due: 0, matters: true }, ...list].map((view) => ({ ...view, due: (view.due / total) * length })).sort((a, b) => a.due - b.due);
}

/** The journey at one moment, `share` of the way through its whole length. */
export function journeyAt(plan: JourneyPlan, share: number, seconds: number): JourneyMoment {
  const { stops, size, drift, opening, ending, globe, low, tilted, roads } = plan;
  const told = (camera: MapCamera) => (globe ? camera : onFlatMap(camera, size));
  if (stops.length === 0) return { camera: told({ lng: 10 + seconds * 4, lat: 20, zoom: 1.6, pitch: 0, bearing: 0 }), stop: -1, toward: null, since: [], turn: 10 + seconds * 4 };
  const legs = legsOf(plan);
  const total = legs.at(-1)!.to;
  const now = clamp(share, 0, 1) * total;
  /** How fast the journey runs, because the graphic can be longer or shorter than planned. */
  const pace = share > 0 && seconds > 0 ? (share * total) / seconds : 1;
  const leg = legs.find((l) => now < l.to) ?? legs.at(-1)!;
  const start: MapCamera = globe && opening === "space" ? fromSpace(stops[0], size) : { ...cameraOf(stops[0]), zoom: Math.max(0.8, stops[0].zoom - (opening === "stop" ? 0 : 1.6)), pitch: opening === "stop" ? stops[0].pitch : stops[0].pitch * 0.4 };
  const end = ending === "space" && globe ? { ...fromSpace(stops.at(-1)!, size), lng: stops.at(-1)!.lng + 24 } : overview(stops, size, globe, tilted ? 42 : 0);
  const base = (index: number): MapCamera => (index >= stops.length ? end : cameraOf(stops[index]));
  /** A stop while the camera stays there: it keeps turning a little. */
  const staying = (index: number, into: number): MapCamera => { const camera = base(index); return { ...camera, bearing: camera.bearing + (drift * into) / pace, ...(index >= stops.length && ending === "space" && { lng: camera.lng + into * 3 }) }; };
  const heldFor = (index: number) => { const hold = legs.find((l) => l.index === index && l.kind === "hold"); return hold ? hold.to - hold.from : 0; };
  const since = stops.map((_, i) => { const hold = legs.find((l) => l.index === i && l.kind === "hold")!; return now >= hold.from ? (now - hold.from) / pace : null; });

  /** Where the camera has got to by a stop, the short way round each time. */
  const gone = (index: number) => Array.from({ length: index + 1 }, (_, i) => base(i).lng).reduce((sum, lng) => turned(sum, lng, 1), start.lng);

  if (leg.kind === "hold") {
    const camera = staying(leg.index, now - leg.from);
    return { camera: told(camera), stop: Math.min(leg.index, stops.length - 1), toward: null, since, turn: turned(gone(leg.index), camera.lng, 1) };
  }
  const t = cruise(clamp((now - leg.from) / (leg.to - leg.from), 0, 1));
  const from = leg.index === 0 ? start : staying(leg.index - 1, heldFor(leg.index - 1));
  const to = base(leg.index);
  const between = leg.index > 0 && leg.index < stops.length;
  const camera = flight(from, to, size, t, { flat: low && between });
  const whole = angleBetween(from, to);
  const way = whole < 1e-7 ? t : clamp(angleBetween(from, camera) / whole, 0, 1);
  const road = low && between ? roads?.[leg.index] : null;
  if (road && road.length > 8) {
    // The mean of a stretch of road, so that the picture does not jerk round every bend.
    const reach = Math.max(2, Math.round(road.length * 0.035));
    const at = way * (road.length - 1);
    const part = road.slice(Math.max(0, Math.floor(at) - reach), Math.ceil(at) + reach + 1);
    const pull = Math.min(1, Math.min(way, 1 - way) * 9);
    // Longitudes on both sides of the date line have a mean on the other side of the Earth.
    camera.lng += (part.reduce((s, p) => s + turned(camera.lng, p.lng, 1) - camera.lng, 0) / part.length) * pull;
    camera.lat += (part.reduce((s, p) => s + p.lat, 0) / part.length - camera.lat) * pull;
  }
  return { camera: told(camera), stop: leg.index - 1, toward: { index: leg.index, share: t, way }, since, turn: turned(leg.index === 0 ? start.lng : gone(leg.index - 1), camera.lng, 1) };
}
