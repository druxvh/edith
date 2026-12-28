import "server-only";
import { createAnthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, generateObject, NoObjectGeneratedError, type LanguageModel } from "ai";
import { z } from "zod";
import { DEFAULT_ANTHROPIC_MODEL, PROVIDER_IDS, PROVIDERS, type Connection, type DirectorRequest, type ServerStatus } from "../ai/providers";
import { readJson, toPlan, type ParsedPlan } from "../director/parse-plan";
import { AiMomentsSchema, type AiMoments } from "../highlights/ask-schema";
import { AiEditPlanSchema } from "../../types/timeline";

/** An error whose message is written for the person using the app and never contains a key. */
export class ProviderError extends Error {}

/* ------------------------------------------------------------------ */
/* Connections                                                         */
/* ------------------------------------------------------------------ */

/**
 * A local address in a request makes this server fetch it. That is the point on your own
 * computer, but on a shared server it would let strangers probe the network behind it.
 */
export const localModelsAllowed = () => process.env.NODE_ENV !== "production" || process.env.EDITH_LOCAL_MODELS === "1";

function endpointOf(connection: Connection): string {
  const info = PROVIDERS[connection.provider];
  if (!info.local) return info.baseUrl ?? "";
  if (!localModelsAllowed()) {
    throw new ProviderError("Local models are off on this server. Start it with EDITH_LOCAL_MODELS=1 to allow them.");
  }
  const raw = connection.baseUrl || (info.env ? process.env[info.env] : undefined) || info.baseUrl!;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ProviderError(`"${raw}" is not a web address. It should look like ${info.baseUrl}.`);
  }
  if (!/^https?:$/.test(url.protocol)) throw new ProviderError("The server address must start with http:// or https://.");
  // Cloud machines hand out their own credentials on this range. Nothing legitimate runs there.
  if (/^169\.254\.|^\[?fe80:/i.test(url.hostname)) throw new ProviderError("That address is not allowed.");
  return raw.replace(/\/+$/, "");
}

function keyOf(connection: Connection): string | undefined {
  const { env, local } = PROVIDERS[connection.provider];
  return connection.apiKey || (env && !local ? process.env[env] : undefined) || undefined;
}

function requireKey(connection: Connection): string {
  const key = keyOf(connection);
  if (!key) throw new ProviderError(`Add your ${PROVIDERS[connection.provider].name} key in Settings.`);
  return key;
}

export function serverStatus(): ServerStatus {
  return {
    providers: PROVIDER_IDS.filter((id) => {
      const { env } = PROVIDERS[id];
      return env !== undefined && Boolean(process.env[env]);
    }),
    deepgram: Boolean(process.env.DEEPGRAM_API_KEY),
    localModels: localModelsAllowed(),
    defaultModel: process.env.AI_DIRECTOR_MODEL || DEFAULT_ANTHROPIC_MODEL,
  };
}

/** The director set up on the server, for people who have not chosen one in Settings. */
export const directorFromEnv = (): DirectorRequest | null =>
  process.env.ANTHROPIC_API_KEY ? { provider: "anthropic", model: process.env.AI_DIRECTOR_MODEL || DEFAULT_ANTHROPIC_MODEL } : null;

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

const statusMessage = (name: string, status: number, model?: string): string => {
  if (status === 401 || status === 403) return `${name} rejected the key. Check it in Settings.`;
  if (status === 404) return model ? `${name} has no model called "${model}".` : `${name} answered, but not at that address.`;
  if (status === 402) return `Your ${name} account is out of credit.`;
  if (status === 429) return `${name} is limiting requests on this key. Wait a moment and try again.`;
  if (status >= 500) return `${name} had a problem on its side. Try again in a moment.`;
  return `${name} refused the request (${status}).`;
};

function explain(error: unknown, connection: Connection, model?: string): Error {
  if (error instanceof ProviderError) return error;
  if (error instanceof Error && error.name === "AbortError") return error;
  const { name, local } = PROVIDERS[connection.provider];
  if (APICallError.isInstance(error) && error.statusCode) return new ProviderError(statusMessage(name, error.statusCode, model));
  if (error instanceof Error && error.name === "TimeoutError") return new ProviderError(`${name} took too long to answer.`);
  if (local) {
    const at = connection.baseUrl || PROVIDERS[connection.provider].baseUrl;
    return new ProviderError(connection.provider === "ollama" ? `Ollama is not answering at ${at}. Open the Ollama app, or run "ollama serve".` : `Nothing is answering at ${at}. Check that the server is running.`);
  }
  return new ProviderError(`Could not reach ${name}. Check your connection and try again.`);
}

/* ------------------------------------------------------------------ */
/* Listing models                                                      */
/* ------------------------------------------------------------------ */

async function getJson<S extends z.ZodType>(url: string, headers: Record<string, string>, schema: S, name: string): Promise<z.output<S>> {
  const response = await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(12_000), cache: "no-store" });
  if (!response.ok) throw new ProviderError(statusMessage(name, response.status));
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ProviderError(`${name} sent a list Edith could not read.`);
  return parsed.data;
}

const OpenAiList = z.object({ data: z.array(z.object({ id: z.string() })) });
/** Models that cannot hold a conversation, going by how vendors name them. */
const NOT_CHAT = /embed|whisper|tts|audio|realtime|image|dall-e|moderation|transcribe|search|sora|rerank|guard|ocr|babbage|davinci|instruct-0914/i;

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

function modelFor(request: DirectorRequest): LanguageModel {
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
      })(request.model);
  }
}

/** Ollama's own API, because its OpenAI-style one ignores the context size and would cut off long transcripts. */
async function askOllama(request: DirectorRequest, system: string, prompt: string, format: unknown, signal: AbortSignal): Promise<string> {
  const needed = Math.ceil((system.length + prompt.length) / 3) + 5_000;
  const response = await fetch(`${endpointOf(request)}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    redirect: "error",
    signal,
    body: JSON.stringify({
      model: request.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
      format,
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
  let text = "";
  let pending = "";
  const decoder = new TextDecoder();
  const take = (line: string) => {
    if (!line.trim()) return;
    const chunk = JSON.parse(line) as { message?: { content?: string }; error?: string };
    if (chunk.error) {
      console.error("Ollama stopped", chunk.error);
      throw new ProviderError("Ollama stopped before it finished. Try again, or try a smaller model.");
    }
    text += chunk.message?.content ?? "";
  };
  for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(bytes, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop()!;
    lines.forEach(take);
  }
  take(pending);
  return text;
}

const LOCAL_TIMEOUT_MS = 10 * 60_000;
const CLOUD_TIMEOUT_MS = 3 * 60_000;

/**
 * Puts a question to the chosen model and hands back the JSON it answered with, turned into what
 * was wanted by `read`. An answer that `read` can do nothing with counts as no answer.
 */
async function ask<T>(request: DirectorRequest, { system, prompt, schema, name, read }: { system: string; prompt: string; schema: z.ZodType; name: string; read: (reply: unknown) => T | null }, signal?: AbortSignal): Promise<T> {
  const jsonSchema = z.toJSONSchema(schema);
  const info = PROVIDERS[request.provider];
  const timeout = AbortSignal.timeout(info.local ? LOCAL_TIMEOUT_MS : CLOUD_TIMEOUT_MS);
  const abortSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const unusable = () => new ProviderError(`"${request.model}" did not return anything Edith could use. ${info.local ? "A larger model usually helps." : "Try again, or pick another model."}`);

  try {
    let reply: unknown;
    if (info.api === "ollama") {
      reply = readJson(await askOllama(request, system, prompt, jsonSchema, abortSignal));
    } else {
      // These servers promise JSON but not a schema, so the schema goes in the instructions.
      const spelledOut = info.api === "compatible" ? `${system}\n\nReply with one JSON object and nothing else. It must match this JSON Schema:\n${JSON.stringify(jsonSchema)}` : system;
      try {
        const { object } = await generateObject({
          model: modelFor(request),
          schema,
          schemaName: name,
          system: spelledOut,
          prompt,
          maxOutputTokens: 16_000,
          abortSignal,
          providerOptions: {
            ...(info.api === "anthropic" && CURRENT_CLAUDE.test(request.model) && {
              // If a safety classifier declines, the API retries on another model in the same call.
              anthropic: { effort: "medium", fallbacks: "default" } satisfies AnthropicLanguageModelOptions,
            }),
            // Strict mode forbids optional fields, which the beats rely on. The reply is checked here anyway.
            ...(info.api === "openai" && { openai: { strictJsonSchema: false } }),
          },
        });
        reply = object;
      } catch (error) {
        if (!NoObjectGeneratedError.isInstance(error)) throw error;
        reply = error.text ? readJson(error.text) : undefined;
      }
    }
    const parsed = read(reply);
    if (!parsed) throw unusable();
    return parsed;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (!(error instanceof ProviderError)) {
      // Never the error object itself: its request details can include headers.
      console.error("AI Director failed", request.provider, request.model, error instanceof Error ? `${error.name}: ${error.message}` : "unknown error");
    }
    throw explain(error, request, request.model);
  }
}

/** Runs the director on the chosen model and returns only what fits the schema. */
export const askForPlan = (request: DirectorRequest, system: string, prompt: string, signal?: AbortSignal): Promise<ParsedPlan> =>
  ask(request, { system, prompt, schema: AiEditPlanSchema, name: "edit_plan", read: toPlan }, signal);

/** Asks which parts of a talk are worth keeping. Sentences are counted from 0, the way the prompt numbers them. */
export const askForMoments = (request: DirectorRequest, system: string, prompt: string, signal?: AbortSignal): Promise<AiMoments> =>
  ask(request, { system, prompt, schema: AiMomentsSchema, name: "moments", read: (reply) => { const parsed = AiMomentsSchema.safeParse(reply); return parsed.success && parsed.data.moments.length > 0 ? parsed.data : null; } }, signal);
