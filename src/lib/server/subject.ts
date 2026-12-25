import "server-only";
import type { Subject } from "../../types/timeline";
import { findSubjects, IS_CUT, jump, SAMPLE_BYTES, SAMPLE_HEIGHT, SAMPLE_WIDTH } from "../subject";
import { eachPiece, runMediaTool } from "./media-tool";

/** Clips up to this long are looked at picture by picture. In longer ones only the key frames are, which decode twenty times faster. */
const LOOK_CLOSELY_SECONDS = 300;
/** Pictures kept for every second of a shot. */
const KEPT = 2;
const TINY = ["-an", "-vf", `scale=${SAMPLE_WIDTH}:${SAMPLE_HEIGHT}`, "-fps_mode", "passthrough", "-pix_fmt", "yuv444p", "-c:v", "rawvideo", "-f", "image2pipe", "pipe:1"];

export async function findSubject(file: string, seconds: number, signal?: AbortSignal): Promise<Subject[]> {
  try {
    // Read from the file, because phones and screen recorders do not space their pictures evenly.
    const packets = (await runMediaTool("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts_time,flags", "-of", "csv=p=0", file], signal)).toString().split("\n");
    const timesOf = (lines: string[]) => lines.map(Number.parseFloat).filter(Number.isFinite).sort((a, b) => a - b);
    const closely = seconds <= LOOK_CLOSELY_SECONDS;
    const times = timesOf(closely ? packets : packets.filter((line) => /,K/.test(line)));

    const kept: Buffer[] = [];
    const keptAt: number[] = [];
    const cuts = new Set<number>();
    let before: Buffer | null = null;
    let count = 0;
    await eachPiece(["-v", "error", ...(closely ? [] : ["-skip_frame", "nokey"]), "-i", file, ...TINY], SAMPLE_BYTES, (picture, index) => {
      const at = times[Math.min(index, times.length - 1)] ?? 0;
      const cut = closely && before !== null && jump(before, picture) > IS_CUT;
      if (cut) cuts.add(kept.length);
      if (cut || !closely || kept.length === 0 || at - keptAt.at(-1)! >= 1 / KEPT - 0.01) {
        kept.push(Buffer.from(picture));
        keptAt.push(at);
      }
      before = Buffer.from(picture);
      count += 1;
    }, signal);
    // The two have to agree, or every place would be a moment too early or too late.
    if (Math.abs(count - times.length) > 2) return [];
    return findSubjects(Buffer.concat(kept), keptAt, cuts).map(({ at, x }) => ({ at: Math.round(at * 1000) / 1000, x }));
  } catch (error) {
    // Framing is a nicety. A clip that cannot be looked at is still edited.
    if (!signal?.aborted) console.warn("Could not look for the speaker", error instanceof Error ? error.message : error);
    return [];
  }
}
