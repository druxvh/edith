import type { Still } from "@/lib/direction/stills";
import { isStill, speedOf } from "@/lib/edl/segments";
import type { TimelineProject } from "@/types/timeline";

const LONGEST = 96;
const known = new Map<string, Promise<Still[]>>();

/** A few small pictures of the footage a video is made of, spread over what is in the edit. For matching its colour. */
export function footageOf(project: TimelineProject, count = 6): Promise<Still[]> {
  const clips = project.aRollSegments.filter((s) => !isStill(s));
  if (!project.aRollSrc || clips.length === 0) return Promise.resolve([]);
  const before = known.get(project.aRollSrc);
  if (before) return before;
  const total = clips.reduce((sum, c) => sum + c.durationInFrames, 0);
  const times = Array.from({ length: count }, (_, i) => {
    let left = ((i + 0.5) / count) * total;
    const clip = clips.find((c) => { if (left < c.durationInFrames) return true; left -= c.durationInFrames; return false; }) ?? clips.at(-1)!;
    return (clip.sourceStartFrame + left * speedOf(clip)) / project.fps;
  });
  const asked = read(project.aRollSrc, times);
  known.set(project.aRollSrc, asked);
  // One that failed may work the next time, when the file is there.
  void asked.then((stills) => { if (stills.length === 0) known.delete(project.aRollSrc); });
  return asked;
}

function read(src: string, times: number[]): Promise<Still[]> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const canvas = document.createElement("canvas");
    const stills: Still[] = [];
    let next = 0;
    const end = () => {
      clearTimeout(limit);
      video.removeAttribute("src");
      video.load();
      resolve(stills);
    };
    const limit = setTimeout(end, 9000);
    const go = () => { if (next >= times.length) return end(); video.currentTime = Math.min(times[next++], Math.max(0, video.duration - 0.1)); };
    video.muted = true;
    video.preload = "auto";
    video.onerror = end;
    video.onloadedmetadata = go;
    video.onseeked = () => {
      const k = LONGEST / Math.max(video.videoWidth, video.videoHeight, 1);
      canvas.width = Math.max(1, Math.round(video.videoWidth * k));
      canvas.height = Math.max(1, Math.round(video.videoHeight * k));
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return end();
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const rgb = new Uint8Array(canvas.width * canvas.height * 3);
      for (let i = 0, j = 0; i < data.length; i += 4) { rgb[j++] = data[i]; rgb[j++] = data[i + 1]; rgb[j++] = data[i + 2]; }
      stills.push({ data: rgb, width: canvas.width, height: canvas.height });
      go();
    };
    video.src = src;
  });
}
