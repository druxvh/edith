import "server-only";
import { createAnthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, generateText, NoObjectGeneratedError, Output, streamText, type LanguageModel, type ModelMessage } from "ai";
import { z } from "zod";
import { DEFAULT_ANTHROPIC_MODEL, PROVIDERS, type Connection, type DirectorRequest } from "../ai/providers";
import { readJson, toPlan, type ParsedPlan } from "../director/parse-plan";
import { AiMomentsSchema, type AiMoments } from "../highlights/ask-schema";
import { AiEditPlanSchema } from "../../types/timeline";
import { endpointOf, explain, getJson, keyOf, localModelsAllowed, logFailure, ProviderError, requireKey, serverStatus, statusMessage } from "./connect";
import { patientFetch } from "./patient";

export { ProviderError, localModelsAllowed, serverStatus };

/** The director set up on the server, for people who have not chosen one in Settings. */
export const directorFromEnv = (): DirectorRequest | null =>
  process.env.ANTHROPIC_API_KEY ? { provider: "anthropic", model: process.env.AI_DIRECTOR_MODEL || DEFAULT_ANTHROPIC_MODEL } : null;

/* ------------------------------------------------------------------ */
/* Listing models                                                      */
/* ------------------------------------------------------------------ */

const OpenAiList = z.object({ data: z.array(z.object({ id: z.string() })) });
/** Models that cannot hold a conversation, going by how vendors name them. */
const NOT_CHAT = /embed|whisper|tts|audio|realtime|image|banana|dall-e|moderation|transcri|search|sora|rerank|guard|ocr|babbage|davinci|instruct-0914|live|translate|decision|lyria|veo|omni|robotics|computer-use|deep-research|voice|scribe|codestral-embed/i;

/** Asks the provider which models this key can use. Doubles as the "is this key right?" check. */
export async function listModels(connection: Connection): Promise<string[]> {
  const info = PROVIDERS[connection.provider];
  try {
    switch (info.api) {
      case "anthropic": {
        const { data } = await getJson("https://api.anthropic.com/v1/models?limit=100", { "x-api-key": requireKey(connection), "anthropic-version": "2023-06-01" }, OpenAiList, info.name);
        return data.map((model) => model.id);
      }
      case "openai": {
        const { data } = await getJson("https://api.openai.com/v1/models", { Authorization: `Bearer ${requireKey(connection)}` }, OpenAiList, info.name);
        return data.map((model) => model.id).filter((id) => /^(gpt|o\d|chatgpt)/.test(id) && !NOT_CHAT.test(id)).sort().reverse();
      }
      case "google": {
        const schema = z.object({ models: z.array(z.object({ name: z.string(), supportedGenerationMethods: z.array(z.string()).default([]) })) });
        const { models } = await getJson("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { "x-goog-api-key": requireKey(connection) }, schema, info.name);
        return models.filter((m) => m.supportedGenerationMethods.includes("generateContent")).map((m) => m.name.replace(/^models\//, "")).filter((id) => !NOT_CHAT.test(id)).sort().reverse();
      }
      case "ollama": {
        const { models } = await getJson(`${endpointOf(connection)}/api/tags`, {}, z.object({ models: z.array(z.object({ name: z.string() })) }), info.name);
        return models.map((model) => model.name).filter((id) => !NOT_CHAT.test(id));
      }
      case "compatible": {
        const key = info.needsKey ? requireKey(connection) : keyOf(connection);
        const { data } = await getJson(`${endpointOf(connection)}/models`, key ? { Authorization: `Bearer ${key}` } : {}, OpenAiList, info.name);
        return data.map((model) => model.id).filter((id) => !NOT_CHAT.test(id)).sort();
      }
    }
  } catch (error) {
    throw explain(error, connection);
  }
}

/* ------------------------------------------------------------------ */
/* Asking                                                              */
/* ------------------------------------------------------------------ */

/** Models that take an effort level and can hand a declined request to another Claude model. */
const CURRENT_CLAUDE = /^claude-(opus-5(-\d)?|sonnet-5-\d|fable-5-\d)$/;
/** Models that think first and can be told how long. */
const THINKING_GPT = /^(gpt-(5|6)|o\d)/;

export function modelFor(request: DirectorRequest): LanguageModel {
  const info = PROVIDERS[request.provider];
  switch (info.api) {
    case "anthropic":
      return createAnthropic({ apiKey: requireKey(request) })(request.model);
    case "openai":
      return createOpenAI({ apiKey: requireKey(request) })(request.model);
    case "google":
      return createGoogle({ apiKey: requireKey(request) })(request.model);
    default:
      return createOpenAICompatible({
        name: request.provider,
        baseURL: endpointOf(request),
        apiKey: info.needsKey ? requireKey(request) : keyOf(request),
        // A server at home may need its time.
        ...(info.local && { fetch: patientFetch }),
      })(request.model);
  }
}

interface OllamaTurn { role: string; content: string; images?: string[] }

/** Ollama's own API, because its OpenAI-style one ignores the context size and would cut off long transcripts. */
async function* ollamaPieces(request: DirectorRequest, messages: OllamaTurn[], format: unknown, signal: AbortSignal): AsyncGenerator<string> {
  // A picture takes about as much room as a page of text.
  const needed = Math.ceil(messages.reduce((sum, m) => sum + m.content.length, 0) / 3) + messages.reduce((sum, m) => sum + (m.images?.length ?? 0), 0) * 1_400 + 5_000;
  const response = await patientFetch(`${endpointOf(request)}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    redirect: "error",
    signal,
    body: JSON.stringify({
      model: request.model,
      messages: messages.map(({ images, ...m }) => (images && images.length > 0 ? { ...m, images } : m)),
      ...(format !== undefined && { format }),
      think: false,
      // Streamed so a slow computer never looks like a dead connection.
      stream: true,
      options: { temperature: 0.2, num_ctx: Math.min(32_768, Math.max(8_192, needed)) },
    }),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    if (response.status === 404) throw new ProviderError(`Ollama does not have "${request.model}" yet. Run "ollama pull ${request.model}".`);
    console.error("Ollama error", response.status, body.slice(0, 500));
    throw new ProviderError(/memory/i.test(body) ? `This computer does not have enough free memory for "${request.model}". Try a smaller model.` : statusMessage("Ollama", response.status));
  }
  let pending = "";
  const decoder = new TextDecoder();
  const read = (line: string): string => {
    if (!line.trim()) return "";
    const chunk = JSON.parse(line) as { message?: { content?: string }; error?: string };
    if (chunk.error) {
      console.error("Ollama stopped", chunk.error);
      throw new ProviderError("Ollama stopped before it finished. Try again, or try a smaller model.");
    }
    return chunk.message?.content ?? "";
  };
  for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(bytes, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop()!;
    for (const line of lines) yield read(line);
  }
  yield read(pending);
}
async function askOllama(request: DirectorRequest, messages: OllamaTurn[], format: unknown, signal: AbortSignal): Promise<string> {
  let text = "";
  for await (const piece of ollamaPieces(request, messages, format, signal)) text += piece;
  return text;
}

const LOCAL_TIMEOUT_MS = 10 * 60_000;
const CLOUD_TIMEOUT_MS = 3 * 60_000;

/** Settings of each maker for how much thought goes into an answer. */
const optionsFor = (request: DirectorRequest, careful: boolean) => {
  const { api } = PROVIDERS[request.provider];
  return {
    ...(api === "anthropic" && CURRENT_CLAUDE.test(request.model) && {
      // If a safety classifier declines, the API retries on another model in the same call.
      anthropic: { effort: careful ? "high" : "medium", fallbacks: "default" } satisfies AnthropicLanguageModelOptions,
    }),
    ...(api === "openai" && {
      // Strict mode forbids optional fields, which the beats rely on. The reply is checked here anyway.
      openai: { strictJsonSchema: false, ...(THINKING_GPT.test(request.model) && { reasoningEffort: careful ? "medium" : "low" }) },
    }),
  };
};
const spelledOut = (system: string, schema: unknown) => `${system}\n\nReply with one JSON object and nothing else. It must match this JSON Schema:\n${JSON.stringify(schema)}`;

export interface Question<T> {
  system: string;
  prompt: string;
  /** Pictures to look at, or a video for a model that can watch one. */
  files?: { mediaType: string; data: Uint8Array | URL | Record<string, string> }[];
  schema: z.ZodType;
  name: string;
  /** Turns the reply into what was wanted, or null when nothing can be done with it. */
  read: (reply: unknown) => T | null;
  careful?: boolean;
}

/**
 * Puts a question to the chosen model and hands back the JSON it answered with, turned into what
 * was wanted by `read`. An answer that `read` can do nothing with counts as no answer.
 */
export async function ask<T>(request: DirectorRequest, { system, prompt, files = [], schema, name, read, careful = false }: Question<T>, signal?: AbortSignal): Promise<T> {
  const jsonSchema = z.toJSONSchema(schema);
  const info = PROVIDERS[request.provider];
  const timeout = AbortSignal.timeout(info.local ? LOCAL_TIMEOUT_MS : CLOUD_TIMEOUT_MS);
  const abortSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const unusable = () => new ProviderError(`"${request.model}" did not return anything Edith could use. ${info.local ? "A larger model usually helps." : "Try again, or pick another model."}`);

  /** `enforced` has the provider hold the model to the schema. Otherwise the schema is written into the instructions. */
  const once = async (enforced: boolean): Promise<unknown> => {
    const messages: ModelMessage[] = [{ role: "user", content: [...files.map(({ mediaType, data }) => ({ type: "file" as const, mediaType, data: data as Uint8Array })), { type: "text" as const, text: prompt }] }];
    const common = { model: modelFor(request), messages, maxOutputTokens: 20_000, abortSignal, providerOptions: optionsFor(request, careful) };
    if (!enforced) return readJson((await generateText({ ...common, instructions: spelledOut(system, jsonSchema) })).text);
    try {
      return (await generateText({ ...common, instructions: system, output: Output.object({ schema, name }) })).output;
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) return error.text ? readJson(error.text) : undefined;
      throw error;
    }
  };

  try {
    let reply: unknown;
    if (info.api === "ollama") reply = readJson(await askOllama(request, [{ role: "system", content: system }, { role: "user", content: prompt, images: files.filter((f) => f.data instanceof Uint8Array).map((f) => Buffer.from(f.data as Uint8Array).toString("base64")) }], jsonSchema, abortSignal));
    // These servers promise JSON but not a schema, so the schema goes in the instructions.
    else if (info.api === "compatible") reply = await once(false);
    else {
      // Every maker is picky about schemas in a way of their own. What one of them refuses still works as plain words.
      reply = await once(true).catch((error: unknown) => {
        if (APICallError.isInstance(error) && error.statusCode === 400 && !/retention/i.test(error.responseBody ?? "")) return once(false);
        throw error;
      });
      if (read(reply) === null) reply = await once(false);
    }
    const parsed = read(reply);
    if (!parsed) throw unusable();
    return parsed;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (!(error instanceof ProviderError)) logFailure("AI answer failed", request.provider, request.model, error);
    throw explain(error, request, request.model);
  }
}

/** What a model writes, piece by piece. An empty piece means it is still thinking. */
export async function* converse(request: DirectorRequest, { system, turns, careful = false, format }: { system: string; turns: { by: "person" | "edith"; text: string }[]; careful?: boolean; /** For models at home, which need to be held to the form. */ format?: unknown }, signal?: AbortSignal): AsyncGenerator<string> {
  const info = PROVIDERS[request.provider];
  const timeout = AbortSignal.timeout(info.local ? LOCAL_TIMEOUT_MS : CLOUD_TIMEOUT_MS * 2);
  const abortSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    if (info.api === "ollama") {
      yield* ollamaPieces(request, [{ role: "system", content: system }, ...turns.map((t) => ({ role: t.by === "person" ? "user" : "assistant", content: t.text }))], format, abortSignal);
      return;
    }
    const messages: ModelMessage[] = turns.map((t) => ({ role: t.by === "person" ? ("user" as const) : ("assistant" as const), content: t.text }));
    const { stream } = streamText({
      model: modelFor(request),
      // The long part never changes, so it is only paid for in full the first time.
      instructions: { role: "system", content: system, providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } },
      messages,
      maxOutputTokens: 24_000,
      abortSignal,
      providerOptions: optionsFor(request, careful),
      // Reported through the stream below, without request details in the log.
      onError: () => undefined,
    });
    for await (const part of stream) {
      if (part.type === "text-delta") yield part.text;
      else if (part.type === "reasoning-start" || part.type === "reasoning-delta") yield "";
      else if (part.type === "error") throw part.error;
      else if (part.type === "finish" && (part.finishReason === "content-filter" || part.finishReason === "error")) throw new ProviderError(`"${request.model}" stopped before it had finished. Try again, or say it another way.`);
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    if (!(error instanceof ProviderError)) logFailure("Conversation failed", request.provider, request.model, error);
    throw explain(error, request, request.model);
  }
}

/** Runs the director on the chosen model and returns only what fits the schema. */
export const askForPlan = (request: DirectorRequest, system: string, prompt: string, signal?: AbortSignal): Promise<ParsedPlan> =>
  ask(request, { system, prompt, schema: AiEditPlanSchema, name: "edit_plan", read: toPlan }, signal);

/** Asks which parts of a talk are worth keeping. Sentences are counted from 0, the way the prompt numbers them. */
export const askForMoments = (request: DirectorRequest, system: string, prompt: string, signal?: AbortSignal): Promise<AiMoments> =>
  ask(request, { system, prompt, schema: AiMomentsSchema, name: "moments", read: (reply) => { const parsed = AiMomentsSchema.safeParse(reply); return parsed.success && parsed.data.moments.length > 0 ? parsed.data : null; } }, signal);
