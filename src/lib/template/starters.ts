import type { BrandTemplate, TemplatePart, TemplateTransition } from "../../types/template";
import type { AudioBlock, Layer, OverlayBlock, Param, TransitionKind } from "../../types/timeline";
import { MUSIC, SOUNDS } from "../library/animations";

/**
 * The pieces a template is put together from, and finished ones to begin with. Colours are named
 * after the look's own wherever they can be, so choosing other brand colours reaches every piece.
 */

const FPS = 30;
const IN_FRONT = "brand";
const SOUND = "brand-sound";
/** Cards cover the logo that stays on, so they stand in front of it. */
const CARDS = "brand-cards";
/** On its own, so that it can take its colour from what is behind it without touching anything else. */
const LOGO = "brand-logo";
export const LOGO_LAYER: Layer = { id: LOGO, kind: "graphics", name: "Logo", label: "rose" };
export const TEMPLATE_LAYERS: Layer[] = [
  { id: CARDS, kind: "graphics", name: "Chapter cards", label: "rose" },
  { id: IN_FRONT, kind: "graphics", name: "Brand", label: "rose" },
  LOGO_LAYER,
  { id: SOUND, kind: "sound", name: "Brand sounds", label: "rose" },
  { id: "brand-music", kind: "sound", name: "Brand music", role: "music", label: "rose" },
];

type Params = Record<string, Param>;
const block = (id: string, kind: string, params: Params, durationInFrames: number, startFrame = 0): OverlayBlock => ({ id, type: "motion", placement: "center", props: { kind, params }, layer: IN_FRONT, startFrame, durationInFrames });
export const sound = (id: string, seconds: number, volume = 1): AudioBlock => {
  const { name, src, frames, volume: usual } = SOUNDS.find((s) => s.id === id)!;
  return { id: `sound-${id}`, name, src, layer: SOUND, startFrame: Math.round(seconds * FPS), durationInFrames: frames, sourceStartFrame: 0, sourceDurationInFrames: frames, volume: usual * volume, fadeInFrames: 0, fadeOutFrames: 0 };
};
export const cut = (kind: TransitionKind, frames: number, extra: Partial<TemplateTransition> = {}): TemplateTransition => ({ kind, durationInFrames: frames, ...extra });

/** What an intro or an outro can be made of. Each one is a graphic with controls of its own. */
export const PART_KINDS = {
  intro: [["intro_card", "Title card"], ["logo_reveal", "Logo"], ["giant_title", "Giant title"]],
  chapter: [["giant_title", "Giant title"], ["intro_card", "Title card"]],
  outro: [["outro_card", "End card"], ["logo_reveal", "Logo"]],
} as const;
export type PartName = keyof typeof PART_KINDS;

/** Settings that a template fills in by itself, so they are not asked for twice. */
export const BOUND: Record<string, Params> = {
  intro_card: { image: "{logo}", show: "{show}", title: "{title}", ground: "background", ink: "text", color: "accent", cover: 1 },
  logo_reveal: { image: "{logo}", name: "{show}", ground: "background", ink: "text", color: "accent", color2: "second", cover: 1 },
  giant_title: { title: "{title}", ground: "accent", ink: "background", cover: 1 },
  outro_card: { image: "{logo}", show: "{show}", ground: "background", ink: "text", color: "accent", cover: 1 },
  logo_bug: { image: "{logo}", name: "{show}", plate_color: "background", ink: "text" },
  topic_bar: { image: "{logo}", show: "{show}", topics: ["{title}"], ground: "background", ink: "text", color: "accent" },
};

/** The same on a card in front of a chapter, where the title is the chapter's. */
const ON_CHAPTERS: Record<string, Params> = { giant_title: { title: "{chapter}", count: "{number}" }, intro_card: { title: "{chapter}", line: "" } };

/** A card in front of every chapter. */
export function chapterCard(kind: string, params: Params, seconds: number, extra: { sounds?: AudioBlock[]; transition?: TemplateTransition } = {}): TemplatePart {
  const part = partOf(kind, { ...ON_CHAPTERS[kind], ...params }, seconds, extra);
  return { ...part, overlays: part.overlays.map((o) => ({ ...o, layer: CARDS })) };
}
export function partOf(kind: string, params: Params, seconds: number, extra: { sounds?: AudioBlock[]; transition?: TemplateTransition } = {}): TemplatePart {
  const durationInFrames = Math.round(seconds * FPS);
  return { durationInFrames, still: {}, overlays: [block(kind, kind, { ...BOUND[kind], ...params }, durationInFrames)], audio: extra.sounds ?? [], ...(extra.transition && { transition: extra.transition }) };
}
export const cornerLogo = (params: Params = {}): OverlayBlock => ({ ...block("corner", "logo_bug", { ...BOUND.logo_bug, place: "top_right", ...params }, 180), layer: LOGO, lasts: "talk" });
/** A white logo turns dark on a pale ground, because it always takes the opposite of what is behind it. */
export const adaptLogo = (layers: Layer[], on: boolean): Layer[] => layers.map((layer) => (layer.id === LOGO ? { ...layer, blend: on ? "difference" : undefined } : layer));
export const adaptsLogo = (layers: Layer[]): boolean => layers.some((layer) => layer.id === LOGO && layer.blend === "difference");
export const topicBar = (params: Params = {}): OverlayBlock => ({ ...block("topic", "topic_bar", { ...BOUND.topic_bar, ...params }, 240), layer: "brand-bar", lasts: "talk" });
export const progressBar = (params: Params = {}): OverlayBlock => ({ ...block("progress", "progress_bar", { place: "bottom", thickness: 8, ...params }, 240), layer: "brand-progress", lasts: "video" });
/** Music of Edith's own under the whole video. With more than one track, the next one takes over at every chapter. */
export function musicBed([first, ...rest]: string[], volume = 0.45): AudioBlock {
  const track = (id: string) => { const { name, src, frames, volume: usual } = MUSIC.find((m) => m.id === id)!; return { name, src, sourceDurationInFrames: frames, level: Math.round((usual / volume) * 100) / 100 }; };
  const { name, src, sourceDurationInFrames } = track(first);
  return { id: "music", name, src, layer: "brand-music", startFrame: 0, durationInFrames: sourceDurationInFrames, sourceStartFrame: 0, sourceDurationInFrames, volume, fadeInFrames: 20, fadeOutFrames: 75, duck: true, repeat: true, ...(rest.length > 0 && { turns: rest.map(track) }) };
}
export const BAR_LAYER: Layer = { id: "brand-bar", kind: "graphics", name: "Topic bar", label: "rose" };
export const PROGRESS_LAYER: Layer = { id: "brand-progress", kind: "graphics", name: "Progress", label: "rose" };

export interface Starter extends Omit<BrandTemplate, "id" | "updatedAt" | "show" | "logo" | "host"> {
  about: string;
}

export const STARTERS: Starter[] = [
  {
    name: "Clean", about: "Quiet and bright. A small logo, a large title, nothing in the way.",
    look: "clean-saas-light", color: "#2F5BFF",
    theme: { accent: "#2F5BFF", second: "#FFB300", background: "#F6F5F1", surface: "#FFFFFF", text: "#111318", heading: "inter-tight", body: "inter-tight", corners: 22 },
    captions: { mode: "plain", color: "#FFFFFF", maxWords: 7, weight: 600, shadow: 0.7, enter: "fade" },
    layers: TEMPLATE_LAYERS,
    intro: partOf("intro_card", { design: "clean" }, 4, { sounds: [sound("swoosh-soft", 0.1, 0.7)], transition: cut("depth_push", 26, { direction: "up" }) }),
    outro: partOf("outro_card", { design: "clean", slots: "1" }, 7, { sounds: [sound("swoosh-soft", 0, 0.6)], transition: cut("depth_push", 26, { direction: "up" }) }),
    chapter: chapterCard("intro_card", { design: "clean" }, 2.4, { sounds: [sound("swoosh-soft", 0, 0.5)], transition: cut("depth_push", 22, { direction: "up" }) }),
    lasting: [cornerLogo({ size: 64, margin: 56, opacity: 0.92 })],
    names: { design: "line", seconds: 4, placement: "left" },
    cuts: { transition: cut("blur_fade", 14), every: 4 },
  },
  {
    name: "Round table", about: "Giant chapters on warm paper, and music that changes with every one.",
    look: "gallery", color: "#F26A2E",
    theme: { accent: "#F26A2E", second: "#1F7A5A", background: "#F1ECE1", surface: "#FFFFFF", text: "#15130F", heading: "inter-tight", body: "inter-tight", corners: 26 },
    captions: { mode: "plain", typeface: "inter-tight", weight: 700, color: "#FFFFFF", highlight: "#FFB38F", maxWords: 6, shadow: 0.6, emphasis: true, scale: 1.12 },
    layers: [...TEMPLATE_LAYERS, PROGRESS_LAYER],
    intro: partOf("intro_card", { design: "giant" }, 4.4, { sounds: [sound("impact", 0, 0.6), sound("whip", 1.45, 0.7)], transition: cut("slit", 20) }),
    outro: partOf("outro_card", { design: "credits", slots: "0", button: "" }, 6.5, { sounds: [sound("swoosh-soft", 0, 0.7)] }),
    chapter: chapterCard("giant_title", { face: "heavy", giant: 112, size: 184, hold: 0.7 }, 2, { sounds: [sound("whip", 0.02, 0.6)], transition: cut("card_slide", 26) }),
    lasting: [cornerLogo({ size: 60, margin: 48 }), progressBar({ thickness: 6 })],
    names: { design: "chip", seconds: 4, placement: "left" },
    music: musicBed(["forward", "easy-walk", "bright-side", "late-hour", "soft-light"]),
  },
  {
    name: "Front page", about: "Type so large it runs off the page, then calms down.",
    look: "swiss-grid", color: "#FF4A1C",
    theme: { accent: "#FF4A1C", second: "#141414", background: "#F1EEE7", surface: "#FFFFFF", text: "#141414", heading: "anton", body: "inter-tight", corners: 0 },
    captions: { mode: "block", typeface: "anton", uppercase: true, maxWords: 4, color: "#FFFFFF", highlight: "#FF4A1C" },
    layers: TEMPLATE_LAYERS,
    intro: partOf("intro_card", { design: "giant" }, 4.5, { sounds: [sound("impact", 0, 0.7), sound("whip", 1.9, 0.8)], transition: cut("slit", 22) }),
    outro: partOf("outro_card", { design: "split", slots: "1" }, 7, { sounds: [sound("whip", 0, 0.7)], transition: cut("slit", 22) }),
    chapter: chapterCard("giant_title", {}, 2.6, { sounds: [sound("whip", 0.1, 0.7)], transition: cut("slit", 20) }),
    lasting: [cornerLogo({ place: "top_left", size: 60, margin: 48, plate: "square" })],
    names: { design: "boxed", seconds: 4, placement: "left" },
    cuts: { transition: cut("bar_wipe", 20, { direction: "right" }), every: 4 },
  },
  {
    name: "Late show", about: "Dark, with a cone of light that finds the logo.",
    look: "editorial-dark", color: "#E9B44C",
    theme: { accent: "#E9B44C", second: "#7A3B2E", background: "#0D0B0A", text: "#FBF3E4", heading: "playfair", body: "geist", corners: 18 },
    captions: { mode: "serif_mix", typeface: "geist", weight: 600, color: "#FFFFFF", highlight: "#E9B44C", maxWords: 6 },
    grade: "warm_film",
    layers: TEMPLATE_LAYERS,
    intro: partOf("intro_card", { design: "spotlight" }, 5, { sounds: [sound("riser", 0, 0.5), sound("ding", 1.9, 0.5)], transition: cut("dip", 26, { color: "#000000" }) }),
    outro: partOf("outro_card", { design: "credits", slots: "0" }, 8, { transition: cut("dip", 26, { color: "#000000" }) }),
    chapter: chapterCard("intro_card", { design: "stack" }, 2.8, { transition: cut("dip", 20, { color: "#000000" }) }),
    lasting: [cornerLogo({ size: 58, margin: 60, opacity: 0.8, alive: "shine", every: 14 })],
    names: { design: "grand", seconds: 4.5, placement: "left" },
    cuts: { transition: cut("light_leak", 24, { intensity: 0.4 }), every: 5 },
  },
  {
    name: "Newsroom", about: "Topic bar, name straps, and the logo flying by between subjects.",
    look: "broadcast", color: "#D5001C",
    theme: { accent: "#D5001C", second: "#0B2A5B", background: "#0B1B33", surface: "#12274A", text: "#FFFFFF", heading: "archivo-black", body: "inter-tight", corners: 4 },
    captions: { mode: "box", color: "#FFFFFF", maxWords: 7 },
    layers: [...TEMPLATE_LAYERS, BAR_LAYER],
    intro: partOf("logo_reveal", { style: "bar", line: "{title}" }, 4, { sounds: [sound("whoosh", 0.1), sound("impact", 0.9, 0.5)], transition: cut("stinger", 40, { image: "{logo}" }) }),
    outro: partOf("outro_card", { design: "band", slots: "2" }, 8, { sounds: [sound("whoosh", 0)], transition: cut("stinger", 40, { image: "{logo}" }) }),
    lasting: [topicBar({ place: "bottom", style: "solid" })],
    names: { design: "slanted", seconds: 4, placement: "left" },
    cuts: { transition: cut("stinger", 40, { image: "{logo}" }), every: 6 },
  },
  {
    name: "Explainer", about: "A plain page, pictures as cards, soft violet and rose.",
    look: "clean-saas-light", color: "#7F83EA",
    theme: { accent: "#7F83EA", second: "#D9779F", background: "#E8E8E0", surface: "#FFFFFF", text: "#101010", heading: "inter-tight", body: "inter-tight", corners: 20 },
    captions: { mode: "highlighter", highlight: "#FFE14D", color: "#FFFFFF", maxWords: 6 },
    layers: [...TEMPLATE_LAYERS, PROGRESS_LAYER],
    intro: partOf("giant_title", { line: "{show}" }, 3.4, { sounds: [sound("pop", 0.05), sound("whip", 1.2, 0.6)], transition: cut("card_slide", 34) }),
    outro: partOf("outro_card", { design: "clean", slots: "1", button: "Subscribe" }, 7, { sounds: [sound("swoosh-soft", 0, 0.7), sound("click", 3)], transition: cut("card_slide", 34) }),
    chapter: chapterCard("giant_title", {}, 2.6, { sounds: [sound("pop", 0.05), sound("whip", 0.8, 0.5)], transition: cut("card_slide", 30) }),
    lasting: [cornerLogo({ size: 56, margin: 44, plate: "pill" }), progressBar()],
    names: { design: "chip", seconds: 4, placement: "left" },
    cuts: { transition: cut("card_slide", 32), every: 4 },
  },
  {
    name: "Bookshop", about: "Warm paper, a serif, frames that close in on the title.",
    look: "paper", color: "#7B4B2A",
    theme: { accent: "#A6452E", second: "#2F4B3C", background: "#F4EDE0", surface: "#FBF7EE", text: "#231C15", heading: "instrument-serif", body: "geist", corners: 6 },
    captions: { mode: "underline", typeface: "geist", weight: 500, color: "#FFFFFF", highlight: "#E8B48E", maxWords: 7 },
    grade: "matte",
    layers: TEMPLATE_LAYERS,
    intro: partOf("intro_card", { design: "frames" }, 5, { sounds: [sound("swoosh-soft", 0, 0.6)], transition: cut("paper_tear", 26) }),
    outro: partOf("outro_card", { design: "credits", slots: "0" }, 8, { transition: cut("paper_tear", 26) }),
    chapter: chapterCard("intro_card", { design: "frames" }, 2.8, { transition: cut("paper_tear", 24) }),
    lasting: [cornerLogo({ place: "bottom_right", size: 60, margin: 56, opacity: 0.9 })],
    names: { design: "marker", seconds: 4.5, placement: "left" },
    cuts: { transition: cut("snapshot", 34), every: 6 },
  },
];

export const fromStarter = ({ about: _about, ...starter }: Starter, id: string, now: number, who: { show: string; logo: string; name?: string }): BrandTemplate => ({ ...starter, id, updatedAt: now, name: who.name || who.show || starter.name, show: who.show, logo: who.logo });
