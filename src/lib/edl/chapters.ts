import type { Marker, TimelineProject } from "../../types/timeline";
import { isStill, segmentAt } from "./segments";

/**
 * Chapters are markers that say so. They sit on the talk like any marker, so they stay with the
 * words they were put on whatever is cut or added, and everything that names them reads them here.
 */
export interface Chapter {
  id: string;
  title: string;
  /** Counted from one. */
  number: number;
  /** From its first frame up to the first frame of the next one. */
  from: number;
  to: number;
}

type Marked = Pick<TimelineProject, "markers" | "durationInFrames" | "aRollSegments">;

/** A card in front of a chapter belongs to it already. */
function startOf({ aRollSegments: clips }: Marked, marker: Marker): number {
  const on = segmentAt(clips, marker.frame);
  let i = on ? clips.indexOf(on) : -1;
  if (i < 1 || marker.frame - clips[i].startFrame > 3) return marker.frame;
  while (i > 0 && isStill(clips[i - 1]) && clips[i - 1].name === CARD_NAME) i -= 1;
  return clips[i].startFrame;
}
/** What a clip with a chapter's title on it is called. */
export const CARD_NAME = "Chapter";

export function chaptersOf(project: Marked): Chapter[] {
  const marked = (project.markers ?? []).filter((m) => m.chapter && m.label.trim() !== "").map((m) => ({ id: m.id, title: m.label.trim(), from: startOf(project, m) }));
  return marked.map((m, i) => ({ ...m, number: i + 1, to: marked[i + 1]?.from ?? project.durationInFrames }));
}

/** Replaces every chapter. Other markers stay. */
export const setChapters = (project: TimelineProject, chapters: { id: string; frame: number; title: string }[]): TimelineProject => ({
  ...project,
  markers: [...(project.markers ?? []).filter((m) => !m.chapter), ...chapters.map(({ id, frame, title }): Marker => ({ id, frame, label: title, chapter: true }))].sort((a, b) => a.frame - b.frame),
});

const stamp = (seconds: number) => {
  const s = Math.floor(seconds);
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h > 0 ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
};
/** The list video sites make chapters from: a time and a title on each line, the first one at zero. */
export function chapterList(project: Marked & Pick<TimelineProject, "fps">): string {
  const chapters = chaptersOf(project).map((c) => ({ at: c.from / project.fps, title: c.title }));
  if (chapters.length === 0) return "";
  if (chapters[0].at < 10) chapters[0].at = 0;
  else chapters.unshift({ at: 0, title: "Intro" });
  return chapters.map(({ at, title }) => `${stamp(at)} ${title}`).join("\n");
}
