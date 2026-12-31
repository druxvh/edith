import "server-only";
import { APICallError } from "ai";
import { z } from "zod";
import { DEFAULT_ANTHROPIC_MODEL, KEY_IDS, keyInfo, PROVIDERS, SERVICES, type Connection, type KeyId, type ServerStatus, type ServiceId } from "../ai/providers";

/** Everything needed to reach a provider: its address, the key to use, and words for what went wrong. */

/** An error whose message is written for the person using the app and never contains a key. */
export class ProviderError extends Error {}

/**
 * A local address in a request makes this server fetch it. That is the point on your own
 * computer, but on a shared server it would let strangers probe the network behind it.
 */
export const localModelsAllowed = () => process.env.NODE_ENV !== "production" || process.env.EDITH_LOCAL_MODELS === "1";

export function endpointOf(connection: Connection): string {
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
  if (/^169\.254\.|^\[?fe80:|^\[?::ffff:169\.254\./i.test(url.hostname) || url.hostname === "metadata.google.internal") throw new ProviderError("That address is not allowed.");
  return raw.replace(/\/+$/, "");
}

export function keyOf(connection: Connection): string | undefined {
  const { env, local } = PROVIDERS[connection.provider];
  return connection.apiKey || (env && !local ? process.env[env] : undefined) || undefined;
}
export function requireKey(connection: Connection): string {
  const key = keyOf(connection);
  if (!key) throw new ProviderError(`Add your ${PROVIDERS[connection.provider].name} key in Settings.`);
  return key;
}
/** The same for a service that does one thing, or for a provider used for something other than talking. */
export function keyForId(id: KeyId, given: string | undefined): string {
  const { env, name } = keyInfo(id);
  const key = given || (env ? process.env[env] : undefined);
  if (!key) throw new ProviderError(`Add your ${name} key in Settings.`);
  return key;
}

export function serverStatus(): ServerStatus {
  return {
    providers: KEY_IDS.filter((id) => { const { env } = keyInfo(id); return env !== undefined && Boolean(process.env[env]); }),
    localModels: localModelsAllowed(),
    defaultModel: process.env.AI_DIRECTOR_MODEL || DEFAULT_ANTHROPIC_MODEL,
  };
}

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

export const statusMessage = (name: string, status: number, model?: string): string => {
  if (status === 401 || status === 403) return `${name} rejected the key. Check it in Settings.`;
  if (status === 404) return model ? `${name} has no model called "${model}".` : `${name} answered, but not at that address.`;
  if (status === 402) return `Your ${name} account is out of credit.`;
  if (status === 413) return `That was too much at once for ${name}.`;
  if (status === 429) return `${name} is limiting requests on this key. Wait a moment and try again.`;
  if (status >= 500) return `${name} had a problem on its side. Try again in a moment.`;
  return `${name} refused the request (${status}).`;
};

/** Turns whatever a provider or the network threw into something a person can act on. */
export function explained(error: unknown, name: string, model?: string): Error {
  if (error instanceof ProviderError) return error;
  if (error instanceof Error && error.name === "AbortError") return error;
  // Retries wrap the last answer in an error of their own.
  const cause = error instanceof Error && "lastError" in error ? (error as { lastError: unknown }).lastError : error;
  if (APICallError.isInstance(cause) && cause.statusCode) {
    // The one refusal that is about the account and not about the request.
    if (cause.statusCode === 400 && /retention/i.test(cause.responseBody ?? "")) return new ProviderError(`"${model}" needs 30-day data retention on your ${name} account. Take claude-sonnet-5-6 or claude-opus-5-5 instead.`);
    return new ProviderError(statusMessage(name, cause.statusCode, model));
  }
  if (cause instanceof Error && cause.name === "TimeoutError") return new ProviderError(`${name} took too long to answer.`);
  return new ProviderError(`Could not reach ${name}. Check your connection and try again.`);
}

export function explain(error: unknown, connection: Connection, model?: string): Error {
  const { name, local } = PROVIDERS[connection.provider];
  if (local && !(error instanceof ProviderError) && !(error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) && !APICallError.isInstance(error)) {
    const at = connection.baseUrl || PROVIDERS[connection.provider].baseUrl;
    return new ProviderError(connection.provider === "ollama" ? `Ollama is not answering at ${at}. Open the Ollama app, or run "ollama serve".` : `Nothing is answering at ${at}. Check that the server is running.`);
  }
  return explained(error, name, model);
}

/**
 * What goes into the log. Never the error object, whose request details can include headers, and never
 * the words of a provider either: some of them repeat the key that was wrong.
 */
export function logFailure(what: string, who: string, model: string, error: unknown): void {
  const cause = error instanceof Error && "lastError" in error ? (error as { lastError: unknown }).lastError : error;
  const known = APICallError.isInstance(cause) ? `answered ${cause.statusCode ?? "nothing"}` : cause instanceof Error ? `${cause.name}: ${cause.message.slice(0, 200).replace(/[\w-]{16,}/g, "…")}` : "unknown error";
  console.error(what, who, model, known);
}

export async function getJson<S extends z.ZodType>(url: string, headers: Record<string, string>, schema: S, name: string, signal: AbortSignal = AbortSignal.timeout(12_000)): Promise<z.output<S>> {
  const response = await fetch(url, { headers, redirect: "error", signal, cache: "no-store" });
  if (!response.ok) throw new ProviderError(statusMessage(name, response.status));
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ProviderError(`${name} sent something Edith could not read.`);
  return parsed.data;
}

/* ------------------------------------------------------------------ */
/* Is this key right?                                                  */
/* ------------------------------------------------------------------ */

/** Asks a service whether it knows a key, in the way that costs nothing. */
export async function checkService(id: ServiceId, given: string | undefined): Promise<string> {
  const { name } = SERVICES[id];
  const key = keyForId(id, given);
  const ask = async (url: string, headers: Record<string, string> = {}) => {
    const response = await fetch(url, { headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12_000) });
    return { ok: response.ok, status: response.status, text: await response.text().catch(() => "") };
  };
  try {
    switch (id) {
      case "elevenlabs": {
        const answer = await ask("https://api.elevenlabs.io/v1/models", { "xi-api-key": key });
        // A key may be limited to some jobs. It is right all the same, and says so when a job is not among them.
        if (answer.ok || /missing_permissions/.test(answer.text)) return answer.ok ? "Connected." : "Connected. This key is limited to some jobs.";
        throw new ProviderError(statusMessage(name, answer.status));
      }
      case "deepgram": {
        const answer = await ask("https://api.deepgram.com/v1/auth/token", { Authorization: `Token ${key}` });
        if (answer.ok) return "Connected.";
        throw new ProviderError(statusMessage(name, answer.status));
      }
      case "maptiler": {
        const answer = await ask(`https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${encodeURIComponent(key)}`);
        if (answer.ok) return "Connected. Maps now use sharp satellite pictures.";
        throw new ProviderError(answer.status === 403 ? "MapTiler rejected the key. If it is limited to a website, allow localhost as well." : statusMessage(name, answer.status));
      }
      case "mapillary": {
        const answer = await ask(`https://graph.mapillary.com/images?access_token=${encodeURIComponent(key)}&fields=id&limit=1&bbox=2.2940,48.8580,2.2950,48.8590`);
        if (answer.ok) return "Connected. Street photos can be searched.";
        throw new ProviderError(answer.status === 400 || answer.status === 401 || answer.status === 403 ? "Mapillary rejected the token. Take the client token, not the secret." : statusMessage(name, answer.status));
      }
    }
  } catch (error) {
    throw explained(error, name);
  }
}
