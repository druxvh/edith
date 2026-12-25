import type { TimelineProject } from "../../types/timeline";

const stamp = (frame: number, fps: number) => {
  const ms = Math.round((frame / fps) * 1000);
  const pad = (n: number, width = 2) => String(n).padStart(width, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};

/** Captions as a subtitle file that YouTube and other players can read. */
export const toSrt = ({ captions, fps }: Pick<TimelineProject, "captions" | "fps">): string =>
  captions
    .map((caption, i) => `${i + 1}\n${stamp(caption.startFrame, fps)} --> ${stamp(caption.startFrame + caption.durationInFrames, fps)}\n${caption.words.map((w) => w.text).join(" ")}\n`)
    .join("\n");
