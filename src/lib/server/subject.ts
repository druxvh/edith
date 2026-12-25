import "server-only";
import type { Subject } from "../../types/timeline";
import { findSubjects, SAMPLE_BYTES, SAMPLE_HEIGHT, SAMPLE_WIDTH } from "../subject";
import { runMediaTool } from "./media-tool";

/** Key frames only: they come at every cut and every second or two, and decode twenty times faster than all of them. */
export async function findSubject(file: string, signal?: AbortSignal): Promise<Subject[]> {
  try {
    const packets = await runMediaTool("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts_time,flags", "-of", "csv=p=0", file], signal);
    const times = packets.toString().split("\n").filter((line) => /,K/.test(line)).map((line) => Number.parseFloat(line)).filter(Number.isFinite).sort((a, b) => a - b);
    const pictures = await runMediaTool("ffmpeg", ["-v", "error", "-skip_frame", "nokey", "-i", file, "-an", "-vf", `scale=${SAMPLE_WIDTH}:${SAMPLE_HEIGHT}`, "-fps_mode", "passthrough", "-pix_fmt", "yuv444p", "-c:v", "rawvideo", "-f", "image2pipe", "pipe:1"], signal);
    // The two have to agree, or every place would be a shot too early or too late.
    return Math.abs(pictures.length / SAMPLE_BYTES - times.length) > 1 ? [] : findSubjects(pictures, times);
  } catch (error) {
    // Framing is a nicety. A clip that cannot be looked at is still edited.
    if (!signal?.aborted) console.warn("Could not look for the speaker", error instanceof Error ? error.message : error);
    return [];
  }
}
