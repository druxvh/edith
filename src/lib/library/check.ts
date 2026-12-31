import { captionSettings } from "../../remotion/components/KineticCaptions";
import { effectDef, effectName, effectParams, flashesPerSecond } from "../../remotion/effects";
import { graphicDef, graphicParams } from "../../remotion/graphics";
import { themeOf } from "../../remotion/theme-of";
import type { CaptionBlock, Effect, OverlayBlock, TimelineProject, TranscriptWord } from "../../types/timeline";
import { byStart, endOf, overlaps } from "../edl/blocks";
import { blockById, changeEffect, effectsOf, isBlockLocked, rebuildCaptions, setCaptionStyle, trimBlockTo, updateAudio, type BlockRef, type EffectTarget } from "../edl/edit";
import { isLayerOn, isVoiceOn, layerById, layersOf, updateLayer } from "../edl/layers";
import { segmentAt, speedOf } from "../edl/segments";
import { blockLabel, overlayLabel, shorten } from "./names";

/**
 * Whether everyone can follow the video: people who cannot hear it, who see it poorly or in poor
 * light, who read slowly, or who are harmed by flashing. The limits come from WCAG 2.2 and from
 * common subtitling guides. Everything found says why it matters, and most of it can be put right
 * in one step.
 */
export interface Finding {
  id: string;
  /** `problem` shuts people out. `advice` makes it harder than it needs to be. */
  level: "problem" | "advice";
  title: string;
  detail: string;
  /** Where to look. */
  frame?: number;
  ref?: BlockRef;
  fix?: { label: string; apply: (project: TimelineProject) => TimelineProject };
}
export interface CheckResult {
  findings: Finding[];
  passed: string[];
}
export interface CheckInput {
  /** What is said, with its timings in the original clip. Without it, missing captions cannot be found. */
  words?: TranscriptWord[];
  /** How light the picture is where captions sit, 0 to 1, at a frame of the original clip. */
  light?: (sourceFrame: number) => number;
  newId?: () => string;
}

/* ------------------------------------------------------------------ */
/* Colour                                                              */
/* ------------------------------------------------------------------ */

type Rgba = [r: number, g: number, b: number, a: number];
export function rgbOf(color: string): Rgba | null {
  const hex = /^#([0-9a-f]{3,8})$/i.exec(color.trim())?.[1];
  if (hex) {
    const full = hex.length < 6 ? [...hex].map((c) => c + c).join("") : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).concat(full.length === 8 ? parseInt(full.slice(6), 16) / 255 : 1) as Rgba;
  }
  const parts = /^rgba?\(([^)]+)\)$/i.exec(color.trim())?.[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return parts && parts.length >= 3 && parts.every(Number.isFinite) ? [parts[0], parts[1], parts[2], parts[3] ?? 1] : null;
}
const over = ([r, g, b, a]: Rgba, under: Rgba): Rgba => [r * a + under[0] * (1 - a), g * a + under[1] * (1 - a), b * a + under[2] * (1 - a), 1];
export const luminance = ([r, g, b]: Rgba): number => {
  const [x, y, z] = [r, g, b].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
};
const ratio = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const WHITE: Rgba = [255, 255, 255, 1];
const BLACK: Rgba = [0, 0, 0, 1];
/** Contrast of text on a ground. A see-through ground is judged on the picture that suits it least. */
export function contrastOf(text: string, ground: string): number | null {
  const [ink, back] = [rgbOf(text), rgbOf(ground)];
  if (!ink || !back) return null;
  const light = luminance(ink);
  return Math.min(...[WHITE, BLACK].map((under) => ratio(light, luminance(over(back, under)))));
}

/* ------------------------------------------------------------------ */
/* Captions                                                            */
/* ------------------------------------------------------------------ */

const textOf = (caption: CaptionBlock) => caption.words.map((w) => w.text).join(" ");
/** Letters a second: more than this and few adults keep up, while the second is what suits most. */
export const READABLE = 25;
const COMFORTABLE = 20;
const speedOfReading = (caption: CaptionBlock, fps: number) => textOf(caption).length / (caption.durationInFrames / fps);

/** Lets captions that go by too fast stand longer, as far as the next one allows. */
export function giveCaptionsTime(project: TimelineProject): TimelineProject {
  const { captions, fps, durationInFrames: total } = project;
  let changed = false;
  const next = captions.map((caption, i) => {
    if (speedOfReading(caption, fps) <= READABLE) return caption;
    const room = (captions[i + 1]?.startFrame ?? total) - endOf(caption);
    const more = Math.min(room, Math.ceil((textOf(caption).length / COMFORTABLE) * fps) - caption.durationInFrames);
    if (more < 1) return caption;
    changed = true;
    return { ...caption, durationInFrames: caption.durationInFrames + more };
  });
  return changed ? { ...project, captions: next } : project;
}

/** What is said in the video and has no caption. */
function uncaptioned(project: TimelineProject, words: TranscriptWord[]): CaptionBlock[] {
  return rebuildCaptions(project, words).captions.filter((wanted) => !project.captions.some((c) => overlaps(c, wanted.startFrame + 2, Math.max(wanted.startFrame + 3, endOf(wanted) - 2))));
}

/** What captions are drawn on, as a colour, or how much their own shadow or outline helps where there is none. */
function captionGround(project: TimelineProject): { ground: string; ink: string } | { outlined: boolean; shadow: number } {
  const theme = themeOf(project);
  const style = captionSettings(theme, project.captionStyle);
  const veil = (color: string, opacity: number) => { const c = rgbOf(color); return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${opacity})` : color; };
  if (style.backdrop === "box" || style.backdrop === "lines") return { ink: style.color, ground: veil(style.backdropColor, style.backdropOpacity) };
  if (style.ownBackdrop) {
    if (style.mode === "pill") return { ink: style.color, ground: theme.palette.surface };
    if (style.mode === "box") return { ink: style.color, ground: theme.card.style === "glass" || style.color === "#FFFFFF" ? "rgba(8,9,12,0.86)" : theme.palette.surface };
    if (style.mode === "typed") return { ink: style.color, ground: "rgba(8,9,12,0.72)" };
    if (style.mode === "block") {
      const ground = rgbOf(style.highlight);
      return { ink: project.captionStyle?.color ?? (ground && luminance(ground) > 0.3 ? "#0B0C0F" : "#FFFFFF"), ground: style.highlight };
    }
  }
  return { outlined: style.outline >= 3, shadow: style.shadow };
}

function checkCaptions(project: TimelineProject, { words, light, newId = () => `caption-${Math.random().toString(36).slice(2, 10)}` }: CheckInput, found: Finding[], passed: string[]): void {
  const { captions, fps } = project;
  const layer = layersOf(project, "captions")[0];
  const spoken = words ? uncaptioned(project, words) : [];
  if (captions.length === 0) {
    if (words && spoken.length === 0) return;
    found.push({ id: "captions-none", level: "problem", title: "There are no captions", detail: "People who cannot hear the video, and everyone watching without sound, miss all of it.", fix: words && { label: "Add captions", apply: (p) => rebuildCaptions(p, words) } });
    return;
  }
  if (layer && !isLayerOn(project, layer)) {
    found.push({ id: "captions-hidden", level: "problem", title: "The captions are hidden", detail: `The layer “${layer.name}” is switched off, so they will not be in the exported video.`, fix: { label: "Show them", apply: (p) => updateLayer({ ...p, layers: p.layers.map((l) => (l.solo ? { ...l, solo: undefined } : l)) }, layer.id, { hidden: undefined }) } });
    return;
  }

  if (words) {
    const missing = spoken.reduce((n, c) => n + c.words.length, 0);
    const all = captions.reduce((n, c) => n + c.words.length, 0) + missing;
    if (missing > 2) {
      found.push({
        id: "captions-gaps", level: missing / all > 0.08 ? "problem" : "advice", title: `${missing} spoken words have no caption`, detail: "Without the sound they are lost. Show takes you to the first.", frame: spoken[0].startFrame,
        fix: { label: "Fill the gaps", apply: (p) => ({ ...p, captions: [...p.captions, ...uncaptioned(p, words).map((c) => ({ ...c, id: newId() }))].sort(byStart) }) },
      });
    } else passed.push("Everything that is said has a caption");
  }

  const theme = themeOf(project);
  const style = captionSettings(theme, project.captionStyle);
  const tall = project.height >= project.width;
  const size = style.fontSize * (tall ? 1.15 : 1);
  const [least, good] = tall ? [44, 54] : [38, 46];
  if (size < least) {
    found.push({ id: "captions-small", level: "problem", title: "The captions are small", detail: `They are ${Math.round(size)} pixels tall on a 1080p picture. On a phone that is hard to read; ${good} is comfortable.`, frame: captions[0].startFrame, fix: { label: `Make them ${good}`, apply: (p) => setCaptionStyle(p, { scale: Math.min(2.5, Math.round(((p.captionStyle?.scale ?? 1) * good * 100) / size) / 100) }) } });
  } else passed.push("The captions are large enough");

  const on = captionGround(project);
  const boxed = { label: "Put a dark box behind them", apply: (p: TimelineProject) => setCaptionStyle(p, { backdrop: "box", backdropColor: undefined, backdropOpacity: undefined, color: "#FFFFFF" }) };
  if ("ground" in on) {
    const contrast = contrastOf(on.ink, on.ground);
    if (contrast !== null && contrast < 4.5) found.push({ id: "captions-contrast", level: contrast < 3 ? "problem" : "advice", title: "The captions are hard to tell from what is behind them", detail: `Their contrast is ${contrast.toFixed(1)} to 1. Text needs at least 4.5 to 1.`, frame: captions[0].startFrame, fix: boxed });
    else passed.push("The captions stand out from what is behind them");
  } else {
    const ink = rgbOf(style.color);
    const lit = ink ? luminance(ink) : 1;
    const lost = !light || on.outlined ? [] : captions.filter((caption) => {
      const frame = caption.startFrame + Math.floor(caption.durationInFrames / 2);
      const clip = segmentAt(project.aRollSegments, frame);
      if (!clip) return false;
      // The shadow darkens the picture round each letter, which helps light text and nothing else.
      const behind = light(clip.sourceStartFrame + (frame - clip.startFrame) * speedOf(clip));
      return ratio(lit, lit > 0.4 ? behind * (1 - 0.62 * on.shadow) : behind) < 3;
    });
    if (lost.length > Math.max(1, captions.length * 0.06)) found.push({ id: "captions-lost", level: "problem", title: `${lost.length} captions get lost in the picture`, detail: "The picture behind them is about as light as the words are.", frame: lost[0].startFrame, ref: { track: "caption", id: lost[0].id }, fix: boxed });
    else if (!on.outlined && on.shadow < 0.3) found.push({ id: "captions-bare", level: "advice", title: "Nothing holds the captions apart from the picture", detail: "They have no box, no outline and hardly any shadow, so one bright shot is enough to lose them.", frame: captions[0].startFrame, fix: { label: "Give them a shadow", apply: (p) => setCaptionStyle(p, { shadow: 0.8 }) } });
    else passed.push("The captions stand out from the picture");
  }

  const fast = captions.filter((caption) => speedOfReading(caption, fps) > READABLE);
  if (fast.length > captions.length * 0.05) {
    const slower = giveCaptionsTime(project);
    found.push({ id: "captions-fast", level: "advice", title: `${fast.length} of ${captions.length} captions go by faster than most people read`, detail: `They show more than ${READABLE} letters a second, and about ${COMFORTABLE} is comfortable.${slower === project ? " There is no room between them, so only a slower clip would help." : ""}`, frame: fast[0].startFrame, ref: { track: "caption", id: fast[0].id }, fix: slower === project ? undefined : { label: "Let them stand longer", apply: giveCaptionsTime } });
  } else passed.push("The captions stay long enough to be read");

  const voices = new Set(captions.map((c) => c.speaker).filter(Boolean));
  if (voices.size > 1 && !project.captionStyle?.bySpeaker) found.push({ id: "captions-voices", level: "advice", title: "The captions do not show who is talking", detail: `${voices.size} people talk. Without the sound there is no telling them apart.`, fix: { label: "Colour them by speaker", apply: (p) => setCaptionStyle(p, { bySpeaker: true }) } });
  else if (voices.size > 1) passed.push("The captions show who is talking");
}

/* ------------------------------------------------------------------ */
/* Flashing                                                            */
/* ------------------------------------------------------------------ */

const MOST_FLASHES = 3;
/** The same effect, slowed until it flashes no more than three times a second. */
export function calm(effect: Effect): Effect {
  let next = effect;
  if (next.pace === "flicker") next = { ...next, tempo: Math.min(next.tempo ?? 1, 0.7) };
  const def = effectDef(next.kind);
  for (const key of ["rate", "often"]) {
    const spec = def?.fields[key];
    const now = flashesPerSecond(next);
    if (now <= MOST_FLASHES || spec?.type !== "number" || !def) continue;
    const value = Number(effectParams(def, next.params)[key]);
    const step = spec.step ?? 0.01;
    next = { ...next, params: { ...next.params, [key]: Math.max(spec.min, Math.floor((value * MOST_FLASHES) / now / step) * step) } };
  }
  return flashesPerSecond(next) <= MOST_FLASHES ? next : { ...next, off: true };
}

function checkFlashing(project: TimelineProject, found: Finding[], passed: string[]): void {
  const holders: { holder: EffectTarget; name: string; frame?: number; ref?: BlockRef }[] = [
    ...project.aRollSegments.map((s) => { const ref: BlockRef = { track: "aroll", id: s.id }; return { holder: { on: "clip" as const, id: s.id }, name: blockLabel(project, ref), frame: s.startFrame, ref }; }),
    ...project.overlays.map((o) => ({ holder: { on: "graphic" as const, id: o.id }, name: overlayLabel(o), frame: o.startFrame, ref: { track: "overlay" as const, id: o.id } })),
    ...project.layers.map((l) => ({ holder: { on: "layer" as const, id: l.id }, name: `everything on “${l.name}”` })),
  ];
  let any = false;
  for (const { holder, name, frame, ref } of holders) {
    for (const effect of effectsOf(project, holder)) {
      const flashes = flashesPerSecond(effect);
      if (flashes <= MOST_FLASHES) continue;
      any = true;
      found.push({
        id: `flash-${holder.id}-${effect.id}`, level: "problem", title: `${effectName(effect.kind)} on ${shorten(name, 32)} flashes ${Math.round(flashes * 10) / 10} times a second`, detail: "More than three can cause a seizure in people with photosensitive epilepsy.", frame, ref,
        fix: { label: "Slow it down", apply: (p) => changeEffect(p, holder, effect.id, calm) },
      });
    }
  }
  if (!any) passed.push("Nothing flashes more than three times a second");
}

/* ------------------------------------------------------------------ */
/* Graphics                                                            */
/* ------------------------------------------------------------------ */

/** Settings that are words but are never shown. */
const NOT_SHOWN = new Set(["design", "layout", "font", "align", "background", "side", "mark", "arrow", "shape", "fit", "kind", "src", "imageSrc", "accentWord", "prefix", "suffix"]);
/** Repeats of one phrase, or letters that are there to look at. Nobody reads them to the end. */
const DRESSING = new Set(["text_rows", "turning_badge", "voice_visualiser", "news_bar", "code_window", "comment_stream", "post_stack", "headline_cuts", "phrase_match", "topic_bar", "logo_bug", "peeking_eyes", "letter_field", "map_journey"]);
/** Pages of which only a few words are meant to be read, and the settings that hold those. A word that keeps changing is watched. */
const POINTS_AT: Record<string, readonly string[]> = { read_along: ["read"], web_search: ["query"], word_swap: ["before", "after"] };

const countWords = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
/** Everything a graphic gives people to read, line by line. */
export function linesOn(overlay: OverlayBlock): string[] {
  if (overlay.type === "adjustment" || overlay.type === "media") return [];
  if (overlay.type === "motion") {
    const def = graphicDef(overlay.props.kind);
    if (!def || DRESSING.has(overlay.props.kind)) return [];
    const params = graphicParams(overlay.props.kind, overlay.props.params);
    const only = POINTS_AT[overlay.props.kind];
    return Object.entries(def.fields).flatMap(([key, spec]) => {
      if (only && !only.includes(key)) return [];
      if (spec.type === "text") return [String(params[key])];
      if (spec.type === "list") return params[key] as string[];
      return spec.type === "table" ? (params[key] as { label: string; value: number }[]).map((row) => `${row.label} ${row.value}`) : [];
    }).filter((line) => countWords(line) > 0);
  }
  const walk = (value: unknown, key = ""): string[] => {
    if (typeof value === "string") return NOT_SHOWN.has(key) || countWords(value) === 0 ? [] : [value];
    if (Array.isArray(value)) return value.flatMap((item) => walk(item, key));
    return value && typeof value === "object" ? Object.entries(value).flatMap(([k, v]) => walk(v, k)) : [];
  };
  return walk(overlay.props);
}
/** What there is to read. Words picked out of a line, to be marked in it, are part of that line. */
const toRead = (overlay: OverlayBlock): string[] => linesOn(overlay).filter((line, i, all) => !all.some((other, k) => k !== i && other.length > line.length && other.includes(line)));
export const wordsOn = (overlay: OverlayBlock): number => toRead(overlay).reduce((n, line) => n + countWords(line), 0);
/** Seconds a person needs to find some words on the picture and read them. */
export const readingTime = (words: number): number => 0.7 + words * 0.27;

function checkGraphics(project: TimelineProject, found: Finding[], passed: string[]): void {
  const { fps } = project;
  const shown = project.overlays.filter((o) => { const layer = layerById(project, o.layer); return layer && isLayerOn(project, layer); });
  for (const o of shown) {
    if (o.type !== "motion" || o.props.kind !== "look_around" || o.props.params.photo) continue;
    found.push({ id: `stand-in-${o.id}`, level: "problem", title: "A 360° view still has no photo", detail: "The drawn town in it only stands in until you choose one.", frame: o.startFrame, ref: { track: "overlay", id: o.id } });
  }
  let hurried = false;
  const read = new Set<string>();
  for (const overlay of [...shown].sort((a, b) => a.startFrame - b.startFrame)) {
    // A line that was up before only has to be recognised, not read again.
    const fresh = toRead(overlay).filter((line) => !read.has(line));
    fresh.forEach((line) => read.add(line));
    const words = fresh.reduce((n, line) => n + countWords(line), 0);
    if (words < 2) continue;
    const [has, needs] = [overlay.durationInFrames / fps, readingTime(words)];
    if (has >= needs * 0.75) continue;
    hurried = true;
    const ref: BlockRef = { track: "overlay", id: overlay.id };
    const longer = (p: TimelineProject) => {
      const now = blockById(p, ref) as OverlayBlock | undefined;
      if (!now || isBlockLocked(p, ref)) return p;
      // As far as the next graphic, on whatever layer that is: two at once are harder to read, not easier.
      const next = Math.min(...p.overlays.filter((o) => o.id !== overlay.id && o.type !== "adjustment" && o.startFrame >= endOf(now)).map((o) => o.startFrame), p.durationInFrames);
      return trimBlockTo(p, ref, "end", Math.max(endOf(now), Math.min(next, now.startFrame + Math.ceil(needs * fps))));
    };
    const after = blockById(longer(project), ref) as OverlayBlock;
    const helps = after.durationInFrames >= overlay.durationInFrames + fps * 0.3;
    found.push({ id: `hurry-${overlay.id}`, level: "advice", title: `“${shorten(overlayLabel(overlay), 32)}” leaves before it can be read`, detail: `${words} words in ${has.toFixed(1)} seconds. About ${needs.toFixed(1)} would do.${helps ? "" : " The next graphic follows right after it."}`, frame: overlay.startFrame + Math.floor(overlay.durationInFrames / 2), ref, fix: helps ? { label: `Show it for ${(after.durationInFrames / fps).toFixed(1)} s`, apply: longer } : undefined });
  }
  if (!hurried && shown.some((o) => wordsOn(o) > 1)) passed.push("Every graphic stays long enough to be read");

  const { palette } = themeOf(project);
  let faint = false;
  for (const overlay of shown) {
    const { style } = overlay;
    if (!style?.text && !style?.surface) continue;
    const contrast = contrastOf(style.text ?? palette.text, style.surface ?? palette.surface);
    if (contrast === null || contrast >= 4.5) continue;
    faint = true;
    const ground = rgbOf(style.surface ?? palette.surface)!;
    const text = luminance(ground) > 0.22 ? "#0B0C0F" : "#FFFFFF";
    found.push({ id: `faint-${overlay.id}`, level: contrast < 3 ? "problem" : "advice", title: `The words on “${shorten(overlayLabel(overlay), 32)}” are hard to see`, detail: `The colours you chose have a contrast of ${contrast.toFixed(1)} to 1. Text needs at least 4.5 to 1.`, frame: overlay.startFrame + Math.floor(overlay.durationInFrames / 2), ref: { track: "overlay", id: overlay.id }, fix: { label: text === "#FFFFFF" ? "Make the text white" : "Make the text black", apply: (p) => ({ ...p, overlays: p.overlays.map((o) => (o.id === overlay.id ? { ...o, style: { ...o.style, text } } : o)) }) } });
  }
  if (!faint && shown.some((o) => o.style?.text || o.style?.surface)) passed.push("The colours you chose can be read");
}

/* ------------------------------------------------------------------ */
/* Sound                                                               */
/* ------------------------------------------------------------------ */

function checkSound(project: TimelineProject, found: Finding[], passed: string[]): void {
  if (!isVoiceOn(project)) return;
  // Short sounds come and go. What runs for longer lies under the voice.
  const beds = (project.audio ?? []).filter((a) => a.durationInFrames > 6 * project.fps && isLayerOn(project, layerById(project, a.layer)!) && layerById(project, a.layer)?.role !== "voice");
  let loud = false;
  for (const bed of beds) {
    const level = bed.volume * (layerById(project, bed.layer)?.volume ?? 1);
    if (bed.duck || level <= 0.25) continue;
    loud = true;
    found.push({ id: `bed-${bed.id}`, level: "advice", title: `“${shorten(bed.name, 32)}” plays at ${Math.round(level * 100)}% under the voice`, detail: "Background sound makes speech hard to follow, most of all with a hearing aid.", frame: bed.startFrame, ref: { track: "audio", id: bed.id }, fix: { label: "Dip it under speech", apply: (p) => updateAudio(p, bed.id, { duck: true }) } });
  }
  if (!loud && beds.length > 0) passed.push("Music makes way for the voice");
}

/* ------------------------------------------------------------------ */

export function checkVideo(project: TimelineProject, input: CheckInput = {}): CheckResult {
  const findings: Finding[] = [];
  const passed: string[] = [];
  checkCaptions(project, input, findings, passed);
  checkFlashing(project, findings, passed);
  checkGraphics(project, findings, passed);
  checkSound(project, findings, passed);
  return { findings: findings.sort((a, b) => Number(b.level === "problem") - Number(a.level === "problem")), passed };
}
