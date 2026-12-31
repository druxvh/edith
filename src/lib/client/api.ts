import { z } from "zod";
import { ServerStatusSchema, type Connection, type ServerStatus, type ServiceId } from "@/lib/ai/providers";
import { SpeechStatusSchema, type SpeechEngine, type SpeechModelId, type SpeechStatus } from "@/lib/speech";
import {
  AiEditResponseSchema,
  AiPlanResponseSchema,
  TranscribeLineSchema,
  type AiEditRequest,
  type AiEditResponse,
  type AiPlanRequest,
  type AiPlanResponse,
  type TranscribeResponse,
} from "@/types/timeline";
import { HighlightsResponseSchema, type HighlightsRequest, type HighlightsResponse } from "@/types/highlights";
import { ChatLineSchema, type ChatLine, type ChatRequest } from "@/types/chat";
import { StudyLineSchema, type StudyLine, type StudyRequest } from "@/types/direction";
import { PlacesResponseSchema, RouteResponseSchema, StreetSearchResponseSchema, StreetTakeResponseSchema, type Place, type RouteResponse, type StreetPhoto, type StreetTakeResponse } from "@/types/map";
import { VoicesResponseSchema, type VoicesRequest, type VoicesResponse } from "@/types/voices";

const UNREACHABLE = "Could not reach the app server. Check that it is still running.";

async function readError(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  if (body && typeof body === "object" && "error" in body && typeof body.error === "string") return body.error;
  return `Something went wrong (${response.status}). Try again.`;
}

async function postJson<S extends z.ZodType>(url: string, body: unknown, schema: S, signal?: AbortSignal): Promise<z.output<S>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(UNREACHABLE);
  }
  if (!response.ok) throw new Error(await readError(response));
  return schema.parse(await response.json());
}

/** Asks for something that takes a while and is answered line by line. Every line is handed over as soon as it is there, up to the one that says it is done. */
async function askInLines<L extends { type: string }>(url: string, body: unknown, schema: z.ZodType<L>, broken: string, onLine: ((line: L) => void) | undefined, signal?: AbortSignal): Promise<Extract<L, { type: "done" }>> {
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(UNREACHABLE);
  }
  if (!response.ok || !response.body) throw new Error(await readError(response));
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    rest += value ?? "";
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    for (const text of lines.filter(Boolean)) {
      const line = schema.parse(JSON.parse(text));
      if (line.type === "error" && "message" in line) throw new Error(String(line.message));
      onLine?.(line);
      if (line.type === "done") return line as Extract<L, { type: "done" }>;
    }
    if (done) throw new Error(broken);
  }
}

/** Has a clip listened to. */
export const transcribe = async (body: { src: string; durationInSeconds: number; engine?: SpeechEngine; apiKey?: string }, options: { signal?: AbortSignal; onProgress?: (share: number) => void } = {}): Promise<TranscribeResponse> =>
  (await askInLines("/api/transcribe", body, TranscribeLineSchema, "The server stopped before the clip was heard. Try again.", (line) => { if (line.type === "progress") options.onProgress?.(line.share); }, options.signal)).result;

/** One turn of a conversation about the video. */
export const converse = async (body: ChatRequest, onLine: (line: ChatLine) => void, signal: AbortSignal): Promise<void> =>
  void (await askInLines("/api/chat", body, ChatLineSchema, "The answer broke off. Try again.", onLine, signal));

/** Has videos and pictures studied, for a direction. */
export const studyReferences = (body: StudyRequest, onLine: (line: StudyLine) => void, signal: AbortSignal): Promise<Extract<StudyLine, { type: "done" }>> =>
  askInLines("/api/study", body, StudyLineSchema, "The study broke off. Try again.", onLine, signal);

export const speechStatus = async (signal?: AbortSignal): Promise<SpeechStatus> => {
  const response = await fetch("/api/speech", { signal, cache: "no-store" });
  if (!response.ok) throw new Error(await readError(response));
  return SpeechStatusSchema.parse(await response.json());
};
export const speechAction = (model: SpeechModelId, action: "download" | "cancel" | "remove"): Promise<SpeechStatus> => postJson("/api/speech", { model, action }, SpeechStatusSchema);

export const requestEdit = (body: AiEditRequest, signal?: AbortSignal): Promise<AiEditResponse> =>
  postJson("/api/ai-edit", body, AiEditResponseSchema, signal);

export const requestPlan = (body: AiPlanRequest, signal?: AbortSignal): Promise<AiPlanResponse> =>
  postJson("/api/ai-plan", body, AiPlanResponseSchema, signal);

export const requestHighlights = (body: HighlightsRequest, signal?: AbortSignal): Promise<HighlightsResponse> =>
  postJson("/api/highlights", body, HighlightsResponseSchema, signal);

export const requestVoices = (body: VoicesRequest, signal?: AbortSignal): Promise<VoicesResponse> => postJson("/api/voices", body, VoicesResponseSchema, signal);

export const fetchModels = (connection: Connection, signal?: AbortSignal): Promise<string[]> =>
  postJson("/api/providers/models", connection, z.object({ models: z.array(z.string()) }), signal).then((r) => r.models);

/** Whether a service knows a key, in its own words. */
export const checkKey = (id: ServiceId, apiKey: string | undefined, signal?: AbortSignal): Promise<string> =>
  postJson("/api/providers/check", { id, apiKey: apiKey || undefined }, z.object({ message: z.string() }), signal).then((r) => r.message);

export type SpeakerId = "elevenlabs" | "mistral" | "google";
const VoiceSchema = z.object({ id: z.string(), name: z.string(), about: z.string().optional() });
export type Voice = z.infer<typeof VoiceSchema>;
export const fetchVoices = (provider: SpeakerId, apiKey: string | undefined, signal?: AbortSignal): Promise<Voice[]> =>
  postJson("/api/providers/voices", { provider, apiKey: apiKey || undefined }, z.object({ voices: z.array(VoiceSchema) }), signal).then((r) => r.voices);

export const makePicture = (body: { prompt: string; provider: string; model: string; apiKey?: string; shape?: string }, signal?: AbortSignal): Promise<{ src: string }> =>
  postJson("/api/picture", body, z.object({ src: z.string() }), signal);
export const makeSound = (body: { text: string; kind?: "voice" | "sound"; provider: string; model: string; voice?: string; apiKey?: string }, signal?: AbortSignal): Promise<{ src: string; seconds: number }> =>
  postJson("/api/say", body, z.object({ src: z.string(), seconds: z.number() }), signal);

export const findPlaces = (query: string, signal?: AbortSignal): Promise<Place[]> => postJson("/api/places", { query }, PlacesResponseSchema, signal).then((r) => r.places);
export const findRoute = (from: { lng: number; lat: number }, to: { lng: number; lat: number }, by: "car" | "bike" | "foot", signal?: AbortSignal): Promise<RouteResponse> => postJson("/api/route-between", { from, to, by }, RouteResponseSchema, signal);
export const findStreetPhotos = (at: { lng: number; lat: number; mapillary?: string }, signal?: AbortSignal) => postJson("/api/street", at, StreetSearchResponseSchema, signal);
export const takeStreetPhoto = (photo: { source: StreetPhoto["source"]; id: string; mapillary?: string }, signal?: AbortSignal): Promise<StreetTakeResponse> => postJson("/api/street/take", photo, StreetTakeResponseSchema, signal);

let status: Promise<ServerStatus> | null = null;
/** Asked once per visit. A failed answer is forgotten so the next caller tries again. */
export function serverStatus(): Promise<ServerStatus> {
  status ??= fetch("/api/providers")
    .then(async (response) => ServerStatusSchema.parse(await response.json()))
    .catch((error: unknown) => {
      status = null;
      throw error;
    });
  return status;
}

/** Browsers sometimes leave `type` empty for .mov files. */
function contentTypeOf(file: File): string {
  if (file.type) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase();
  return { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg" }[extension ?? ""] ?? "";
}

/** Larger files go up in slices of this many bytes, so that a connection that breaks costs one slice and not all of them. */
const SLICE = 64 * 1024 * 1024;
/** Seconds to wait before trying again. After the last one it is over. */
const AGAIN = [1, 3, 8];

class Unreachable extends Error {}
interface Sent { status: number; answer: { src?: unknown; error?: unknown; at?: unknown } | null }
/** XMLHttpRequest, because fetch still cannot report upload progress. */
const post = (body: Blob, headers: Record<string, string>, signal: AbortSignal | undefined, onSent: (bytes: number) => void): Promise<Sent> =>
  new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const request = new XMLHttpRequest();
    request.open("POST", "/api/upload");
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.responseType = "json";
    request.upload.onprogress = (event) => onSent(event.loaded);
    const stop = () => request.abort();
    signal?.addEventListener("abort", stop, { once: true });
    const over = (then: () => void) => () => { signal?.removeEventListener("abort", stop); then(); };
    request.onload = over(() => resolve({ status: request.status, answer: request.response }));
    request.onerror = over(() => reject(new Unreachable(UNREACHABLE)));
    request.onabort = over(() => reject(new DOMException("Cancelled", "AbortError")));
    request.send(body);
  });
const srcOf = ({ status, answer }: Sent): string => {
  if (status === 201 && typeof answer?.src === "string") return answer.src;
  throw new Error(typeof answer?.error === "string" ? answer.error : "The upload failed. Try again.");
};

export async function uploadFile(file: File, { signal, onProgress }: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {}): Promise<string> {
  const type = { "Content-Type": contentTypeOf(file) };
  const tell = (bytes: number) => file.size > 0 && onProgress?.(Math.min(1, bytes / file.size));
  if (file.size <= SLICE * 2) return srcOf(await post(file, type, signal, tell));
  const id = crypto.randomUUID();
  let [at, failed] = [0, 0];
  for (;;) {
    try {
      const sent = await post(file.slice(at, at + SLICE), { ...type, "X-Upload-Id": id, "X-Upload-From": String(at), "X-Upload-Size": String(file.size) }, signal, (bytes) => tell(at + bytes));
      if (sent.status === 201) return srcOf(sent);
      // It says how much has come through, which is less than was sent when something got lost on the way.
      if ((sent.status !== 202 && sent.status !== 409) || typeof sent.answer?.at !== "number" || (sent.status === 409 && failed >= AGAIN.length)) return srcOf(sent);
      failed = sent.status === 202 ? 0 : failed + 1;
      at = sent.answer.at;
    } catch (error) {
      if (!(error instanceof Unreachable) || failed >= AGAIN.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, AGAIN[failed++] * 1000));
      signal?.throwIfAborted();
    }
  }
}

export interface VideoInfo {
  durationInSeconds: number;
  width: number;
  height: number;
}

/** Reads length and size in the browser, before anything is uploaded. */
export function readVideoInfo(url: string): Promise<VideoInfo> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    const fail = () => reject(new Error("This browser cannot play that video. Export it as an H.264 MP4 and try again."));
    video.onerror = fail;
    video.onloadedmetadata = () => {
      const { videoWidth: width, videoHeight: height } = video;
      const finish = () => {
        if (!width || !height) return fail();
        resolve({ durationInSeconds: video.duration, width, height });
      };
      if (Number.isFinite(video.duration)) return finish();
      // Screen and webcam recordings often omit their length; seeking to the end reveals it.
      video.ondurationchange = () => {
        if (Number.isFinite(video.duration)) finish();
      };
      video.currentTime = 1e7;
    };
    video.src = url;
  });
}

/** Length of a sound file, read in the browser before it is uploaded. */
export function readAudioSeconds(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.onloadedmetadata = () => (Number.isFinite(audio.duration) ? resolve(audio.duration) : reject(new Error("That sound file does not say how long it is. Save it again as an MP3.")));
    audio.onerror = () => reject(new Error("This browser cannot play that sound. Try an MP3 or WAV."));
    audio.src = url;
  });
}

/** A small still for the project list. Null when the frame cannot be read, which only costs the picture. */
export function captureThumb(url: string, atSeconds: number): Promise<string | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    const give = (value: string | null) => {
      clearTimeout(limit);
      video.removeAttribute("src");
      video.load();
      resolve(value);
    };
    const limit = setTimeout(() => give(null), 5000);
    video.onerror = () => give(null);
    video.onloadeddata = () => {
      video.currentTime = Math.min(atSeconds, video.duration / 2 || 0);
    };
    video.onseeked = () => {
      const canvas = document.createElement("canvas");
      const scale = 320 / Math.max(video.videoWidth, video.videoHeight, 1);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      give(canvas.width > 0 ? canvas.toDataURL("image/jpeg", 0.7) : null);
    };
    video.src = url;
  });
}

/** One moment of a clip at full size, as a file that can be uploaded like any other picture. */
export function grabFrame(url: string, atSeconds: number): Promise<File> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    const end = () => {
      clearTimeout(limit);
      video.removeAttribute("src");
      video.load();
    };
    const fail = () => {
      end();
      reject(new Error("That moment could not be read from the video."));
    };
    const limit = setTimeout(fail, 15_000);
    video.onerror = fail;
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(Math.max(0, atSeconds), Math.max(0, video.duration - 0.05));
    };
    video.onseeked = () => {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight, 1));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        end();
        if (blob) resolve(new File([blob], "frame.jpg", { type: "image/jpeg" }));
        else reject(new Error("That moment could not be read from the video."));
      }, "image/jpeg", 0.9);
    };
    video.src = url;
  });
}
