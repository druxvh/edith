import type { CaptionBlock, TimelineProject } from "../../types/timeline";
import { endOf } from "./blocks";
import { formatClock } from "./time";

const stamp = (frame: number, fps: number, point: "," | ".") => {
  const ms = Math.round((frame / fps) * 1000);
  const pad = (n: number, width = 2) => String(n).padStart(width, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${point}${pad(ms % 1000, 3)}`;
};
const textOf = (caption: CaptionBlock) => caption.words.map((w) => w.text).join(" ");
type Spoken = Pick<TimelineProject, "captions" | "fps" | "speakers">;
const voiceOf = ({ speakers }: Spoken, caption: CaptionBlock) => ((speakers?.length ?? 0) > 1 ? speakers!.find((s) => s.id === caption.speaker)?.name : undefined);

/** Captions as a subtitle file that YouTube and other players can read. */
export const toSrt = ({ captions, fps }: Pick<TimelineProject, "captions" | "fps">): string =>
  captions.map((caption, i) => `${i + 1}\n${stamp(caption.startFrame, fps, ",")} --> ${stamp(endOf(caption), fps, ",")}\n${textOf(caption)}\n`).join("\n");

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Captions for a web page's own player, which can also be told who is talking. */
export const toVtt = (project: Spoken): string => {
  const { captions, fps } = project;
  const cues = captions.map((caption, i) => {
    const voice = voiceOf(project, caption);
    return `${i + 1}\n${stamp(caption.startFrame, fps, ".")} --> ${stamp(endOf(caption), fps, ".")}\n${voice ? `<v ${escape(voice).replace(/\s+/g, " ")}>` : ""}${escape(textOf(caption))}\n`;
  });
  return `WEBVTT\n\n${cues.join("\n")}`;
};

/** Everything that is said, to read instead of watch: a paragraph per speaker, or after a pause, each with its time. */
export function toTranscript(project: Spoken & Pick<TimelineProject, "title">): string {
  const { captions, fps, title } = project;
  const paragraphs: { at: number; voice?: string; text: string[] }[] = [];
  let before: CaptionBlock | undefined;
  for (const caption of captions) {
    const voice = voiceOf(project, caption);
    const last = paragraphs.at(-1);
    const sentence = /[.!?…]["”’)]?$/.test(last?.text.at(-1) ?? "");
    const fresh = !last || last.voice !== voice || (before !== undefined && caption.startFrame - endOf(before) > fps * 1.5) || (sentence && last.text.join(" ").length > 420);
    if (fresh) paragraphs.push({ at: caption.startFrame, voice, text: [textOf(caption)] });
    else last.text.push(textOf(caption));
    before = caption;
  }
  return `${title}\n\n${paragraphs.map(({ at, voice, text }) => `[${formatClock(Math.floor(at / fps))}]${voice ? ` ${voice}:` : ""} ${text.join(" ")}`).join("\n\n")}\n`;
}
