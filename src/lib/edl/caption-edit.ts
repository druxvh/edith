import type { CaptionBlock, CaptionOverride, Speaker, TimelineProject, TranscriptWord } from "../../types/timeline";
import { byStart, nearestStart, trimBounds, type Edge } from "./blocks";
import { buildCaptions } from "./captions";
import { clamp } from "./time";

/** Manual edits to captions. */

export function updateCaption(project: TimelineProject, id: string, update: (caption: CaptionBlock) => CaptionBlock): TimelineProject {
  return { ...project, captions: project.captions.map((c) => (c.id === id ? update(c) : c)) };
}

export function moveCaption(project: TimelineProject, id: string, startFrame: number): TimelineProject {
  const caption = project.captions.find((c) => c.id === id);
  if (!caption) return project;
  const start = nearestStart(project.captions, id, Math.round(startFrame), caption.durationInFrames, project.durationInFrames);
  if (start === null || start === caption.startFrame) return project;
  return { ...project, captions: project.captions.map((c) => (c.id === id ? { ...c, startFrame: start } : c)).sort(byStart) };
}

/** Words keep their absolute moment when an edge moves; ones left outside stick to the edge. */
export function trimCaption(project: TimelineProject, id: string, edge: Edge, frame: number): TimelineProject {
  return updateCaption(project, id, (caption) => {
    const bounds = trimBounds(project.captions, caption, edge, frame, project.durationInFrames);
    const shift = bounds.startFrame - caption.startFrame;
    return {
      ...caption,
      ...bounds,
      words: caption.words.map((word) => {
        const from = clamp(word.from - shift, 0, bounds.durationInFrames - 1);
        return { ...word, from, to: clamp(word.to - shift, from + 1, bounds.durationInFrames) };
      }),
    };
  });
}

/** Cuts a caption in two at a frame, between words. */
export function splitCaption(project: TimelineProject, id: string, frame: number, newId: string): TimelineProject {
  const caption = project.captions.find((c) => c.id === id);
  if (!caption) return project;
  const offset = frame - caption.startFrame;
  const before = caption.words.filter((w) => w.from < offset);
  const after = caption.words.filter((w) => w.from >= offset);
  if (before.length === 0 || after.length === 0) return project;
  const at = after[0].from;
  const first = { ...caption, durationInFrames: at, words: before.map((w) => ({ ...w, to: Math.min(w.to, at) })) };
  const second = {
    ...caption,
    id: newId,
    startFrame: caption.startFrame + at,
    durationInFrames: caption.durationInFrames - at,
    words: after.map((w) => ({ ...w, from: w.from - at, to: w.to - at })),
  };
  return { ...project, captions: project.captions.flatMap((c) => (c.id === id ? [first, second] : [c])) };
}

/** Joins a caption with the one after it. */
export function mergeCaption(project: TimelineProject, id: string): TimelineProject {
  const index = project.captions.findIndex((c) => c.id === id);
  const first = project.captions[index];
  const second = project.captions[index + 1];
  if (!first || !second) return project;
  const shift = second.startFrame - first.startFrame;
  const merged: CaptionBlock = {
    ...first,
    durationInFrames: shift + second.durationInFrames,
    words: [...first.words, ...second.words.map((w) => ({ ...w, from: w.from + shift, to: w.to + shift }))],
  };
  return { ...project, captions: project.captions.flatMap((c, i) => (i === index ? [merged] : i === index + 1 ? [] : [c])) };
}

/** Makes a word stand out, or stops it standing out. */
export const toggleStrong = (project: TimelineProject, id: string, index: number): TimelineProject =>
  updateCaption(project, id, (caption) => ({ ...caption, words: caption.words.map((w, i) => (i === index ? { ...w, strong: w.strong ? undefined : true } : w)) }));

export function setCaptionStyle(project: TimelineProject, patch: CaptionOverride | null): TimelineProject {
  if (patch === null) return { ...project, captionStyle: undefined };
  return { ...project, captionStyle: { ...project.captionStyle, ...patch } };
}

/** Writes captions again from the transcript, discarding hand edits to their text. */
export const rebuildCaptions = (project: TimelineProject, words: TranscriptWord[]): TimelineProject => ({
  ...project,
  captions: buildCaptions(words, project.aRollSegments, project.fps),
});

/* ------------------------------------------------------------------ */
/* Speakers                                                            */
/* ------------------------------------------------------------------ */

/** Colours given to speakers in turn. Bright enough to read over footage. */
const SPEAKER_COLORS = ["#7CC4FF", "#FFD166", "#9BE7A5", "#FF9AA8", "#C9A7FF", "#7EE3E0"];

export function addSpeaker(project: TimelineProject, id: string, name?: string): TimelineProject {
  const speakers = project.speakers ?? [];
  if (speakers.some((s) => s.id === id)) return project;
  const speaker: Speaker = { id, name: name ?? `Speaker ${speakers.length + 1}`, color: SPEAKER_COLORS[speakers.length % SPEAKER_COLORS.length] };
  return { ...project, speakers: [...speakers, speaker] };
}

export const updateSpeaker = (project: TimelineProject, id: string, patch: Partial<Omit<Speaker, "id">>): TimelineProject => ({
  ...project,
  speakers: project.speakers?.map((s) => (s.id === id ? { ...s, ...patch } : s)),
});

export const removeSpeaker = (project: TimelineProject, id: string): TimelineProject => ({
  ...project,
  speakers: project.speakers?.filter((s) => s.id !== id),
  captions: project.captions.map((c) => (c.speaker === id ? { ...c, speaker: undefined } : c)),
});

/** Says who is talking in every caption that touches a stretch of the timeline. */
export const setSpeaker = (project: TimelineProject, from: number, to: number, speaker: string | undefined): TimelineProject => ({
  ...project,
  captions: project.captions.map((c) => (c.startFrame < to && c.startFrame + c.durationInFrames > from ? { ...c, speaker } : c)),
});
