import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createElevenLabs } from "@ai-sdk/elevenlabs";
import { createGoogle } from "@ai-sdk/google";
import { createMistral } from "@ai-sdk/mistral";
import { createOpenAI } from "@ai-sdk/openai";
import { generateImage, generateSpeech, type ImageModel, type SpeechModel } from "ai";
import { z } from "zod";
import { explained, getJson, keyForId, logFailure, ProviderError } from "./connect";
import { ensureDir, MEDIA_ROUTE, UPLOAD_DIR } from "./media";
import { runMediaTool } from "./media-tool";

/** Things that are made for a video on request: a still picture, a line read out, a sound effect. */

/** Keeps something that was made as a file of the app, named after what is in it. */
async function keep(bytes: Uint8Array, extension: string): Promise<{ src: string; file: string }> {
  await ensureDir(UPLOAD_DIR);
  const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5")}.${extension}`;
  const file = path.join(/* turbopackIgnore: true */ UPLOAD_DIR, name);
  const partial = `${file}.${randomUUID()}.part`;
  await writeFile(partial, bytes);
  await rename(partial, file);
  return { src: `${MEDIA_ROUTE}${name}`, file };
}

const wait = (signal: AbortSignal | undefined, ms: number) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms));

/* ------------------------------------------------------------------ */
/* Pictures                                                            */
/* ------------------------------------------------------------------ */

export const PictureRequestSchema = z.object({
  prompt: z.string().trim().min(3).max(2000),
  provider: z.enum(["openai", "google"]),
  model: z.string().trim().min(1).max(200),
  apiKey: z.string().trim().max(400).optional(),
  shape: z.enum(["16:9", "9:16", "1:1", "4:5"]).default("16:9"),
});
export type PictureRequest = z.input<typeof PictureRequestSchema>;

/** The nearest size this maker knows. */
const OPENAI_SIZES = { "16:9": "1536x1024", "9:16": "1024x1536", "1:1": "1024x1024", "4:5": "1024x1536" } as const;
const EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export async function makePicture({ prompt, provider, model, apiKey, shape }: z.output<typeof PictureRequestSchema>, signal?: AbortSignal): Promise<{ src: string }> {
  const key = keyForId(provider, apiKey);
  const name = provider === "openai" ? "OpenAI" : "Google Gemini";
  try {
    const maker: ImageModel = provider === "openai" ? createOpenAI({ apiKey: key }).image(model) : createGoogle({ apiKey: key }).image(model);
    const { image } = await generateImage({
      model: maker,
      prompt,
      ...(provider === "openai" ? { size: OPENAI_SIZES[shape] } : { aspectRatio: shape }),
      ...(provider === "openai" && { providerOptions: { openai: { quality: "high", outputFormat: "jpeg" } } }),
      abortSignal: wait(signal, 4 * 60_000),
    });
    const extension = EXTENSIONS[image.mediaType];
    if (!extension) throw new ProviderError(`${name} sent a kind of picture Edith cannot show.`);
    return { src: (await keep(image.uint8Array, extension)).src };
  } catch (error) {
    if (signal?.aborted) throw error;
    if (!(error instanceof ProviderError)) logFailure("Making a picture failed", name, model, error);
    // A refusal reads differently at every maker, but it always names the reason.
    if (error instanceof Error && /safety|policy|moderation|blocked/i.test(error.message)) throw new ProviderError(`${name} will not make that picture. Describe it another way.`);
    throw explained(error, name, model);
  }
}

/* ------------------------------------------------------------------ */
/* Voices and sounds                                                   */
/* ------------------------------------------------------------------ */

export const SpeechRequestSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  /** A line that is read out, or a sound that is described. */
  kind: z.enum(["voice", "sound"]).default("voice"),
  provider: z.enum(["elevenlabs", "mistral", "google"]),
  model: z.string().trim().min(1).max(200),
  voice: z.string().trim().max(120).optional(),
  apiKey: z.string().trim().max(400).optional(),
});
export type SpeechRequest = z.input<typeof SpeechRequestSchema>;
type Speaker = z.output<typeof SpeechRequestSchema>["provider"];

const SPEAKER_NAMES: Record<Speaker, string> = { elevenlabs: "ElevenLabs", mistral: "Mistral", google: "Google Gemini" };
/** Taken when nobody chose a voice. */
const USUAL_VOICE: Record<Speaker, string> = { elevenlabs: "JBFqnCBsd6RMkjVDRZzb", mistral: "gb_jane_neutral", google: "Kore" };
const SOUND_MODEL = "eleven_text_to_sound_v2";

async function secondsOf(file: string): Promise<number> {
  const printed = (await runMediaTool("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])).toString();
  const seconds = Number.parseFloat(printed);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new ProviderError("What came back was not a sound.");
  return seconds;
}

/** Raw samples get the header that makes them a file. */
export function asWav(samples: Uint8Array, rate: number): Uint8Array {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + samples.length, 4); header.write("WAVEfmt ", 8); header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write("data", 36); header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

/** Works out what kind of sound came back from its first bytes, because makers do not agree on what to call it. */
export function soundFile(bytes: Uint8Array, mediaType: string): { bytes: Uint8Array; extension: string } {
  const starts = (text: string, at = 0) => Buffer.from(bytes.subarray(at, at + text.length)).toString("latin1") === text;
  if (starts("RIFF")) return { bytes, extension: "wav" };
  if (starts("OggS")) return { bytes, extension: "ogg" };
  if (starts("ftyp", 4)) return { bytes, extension: "m4a" };
  if (starts("ID3") || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return { bytes, extension: "mp3" };
  const rate = Number(/rate=(\d+)/.exec(mediaType)?.[1] ?? 24_000);
  if (/pcm|l16|raw/i.test(mediaType)) return { bytes: asWav(bytes, rate), extension: "wav" };
  throw new ProviderError("What came back was not a sound Edith can play.");
}

export async function makeSound({ text, kind, provider, model, voice, apiKey }: z.output<typeof SpeechRequestSchema>, signal?: AbortSignal): Promise<{ src: string; seconds: number }> {
  if (kind === "sound" && provider !== "elevenlabs") throw new ProviderError("Sound effects need an ElevenLabs key.");
  const key = keyForId(provider, apiKey);
  const name = SPEAKER_NAMES[provider];
  try {
    const eleven = () => createElevenLabs({ apiKey: key });
    const maker: SpeechModel = kind === "sound" ? eleven().speech(SOUND_MODEL) : provider === "elevenlabs" ? eleven().speech(model) : provider === "mistral" ? createMistral({ apiKey: key }).speech(model) : createGoogle({ apiKey: key }).speech(model);
    const { audio } = await generateSpeech({ model: maker, text, ...(kind === "voice" && { voice: voice || USUAL_VOICE[provider] }), abortSignal: wait(signal, 3 * 60_000) });
    const found = soundFile(audio.uint8Array, audio.mediaType);
    const { src, file } = await keep(found.bytes, found.extension);
    return { src, seconds: await secondsOf(file) };
  } catch (error) {
    if (signal?.aborted) throw error;
    if (!(error instanceof ProviderError)) logFailure("Making a sound failed", name, model, error);
    throw explained(error, name, model);
  }
}

export interface Voice { id: string; name: string; about?: string }
/** Gemini’s own voices. They are the same for everyone, so there is no list to ask for. */
const GOOGLE_VOICES: [string, string][] = [["Kore", "Firm"], ["Puck", "Upbeat"], ["Charon", "Informative"], ["Zephyr", "Bright"], ["Fenrir", "Excitable"], ["Leda", "Youthful"], ["Orus", "Firm"], ["Aoede", "Breezy"], ["Callirrhoe", "Easy-going"], ["Autonoe", "Bright"], ["Enceladus", "Breathy"], ["Iapetus", "Clear"], ["Umbriel", "Easy-going"], ["Algieba", "Smooth"], ["Despina", "Smooth"], ["Erinome", "Clear"], ["Algenib", "Gravelly"], ["Rasalgethi", "Informative"], ["Laomedeia", "Upbeat"], ["Achernar", "Soft"], ["Alnilam", "Firm"], ["Schedar", "Even"], ["Gacrux", "Mature"], ["Pulcherrima", "Forward"], ["Achird", "Friendly"], ["Zubenelgenubi", "Casual"], ["Vindemiatrix", "Gentle"], ["Sadachbia", "Lively"], ["Sadaltager", "Knowledgeable"], ["Sulafat", "Warm"]];

export async function listVoices(provider: Speaker, apiKey: string | undefined): Promise<Voice[]> {
  if (provider === "google") return GOOGLE_VOICES.map(([id, about]) => ({ id, name: id, about }));
  const key = keyForId(provider, apiKey);
  try {
    if (provider === "elevenlabs") {
      const { voices } = await getJson("https://api.elevenlabs.io/v2/voices?page_size=100", { "xi-api-key": key }, z.object({ voices: z.array(z.object({ voice_id: z.string(), name: z.string(), labels: z.record(z.string(), z.string().nullable()).nullish() })) }), "ElevenLabs");
      return voices.map((v) => ({ id: v.voice_id, name: v.name.split(" - ")[0], about: [v.labels?.accent, v.labels?.gender, v.labels?.descriptive ?? v.labels?.description].filter(Boolean).join(", ").replace(/_/g, " ") || undefined }));
    }
    const { items } = await getJson("https://api.mistral.ai/v1/audio/voices?page_size=100", { Authorization: `Bearer ${key}` }, z.object({ items: z.array(z.object({ id: z.string(), slug: z.string().nullish(), name: z.string() })) }), "Mistral");
    return items.map((v) => ({ id: v.slug ?? v.id, name: v.name }));
  } catch (error) {
    throw explained(error, SPEAKER_NAMES[provider]);
  }
}
