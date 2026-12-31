import { create } from "zustand";
import { z } from "zod";
import { JobChoiceSchema, JobIdSchema, resolveJob, type JobChoice, type JobId, type LanguageJob, type Resolved } from "@/lib/ai/jobs";
import { BriefSchema, isProvider, KeyIdSchema, PROVIDERS, ProviderIdSchema, type DirectorRequest, type KeyId, type ServerStatus } from "@/lib/ai/providers";
import { SpeechEngineSchema } from "@/lib/speech";
import { MapKeysSchema, setMapKeys } from "@/remotion/maps/keys";
import { onOtherTab } from "@/store/other-tabs";
import { CutOptionsSchema } from "@/types/timeline";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Earlier versions knew one provider, for the director. That choice becomes the one for directing. */
function upgraded(value: unknown): unknown {
  if (!isRecord(value) || value.jobs !== undefined || typeof value.provider !== "string") return value;
  const model = isRecord(value.models) ? value.models[value.provider] : undefined;
  return typeof model === "string" && model ? { ...value, jobs: { direct: { provider: value.provider, model } } } : value;
}
/** Keys used to be kept in two places. */
function flattened(value: unknown): unknown {
  if (!isRecord(value) || !isRecord(value.providers)) return value;
  return { ...value.providers, ...(typeof value.deepgram === "string" && value.deepgram && { deepgram: value.deepgram }) };
}

/**
 * Choices that belong to the person, not to a project. Keys live only in this browser: they
 * are sent with a request, used once by the server, and never written down there.
 */
const SettingsSchema = z.preprocess(upgraded, z.object({
  /** Who does what. A job that is not in here goes to the best that there is a key for. */
  jobs: z.partialRecord(JobIdSchema, JobChoiceSchema).default({}),
  baseUrls: z.partialRecord(ProviderIdSchema, z.string()).default({}),
  /** Who listens to new clips. Null takes the best thing that is ready. */
  speech: SpeechEngineSchema.nullable().default(null),
  brief: BriefSchema.default({ notes: "", density: "balanced" }),
  cut: CutOptionsSchema.default({ pauses: true, fillers: true, pace: "natural" }),
  /** Off keeps keys only until the browser is closed. */
  rememberKeys: z.boolean().default(true),
}));
const KeysSchema = z.preprocess(flattened, z.partialRecord(KeyIdSchema, z.string()));

export type Settings = z.infer<typeof SettingsSchema>;
export type Keys = z.infer<typeof KeysSchema>;
interface SettingsState extends Settings {
  keys: Keys;
  /** What the server can do by itself, once it has been asked. */
  server: ServerStatus | null;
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
  return { ...settings, keys: read(inBrowser ? (settings.rememberKeys ? localStorage : sessionStorage) : undefined, KEYS_KEY, KeysSchema), server: null };
}

export const useSettings = create<SettingsState>()(() => load());

// Maps are drawn by the video itself, which knows nothing of settings, so their key is handed to them.
const giveMapKey = ({ keys }: Pick<SettingsState, "keys">) => setMapKeys(MapKeysSchema.safeParse({ maptiler: keys.maptiler }).data ?? {});
if (inBrowser) { giveMapKey(useSettings.getState()); useSettings.subscribe(giveMapKey); }

onOtherTab([SETTINGS_KEY, KEYS_KEY], () => useSettings.setState(({ server }) => ({ ...load(), server })));

export function updateSettings(patch: Partial<Settings>): void {
  useSettings.setState(patch);
  save();
}

export function setKey(id: KeyId, value: string): void {
  const { [id]: _old, ...others } = useSettings.getState().keys;
  useSettings.setState({ keys: value ? { ...others, [id]: value } : others });
  save();
}
/** Gives a job to someone, or back to whoever is best among the keys there are. */
export function setJob(job: JobId, choice: JobChoice | null): void {
  const { [job]: _old, ...others } = useSettings.getState().jobs;
  updateSettings({ jobs: choice ? { ...others, [job]: choice } : others });
}

function save() {
  const { keys, server: _server, ...settings } = useSettings.getState();
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    const [home, other] = settings.rememberKeys ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
    home.setItem(KEYS_KEY, JSON.stringify(keys));
    other.removeItem(KEYS_KEY);
  } catch (error) {
    console.warn("Settings could not be saved", error);
  }
}

type Known = Pick<SettingsState, "jobs" | "keys" | "server">;
export const hasKey = (id: KeyId, { keys, server }: Pick<SettingsState, "keys" | "server"> = useSettings.getState()): boolean => Boolean(keys[id]) || (server?.providers.includes(id) ?? false);
/** Who does a job right now, with the reason why. */
export function whoDoes(job: JobId, state: Known = useSettings.getState()): Resolved | null {
  const who = resolveJob(job, state.jobs, (id) => hasKey(id, state));
  // A server that brings its own key also says which model to take with it.
  const theirs = who?.how === "auto" && who.provider === "anthropic" && (job === "direct" || job === "chat") && !state.keys.anthropic;
  return theirs && state.server ? { ...who, model: state.server.defaultModel } : who;
}

/**
 * What to send with a request: who is to do it, or null for nobody, which is also what someone without a key is.
 * Undefined as long as it is not known what the server can do by itself, and then the server decides.
 */
export function requestFor(job: LanguageJob, state: SettingsState = useSettings.getState()): DirectorRequest | null | undefined {
  const who = whoDoes(job, state);
  if (!who || !isProvider(who.provider) || !who.model || (PROVIDERS[who.provider].needsKey && !hasKey(who.provider, state))) return state.server === null && state.jobs[job]?.provider !== "none" ? undefined : null;
  const { provider, model } = who;
  return {
    provider,
    model,
    ...(state.keys[provider] && { apiKey: state.keys[provider] }),
    ...(PROVIDERS[provider].local && state.baseUrls[provider] && { baseUrl: state.baseUrls[provider] }),
  };
}
export const directorRequest = (): DirectorRequest | null | undefined => requestFor("direct");

export const keyFor = (id: KeyId): string | undefined => useSettings.getState().keys[id] || undefined;
