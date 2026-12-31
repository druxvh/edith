import { create } from "zustand";
import { z } from "zod";
import { BriefSchema, PROVIDERS, ProviderIdSchema, type DirectorRequest, type ProviderId } from "@/lib/ai/providers";
import { SpeechEngineSchema } from "@/lib/speech";
import { CutOptionsSchema } from "@/types/timeline";

/**
 * Choices that belong to the person, not to a project. Keys live only in this browser: they
 * are sent with a request, used once by the server, and never written down there.
 */
const SettingsSchema = z.object({
  /** Null follows the server: its own key if it has one, built-in rules otherwise. */
  provider: ProviderIdSchema.nullable().default(null),
  models: z.partialRecord(ProviderIdSchema, z.string()).default({}),
  baseUrls: z.partialRecord(ProviderIdSchema, z.string()).default({}),
  /** Who listens to new clips. Null takes the best thing that is ready. */
  speech: SpeechEngineSchema.nullable().default(null),
  brief: BriefSchema.default({ notes: "", density: "balanced" }),
  cut: CutOptionsSchema.default({ pauses: true, fillers: true, pace: "natural" }),
  /** Off keeps keys only until the browser is closed. */
  rememberKeys: z.boolean().default(true),
});
const KeysSchema = z.object({
  providers: z.partialRecord(ProviderIdSchema, z.string()).default({}),
  deepgram: z.string().default(""),
});

export type Settings = z.infer<typeof SettingsSchema>;
export type Keys = z.infer<typeof KeysSchema>;
interface SettingsState extends Settings {
  keys: Keys;
}

const SETTINGS_KEY = "edith:settings:v1";
const KEYS_KEY = "edith:keys:v1";

function read<S extends z.ZodType>(storage: Storage | undefined, key: string, schema: S): z.output<S> {
  try {
    const parsed = schema.safeParse(JSON.parse(storage?.getItem(key) ?? "{}"));
    if (parsed.success) return parsed.data;
  } catch {
    // Unreadable settings are not worth stopping for; the defaults work.
  }
  return schema.parse({});
}

const inBrowser = typeof window !== "undefined";
function load(): SettingsState {
  const settings = read(inBrowser ? localStorage : undefined, SETTINGS_KEY, SettingsSchema);
  return { ...settings, keys: read(inBrowser ? (settings.rememberKeys ? localStorage : sessionStorage) : undefined, KEYS_KEY, KeysSchema) };
}

export const useSettings = create<SettingsState>()(() => load());

export function updateSettings(patch: Partial<Settings>): void {
  useSettings.setState(patch);
  save();
}

export function setKey(provider: ProviderId | "deepgram", value: string): void {
  const { keys } = useSettings.getState();
  useSettings.setState({ keys: provider === "deepgram" ? { ...keys, deepgram: value } : { ...keys, providers: { ...keys.providers, [provider]: value } } });
  save();
}

function save() {
  const { keys, ...settings } = useSettings.getState();
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    const [home, other] = settings.rememberKeys ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
    home.setItem(KEYS_KEY, JSON.stringify(keys));
    other.removeItem(KEYS_KEY);
  } catch (error) {
    console.warn("Settings could not be saved", error);
  }
}

/** What to send with a request, or undefined to let the server decide. */
export function directorRequest({ provider, models, baseUrls, keys }: SettingsState = useSettings.getState()): DirectorRequest | undefined {
  const model = provider && models[provider];
  if (!provider || !model) return undefined;
  return {
    provider,
    model,
    ...(keys.providers[provider] && { apiKey: keys.providers[provider] }),
    ...(PROVIDERS[provider].local && baseUrls[provider] && { baseUrl: baseUrls[provider] }),
  };
}

export const deepgramKey = () => useSettings.getState().keys.deepgram || undefined;
