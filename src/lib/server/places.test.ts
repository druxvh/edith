import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unpackLine } from "../../remotion/maps/line";

const home = mkdtempSync(path.join(tmpdir(), "edith-places-"));
vi.mock("./media", async (original) => ({ ...(await original<typeof import("./media")>()), UPLOAD_DIR: home }));
const { findPlaces, findRoute, findStreetPhotos, takeStreetPhoto } = await import("./places");

/** Answers for addresses that begin with something, and a list of what was asked. */
const asked: { url: string; headers: Record<string, string> }[] = [];
let answers: [start: string, answer: () => Response | Promise<Response>][] = [];
beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal("fetch", async (url: string, init?: { headers?: Record<string, string> }) => {
    asked.push({ url: String(url), headers: init?.headers ?? {} });
    const found = answers.find(([start]) => String(url).startsWith(start));
    if (!found) throw new TypeError(`Nobody should have asked for ${url}`);
    return found[1]();
  });
});
afterEach(() => { vi.unstubAllGlobals(); answers = []; });
afterAll(() => rmSync(home, { recursive: true, force: true }));

const feature = (name: string, type: string, lng: number, lat: number, extra = {}) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: { osm_type: "N", osm_id: Math.round(lng * 1000), type, name, country: "India", ...extra } });

describe("places", () => {
  it("come with how close to go, and without doubles", async () => {
    answers = [["https://geocode.versatiles.org/", () => Response.json({ features: [feature("Maharashtra", "state", 76.4, 19.5, { extent: [72.6, 22, 80.9, 15.6] }), feature("Gateway of India", "house", 72.8345, 18.9219, { city: "Mumbai", state: "Maharashtra" }), feature("Gateway of India", "house", 72.8346, 18.9218, { city: "Mumbai", state: "Maharashtra" })] })]];
    const places = await findPlaces("gateway & more");
    expect(places.map((p) => [p.name, p.kind, p.detail])).toEqual([["Maharashtra", "region", "India"], ["Gateway of India", "building", "Mumbai, Maharashtra, India"]]);
    expect(places[0].zoom).toBeLessThan(7.5);
    expect(places[1].zoom).toBeGreaterThan(15.5);
    expect(asked[0].url).toContain("q=gateway%20%26%20more");
    // Asked once. The second time it is remembered.
    await findPlaces("gateway & more");
    expect(asked).toHaveLength(1);
  });
  it("say in plain words when the search is busy or sends nonsense", async () => {
    answers = [["https://geocode.versatiles.org/", () => new Response("", { status: 429 })]];
    await expect(findPlaces("one")).rejects.toThrow("busy");
    answers = [["https://geocode.versatiles.org/", () => Response.json({ hello: 1 })]];
    await expect(findPlaces("two")).rejects.toThrow("could not read");
  });
});

it("finds a road and keeps it small", async () => {
  // A long wiggly line, written the way the service writes it.
  const { packLine } = await import("../../remotion/maps/line");
  const road = Array.from({ length: 3000 }, (_, i) => ({ lng: 72 + i / 3000, lat: 19 + Math.sin(i / 40) * 0.02 }));
  answers = [["https://routing.openstreetmap.de/routed-car/", () => Response.json({ code: "Ok", routes: [{ geometry: packLine(road), distance: 144743.5, duration: 7243.2 }] })], ["https://routing.openstreetmap.de/routed-foot/", () => Response.json({ code: "NoRoute", routes: [] })]];
  const found = await findRoute({ lng: 72, lat: 19 }, { lng: 73, lat: 19 }, "car");
  expect(found).toMatchObject({ metres: 144744, seconds: 7243 });
  expect(unpackLine(found.path).length).toBeLessThanOrEqual(260);
  expect(found.path.length).toBeLessThan(8000);
  await expect(findRoute({ lng: 72, lat: 19 }, { lng: 0, lat: 51 }, "foot")).rejects.toThrow("no road");
});

const panoramax = (id: string, href: string) => ({ id, geometry: { type: "Point", coordinates: [2.295, 48.857] }, properties: { license: "CC-BY-SA-4.0", "geovisio:producer": "Someone", datetime: "2024-09-15T17:03:59Z", "view:azimuth": 55 }, assets: { hd: { href }, thumb: { href: "https://panoramax.openstreetmap.fr/thumb.jpg" } } });
const ID = "55b959f2-40d9-407e-882f-dbf7abe7d088";

describe("street photos", () => {
  const photo = () => sharp({ create: { width: 400, height: 200, channels: 3, background: "#5577aa" } }).jpeg().toBuffer().then((b) => new Response(new Uint8Array(b)));
  it("are found near a place with who took them, and copied in with their credit", async () => {
    answers = [["https://api.panoramax.xyz/api/search?bbox", () => Response.json({ features: [panoramax(ID, "https://panoramax.openstreetmap.fr/images/a.jpg")] })], ["https://api.panoramax.xyz/api/search?ids", () => Response.json({ features: [panoramax(ID, "https://panoramax.openstreetmap.fr/images/a.jpg")] })], ["https://panoramax.openstreetmap.fr/", photo]];
    const { photos } = await findStreetPhotos(2.2945, 48.8584, undefined);
    expect(photos[0]).toMatchObject({ id: ID, source: "panoramax", by: "Someone", licence: "CC BY-SA 4.0", year: "2024" });
    const taken = await takeStreetPhoto("panoramax", ID, undefined);
    expect(taken).toMatchObject({ credit: "Photo: Someone, Panoramax, CC BY-SA 4.0", facing: 55 });
    expect(taken.src).toMatch(/^\/api\/media\/[0-9a-f-]{36}\.jpg$/);
    expect(readdirSync(home)).toHaveLength(1);
  });
  it("are never fetched from an address the service should not have named", async () => {
    let i = 0;
    for (const href of ["http://panoramax.openstreetmap.fr/a.jpg", "https://localhost/a.jpg", "https://169.254.169.254/latest/meta-data", "https://panoramax.openstreetmap.fr.evil.test/a.jpg", "https://evil.test/?.openstreetmap.fr", "https://user@panoramax.openstreetmap.fr/a.jpg", "https://panoramax.openstreetmap.fr:8443/a.jpg", "file:///etc/passwd"]) {
      const id = `${ID.slice(0, -2)}${String(10 + i++)}`;
      answers = [["https://api.panoramax.xyz/api/search?ids", () => Response.json({ features: [panoramax(id, href)] })]];
      await expect(takeStreetPhoto("panoramax", id, undefined), href).rejects.toThrow("does not fetch from");
    }
    // Nor after being sent on from an address that is fine.
    answers = [["https://api.panoramax.xyz/api/search?ids", () => Response.json({ features: [panoramax(ID.replace("55", "66"), "https://panoramax.openstreetmap.fr/a.jpg")] })], ["https://panoramax.openstreetmap.fr/", () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1:3000/api/media/x.jpg" } })]];
    await expect(takeStreetPhoto("panoramax", ID.replace("55", "66"), undefined)).rejects.toThrow("does not fetch from");
  });
  it("send a Mapillary key in a header, never in an address", async () => {
    answers = [["https://api.panoramax.xyz/", () => Response.json({ features: [] })], ["https://graph.mapillary.com/", () => Response.json({ data: [{ id: "123456", geometry: { type: "Point", coordinates: [72.83, 18.92] }, thumb_256_url: "https://scontent-a.xx.fbcdn.net/t.jpg", captured_at: 1600000000000, creator: { username: "walker" } }] })]];
    const { photos } = await findStreetPhotos(72.83, 18.92, "MLY|secret|token");
    expect(photos[0]).toMatchObject({ source: "mapillary", by: "walker", year: "2020" });
    const call = asked.find((a) => a.url.includes("mapillary"))!;
    expect(call.url).not.toContain("secret");
    expect(call.headers.Authorization).toBe("OAuth MLY|secret|token");
  });
  it("still come from one service when the other is down", async () => {
    answers = [["https://api.panoramax.xyz/", () => new Response("", { status: 503 })], ["https://graph.mapillary.com/", () => Response.json({ data: [{ id: "99", geometry: { type: "Point", coordinates: [10, 50] }, thumb_256_url: "https://scontent-a.xx.fbcdn.net/t.jpg" }] })]];
    const found = await findStreetPhotos(10, 50, "MLY|x|y");
    expect(found.photos).toHaveLength(1);
    expect(found.problem).toContain("Panoramax");
  });
  it("that are no pictures are refused", async () => {
    const id = ID.replace("55", "77");
    answers = [["https://api.panoramax.xyz/api/search?ids", () => Response.json({ features: [panoramax(id, "https://panoramax.openstreetmap.fr/a.jpg")] })], ["https://panoramax.openstreetmap.fr/", () => new Response("<html>")]];
    await expect(takeStreetPhoto("panoramax", id, undefined)).rejects.toThrow("could not be read");
  });
});
