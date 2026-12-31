import { z } from "zod";
import type { KeyId, ProviderId } from "./providers";

/**
 * Everything Edith can hand to a model, and which one is worth taking for it. Checked against the makers'
 * own pages and public comparisons at the end of December 2026. A model that is not in here works as well:
 * the lists only say what to choose when you do not want to choose.
 */
export const JOB_IDS = ["listen", "direct", "chat", "look", "picture", "speak", "maps"] as const;
export const JobIdSchema = z.enum(JOB_IDS);
export type JobId = z.infer<typeof JobIdSchema>;
export const CHECKED = "December 2026";

export type Tier = "best" | "value" | "one" | "free";
export const TIER_NAMES: Record<Tier, string> = { best: "Best", value: "Best value", one: "One key for all", free: "Free" };

export interface Pick {
  tier: Tier;
  /** Who runs it. `here` is this computer. */
  provider: KeyId | "here";
  model: string;
  name: string;
  why: string;
  price: string;
  /** Something to know before choosing it. */
  note?: string;
  /** What it can take in, for the ones that look at things. */
  sees?: "video" | "pictures";
}

interface Job {
  name: string;
  /** What it is for, in one line. */
  about: string;
  /** What happens without any model. */
  without: string;
  picks: Pick[];
}

export const JOBS: Record<JobId, Job> = {
  listen: {
    name: "Listen",
    about: "Hears every word and who says it. Captions, cuts and graphics all hang on this.",
    without: "Without it you get the plain clip.",
    picks: [
      { tier: "best", provider: "elevenlabs", model: "scribe_v3", name: "Scribe v3", why: "Makes the fewest mistakes and tells up to 32 people apart. Hears Hindi and English together.", price: "$0.20 an hour" },
      { tier: "value", provider: "xai", model: "grok-voice-transcribe-2.0", name: "Grok Voice Transcribe 2", why: "Nearly as exact for half the price, with speakers.", price: "$0.10 an hour" },
      { tier: "free", provider: "here", model: "accurate", name: "Parakeet v3", why: "Runs on this computer, so the clip never leaves it. English and 24 other European languages.", price: "Free" },
      { tier: "value", provider: "deepgram", model: "nova-3", name: "Deepgram Nova-3", why: "Very fast, and good with Indian English.", price: "$0.26 an hour" },
    ],
  },
  direct: {
    name: "Direct",
    about: "Reads the talk and decides which moments get a chart, a title or a transition.",
    without: "Without it, fixed rules find spoken numbers, lists and names.",
    picks: [
      { tier: "best", provider: "anthropic", model: "claude-opus-5-6", name: "Claude Opus 5.6", why: "The best judge of what matters in a talk, and it keeps to the format.", price: "$4 in, $20 out per million tokens", note: "Needs 30-day data retention on the Anthropic account. With zero retention take Claude Sonnet 5.6." },
      { tier: "value", provider: "openai", model: "gpt-6.2-sol", name: "GPT-6.2 Sol", why: "Close behind, quick to answer, half the price.", price: "$2 in, $10 out per million tokens" },
      { tier: "one", provider: "google", model: "gemini-helium", name: "Gemini Helium", why: "Good at this and at five other jobs, so one key is enough.", price: "$1.50 in, $7.50 out per million tokens" },
      { tier: "value", provider: "anthropic", model: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", why: "Nearly as good as Opus at half the price, without the data rule.", price: "$2 in, $10 out per million tokens" },
      { tier: "free", provider: "ollama", model: "bonsai-2:9b", name: "Bonsai 2, 9B", why: "Runs on this computer with 8 GB of memory. Simple edits work, fine judgement does not.", price: "Free, 3.2 GB" },
      { tier: "free", provider: "ollama", model: "bonsai-2:27b", name: "Bonsai 2, 27B", why: "The same for a computer with 16 GB.", price: "Free, 8.3 GB" },
      { tier: "free", provider: "ollama", model: "muse-glimmer-1.5:30b", name: "Muse Glimmer 1.5", why: "The strongest that fits at home. Wants 32 GB, or a graphics card with 24.", price: "Free, 19 GB" },
      { tier: "one", provider: "openrouter", model: "anthropic/claude-opus-5.6", name: "Claude Opus 5.6, through OpenRouter", why: "The best one, if OpenRouter is where your credit is.", price: "$4 in, $20 out per million tokens" },
    ],
  },
  chat: {
    name: "Chat",
    about: "Edits with you while you talk about the video.",
    without: "Without it, chat understands plain requests such as “cut 1:20 to 1:45”.",
    picks: [
      { tier: "best", provider: "anthropic", model: "claude-opus-5-6", name: "Claude Opus 5.6", why: "Understands what you mean, plans several changes at once and keeps to them.", price: "$4 in, $20 out per million tokens", note: "Needs 30-day data retention on the Anthropic account." },
      { tier: "value", provider: "openai", model: "gpt-6.2-sol", name: "GPT-6.2 Sol", why: "Starts answering within seconds, for half the price.", price: "$2 in, $10 out per million tokens" },
      { tier: "one", provider: "google", model: "gemini-helium", name: "Gemini Helium", why: "Good at this and at five other jobs, so one key is enough.", price: "$1.50 in, $7.50 out per million tokens" },
      { tier: "value", provider: "anthropic", model: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", why: "Quick and dependable, without the data rule.", price: "$2 in, $10 out per million tokens" },
      { tier: "free", provider: "ollama", model: "bonsai-2:27b", name: "Bonsai 2, 27B", why: "On this computer, with 16 GB of memory.", price: "Free, 8.3 GB" },
      { tier: "free", provider: "ollama", model: "bonsai-2:9b", name: "Bonsai 2, 9B", why: "On this computer, with 8 GB. Keep requests short.", price: "Free, 3.2 GB" },
      { tier: "one", provider: "openrouter", model: "anthropic/claude-opus-5.6", name: "Claude Opus 5.6, through OpenRouter", why: "The best one, if OpenRouter is where your credit is.", price: "$4 in, $20 out per million tokens" },
    ],
  },
  look: {
    name: "Look",
    about: "Watches a video or pictures you like and works out how they are made.",
    without: "Without it, Edith measures colours, rhythm, movement and sound by itself.",
    picks: [
      { tier: "best", provider: "google", model: "gemini-4-neon", name: "Gemini 4 Neon", why: "Watches the whole video with its sound, also from a YouTube link.", price: "$3 in, $15 out per million tokens", sees: "video" },
      { tier: "value", provider: "google", model: "gemini-helium", name: "Gemini Helium", why: "Watches videos too. Ten minutes cost about 27 cents.", price: "$1.50 in, $7.50 out per million tokens", sees: "video" },
      { tier: "value", provider: "anthropic", model: "claude-opus-5-6", name: "Claude Opus 5.6", why: "Reads stills from the video, with a sharp eye for type and layout.", price: "$4 in, $20 out per million tokens", sees: "pictures" },
      { tier: "value", provider: "openai", model: "gpt-6.2-sol", name: "GPT-6.2 Sol", why: "Reads stills from the video.", price: "$2 in, $10 out per million tokens", sees: "pictures" },
      { tier: "free", provider: "ollama", model: "muse-glimmer-1.5:30b", name: "Muse Glimmer 1.5", why: "Reads stills on this computer. Wants 32 GB of memory.", price: "Free, 19 GB", sees: "pictures" },
      { tier: "free", provider: "ollama", model: "bonsai-2:9b", name: "Bonsai 2, 9B", why: "Reads stills on this computer, with 8 GB of memory.", price: "Free, 3.2 GB", sees: "pictures" },
      { tier: "one", provider: "openrouter", model: "google/gemini-helium", name: "Gemini Helium, through OpenRouter", why: "Reads stills from the video.", price: "$1.50 in, $7.50 out per million tokens", sees: "pictures" },
    ],
  },
  picture: {
    name: "Pictures",
    about: "Makes a still for something that is talked about and was not filmed.",
    without: "Without it you add your own pictures.",
    picks: [
      { tier: "best", provider: "openai", model: "gpt-image-2.6-sunburst", name: "GPT Image 2.6 Sunburst", why: "Follows a description most closely, with clean lettering.", price: "About $0.04 a picture", note: "OpenAI may ask you to verify your organisation first." },
      { tier: "value", provider: "google", model: "gemini-nano-banana-3", name: "Nano Banana 3", why: "Nearly as good, and quicker.", price: "About $0.03 a picture" },
    ],
  },
  speak: {
    name: "Speak",
    about: "Reads a line out for a voice-over, and makes sound effects from a description.",
    without: "Without it you record your own voice.",
    picks: [
      { tier: "best", provider: "elevenlabs", model: "eleven_v4", name: "Eleven v4", why: "The most natural voices, in over 90 languages. Makes sound effects too.", price: "About $0.08 a minute" },
      { tier: "value", provider: "mistral", model: "voxtral-mini-tts-3-1", name: "Voxtral TTS 3.1", why: "Level with it in blind tests, for a sixth of the price.", price: "About $0.01 a minute" },
      { tier: "one", provider: "google", model: "gemini-3.8-flash-tts", name: "Gemini 3.8 Flash TTS", why: "Thirty voices with the Google key you may have already.", price: "A few cents a minute" },
    ],
  },
  maps: {
    name: "Maps",
    about: "Globe, satellite, streets, 3D buildings and street photos for map graphics.",
    without: "The open maps need no key at all.",
    picks: [
      { tier: "free", provider: "here", model: "open", name: "Open maps", why: "Globe, terrain, streets and 3D buildings, with satellite sharp down to the size of a town.", price: "Free, no key" },
      { tier: "best", provider: "maptiler", model: "satellite", name: "MapTiler satellite", why: "Sharp down to single houses, and allowed in videos you publish.", price: "Free to try, from $30 a month for business" },
      { tier: "best", provider: "mapillary", model: "street", name: "Mapillary street photos", why: "Stand on a street and look round, in many countries.", price: "Free", note: "Pictures are CC BY-SA 4.0, so the credit has to stay on screen." },
    ],
  },
};

/** Whose key is tried first when nothing was chosen. */
const ORDER: Record<JobId, KeyId[]> = {
  listen: ["elevenlabs", "xai", "deepgram"],
  direct: ["anthropic", "openai", "google", "openrouter"],
  chat: ["anthropic", "openai", "google", "openrouter"],
  look: ["google", "anthropic", "openai", "openrouter"],
  picture: ["openai", "google"],
  speak: ["elevenlabs", "mistral", "google"],
  maps: ["maptiler"],
};

/** What to take from a provider for a job when nobody said which model. */
export const suggestedModel = (job: JobId, provider: KeyId): string | undefined => {
  const own = JOBS[job].picks.filter((p) => p.provider === provider);
  // For watching, the one that costs half is plenty.
  return (job === "look" ? (own.find((p) => p.tier === "value") ?? own[0]) : own[0])?.model;
};
export const pickFor = (job: JobId, provider: string, model: string): Pick | undefined => JOBS[job].picks.find((p) => p.provider === provider && p.model === model);
/** Which jobs a key opens. */
export const jobsOf = (provider: KeyId): JobId[] => JOB_IDS.filter((job) => JOBS[job].picks.some((p) => p.provider === provider));

export const JobChoiceSchema = z.object({ provider: z.string().max(40), model: z.string().trim().max(200), /** For voices. */ voice: z.string().max(120).optional() });
export type JobChoice = z.infer<typeof JobChoiceSchema>;
export interface Resolved extends JobChoice {
  /** `chosen` by the person, or `auto` because a key for it is there. */
  how: "chosen" | "auto";
}

/** Who does a job: what was chosen, else the best that there is a key for, else nobody. */
export function resolveJob(job: JobId, chosen: Partial<Record<JobId, JobChoice>>, has: (id: KeyId) => boolean): Resolved | null {
  const own = chosen[job];
  if (own) return own.provider === "none" ? null : { ...own, how: "chosen" };
  // Whoever directs is also the one to talk to, unless someone else was asked.
  if (job === "chat" && chosen.direct) return chosen.direct.provider === "none" ? null : { ...chosen.direct, how: "auto" };
  const provider = ORDER[job].find((id) => has(id) && suggestedModel(job, id));
  return provider ? { provider, model: suggestedModel(job, provider)!, how: "auto" } : null;
}

/** Ways to begin, for people who want to be done with it. */
export interface Setup {
  id: "best" | "one" | "free";
  name: string;
  about: string;
  /** Keys it takes, most important first. */
  keys: KeyId[];
  jobs: Partial<Record<JobId, JobChoice>>;
}
const choice = (provider: string, model: string): JobChoice => ({ provider, model });
export const SETUPS: Setup[] = [
  { id: "best", name: "Best results", about: "Claude directs and chats, Gemini watches references, ElevenLabs listens and speaks.", keys: ["anthropic", "google", "elevenlabs"], jobs: { listen: choice("elevenlabs", "scribe_v3"), direct: choice("anthropic", "claude-opus-5-6"), chat: choice("anthropic", "claude-opus-5-6"), look: choice("google", "gemini-helium"), picture: choice("google", "gemini-nano-banana-3"), speak: choice("elevenlabs", "eleven_v4") } },
  { id: "one", name: "One key", about: "Google Gemini does everything but listening, which this computer does for free.", keys: ["google"], jobs: { listen: choice("here", "accurate"), direct: choice("google", "gemini-helium"), chat: choice("google", "gemini-helium"), look: choice("google", "gemini-helium"), picture: choice("google", "gemini-nano-banana-3"), speak: choice("google", "gemini-3.8-flash-tts") } },
  { id: "free", name: "Free and private", about: "Everything on this computer, with Ollama and Parakeet. Nothing leaves it.", keys: [], jobs: { listen: choice("here", "accurate"), direct: choice("ollama", "bonsai-2:9b"), chat: choice("ollama", "bonsai-2:9b"), look: choice("ollama", "bonsai-2:9b") } },
];
export type LanguageJob = Extract<JobId, "direct" | "chat" | "look">;
export const isLanguageProvider = (id: string): id is ProviderId => ["anthropic", "openai", "google", "openrouter", "groq", "mistral", "xai", "deepseek", "ollama", "custom"].includes(id);
