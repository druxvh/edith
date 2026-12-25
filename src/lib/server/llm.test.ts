import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_TRANSCRIPT } from "../../data/sample";
import { SAMPLE_PLAN } from "../../data/sample-plan";
import { readJson, toPlan } from "../director/parse-plan";
import { directEdit } from "../director";
import { askForPlan, listModels, ProviderError } from "./llm";

interface Seen { url: string; headers: IncomingMessage["headers"]; body: Record<string, unknown> }
let server: Server;
let base: string;
let seen: Seen[];
let reply: (request: Seen) => { status?: number; body: string };

beforeEach(async () => {
  seen = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
  server = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    const request = { url: req.url!, headers: req.headers, body: text ? JSON.parse(text) : {} };
    seen.push(request);
    const { status = 200, body } = reply(request);
    res.writeHead(status, { "Content-Type": "application/json" });
    // Sent in odd pieces, because real streams never break on line ends.
    for (let i = 0; i < body.length; i += 997) res.write(body.slice(i, i + 997));
    res.end();
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  server.close();
});

const ndjson = (text: string) =>
  [...text.matchAll(/[\s\S]{1,40}/g)].map((m) => JSON.stringify({ message: { content: m[0] }, done: false })).join("\n") + `\n${JSON.stringify({ message: { content: "" }, done: true })}\n`;
const completion = (content: string) => JSON.stringify({ id: "1", object: "chat.completion", created: 1, model: "m", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
const brief = { notes: "", density: "balanced" as const };

describe("Ollama", () => {
  it("lists chat models and leaves out embedding ones", async () => {
    reply = () => ({ body: JSON.stringify({ models: [{ name: "qwen3:8b" }, { name: "nomic-embed-text:latest" }] }) });
    expect(await listModels({ provider: "ollama", baseUrl: base })).toEqual(["qwen3:8b"]);
    expect(seen[0].url).toBe("/api/tags");
  });

  it("asks for the schema with enough context and reads the streamed plan", async () => {
    reply = () => ({ body: ndjson(JSON.stringify(SAMPLE_PLAN)) });
    const result = await directEdit(SAMPLE_TRANSCRIPT, { request: { provider: "ollama", model: "qwen3:8b", baseUrl: base }, brief: { notes: "Keep it calm", density: "light" } });
    expect(result.director).toBe("model");
    expect(result.plan.beats).toHaveLength(SAMPLE_PLAN.beats.length);
    const { url, body } = seen[0];
    expect(url).toBe("/api/chat");
    expect(body).toMatchObject({ model: "qwen3:8b", think: false, format: { type: "object" } });
    const { num_ctx } = body.options as { num_ctx: number };
    expect(num_ctx).toBeGreaterThanOrEqual(8192);
    const messages = JSON.stringify(body.messages);
    expect(messages).toContain("Keep it calm");
    expect(messages).toContain("18 to 25 seconds");
  });

  it("explains a missing model, a stopped run and a server that is off", async () => {
    const ask = (baseUrl = base) => askForPlan({ provider: "ollama", model: "nope", baseUrl }, "s", "p");
    reply = () => ({ status: 404, body: '{"error":"model not found"}' });
    await expect(ask()).rejects.toThrow('ollama pull nope');
    reply = () => ({ body: '{"error":"llama runner process has terminated"}\n' });
    await expect(ask()).rejects.toThrow("stopped before it finished");
    await expect(ask("http://127.0.0.1:9")).rejects.toThrow("ollama serve");
  });
});

describe("OpenAI-style servers", () => {
  it("sends the key, spells out the schema and accepts a fenced reply", async () => {
    reply = () => ({ body: completion("Here you go:\n```json\n" + JSON.stringify(SAMPLE_PLAN) + "\n```") });
    const { plan } = await askForPlan({ provider: "custom", model: "local", baseUrl: `${base}/v1/`, apiKey: "sk-test" }, "system", "prompt");
    expect(plan.beats).toHaveLength(SAMPLE_PLAN.beats.length);
    expect(seen[0].url).toBe("/v1/chat/completions");
    expect(seen[0].headers.authorization).toBe("Bearer sk-test");
    expect(JSON.stringify(seen[0].body.messages)).toContain("JSON Schema");
  });

  it("turns failures into plain messages that never contain the key", async () => {
    const connection = { provider: "custom" as const, baseUrl: base, apiKey: "sk-secret" };
    for (const [status, text] of [[401, "rejected the key"], [402, "out of credit"], [429, "limiting requests"]] as const) {
      reply = () => ({ status, body: '{"error":{"message":"bad key sk-secret"}}' });
      const error = await listModels(connection).catch((e: Error) => e);
      expect(error).toBeInstanceOf(ProviderError);
      expect((error as Error).message).toContain(text);
      expect((error as Error).message).not.toContain("sk-secret");
    }
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("sk-secret");
  });
});

describe("safety", () => {
  it("refuses local addresses in production unless they are switched on", async () => {
    reply = () => ({ body: '{"models":[]}' });
    vi.stubEnv("NODE_ENV", "production");
    await expect(listModels({ provider: "ollama", baseUrl: base })).rejects.toThrow("EDITH_LOCAL_MODELS=1");
    expect(seen).toHaveLength(0);
    vi.stubEnv("EDITH_LOCAL_MODELS", "1");
    await expect(listModels({ provider: "ollama", baseUrl: base })).resolves.toEqual([]);
  });

  it("never calls cloud metadata or non-web addresses", async () => {
    for (const baseUrl of ["http://169.254.169.254/latest", "file:///etc/passwd", "nonsense"]) {
      await expect(listModels({ provider: "custom", baseUrl })).rejects.toBeInstanceOf(ProviderError);
    }
  });

  it("falls back to rules with a reason, unless told to fail", async () => {
    reply = () => ({ status: 500, body: "{}" });
    const request = { provider: "ollama" as const, model: "m", baseUrl: base };
    const words = SAMPLE_TRANSCRIPT.slice(12);
    const result = await directEdit(words, { request, brief });
    expect(result.director).toBe("rules");
    expect(result.notes[0]).toContain("Built-in rules");
    await expect(directEdit(words, { request, brief, strict: true })).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("reading imperfect plans", () => {
  it("keeps good beats, repairs near misses and drops the rest", () => {
    const parsed = toPlan({
      title: "T",
      beats: [
        { type: "stat_counter", anchorWord: "12", props: { value: "2,400", prefix: null, label: "Users" } },
        { type: "donut_chart", anchorWord: 3.4, title: "Share", percentage: "68%", label: "of users" },
        { type: "transition", anchorWord: 9, props: null },
        { type: "hologram", anchorWord: 1 },
        "nonsense",
      ],
    })!;
    expect(parsed.dropped).toBe(2);
    expect(parsed.plan.beats).toMatchObject([
      { type: "stat_counter", anchorWord: 12, durationSeconds: 5, placement: "right", props: { value: 2400 } },
      { type: "donut_chart", anchorWord: 3, props: { percentage: 68 } },
      { type: "transition", anchorWord: 9 },
    ]);
  });

  it("finds JSON inside thinking and prose, and gives up on garbage", () => {
    expect(readJson('<think>{"no":1}</think> Sure! {"beats":[]} done')).toEqual({ beats: [] });
    expect(readJson("no json here")).toBeUndefined();
    expect(toPlan({ beats: [{ type: "x" }] })).toBeNull();
    expect(toPlan({ edit_plan: { title: "a", beats: [] } })?.plan.beats).toEqual([]);
  });
});
