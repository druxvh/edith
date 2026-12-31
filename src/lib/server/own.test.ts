import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { here, jsonOf, own, strangeness } from "./own";

const API = path.resolve(import.meta.dirname, "../../app/api");
const from = (headers: Record<string, string>) => new Request("http://localhost:3000/api/render", { method: "POST", headers });

describe("requests from other websites", () => {
  const strange = (headers: Record<string, string>) => strangeness(from(headers));
  afterEach(() => { vi.unstubAllEnvs(); });
  it("are told apart by what the browser says about them", () => {
    expect(strange({ "sec-fetch-site": "same-origin", origin: "http://localhost:3000" })).toBeNull();
    expect(strange({ "sec-fetch-site": "none" })).toBeNull();
    expect(strange({ "sec-fetch-site": "cross-site", origin: "https://evil.test" })).toContain("another website");
    // Another program on the same computer, under another port.
    expect(strange({ "sec-fetch-site": "same-site", origin: "http://localhost:5000" })).toContain("another website");
  });
  it("are told apart without that too", () => {
    expect(strange({ host: "localhost:3000", origin: "http://localhost:3000" })).toBeNull();
    expect(strange({ host: "192.168.1.20:3000", origin: "http://192.168.1.20:3000" })).toBeNull();
    expect(strange({ host: "studio-mac.local:3000", origin: "http://studio-mac.local:3000" })).toBeNull();
    expect(strange({ host: "localhost:3000", origin: "https://evil.test" })).toContain("another website");
    expect(strange({ host: "localhost:3000", origin: "null" })).toContain("another website");
    expect(strange({})).toBeNull();
  });
  it("cannot pass for one of ours by pointing their own name at this computer", () => {
    for (const headers of [{ host: "evil.test:3000", origin: "http://evil.test:3000" }, { host: "evil.test:3000", "sec-fetch-site": "same-origin" }, { host: "localhost:3000", "x-forwarded-host": "evil.test", "sec-fetch-site": "same-origin" }, { host: "evil.test", "x-forwarded-host": "localhost", "sec-fetch-site": "same-origin" }, { host: "localhost.evil.test" }, { host: "127.0.0.1.evil.test" }]) expect(strange(headers as unknown as Record<string, string>), JSON.stringify(headers)).toContain("EDITH_HOST=");
  });
  it("are not mixed up with a server on the internet, once it knows its name", () => {
    expect(strange({ host: "edith.example", "sec-fetch-site": "same-origin" })).toContain("EDITH_HOST=edith.example");
    vi.stubEnv("EDITH_HOST", "edith.example, www.edith.example");
    expect(strange({ host: "edith.example", "sec-fetch-site": "same-origin" })).toBeNull();
    expect(strange({ host: "10.0.0.4:3000", "x-forwarded-host": "www.edith.example", origin: "https://www.edith.example" })).toBeNull();
    // In front of it stands something that does not pass the name on.
    expect(strange({ host: "localhost:3000", origin: "http://edith.example" })).toBeNull();
    expect(strange({ host: "edith.example", origin: "https://evil.test" })).toContain("another website");
  });
  it("do nothing", async () => {
    let done = 0;
    const route = own(async () => { done += 1; return new Response("ok"); });
    expect((await route(from({ "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect(done).toBe(0);
    expect((await route(from({ "sec-fetch-site": "same-origin" }))).status).toBe(200);
  });
  it("are refused by every route that does something", () => {
    const routes = readdirSync(API, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("route.ts"));
    expect(routes.length).toBeGreaterThan(18);
    for (const file of routes) {
      const code = readFileSync(path.join(API, file), "utf8");
      const doing = [...code.matchAll(/^export (?:const|async function|function) (POST|PUT|PATCH|DELETE)\b(.*)$/gm)];
      for (const [, method, rest] of doing) expect(rest, `${file} ${method}`).toMatch(/= (own|answered)\(/);
      // A GET may look, and nothing else.
      if (/^export (?:const|async function|function) GET\b/m.test(code)) expect(code, file).not.toMatch(/GET[\s\S]*?(rm\(|writeFile\(|startRender|startDownload)[\s\S]*?^export/m);
    }
  });
});

it("knows how to reach itself, however the request got here", () => {
  const at = (url: string) => here(new Request(url));
  expect(at("http://localhost:3218/api/render")).toBe("http://localhost:3218");
  expect(at("https://localhost:3000/api/render")).toBe("http://localhost:3000");
  expect(at("http://0.0.0.0:3000/api/render")).toBe("http://localhost:3000");
});

describe("what comes with a request", () => {
  const post = (body: BodyInit | null, headers: Record<string, string> = {}) => new Request("http://localhost:3000/", { method: "POST", body, headers });
  it("is read when it is JSON, and null when it is not", async () => {
    expect(await jsonOf(post(JSON.stringify({ a: [1, "ü"] })))).toEqual({ a: [1, "ü"] });
    expect(await jsonOf(post("{ nope"))).toBeNull();
    expect(await jsonOf(post(null))).toBeNull();
  });
  it("is not read when there is far too much of it, even if it does not say so", async () => {
    expect(await jsonOf(post("{}", { "content-length": String(1e9) }))).toBeNull();
    const block = new Uint8Array(8 * 1024 * 1024).fill(32);
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({ pull(controller) { sent += 1; if (sent > 40) controller.close(); else controller.enqueue(block); } });
    expect(await jsonOf(new Request("http://localhost:3000/", { method: "POST", body: endless, duplex: "half" } as RequestInit))).toBeNull();
    expect(sent).toBeLessThan(14);
  });
});
