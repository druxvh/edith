import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { makeStop, stopFrom, stopsFrom } from "../../lib/map/stops";
import { MOTION_TEMPLATES } from "../../lib/library/motion";
import { DRAWN_BY_CARD } from "../../lib/library/pictures";
import { MapStopSchema } from "../../types/timeline";
import { angleBetween, between, flight, flightSeconds, journeyAt, legsOf, lengthOf, overview, project, viewsAhead, type JourneyPlan, type MapCamera } from "./camera";
import { MapKeysSchema } from "./keys";
import { evenly, packLine, simplify, unpackLine } from "./line";
import { BASES, BORDERS, creditsFor, groundColours, isLight, mapStyle, type MapLook } from "./style";
import { loadCountries, pickCountries } from "./countries";

const WIDE = { width: 1920, height: 1080 };
const mumbai = makeStop({ name: "Mumbai", lng: 72.83, lat: 18.93, hold: 2, travel: 3 });
const dubai = makeStop({ name: "Dubai", lng: 55.27, lat: 25.2, hold: 2, travel: 3 }, 1);
const london = makeStop({ name: "London", lng: -0.12, lat: 51.5, hold: 2, travel: 3 }, 2);
const paced = [mumbai, { ...dubai, travel: flightSeconds(mumbai, dubai) }, { ...london, travel: flightSeconds(dubai, london) }];
const plan = (extra: Partial<JourneyPlan> = {}): JourneyPlan => ({ stops: paced, opening: "space", ending: "stay", drift: 3, size: WIDE, globe: true, ...extra });

describe("the camera", () => {
  // Compared with the map library itself, over 1,600 cameras, these are the same to a hundredth of a pixel.
  const camera: MapCamera = { lng: 72.83, lat: 18.93, zoom: 13, pitch: 50, bearing: 30 };
  it("puts the place it looks at in the middle, however it is turned", () => {
    for (const zoom of [1, 6, 11.5, 16]) for (const globe of [true, false]) expect(project({ ...camera, zoom }, WIDE, camera, { globe })).toMatchObject({ x: expect.closeTo(960, 6), y: expect.closeTo(540, 6), seen: true });
  });
  it("sees north above and east to the right, until it turns", () => {
    const level = { ...camera, pitch: 0, bearing: 0 };
    expect(project(level, WIDE, { lng: 72.83, lat: 18.94 }).y).toBeLessThan(540);
    expect(project(level, WIDE, { lng: 72.84, lat: 18.93 }).x).toBeGreaterThan(960);
    const turned = project({ ...level, bearing: 90 }, WIDE, { lng: 72.84, lat: 18.93 });
    expect(turned.y).toBeLessThan(540);
    expect(turned.x).toBeCloseTo(960, 0);
  });
  it("does not see the far side of the Earth, and lifts what rises", () => {
    const far = { lng: 72.83 - 180, lat: -18.93 };
    expect(project({ ...camera, zoom: 1, pitch: 0 }, WIDE, far).seen).toBe(false);
    expect(project({ ...camera, zoom: 1, pitch: 0 }, WIDE, far, { globe: false }).seen).toBe(true);
    expect(project(camera, WIDE, camera, { rise: 60 }).y).toBeLessThan(500);
    // A summit is where it is when the camera looks at the summit, and above it when the camera looks at the sea.
    expect(project({ ...camera, elevation: 8000 }, WIDE, camera, { height: 8000 }).y).toBeCloseTo(540, 5);
    expect(project(camera, WIDE, camera, { height: 800 }).y).toBeLessThan(540);
  });
  it("goes up to cross an ocean, and the short way round", () => {
    const middle = flight(mumbai, london, WIDE, 0.5);
    expect(middle.zoom).toBeLessThan(6);
    expect(flight(mumbai, london, WIDE, 0)).toMatchObject({ zoom: mumbai.zoom });
    const end = flight(mumbai, london, WIDE, 1);
    expect(end.zoom).toBeCloseTo(london.zoom, 5);
    expect(end.lng).toBeCloseTo(london.lng, 5);
    const over = flight(makeStop({ name: "Fiji", lng: 178, lat: -18 }), makeStop({ name: "Samoa", lng: -172, lat: -14 }), WIDE, 0.5);
    expect(Math.abs(over.lng)).toBeGreaterThan(170);
    const thane = makeStop({ name: "Thane", lng: 72.97, lat: 19.2 });
    expect(flight(mumbai, thane, WIDE, 0.5, { flat: true }).zoom).toBeCloseTo((mumbai.zoom + thane.zoom) / 2, 5);
    // Low over an ocean would be nothing but a blur.
    expect(flight(mumbai, london, WIDE, 0.5, { flat: true }).zoom).toBeLessThan(6);
  });
  it("moves without a jump anywhere on a journey", () => {
    for (const extra of [{}, { ending: "whole" as const, tilted: true }, { ending: "space" as const }, { opening: "stop" as const, low: true }, { globe: false, opening: "slow" as const }]) {
      const p = plan(extra);
      const seconds = lengthOf(p);
      const frames = Math.round(seconds * 30);
      let before = journeyAt(p, 0, 0).camera;
      let fastest = 0;
      for (let f = 1; f <= frames; f++) {
        const now = journeyAt(p, f / frames, f / 30).camera;
        expect(Object.values(now).every(Number.isFinite)).toBe(true);
        // On screen, what was in the middle a frame ago is still near the middle.
        const spot = project(now, WIDE, before, { globe: p.globe });
        fastest = Math.max(fastest, Math.hypot(spot.x - 960, spot.y - 540));
        expect(Math.abs(now.zoom - before.zoom)).toBeLessThan(0.42);
        expect(Math.abs(now.pitch - before.pitch)).toBeLessThan(5);
        before = now;
      }
      expect(fastest).toBeLessThan(180);
    }
  });
  it("keeps the ground at a pace the eye can follow, however far north the way leads", () => {
    const at = (name: string, lng: number, lat: number) => makeStop({ name, lng, lat, hold: 2 });
    const ways = [[at("Dubai", 55.27, 25.2), at("San Francisco", -122.42, 37.77)], [at("Singapore", 103.82, 1.35), at("New York", -74, 40.71)], [at("Mumbai", 72.83, 18.93), at("Los Angeles", -118.24, 34.05)], [at("Oslo", 10.75, 59.91), at("Anchorage", -149.9, 61.2)]];
    for (const [a, b] of ways) {
      const stops = [a, { ...b, travel: flightSeconds(a, b) }];
      const journey = plan({ stops, opening: "stop", ending: "stay", drift: 0 });
      const frames = Math.round(lengthOf(journey) * 30);
      let fastest = 0;
      for (let f = 1; f < frames; f++) {
        const [before, now] = [f - 1, f].map((k) => journeyAt(journey, k / frames, k / 30).camera);
        const spot = project(now, WIDE, before);
        fastest = Math.max(fastest, Math.hypot(spot.x - 960, spot.y - 540));
      }
      expect(fastest, `${a.name} to ${b.name}`).toBeLessThan(180);
      // It starts and lands exactly as the two places are looked at.
      const [first, last] = [journeyAt(journey, 0, 0).camera, journeyAt(journey, 1, frames / 30).camera];
      expect([first.zoom, last.zoom]).toEqual([expect.closeTo(a.zoom, 6), expect.closeTo(b.zoom, 6)]);
    }
  });

  it("crosses the date line without going round the Earth, and nothing that turns with it jumps", () => {
    const [nadi, apia] = [makeStop({ name: "Nadi", lng: 177.44, lat: -17.8, hold: 1, travel: 3 }), makeStop({ name: "Apia", lng: -171.77, lat: -13.83, hold: 1, travel: 4 }, 1)];
    const road = Array.from({ length: 81 }, (_, i) => between(nadi, apia, i / 80));
    for (const journey of [plan({ stops: [nadi, apia], opening: "stop", ending: "stay", drift: 0, low: true, roads: [null, road] }), plan({ stops: [nadi, apia], opening: "space", ending: "whole" }), plan({ stops: [makeStop({ name: "Tokyo", lng: 139.7, lat: 35.68, hold: 1 }), makeStop({ name: "San Francisco", lng: -122.4, lat: 37.8, hold: 1, travel: 5 }, 1)], ending: "space" })]) {
      const frames = Math.round(lengthOf(journey) * 30);
      const moments = Array.from({ length: frames }, (_, f) => journeyAt(journey, f / frames, f / 30));
      moments.slice(1).forEach(({ camera, turn }, i) => {
        expect(angleBetween(camera, moments[i].camera), `frame ${i + 1}`).toBeLessThan(0.12);
        expect(Math.abs(turn - moments[i].turn), `frame ${i + 1}`).toBeLessThan(9);
        // It is the same place, whichever way it was counted.
        expect(Math.abs((((turn - camera.lng) % 360) + 540) % 360 - 180)).toBeLessThan(1e-6);
      });
    }
  });

  it("keeps a flat map as high as the picture, and away from the poles", () => {
    const tall = { width: 1080, height: 1920 };
    const vancouver = makeStop({ name: "Vancouver", lng: -123.1, lat: 49.28, hold: 2, travel: 4 }, 1);
    const journey = plan({ stops: [london, vancouver], globe: false, size: tall, ending: "whole", opening: "slow" });
    for (let f = 0; f <= 300; f++) {
      const { camera } = journeyAt(journey, f / 300, f / 30);
      const world = 512 * 2 ** camera.zoom;
      expect(world).toBeGreaterThanOrEqual(tall.height - 0.01);
      for (const lat of [85.05, -85.05]) { const { y } = project({ ...camera, pitch: 0, bearing: 0 }, tall, { lng: camera.lng, lat }, { globe: false }); expect(lat > 0 ? y <= 0.5 : y >= tall.height - 0.5).toBe(true); }
    }
  });

  it("knows when each place is reached, also when the block is longer or shorter than planned", () => {
    const p = plan();
    const legs = legsOf(p);
    expect(legs.filter((l) => l.kind === "hold").map((l) => l.index)).toEqual([0, 1, 2]);
    const early = journeyAt(p, 0.05, 1);
    expect(early.since).toEqual([null, null, null]);
    expect(early.toward?.index).toBe(0);
    const late = journeyAt(p, 1, 40);
    expect(late.since.every((s) => s !== null)).toBe(true);
    expect(late.stop).toBe(2);
    expect(journeyAt({ ...p, stops: [] }, 0.5, 2).stop).toBe(-1);
  });
  it("looks beside a place when asked to, and leaves the place where it is", () => {
    const beside = { ...paced[0], view: { lng: 72.9, lat: 18.93 } };
    const p = plan({ stops: [beside, ...paced.slice(1)], drift: 0 });
    const hold = legsOf(p).find((l) => l.kind === "hold")!;
    const at = ((hold.from + hold.to) / 2) / lengthOf(p);
    const { camera } = journeyAt(p, at, 6);
    expect(camera).toMatchObject({ lng: 72.9, lat: 18.93 });
    const spot = project(camera, WIDE, beside);
    expect(spot.seen).toBe(true);
    expect(Math.hypot(spot.x - 960, spot.y - 540)).toBeGreaterThan(200);
    expect(stopsFrom([beside])![0].view).toEqual(beside.view);
  });
  it("finds a view that holds every place", () => {
    for (const size of [WIDE, { width: 1080, height: 1920 }]) for (const pitch of [0, 42]) {
      const camera = overview([mumbai, dubai, london], size, true, pitch);
      for (const stop of [mumbai, dubai, london]) { const spot = project(camera, size, stop); expect(spot.seen).toBe(true); expect(spot.x).toBeGreaterThan(0); expect(spot.x).toBeLessThan(size.width); expect(spot.y).toBeGreaterThan(0); expect(spot.y).toBeLessThan(size.height); }
    }
  });
  it("takes longer over an ocean than across a town, and never forever", () => {
    const [near, far] = [flightSeconds(mumbai, makeStop({ name: "Thane", lng: 72.97, lat: 19.2 })), flightSeconds(mumbai, london)];
    expect(near).toBeLessThan(far);
    expect(near).toBeGreaterThanOrEqual(1.6);
    expect(far).toBeLessThanOrEqual(6);
  });
  it("knows what the camera will see, and when", () => {
    const p = plan({ ending: "whole" });
    const views = viewsAhead(p, 20);
    expect(views[0].due).toBe(0);
    expect(views.at(-1)!.due).toBeLessThan(20);
    views.slice(1).forEach((view, i) => expect(view.due).toBeGreaterThanOrEqual(views[i].due));
    // Each of them is what the camera really looks at then.
    for (const stop of paced) expect(views.some((v) => angleBetween(v.camera, stop) < 1e-6 && Math.abs(v.camera.zoom - stop.zoom) < 1e-6), stop.name).toBe(true);
    const flying = views.find((v) => v.due > 6 && v.due < 8)!;
    expect(angleBetween(journeyAt(p, flying.due / 20, flying.due).camera, flying.camera)).toBeLessThan(0.35);
  });
  it("measures the Earth", () => {
    expect((angleBetween(mumbai, dubai) * 6371)).toBeGreaterThan(1900);
    expect((angleBetween(mumbai, dubai) * 6371)).toBeLessThan(1960);
    expect(between(mumbai, dubai, 0)).toMatchObject({ lng: expect.closeTo(72.83, 6), lat: expect.closeTo(18.93, 6) });
  });
});

describe("a way on the ground", () => {
  const road = Array.from({ length: 900 }, (_, i) => ({ lng: 72 + i / 900, lat: 19 + Math.sin(i / 60) * 0.04 }));
  it("is packed small and comes back as it was", () => {
    const packed = packLine(simplify(road, 200));
    expect(packed.length).toBeLessThan(1600);
    const back = unpackLine(packed);
    expect(back).toHaveLength(200);
    expect(back[0].lng).toBeCloseTo(72, 4);
    expect(back.at(-1)!.lng).toBeCloseTo(road.at(-1)!.lng, 4);
    // The polyline from the format's own description.
    expect(unpackLine("_p~iF~ps|U_ulLnnqC_mqNvxq`@")).toEqual([{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }, { lat: 43.252, lng: -126.453 }]);
  });
  it("is walked at an even pace", () => {
    const steps = evenly([{ lng: 0, lat: 0 }, { lng: 0.1, lat: 0 }, { lng: 1, lat: 0 }], 11);
    steps.slice(1).forEach((p, i) => expect(p.lng - steps[i].lng).toBeCloseTo(0.1, 6));
    expect(evenly([{ lng: 1, lat: 1 }], 5)).toHaveLength(1);
  });
  it("is not upset by nonsense", () => expect(() => unpackLine("%%%\u0001zz")).not.toThrow());
});

describe("places", () => {
  it("are read however they are written", () => {
    expect(stopFrom("Tokyo")).toMatchObject({ name: "Tokyo", lat: 35.7 });
    expect(stopFrom({ name: "Studio", lat: "48.2", lon: 16.4, zoom: "15" })).toMatchObject({ lng: 16.4, lat: 48.2, zoom: 15 });
    expect(stopFrom("Atlantis")).toBeNull();
    expect(stopFrom({ name: "Nowhere", lng: 10, lat: 400 })).toBeNull();
    expect(stopsFrom("Mumbai → Dubai; London")).toHaveLength(3);
    expect(stopsFrom([])).toBeNull();
    for (const stop of stopsFrom(["Mumbai", { name: "X", lng: 540, lat: 10 }])!) expect(MapStopSchema.safeParse(stop).success).toBe(true);
  });
  it("of a country are found by the names people use", async () => {
    const all = await loadCountries();
    const names = (list: string[]) => pickCountries(all, list).features.map((f) => f.properties.name);
    expect(names(["USA", "uk", "India", "the Netherlands", "Turkiye"])).toHaveLength(5);
    expect(names(["Narnia", ""])).toHaveLength(0);
    expect(names(["India", "Bharat"])).toHaveLength(1);
  });
});

describe("the ground", () => {
  const look = (extra: Partial<MapLook> = {}): MapLook => ({ base: "satellite", accent: "#F26A2E", background: "#F1ECE1", text: "#15130F", buildings: true, names: "english", borders: "all", relief: 0, globe: true, ...extra });
  it("is a style the map library accepts, for every choice", async () => {
    const { validateStyleMin } = await import("@maplibre/maplibre-gl-style-spec");
    const shapes = pickCountries(await loadCountries(), ["India"]);
    for (const [base] of BASES) for (const extra of [{}, { relief: 1.5, names: "local" as const, globe: false }, { maptiler: "abcdef", buildings: false }, { areas: { shapes, color: "#ff0000" }, background: "#0B0D12", text: "#FFFFFF" }]) {
      const problems = validateStyleMin(mapStyle(look({ base, ...extra })) as Parameters<typeof validateStyleMin>[0]);
      expect(problems.map((p) => p.message)).toEqual([]);
    }
    for (const [borders] of BORDERS) expect(validateStyleMin(mapStyle(look({ borders })) as Parameters<typeof validateStyleMin>[0])).toEqual([]);
  });
  it("names whoever made it, and never shows a key", () => {
    expect(creditsFor(look())).toContain("OpenStreetMap");
    expect(creditsFor(look({ maptiler: "secret-key" }))).toContain("MapTiler");
    expect(creditsFor(look({ maptiler: "secret-key" }))).not.toContain("secret-key");
    expect(creditsFor(look({ relief: 1 }))).toContain("Mapterhorn");
    expect(MapKeysSchema.safeParse({ maptiler: "abc\"><script>" }).success).toBe(false);
  });
  it("takes the colours of the video, on pale and on dark grounds", () => {
    const [pale, dark] = [groundColours(look({ base: "brand" })), groundColours(look({ base: "brand", background: "#0B0D12", text: "#FFFFFF" }))];
    expect(isLight(pale.land)).toBe(true);
    expect(isLight(dark.land)).toBe(false);
    for (const colours of [pale, dark]) for (const value of Object.values(colours)) if (typeof value === "string") expect(value).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

it("has a picture for everything in the library that is too heavy to draw there. If not, run scripts/posters.mjs", () => {
  const heavy = MOTION_TEMPLATES.filter((t) => t.block.type === "motion" && DRAWN_BY_CARD.has(t.block.props.kind));
  expect(heavy.length).toBeGreaterThan(5);
  for (const { id } of heavy) expect(existsSync(path.resolve(import.meta.dirname, `../../../public/library/${id}.jpg`)), id).toBe(true);
});
