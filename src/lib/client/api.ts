import type { z } from "zod";
import {
  AiEditResponseSchema,
  TranscribeResponseSchema,
  type AiEditRequest,
  type AiEditResponse,
  type TranscribeResponse,
} from "@/types/timeline";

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

export const transcribe = (src: string, durationInSeconds: number, signal?: AbortSignal): Promise<TranscribeResponse> =>
  postJson("/api/transcribe", { src, durationInSeconds }, TranscribeResponseSchema, signal);

export const requestEdit = (body: AiEditRequest, signal?: AbortSignal): Promise<AiEditResponse> =>
  postJson("/api/ai-edit", body, AiEditResponseSchema, signal);

/** Browsers sometimes leave `type` empty for .mov files. */
function contentTypeOf(file: File): string {
  if (file.type) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase();
  return { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" }[extension ?? ""] ?? "";
}

/** XMLHttpRequest, because fetch still cannot report upload progress. */
export function uploadFile(
  file: File,
  options: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/upload");
    request.setRequestHeader("Content-Type", contentTypeOf(file));
    request.responseType = "json";
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onProgress?.(event.loaded / event.total);
    };
    request.onload = () => {
      const { response } = request;
      if (request.status === 201 && typeof response?.src === "string") resolve(response.src);
      else reject(new Error(typeof response?.error === "string" ? response.error : "The upload failed. Try again."));
    };
    request.onerror = () => reject(new Error(UNREACHABLE));
    request.onabort = () => reject(new DOMException("Cancelled", "AbortError"));
    options.signal?.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  });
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
