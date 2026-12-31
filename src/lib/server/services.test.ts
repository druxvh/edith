import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { toWords } from "./cloud-listen";
import { checkService, ProviderError } from "./connect";
import { ask, converse } from "./llm";
import { asWav, listVoices, makePicture, makeSound, soundFile } from "./make";
import { UPLOAD_DIR } from "./media";

/**
 * What is sent to each provider and what is made of their answers, without ever calling them. The answers
 * here have the shape their documentation gives.
 */
interface Sent { url: string; method: string; headers: Headers; body: string }
let sent: Sent[];
let answer: (request: Sent) => Response;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
const events = (list: [string | null, unknown][]) => new Response(list.map(([event, data]) => `${event ? `event: ${event}\n` : ""}data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });

beforeEach(() => {
  sent = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const request = new Request(input, init as RequestInit & { duplex?: string });
    const one: Sent = { url: request.url, method: request.method, headers: request.headers, body: request.body ? await request.clone().text() : "" };
    sent.push(one);
    return answer(one);
  });
});
const made: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const src of made.splice(0)) rmSync(path.join(UPLOAD_DIR, path.basename(src)), { force: true });
});
const kept = (src: string) => { made.push(src); return path.join(UPLOAD_DIR, path.basename(src)); };

const Answer = z.object({ colour: z.string(), count: z.number().min(1).max(9).optional() });
const read = (reply: unknown) => { const parsed = Answer.safeParse(reply); return parsed.success ? parsed.data : null; };
const question = { system: "Be brief.", prompt: "Which colour?", schema: Answer, name: "answer", read };
const claude = (text: string) => json({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 5, output_tokens: 5 } });

describe("asking for structured answers", () => {
  it("holds Claude to the schema, without anything it refuses", async () => {
    answer = () => claude('{"colour":"blue","count":3}');
    expect(await ask({ provider: "anthropic", model: "claude-opus-5-6", apiKey: "sk-ant-test" }, question)).toEqual({ colour: "blue", count: 3 });
    const body = JSON.parse(sent[0].body);
    expect(sent[0].headers.get("x-api-key")).toBe("sk-ant-test");
    expect(body.output_config.format.schema.properties.colour).toBeDefined();
    expect(sent[0].body).not.toMatch(/"(minimum|maximum|temperature|tool_choice)"/);
    expect(body.output_config.effort).toBe("medium");
  });

  it("asks again in plain words when a schema is refused or not kept to", async () => {
    answer = (request) => (request.body.includes("output_config") && JSON.parse(request.body).output_config.format ? json({ type: "error", error: { type: "invalid_request_error", message: "Schema is too complex" } }, 400) : claude('Sure:\n```json\n{"colour":"green"}\n```'));
    expect(await ask({ provider: "anthropic", model: "claude-opus-5-6", apiKey: "k" }, question)).toEqual({ colour: "green" });
    expect(sent.at(-1)!.body).toContain("JSON Schema");
    let first = true;
    answer = () => { const text = first ? '{"wrong":true}' : '{"colour":"red"}'; first = false; return claude(text); };
    expect(await ask({ provider: "anthropic", model: "claude-opus-5-6", apiKey: "k" }, question)).toEqual({ colour: "red" });
  });

  it("says what to do when an account does not allow a model", async () => {
    answer = () => json({ type: "error", error: { type: "invalid_request_error", message: "This model requires 30-day data retention." } }, 400);
    await expect(ask({ provider: "anthropic", model: "claude-opus-5-6", apiKey: "k" }, question)).rejects.toThrow(/claude-sonnet-5-6/);
  });

  it("shows pictures to a model that can see them", async () => {
    answer = () => claude('{"colour":"blue"}');
    await ask({ provider: "anthropic", model: "claude-opus-5-6", apiKey: "k" }, { ...question, files: [{ mediaType: "image/jpeg", data: new Uint8Array([255, 216, 255, 0]) }] });
    expect(JSON.parse(sent[0].body).messages[0].content.map((c: { type: string }) => c.type)).toEqual(["image", "text"]);
  });

  it("asks OpenAI and Gemini in their own ways", async () => {
    answer = () => json({ id: "r", object: "response", created_at: 1, model: "gpt-6.2-sol", status: "completed", output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: '{"colour":"blue"}', annotations: [] }] }], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } } });
    expect(await ask({ provider: "openai", model: "gpt-6.2-sol", apiKey: "k" }, question)).toEqual({ colour: "blue" });
    expect(sent[0].url).toBe("https://api.openai.com/v1/responses");
    answer = () => json({ candidates: [{ content: { role: "model", parts: [{ text: '{"colour":"blue"}' }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } });
    expect(await ask({ provider: "google", model: "gemini-helium", apiKey: "k" }, question)).toEqual({ colour: "blue" });
    expect(sent[1].url).toContain("/models/gemini-helium:generateContent");
    expect(sent[1].url).not.toContain("key=");
  });
});

describe("a conversation", () => {
  const turns = [{ by: "person" as const, text: "Cut it" }];
  const gather = async (request: Parameters<typeof converse>[0]) => { let text = ""; let thought = 0; for await (const piece of converse(request, { system: "S", turns })) { if (piece === "") thought += 1; text += piece; } return { text, thought }; };

  it("streams from Claude, with the long part marked to be remembered", async () => {
    answer = () => events([
      ["message_start", { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
      ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } }],
      ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "x" } }],
      ["content_block_stop", { type: "content_block_stop", index: 0 }],
      ["content_block_start", { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: '{"say":' } }],
      ["content_block_delta", { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: '"Done."}' } }],
      ["content_block_stop", { type: "content_block_stop", index: 1 }],
      ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 3 } }],
      ["message_stop", { type: "message_stop" }],
    ]);
    const { text, thought } = await gather({ provider: "anthropic", model: "claude-opus-5-6", apiKey: "k" });
    expect(text).toBe('{"say":"Done."}');
    expect(thought).toBeGreaterThan(0);
    const body = JSON.parse(sent[0].body);
    expect(body.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(body).not.toHaveProperty("temperature");
  });

  it("streams from any OpenAI-style server, and passes on what went wrong", async () => {
    const chunk = (content: string) => ({ id: "c", object: "chat.completion.chunk", created: 1, model: "m", choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }] });
    answer = () => events([[null, chunk('{"say":')], [null, chunk('"Hi"}')], [null, { ...chunk(""), choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }], [null, "[DONE]"]]);
    expect((await gather({ provider: "openrouter", model: "anthropic/claude-opus-5.6", apiKey: "k" })).text).toBe('{"say":"Hi"}');
    expect(sent[0].url).toBe("https://openrouter.ai/api/v1/chat/completions");
    answer = () => json({ error: { message: "no credit for sk-secret" } }, 402);
    const error = await gather({ provider: "openrouter", model: "m", apiKey: "sk-secret" }).catch((e: Error) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as Error).message).toContain("out of credit");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("sk-secret");
  });
});

describe("voices, sounds and pictures", () => {
  const tone = Buffer.from(asWav(new Uint8Array(16_000 * 2 * 1), 16_000));

  it("numbers voices by when they are first heard and writes numbers as digits", () => {
    const words = toWords([{ text: "So,", start: 0.1, end: 0.3, who: "speaker_4" }, { text: "um", start: 0.3, end: 0.5, who: "speaker_4" }, { text: "sixty", start: 0.6, end: 0.8, who: "speaker_1" }, { text: "eight", start: 0.8, end: 1, who: "speaker_1" }, { text: " ", start: 1, end: 1 }, { text: "lost", start: NaN, end: NaN }]);
    expect(words.map((w) => w.word)).toEqual(["So,", "um", "68"]);
    expect(words.map((w) => w.speaker)).toEqual([0, 0, 1]);
    expect(words[1].isFiller).toBe(true);
  });

  it("knows a sound by its first bytes", () => {
    expect(soundFile(tone, "audio/mpeg").extension).toBe("wav");
    expect(soundFile(new Uint8Array([0x49, 0x44, 0x33, 4]), "x").extension).toBe("mp3");
    expect(soundFile(new Uint8Array([0xff, 0xfb, 0, 0]), "x").extension).toBe("mp3");
    expect(soundFile(new Uint8Array(48_000), "audio/L16;codec=pcm;rate=24000")).toMatchObject({ extension: "wav" });
    expect(() => soundFile(new Uint8Array([60, 104, 116, 109, 108]), "text/html")).toThrow(ProviderError);
  });

  it("has a line read out and keeps it as a file of the app", async () => {
    answer = () => new Response(tone, { headers: { "Content-Type": "audio/wav" } });
    const { src, seconds } = await makeSound({ text: "Hello there", kind: "voice", provider: "elevenlabs", model: "eleven_flash_v2_5", voice: "abc", apiKey: "k" });
    expect(sent[0].url).toContain("api.elevenlabs.io/v1/text-to-speech/abc");
    expect(sent[0].headers.get("xi-api-key")).toBe("k");
    expect(seconds).toBeCloseTo(1, 1);
    expect(src).toMatch(/^\/api\/media\/[0-9a-f-]{36}\.wav$/);
    expect(existsSync(kept(src))).toBe(true);
    await expect(makeSound({ text: "Rain", kind: "sound", provider: "google", model: "x", apiKey: "k" })).rejects.toThrow(/ElevenLabs/);
  });

  it("has a picture made in the shape of the video", async () => {
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    answer = () => json({ created: 1, data: [{ b64_json: png }] });
    const { src } = await makePicture({ prompt: "A quiet harbour", provider: "openai", model: "gpt-image-2.6-sunburst", apiKey: "k", shape: "9:16" });
    expect(JSON.parse(sent[0].body)).toMatchObject({ model: "gpt-image-2.6-sunburst", size: "1024x1536", prompt: "A quiet harbour" });
    expect(readFileSync(kept(src)).subarray(1, 4).toString()).toBe("PNG");
    answer = () => json({ error: { message: "Your request was rejected by our safety system.", type: "invalid_request_error", code: "moderation_blocked" } }, 400);
    await expect(makePicture({ prompt: "Something else", provider: "openai", model: "gpt-image-2.6-sunburst", apiKey: "k", shape: "1:1" })).rejects.toBeInstanceOf(ProviderError);
  });

  it("lists voices, and checks keys in ways that cost nothing", async () => {
    answer = () => json({ voices: [{ voice_id: "v1", name: "George - Warm storyteller", labels: { accent: "british", gender: "male" } }] });
    expect(await listVoices("elevenlabs", "k")).toEqual([{ id: "v1", name: "George", about: "british, male" }]);
    expect((await listVoices("google", undefined)).length).toBe(30);
    answer = () => json({}, 200);
    expect(await checkService("maptiler", "a key&x")).toContain("Connected");
    expect(sent.at(-1)!.url).toContain("key=a%20key%26x");
    expect(sent.every((s) => s.method === "GET")).toBe(true);
    for (const id of ["elevenlabs", "deepgram", "maptiler", "mapillary"] as const) {
      answer = () => json({ detail: "no" }, 401);
      await expect(checkService(id, "secret-key"), id).rejects.toThrow(/rejected/);
    }
    answer = () => json({ detail: { status: "missing_permissions" } }, 401);
    expect(await checkService("elevenlabs", "k")).toContain("limited");
    await expect(checkService("mapillary", undefined)).rejects.toThrow(/Add your Mapillary key/);
  });
});
