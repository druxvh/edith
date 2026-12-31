import { z } from "zod";

/** Where the AI Director can run. Shared by the settings screen and the server. */
export const PROVIDER_IDS = ["anthropic", "openai", "google", "openrouter", "groq", "mistral", "xai", "deepseek", "ollama", "custom"] as const;
export const ProviderIdSchema = z.enum(PROVIDER_IDS);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

export interface ProviderInfo {
  name: string;
  /** Which protocol the server speaks to it. */
  api: "anthropic" | "openai" | "google" | "compatible" | "ollama";
  summary: string;
  baseUrl?: string;
  /** Where people create a key. */
  keyUrl?: string;
  needsKey: boolean;
  /** Runs on the person's own machine or network, so its address can be changed. */
  local?: boolean;
  env?: string;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  anthropic: { name: "Anthropic", api: "anthropic", summary: "Claude models", keyUrl: "https://platform.claude.com/settings/keys", needsKey: true, env: "ANTHROPIC_API_KEY" },
  openai: { name: "OpenAI", api: "openai", summary: "GPT models", keyUrl: "https://platform.openai.com/api-keys", needsKey: true, env: "OPENAI_API_KEY" },
  google: { name: "Google Gemini", api: "google", summary: "Gemini models", keyUrl: "https://aistudio.google.com/apikey", needsKey: true, env: "GOOGLE_GENERATIVE_AI_API_KEY" },
  openrouter: { name: "OpenRouter", api: "compatible", summary: "Hundreds of models with one key", baseUrl: "https://openrouter.ai/api/v1", keyUrl: "https://openrouter.ai/keys", needsKey: true, env: "OPENROUTER_API_KEY" },
  groq: { name: "Groq", api: "compatible", summary: "Open models, very fast", baseUrl: "https://api.groq.com/openai/v1", keyUrl: "https://console.groq.com/keys", needsKey: true, env: "GROQ_API_KEY" },
  mistral: { name: "Mistral", api: "compatible", summary: "Mistral models", baseUrl: "https://api.mistral.ai/v1", keyUrl: "https://console.mistral.ai/api-keys", needsKey: true, env: "MISTRAL_API_KEY" },
  xai: { name: "xAI", api: "compatible", summary: "Grok models", baseUrl: "https://api.x.ai/v1", keyUrl: "https://console.x.ai", needsKey: true, env: "XAI_API_KEY" },
  deepseek: { name: "DeepSeek", api: "compatible", summary: "DeepSeek models", baseUrl: "https://api.deepseek.com/v1", keyUrl: "https://platform.deepseek.com/api_keys", needsKey: true, env: "DEEPSEEK_API_KEY" },
  ollama: { name: "Ollama", api: "ollama", summary: "Free, on this computer", baseUrl: "http://localhost:11434", needsKey: false, local: true, env: "OLLAMA_BASE_URL" },
  custom: { name: "Other server", api: "compatible", summary: "LM Studio, vLLM or any OpenAI-style API", baseUrl: "http://localhost:1234/v1", needsKey: false, local: true },
};

export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-6";

/** Services that do one thing and hold no conversation. They need a key as well. */
export const SERVICE_IDS = ["elevenlabs", "deepgram", "maptiler", "mapillary"] as const;
export type ServiceId = (typeof SERVICE_IDS)[number];
export const SERVICES: Record<ServiceId, { name: string; summary: string; keyUrl: string; env: string }> = {
  elevenlabs: { name: "ElevenLabs", summary: "Voices, listening and sound effects", keyUrl: "https://elevenlabs.io/app/settings/api-keys", env: "ELEVENLABS_API_KEY" },
  deepgram: { name: "Deepgram", summary: "Fast listening", keyUrl: "https://console.deepgram.com", env: "DEEPGRAM_API_KEY" },
  maptiler: { name: "MapTiler", summary: "Sharp satellite pictures for maps", keyUrl: "https://cloud.maptiler.com/account/keys", env: "MAPTILER_API_KEY" },
  mapillary: { name: "Mapillary", summary: "Street photos from all round", keyUrl: "https://www.mapillary.com/dashboard/developers", env: "MAPILLARY_TOKEN" },
};

/** Everything a key can be kept for. */
export const KEY_IDS = [...PROVIDER_IDS, ...SERVICE_IDS] as const;
export const KeyIdSchema = z.enum(KEY_IDS);
export type KeyId = z.infer<typeof KeyIdSchema>;
export const isProvider = (id: string): id is ProviderId => (PROVIDER_IDS as readonly string[]).includes(id);
export const keyInfo = (id: KeyId): { name: string; summary: string; keyUrl?: string; env?: string } => (isProvider(id) ? PROVIDERS[id] : SERVICES[id]);

/** What one request needs to reach a model. Keys pass through the server and are never stored there. */
export const ConnectionSchema = z.object({
  provider: ProviderIdSchema,
  apiKey: z.string().trim().max(400).optional(),
  baseUrl: z.string().trim().max(400).optional(),
});
export type Connection = z.infer<typeof ConnectionSchema>;

export const DENSITIES = ["light", "balanced", "rich"] as const;
export const DirectorRequestSchema = ConnectionSchema.extend({ model: z.string().trim().min(1).max(200) });
export type DirectorRequest = z.infer<typeof DirectorRequestSchema>;

export const BriefSchema = z.object({
  /** The person's own notes to the director. */
  notes: z.string().max(2000).default(""),
  density: z.enum(DENSITIES).default("balanced"),
});
export type Brief = z.infer<typeof BriefSchema>;

export const ServerStatusSchema = z.object({
  /** What the server already has a key for, from its environment. */
  providers: z.array(KeyIdSchema),
  /** Whether this server may call models on a local or private address. */
  localModels: z.boolean(),
  defaultModel: z.string(),
});
export type ServerStatus = z.infer<typeof ServerStatusSchema>;
