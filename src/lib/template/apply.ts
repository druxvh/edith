import type { ARollSegment, AudioBlock, Grade, Layer, OverlayBlock, TimelineProject } from "../../types/timeline";
import type { BrandTemplate, TemplatePart, TemplateTransition } from "../../types/template";
import { insertStill, keepLasting, NEUTRAL_GRADE, openCuts, setTransition, withSegments } from "../edl/edit";
import { endOf } from "../edl/blocks";
import { cameraOf } from "../edl/on-camera";
import { CARD_NAME, chaptersOf } from "../edl/chapters";
import { BRAND_PREFIX, isBrandLayer, layerById, normalizeLayers, videoLayer } from "../edl/layers";
import { isStill, segmentAt, segmentEnd, sourceEnd, talkSpan } from "../edl/segments";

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
  /** Only on a chapter card. */
  chapter?: string;
  number?: string;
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
    const text = value.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(facts, name) ? (facts[name as keyof Facts] ?? "") : whole));
    return text.trim() as T;
  }
  if (Array.isArray(value)) return value.map((item) => filled(item, facts)) as T;
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, filled(item, facts)])) as T;
  return value;
}

/** Id a template's layer has inside a video. */
const layerIn = (id: string) => (id.startsWith(BRAND_PREFIX) ? id : `${BRAND_PREFIX}${id}`);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Gives the video back its own look, colours and captions, except for what has been changed since the template went on. */
function undressed(project: TimelineProject): TimelineProject {
  const { dressed, ...rest } = project;
  if (!dressed) return project;
  const { before, after, grade } = dressed;
  return {
    ...rest,
    ...(rest.activePresetId === after.activePresetId && { activePresetId: before.activePresetId }),
    ...(same(rest.theme, after.theme) && { theme: before.theme }),
    ...(same(rest.captionStyle, after.captionStyle) && { captionStyle: before.captionStyle }),
    ...(grade && { aRollSegments: rest.aRollSegments.map((s) => (same(s.grade, grade) ? { ...s, grade: undefined } : s)) }),
  };
}

/** Takes away whatever a template added, and the layers it made if nothing else is on them. */
export function removeTemplate(worn: TimelineProject): TimelineProject {
  const project = undressed(worn);
  const kept = project.aRollSegments.filter((s) => !s.template);
  /**
   * Something made by hand that begins on the last frames of a card, and goes on over the talk,
   * would go with the card. It waits for the talk instead.
   */
  const saved = <T extends { startFrame: number; durationInFrames: number; lasts?: unknown }>(block: T): T => {
    const on = block.lasts ? undefined : segmentAt(project.aRollSegments, block.startFrame);
    if (!on?.template) return block;
    const next = project.aRollSegments.slice(project.aRollSegments.indexOf(on)).find((s) => !s.template);
    const left = next ? block.startFrame + block.durationInFrames - next.startFrame : 0;
    return left > block.durationInFrames * 0.4 ? { ...block, startFrame: next!.startFrame, durationInFrames: left } : block;
  };
  const cleared: TimelineProject = {
    ...project,
    overlays: project.overlays.filter((o) => !o.template).map(saved),
    transitions: project.transitions.filter((t) => !t.template),
    ...(project.audio && { audio: project.audio.filter((a) => !a.template).map(saved) }),
  };
  return withoutSpare(kept.length > 0 && kept.length < project.aRollSegments.length ? withSegments(cleared, kept) : cleared);
}
/** Layers a template brought along and has nothing on. */
function withoutSpare(project: TimelineProject): TimelineProject {
  const used = new Set([...project.overlays.map((o) => o.layer), ...(project.audio ?? []).map((a) => a.layer)]);
  const layers = project.layers.filter((layer) => !isBrandLayer(layer) || used.has(layer.id));
  return layers.length === project.layers.length ? project : { ...project, layers };
}

/** Makes sure the template's layers exist: graphics in front of everything else that is drawn, sound at the end. */
function withLayersOf(project: TimelineProject, template: Pick<BrandTemplate, "layers">): TimelineProject {
  const missing = template.layers.filter((layer) => (layer.kind === "graphics" || layer.kind === "sound") && !layerById(project, layerIn(layer.id))).map((layer): Layer => ({ ...layer, id: layerIn(layer.id) }));
  if (missing.length === 0) return project;
  const captions = project.layers.findIndex((l) => l.kind === "captions");
  const drawn = missing.filter((l) => l.kind === "graphics");
  const layers = project.layers.toSpliced(captions === -1 ? 0 : captions, 0, ...drawn);
  return { ...project, layers: [...layers, ...missing.filter((l) => l.kind === "sound")] };
}

type NewId = (prefix: string) => string;

interface Own {
  /** Without an id, what is added belongs to the video like anything made by hand. */
  template: Pick<BrandTemplate, "intro"> & { id?: string };
  facts: Facts;
  newId: NewId;
}
const PART_NAMES = { start: "Intro", between: CARD_NAME, end: "Outro" } as const;

/** Puts one part of a template on the timeline, on a clip of its own. */
function addPart(project: TimelineProject, part: TemplatePart, where: keyof typeof PART_NAMES, at: number, { template, facts, newId }: Own): TimelineProject {
  const id = newId("clip");
  const opened = insertStill(project, at, { id, seconds: part.durationInFrames / project.fps, still: part.still, name: PART_NAMES[where], template: template.id });
  const clip = opened.aRollSegments.find((s) => s.id === id)!;
  const inside = <T extends OverlayBlock | AudioBlock>(block: T, prefix: string): T => ({ ...block, id: newId(prefix), layer: layerIn(block.layer), template: template.id, startFrame: clip.startFrame + Math.min(block.startFrame, clip.durationInFrames - 1), durationInFrames: Math.min(block.durationInFrames, opened.durationInFrames - clip.startFrame - Math.min(block.startFrame, clip.durationInFrames - 1)) });
  let next: TimelineProject = {
    ...opened,
    overlays: [...opened.overlays, ...part.overlays.map((o) => filled(inside(o, "overlay"), facts))].sort((a, b) => a.startFrame - b.startFrame),
    audio: [...(opened.audio ?? []), ...part.audio.map((a) => inside(a, "audio"))].sort((a, b) => a.startFrame - b.startFrame),
  };
  if (!part.transition) return next;
  // An intro is left through it, an outro entered, and a chapter's card both.
  const i = next.aRollSegments.indexOf(clip);
  for (const into of [where !== "start" && i > 0 ? clip : undefined, where !== "end" ? next.aRollSegments[i + 1] : undefined]) if (into) next = putTransition(next, into.id, part.transition, { template, facts, newId });
  return next;
}

/** A card for every chapter. The first one can do without when an intro has only just said what this is about. */
function addChapterCards(project: TimelineProject, part: TemplatePart, own: Own): TimelineProject {
  const { from } = talkSpan(project.aRollSegments);
  const counted = JSON.stringify(part.overlays).includes("{number}");
  const chapters = chaptersOf(project).filter((c) => counted || !own.template.intro || c.from - from > project.fps);
  // From the last to the first, so that no card moves a place that is still to come.
  return chapters.toReversed().reduce((next, c) => addPart(next, part, "between", c.from, { ...own, facts: { ...own.facts, chapter: c.title, number: String(c.number) } }), project);
}

function putTransition(project: TimelineProject, into: string, transition: TemplateTransition, { template, facts, newId }: Own): TimelineProject {
  if (project.transitions.some((t) => t.toSegmentId === into)) return project;
  return setTransition(project, into, newId("transition"), { ...filled(transition, facts), template: template.id });
}

const CARD_LAYERS: Layer[] = [
  { id: "brand-cards", kind: "graphics", name: "Chapter cards" },
  { id: "brand-sound", kind: "sound", name: "Chapter sounds" },
];
/** Title cards for a video that wears no template. They are ordinary clips and graphics from then on. */
export const putChapterCards = (project: TimelineProject, part: TemplatePart, newId: NewId): TimelineProject =>
  normalizeLayers(addChapterCards(withLayersOf(project, { layers: CARD_LAYERS }), part, { template: {}, facts: { title: project.title, show: "", logo: "", host: "", role: "", date: "" }, newId }));

/** Cuts where time was skipped or the angle changed. A transition anywhere else hides nothing. */
export function jumps(project: TimelineProject): ARollSegment[] {
  const { aRollSegments: clips } = project;
  return openCuts(project).filter((clip) => {
    const before = clips[clips.indexOf(clip) - 1];
    return before && !isStill(before) && !isStill(clip) && clip.sourceStartFrame - sourceEnd(before) > project.fps * 0.4;
  });
}

/** Someone whose name is known, and the lines they say. */
function people(project: TimelineProject, template: BrandTemplate): { id?: string; name: string; role: string }[] {
  const named = (project.speakers ?? []).filter((s) => !/^speaker \d+$/i.test(s.name.trim()) && s.name.trim());
  if ((project.speakers?.length ?? 0) > 1) return named.map((s) => ({ id: s.id, name: s.name, role: s.role || (template.host?.name === s.name ? template.host.role : "") }));
  return template.host?.name ? [{ name: template.host.name, role: template.host.role || template.show }] : [];
}

const NAMES_LAYER = `${BRAND_PREFIX}names`;
/** Shorter than this and nobody has read the name. */
const LEAST_NAME_SECONDS = 2;
/**
 * A strap for each person, on the first moment that they are both talking and in the picture. It
 * leaves when the camera does, because a name under somebody else is worse than none.
 */
function addNames(project: TimelineProject, template: BrandTemplate, newId: NewId): TimelineProject {
  const { names } = template;
  if (!names) return project;
  const { fps } = project;
  const { from, to } = talkSpan(project.aRollSegments);
  const wanted = Math.round(names.seconds * fps);
  const least = Math.min(wanted, Math.round(LEAST_NAME_SECONDS * fps));
  const camera = cameraOf(project);
  const straps: OverlayBlock[] = [];
  for (const { id, name, role } of people(project, template)) {
    const says = project.captions.filter((c) => id === undefined || c.speaker === id);
    // Without knowing the cameras, somebody who talks for a while is the best guess at who is shown.
    const talksOn = (frame: number) => { let end = frame; for (const c of says) if (c.startFrame <= end + fps * 0.7 && c.startFrame + c.durationInFrames > end) end = c.startFrame + c.durationInFrames; return end; };
    const others = [...project.overlays, ...straps].filter((o) => o.lasts === undefined);
    const roomAt = (frame: number): number => {
      if (frame < from + fps * 0.5 || isStill(segmentAt(project.aRollSegments, frame) ?? { still: {} })) return 0;
      if (others.some((o) => o.startFrame - 10 <= frame && endOf(o) + 10 > frame)) return 0;
      const next = Math.min(to, ...others.filter((o) => o.startFrame > frame).map((o) => o.startFrame - 10));
      const view = camera?.(frame);
      if (view) return view.who === id ? Math.min(view.until, next) - frame - 4 : 0;
      return id === undefined || talksOn(frame) - frame >= fps * 2.5 ? next - frame : 0;
    };
    // Every few frames of what they say, because the camera often arrives a moment after the voice.
    const moments = says.flatMap((c) => Array.from({ length: Math.ceil(c.durationInFrames / 5) }, (_, k) => c.startFrame + 6 + k * 5));
    // Early matters more than long: people want to know who it is when they first hear them.
    const start = moments.find((frame) => roomAt(frame) >= wanted * 0.65) ?? moments.find((frame) => roomAt(frame) >= least);
    if (start === undefined) continue;
    straps.push({ id: newId("overlay"), type: "lower_third", props: { heading: name, subheading: role, design: names.design }, placement: names.placement, ...(names.style && { style: names.style }), layer: NAMES_LAYER, startFrame: start, durationInFrames: Math.min(wanted, roomAt(start)), template: template.id });
  }
  if (straps.length === 0) return project;
  const layers = layerById(project, NAMES_LAYER) ? project.layers : project.layers.toSpliced(project.layers.indexOf(videoLayer(project)), 0, { id: NAMES_LAYER, kind: "graphics", name: "Names", role: "text" });
  return { ...project, layers, overlays: [...project.overlays, ...straps].sort((a, b) => a.startFrame - b.startFrame) };
}

export function applyTemplate(start: TimelineProject, template: BrandTemplate, facts: Facts, newId: NewId): TimelineProject {
  const own = { template, facts, newId };
  const grade: Grade | undefined = template.grade && { ...NEUTRAL_GRADE, look: template.grade, lookAmount: 0.8 };
  const bare = removeTemplate(start);
  const { activePresetId, theme, captionStyle } = bare;
  const after = { activePresetId: template.look, theme: template.theme, captionStyle: template.captions };
  let project: TimelineProject = { ...bare, ...after, dressed: { before: { activePresetId, theme, captionStyle }, after, ...(grade && { grade }) } };
  // A clip that was graded by hand keeps its colours.
  if (grade) project = { ...project, aRollSegments: project.aRollSegments.map((s) => (isStill(s) || s.grade ? s : { ...s, grade })) };
  project = withLayersOf(project, template);
  if (template.chapter) project = addChapterCards(project, template.chapter, own);
  if (template.cuts) {
    const { transition, every } = template.cuts;
    for (const cut of jumps(project).filter((_, i) => i % every === every - 1 || every === 1)) project = putTransition(project, cut.id, transition, own);
  }
  // A taste of the talk is heard first, and the intro comes behind it.
  const taste = project.aRollSegments.findLast((s) => s.teaser);
  if (template.intro) project = addPart(project, template.intro, "start", taste ? segmentEnd(taste) : 0, own);
  if (template.outro) project = addPart(project, template.outro, "end", project.durationInFrames, own);
  const lasting = template.lasting.map((block): OverlayBlock => ({ ...filled(block, facts), id: newId("overlay"), layer: layerIn(block.layer), lasts: block.lasts ?? "talk", template: template.id }));
  const music = template.music && { ...template.music, id: newId("audio"), layer: layerIn(template.music.layer), lasts: "video" as const, repeat: true, template: template.id };
  project = {
    ...project,
    overlays: [...project.overlays, ...keepLasting(project.aRollSegments, lasting)].sort((a, b) => a.startFrame - b.startFrame),
    ...((project.audio || music) && { audio: [...(project.audio ?? []), ...(music ? keepLasting(project.aRollSegments, [music]) : [])].sort((a, b) => a.startFrame - b.startFrame) }),
  };
  return normalizeLayers(withoutSpare(addNames(project, template, newId)));
}

/** The frame on which a video shows most of its template: the talk, with whatever stays on it. */
export const talkFrame = (project: TimelineProject): number => {
  const { from, to } = talkSpan(project.aRollSegments);
  const strap = project.overlays.find((o) => o.type === "lower_third" && o.template);
  return strap ? Math.min(endOf(strap) - 12, strap.startFrame + 45) : Math.min(to - 1, from + 60);
};
