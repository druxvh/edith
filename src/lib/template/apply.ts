import type { ARollSegment, AudioBlock, Grade, Layer, OverlayBlock, TimelineProject } from "../../types/timeline";
import type { BrandTemplate, TemplatePart, TemplateTransition } from "../../types/template";
import { insertStill, keepLasting, NEUTRAL_GRADE, openCuts, setTransition, withSegments } from "../edl/edit";
import { endOf, overlaps } from "../edl/blocks";
import { layerById, normalizeLayers, videoLayer } from "../edl/layers";
import { isStill, segmentAt, sourceEnd, talkSpan } from "../edl/segments";

/**
 * Puts a brand template on a video and takes it off again. Everything it adds carries the
 * template's id, so putting on another one, or the same one again, replaces what was there and
 * never touches what someone made by hand.
 */

export interface Facts {
  title: string;
  show: string;
  logo: string;
  host: string;
  role: string;
  date: string;
}
export const factsFor = (template: Pick<BrandTemplate, "show" | "logo" | "host">, project: Pick<TimelineProject, "title">, today: Date): Facts => ({
  title: project.title,
  show: template.show,
  logo: template.logo,
  host: template.host?.name ?? "",
  role: template.host?.role ?? "",
  date: today.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
});

/** Fills the names in braces in, wherever words are, however deep. A line left with nothing to say is empty. */
export function filled<T>(value: T, facts: Facts): T {
  if (typeof value === "string") {
    if (!value.includes("{")) return value;
    const text = value.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(facts, name) ? facts[name as keyof Facts] : whole));
    return text.trim() as T;
  }
  if (Array.isArray(value)) return value.map((item) => filled(item, facts)) as T;
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, filled(item, facts)])) as T;
  return value;
}

/** Id a template's layer has inside a video. */
const layerIn = (id: string) => (id.startsWith("tpl-") ? id : `tpl-${id}`);

/** Takes away whatever a template added, and the layers it made if nothing else is on them. */
export function removeTemplate(project: TimelineProject): TimelineProject {
  const kept = project.aRollSegments.filter((s) => !s.template);
  const cleared: TimelineProject = {
    ...project,
    overlays: project.overlays.filter((o) => !o.template),
    transitions: project.transitions.filter((t) => !t.template),
    ...(project.audio && { audio: project.audio.filter((a) => !a.template) }),
  };
  const next = kept.length > 0 && kept.length < project.aRollSegments.length ? withSegments(cleared, kept) : cleared;
  const used = new Set([...next.overlays.map((o) => o.layer), ...(next.audio ?? []).map((a) => a.layer)]);
  return { ...next, layers: next.layers.filter((layer) => !layer.id.startsWith("tpl-") || used.has(layer.id)) };
}

/** Makes sure the template's layers exist: graphics in front of everything else that is drawn, sound at the end. */
function withLayersOf(project: TimelineProject, template: BrandTemplate): TimelineProject {
  const missing = template.layers.filter((layer) => (layer.kind === "graphics" || layer.kind === "sound") && !layerById(project, layerIn(layer.id))).map((layer): Layer => ({ ...layer, id: layerIn(layer.id) }));
  if (missing.length === 0) return project;
  const captions = project.layers.findIndex((l) => l.kind === "captions");
  const drawn = missing.filter((l) => l.kind === "graphics");
  const layers = project.layers.toSpliced(captions === -1 ? 0 : captions, 0, ...drawn);
  return { ...project, layers: [...layers, ...missing.filter((l) => l.kind === "sound")] };
}

type NewId = (prefix: string) => string;

/** Puts one part of a template on the timeline, on a clip of its own. */
function addPart(project: TimelineProject, part: TemplatePart, where: "start" | "end", { template, facts, newId }: { template: BrandTemplate; facts: Facts; newId: NewId }): TimelineProject {
  const id = newId("clip");
  const at = where === "start" ? 0 : project.durationInFrames;
  const opened = insertStill(project, at, { id, seconds: part.durationInFrames / project.fps, still: part.still, name: where === "start" ? "Intro" : "Outro", template: template.id });
  const clip = opened.aRollSegments.find((s) => s.id === id)!;
  const inside = <T extends OverlayBlock | AudioBlock>(block: T, prefix: string): T => ({ ...block, id: newId(prefix), layer: layerIn(block.layer), template: template.id, startFrame: clip.startFrame + Math.min(block.startFrame, clip.durationInFrames - 1), durationInFrames: Math.min(block.durationInFrames, opened.durationInFrames - clip.startFrame - Math.min(block.startFrame, clip.durationInFrames - 1)) });
  let next: TimelineProject = {
    ...opened,
    overlays: [...opened.overlays, ...part.overlays.map((o) => filled(inside(o, "overlay"), facts))].sort((a, b) => a.startFrame - b.startFrame),
    audio: [...(opened.audio ?? []), ...part.audio.map((a) => inside(a, "audio"))].sort((a, b) => a.startFrame - b.startFrame),
  };
  const cutInto = where === "start" ? next.aRollSegments[next.aRollSegments.indexOf(clip) + 1] : clip;
  if (part.transition && cutInto) next = putTransition(next, cutInto.id, part.transition, { template, facts, newId });
  return next;
}

function putTransition(project: TimelineProject, into: string, transition: TemplateTransition, { template, facts, newId }: { template: BrandTemplate; facts: Facts; newId: NewId }): TimelineProject {
  if (project.transitions.some((t) => t.toSegmentId === into)) return project;
  return setTransition(project, into, newId("transition"), { ...filled(transition, facts), template: template.id });
}

/** Cuts where time was skipped or the angle changed. A transition anywhere else hides nothing. */
export function jumps(project: TimelineProject): ARollSegment[] {
  const { aRollSegments: clips } = project;
  return openCuts(project).filter((clip) => {
    const before = clips[clips.indexOf(clip) - 1];
    return before && !isStill(before) && !isStill(clip) && clip.sourceStartFrame - sourceEnd(before) > project.fps * 0.4;
  });
}

/** Someone whose name is known, and the moments they speak. */
function people(project: TimelineProject, template: BrandTemplate): { name: string; role: string; at: number[] }[] {
  const named = (project.speakers ?? []).filter((s) => !/^speaker \d+$/i.test(s.name.trim()) && s.name.trim());
  if ((project.speakers?.length ?? 0) > 1) return named.map((s) => ({ name: s.name, role: template.host?.name === s.name ? template.host.role : template.show, at: project.captions.filter((c) => c.speaker === s.id).map((c) => c.startFrame) }));
  return template.host?.name ? [{ name: template.host.name, role: template.host.role || template.show, at: project.captions.map((c) => c.startFrame) }] : [];
}

const NAMES_LAYER = "tpl-names";
function addNames(project: TimelineProject, template: BrandTemplate, newId: NewId): TimelineProject {
  const { names } = template;
  if (!names) return project;
  const { from, to } = talkSpan(project.aRollSegments);
  const length = Math.round(names.seconds * project.fps);
  const straps: OverlayBlock[] = [];
  for (const { name, role, at } of people(project, template)) {
    // The first moment they speak with nothing else on the picture, a second into the talk at the earliest.
    const free = (frame: number) => frame >= from + project.fps && frame + length <= to && [...project.overlays, ...straps].every((o) => o.lasts !== undefined || !overlaps(o, frame - 10, frame + length + 10)) && !isStill(segmentAt(project.aRollSegments, frame)!);
    const start = at.map((frame) => frame + 8).find(free);
    if (start === undefined) continue;
    straps.push({ id: newId("overlay"), type: "lower_third", props: { heading: name, subheading: role, design: names.design }, placement: names.placement, ...(names.style && { style: names.style }), layer: NAMES_LAYER, startFrame: start, durationInFrames: length, template: template.id });
  }
  if (straps.length === 0) return project;
  const layers = layerById(project, NAMES_LAYER) ? project.layers : project.layers.toSpliced(project.layers.indexOf(videoLayer(project)), 0, { id: NAMES_LAYER, kind: "graphics", name: "Names", role: "text" });
  return { ...project, layers, overlays: [...project.overlays, ...straps].sort((a, b) => a.startFrame - b.startFrame) };
}

export function applyTemplate(start: TimelineProject, template: BrandTemplate, facts: Facts, newId: NewId): TimelineProject {
  const own = { template, facts, newId };
  const grade: Grade | undefined = template.grade && { ...NEUTRAL_GRADE, look: template.grade, lookAmount: 0.8 };
  let project: TimelineProject = { ...removeTemplate(start), activePresetId: template.look, theme: template.theme, captionStyle: template.captions };
  if (grade) project = { ...project, aRollSegments: project.aRollSegments.map((s) => (isStill(s) ? s : { ...s, grade })) };
  project = withLayersOf(project, template);
  if (template.cuts) {
    const { transition, every } = template.cuts;
    for (const cut of jumps(project).filter((_, i) => i % every === every - 1 || every === 1)) project = putTransition(project, cut.id, transition, own);
  }
  if (template.intro) project = addPart(project, template.intro, "start", own);
  if (template.outro) project = addPart(project, template.outro, "end", own);
  const lasting = template.lasting.map((block): OverlayBlock => ({ ...filled(block, facts), id: newId("overlay"), layer: layerIn(block.layer), lasts: block.lasts ?? "talk", template: template.id }));
  const music = template.music && { ...template.music, id: newId("audio"), layer: layerIn(template.music.layer), lasts: "video" as const, repeat: true, template: template.id };
  project = {
    ...project,
    overlays: [...project.overlays, ...keepLasting(project.aRollSegments, lasting)].sort((a, b) => a.startFrame - b.startFrame),
    ...((project.audio || music) && { audio: [...(project.audio ?? []), ...(music ? keepLasting(project.aRollSegments, [music]) : [])].sort((a, b) => a.startFrame - b.startFrame) }),
  };
  return normalizeLayers(addNames(project, template, newId));
}

/** The frame on which a video shows most of its template: the talk, with whatever stays on it. */
export const talkFrame = (project: TimelineProject): number => {
  const { from, to } = talkSpan(project.aRollSegments);
  const strap = project.overlays.find((o) => o.type === "lower_third" && o.template);
  return strap ? Math.min(endOf(strap) - 12, strap.startFrame + 45) : Math.min(to - 1, from + 60);
};
