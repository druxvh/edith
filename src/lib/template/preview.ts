import type { BrandTemplate } from "../../types/template";
import type { TimelineProject } from "../../types/timeline";
import { CARD_NAME, setChapters } from "../edl/chapters";
import { withSegments } from "../edl/edit";
import { isStill, talkSpan } from "../edl/segments";
import { applyTemplate, factsFor, removeTemplate, talkFrame } from "./apply";

/** A few seconds of a talk with nothing on it, to try a template on. */
export function shortTalk(project: TimelineProject, seconds = 9): TimelineProject {
  const bare = removeTemplate(project);
  const plain: TimelineProject = { ...bare, overlays: [], transitions: [], audio: [], markers: [] };
  let left = Math.round(seconds * project.fps);
  const clips = plain.aRollSegments.filter((s) => !isStill(s)).flatMap((clip) => {
    if (left <= 0) return [];
    const durationInFrames = Math.min(clip.durationInFrames, left);
    left -= durationInFrames;
    return [{ ...clip, durationInFrames, zoom: 1, keyframes: undefined, stage: undefined, move: undefined, effects: undefined }];
  });
  return clips.length > 0 ? withSegments(plain, clips) : plain;
}

export type PreviewPart = "intro" | "talk" | "chapter" | "outro";
export interface TemplatePreview {
  project: TimelineProject;
  /** Frames worth stopping at, as far as there are such parts. The talk is always there. */
  at: Partial<Record<PreviewPart, number>> & { talk: number };
  /** Where to start playing from to see how each part comes in. */
  from: Partial<Record<PreviewPart, number>>;
}

/** The template on a short talk. Ids are counted, so the same template always gives the same preview. */
export function previewOf(template: BrandTemplate, talk: TimelineProject, today: Date): TemplatePreview {
  let n = 0;
  const { fps } = talk;
  const told = template.chapter ? setChapters(talk, [{ id: "chapter-1", frame: 0, title: talk.title }, { id: "chapter-2", frame: Math.floor(talk.durationInFrames * 0.62), title: "What happened next" }]) : talk;
  const project = applyTemplate(told, template, factsFor(template, told, today), (prefix) => `${prefix}-p${n++}`);
  const { from, to } = talkSpan(project.aRollSegments);
  const card = project.aRollSegments.findLast((s) => isStill(s) && s.name === CARD_NAME);
  const lead = Math.round(fps * 0.8);
  return {
    project,
    at: { ...(template.intro && { intro: Math.floor(template.intro.durationInFrames * 0.62) }), talk: talkFrame(project), ...(card && { chapter: card.startFrame + Math.floor(card.durationInFrames * 0.62) }), ...(to < project.durationInFrames && { outro: to + Math.floor((project.durationInFrames - to) * 0.5) }) },
    from: { intro: 0, talk: Math.max(0, from - lead), ...(card && { chapter: Math.max(0, card.startFrame - lead) }), outro: Math.max(0, to - lead) },
  };
}
