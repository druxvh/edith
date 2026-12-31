import type { BrandTemplate, TemplatePart, TemplateTransition } from "../../types/template";
import type { ARollSegment, AudioBlock, Layer, OverlayBlock, TimelineProject, TransitionBlock } from "../../types/timeline";
import { isBed } from "../edl/edit";
import { CARD_NAME, chaptersOf } from "../edl/chapters";
import { isStill, segmentEnd, talkSpan } from "../edl/segments";
import { jumps } from "./apply";

/** Makes a template out of a video someone has already dressed the way they like it. */

/** On screen for this much of the talk, a graphic belongs to the show and not to a moment. */
const MOST_OF_IT = 0.85;

const settingsOf = ({ id: _id, toSegmentId: _to, template: _template, ...rest }: TransitionBlock): TemplateTransition => rest;

/** Puts names in braces where a template should fill in what belongs to the next video. */
function opened<T>(value: T, words: [text: string, name: string][]): T {
  if (typeof value === "string") return words.reduce<string>((text, [word, name]) => (word.length > 1 ? text.split(word).join(`{${name}}`) : text), value) as T;
  if (Array.isArray(value)) return value.map((item) => opened(item, words)) as T;
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, opened(item, words)])) as T;
  return value;
}

/** A text that is nothing but the chapter's number stands for the number of any chapter. */
function numbered<T>(value: T, number: string): T {
  if (typeof value === "string") return (value === number ? "{number}" : value) as T;
  if (Array.isArray(value)) return value.map((item) => numbered(item, number)) as T;
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, numbered(item, number)])) as T;
  return value;
}

/** The still clips at one end of the video, taken together as a single stretch. */
function partAt(project: TimelineProject, side: "start" | "end"): { from: number; to: number; clips: ARollSegment[] } | null {
  const { aRollSegments: segments } = project;
  const { from, to } = talkSpan(segments);
  const clips = segments.filter((s) => isStill(s) && s.name !== CARD_NAME && (side === "start" ? s.startFrame < from : s.startFrame >= to));
  return clips.length === 0 || clips.length === segments.length ? null : { from: clips[0].startFrame, to: segmentEnd(clips.at(-1)!), clips };
}

export interface CollectInput {
  id: string;
  name: string;
  now: number;
  /** What the video was dressed with before, if anything. Its show, logo and host carry over. */
  known?: Pick<BrandTemplate, "show" | "logo" | "host" | "chapter">;
}

export function collectTemplate(project: TimelineProject, { id, name, now, known }: CollectInput): BrandTemplate {
  const { overlays, transitions, layers, fps } = project;
  const audio = project.audio ?? [];
  const [show, logo, host] = [known?.show ?? "", known?.logo ?? "", known?.host];
  // Longer texts first, so that a title that contains the name of the show stays whole.
  const words = ([[project.title, "title"], [show, "show"], [logo, "logo"]] satisfies [string, string][]).filter(([text]) => text.trim() !== "").sort((a, b) => b[0].length - a[0].length);
  const used = new Set<string>();
  const cleanOverlay = (block: OverlayBlock, from: number): OverlayBlock => {
    used.add(block.layer);
    const { template: _template, ...rest } = block;
    return { ...rest, props: opened(rest.props, words), startFrame: Math.max(0, block.startFrame - from) } as OverlayBlock;
  };
  const cleanSound = (block: AudioBlock, from: number): AudioBlock => {
    used.add(block.layer);
    const { template: _template, ...rest } = block;
    return { ...rest, startFrame: Math.max(0, block.startFrame - from) };
  };

  const talk = talkSpan(project.aRollSegments);
  const covers = (block: { startFrame: number; durationInFrames: number }) => Math.min(block.startFrame + block.durationInFrames, talk.to) - Math.max(block.startFrame, talk.from) >= (talk.to - talk.from) * MOST_OF_IT;
  const lasting = overlays.filter((o) => o.lasts !== undefined || covers(o));
  const bed = audio.find((a) => a.lasts !== undefined) ?? audio.find((a) => isBed(project, a) && a.durationInFrames >= project.durationInFrames * 0.6);

  const part = (side: "start" | "end"): TemplatePart | undefined => {
    const span = partAt(project, side);
    if (!span) return undefined;
    const inside = <T extends { id: string; startFrame: number }>(blocks: T[], skip: Set<string>) => blocks.filter((b) => !skip.has(b.id) && b.startFrame >= span.from && b.startFrame < span.to);
    const into = side === "start" ? project.aRollSegments[project.aRollSegments.indexOf(span.clips.at(-1)!) + 1] : span.clips[0];
    const transition = transitions.find((t) => t.toSegmentId === into?.id);
    return {
      durationInFrames: Math.min(3600, Math.max(6, span.to - span.from)),
      still: span.clips[0].still!,
      overlays: inside(overlays, new Set(lasting.map((o) => o.id))).slice(0, 30).map((o) => cleanOverlay(o, span.from)),
      audio: inside(audio, new Set(bed ? [bed.id] : [])).slice(0, 20).map((a) => cleanSound(a, span.from)),
      ...(transition && { transition: settingsOf(transition) }),
    };
  };
  const intro = part("start");
  const outro = part("end");
  // The first card stands for all of them, with the title and the number taken out again.
  const card = project.aRollSegments.find((s) => isStill(s) && s.name === CARD_NAME);
  const on = card && chaptersOf(project).find((c) => c.from <= card.startFrame && c.to > card.startFrame);
  const chapter: TemplatePart | undefined = card && on ? {
    durationInFrames: Math.max(6, Math.min(3600, card.durationInFrames)),
    still: card.still!,
    overlays: overlays.filter((o) => !lasting.includes(o) && o.startFrame >= card.startFrame && o.startFrame < segmentEnd(card)).slice(0, 30).map((o) => { const clean = cleanOverlay(o, card.startFrame); return { ...clean, props: numbered(opened(clean.props, [[on.title, "chapter"]]), String(on.number)) } as OverlayBlock; }),
    audio: audio.filter((a) => a !== bed && a.startFrame >= card.startFrame && a.startFrame < segmentEnd(card)).slice(0, 20).map((a) => cleanSound(a, card.startFrame)),
    ...((into) => into && { transition: settingsOf(into) })(transitions.find((t) => t.toSegmentId === card.id)),
  } : known?.chapter;

  const strap = overlays.find((o) => o.type === "lower_third");
  const clips = new Map(project.aRollSegments.map((s) => [s.id, s]));
  const between = transitions.filter((t) => { const to = clips.get(t.toSegmentId); return to && !isStill(to) && to.startFrame > talk.from; });
  const cuts = jumps(project).length;
  const looks = project.aRollSegments.filter((s) => !isStill(s)).map((s) => s.grade?.look ?? "none");
  const look = looks.length > 0 && looks.every((l) => l === looks[0]) && looks[0] !== "none" ? looks[0] : undefined;
  const kept = lasting.slice(0, 12).map((o): OverlayBlock => ({ ...cleanOverlay(o, o.startFrame), lasts: o.lasts ?? "talk" }));
  const music = bed && cleanSound(bed, bed.startFrame);

  return {
    id, name, updatedAt: now, show, logo, ...(host && { host }),
    look: project.activePresetId,
    ...(project.theme && { theme: project.theme }),
    ...(project.captionStyle && { captions: project.captionStyle }),
    ...(look && { grade: look }),
    layers: layers.filter((layer) => used.has(layer.id)).map(({ id: layerId, kind, name: layerName, role, label, opacity, blend, volume, effects }): Layer => ({ id: layerId, kind, name: layerName, ...(role && { role }), ...(label && { label }), ...(opacity !== undefined && { opacity }), ...(blend && { blend }), ...(volume !== undefined && { volume }), ...(effects && { effects }) })).slice(0, 20),
    ...(intro && { intro }),
    ...(outro && { outro }),
    ...(chapter && { chapter }),
    lasting: kept,
    ...(strap?.type === "lower_third" && { names: { design: strap.props.design ?? "bar", seconds: Math.min(20, Math.max(1, Math.round((strap.durationInFrames / fps) * 10) / 10)), placement: strap.placement, ...(strap.style && { style: strap.style }) } }),
    ...(between.length > 0 && { cuts: { transition: settingsOf(between[0]), every: Math.min(20, Math.max(1, Math.round(cuts / between.length))) } }),
    ...(music && { music: { ...music, durationInFrames: music.sourceDurationInFrames } }),
    ...(project.theme?.accent && { color: project.theme.accent }),
  };
}

/** What a template will do to a video, in a few words each. */
export function templateParts(template: BrandTemplate): string[] {
  const has = (kind: string) => template.lasting.some((o) => o.type === "motion" && o.props.kind === kind);
  return [
    template.intro && "Intro",
    template.chapter && "Chapter cards",
    has("logo_bug") && "Logo",
    has("topic_bar") && "Topic bar",
    template.names && "Name straps",
    template.captions && "Captions",
    template.cuts && "Transitions",
    template.music && "Music",
    template.outro && "Outro",
    template.theme && "Colours and type",
  ].filter((part): part is string => Boolean(part));
}
