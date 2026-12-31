import { PARTS, type EditDirection, type Manual, type Measured, type Part, type Reference } from "../../types/direction";
import { STAGE_NAMES } from "../edl/stage";
import { CAPTION_MODE_NAMES, LOOK_NAMES, MOVE_NAMES, MUSIC } from "../library/animations";
import { TRANSITION_NAMES } from "../library/transitions";
import { getPreset } from "../../remotion/presets";
import { moving } from "./settings";
import { chromaOf, lightnessOf, rgbOf } from "./stills";

const share = (value: number): string => {
  if (value < 0.04) return "almost none";
  if (value < 0.18) return "a few";
  if (value < 0.3) return "a quarter";
  if (value < 0.42) return "a third";
  if (value < 0.58) return "half";
  if (value < 0.72) return "two thirds";
  if (value < 0.86) return "most";
  return "nearly all";
};
export const seconds = (value: number): string => `${value < 10 ? value.toFixed(1).replace(/\.0$/, "") : Math.round(value)} ${value === 1 ? "second" : "seconds"}`;

/** A colour by a name people use. */
export function colourName(hex: string): string {
  const [r, g, b] = rgbOf(hex).map((v) => v / 255);
  const [light, chroma] = [lightnessOf(hex), chromaOf(hex)];
  if (chroma < 0.03) return light > 0.72 ? (r - b > 0.03 ? "cream" : light > 0.93 ? "white" : "light grey") : light > 0.35 ? "grey" : light > 0.2 ? "charcoal" : "black";
  const [top, low] = [Math.max(r, g, b), Math.min(r, g, b)];
  const d = top - low;
  const hue = ((top === r ? (g - b) / d + 6 : top === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6) * 60;
  const name = hue < 14 || hue >= 345 ? "red" : hue < 42 ? (light < 0.55 ? "brown" : "orange") : hue < 68 ? (light < 0.6 ? "olive" : "yellow") : hue < 160 ? "green" : hue < 195 ? "teal" : hue < 250 ? "blue" : hue < 290 ? "violet" : "pink";
  if (light > 0.86 && chroma < 0.09) return name === "orange" || name === "yellow" ? "cream" : `pale ${name}`;
  return light < 0.32 ? `dark ${name}` : name;
}

/** What was measured in one reference, in short lines for people to read. */
export function factLines(m: Measured): string[] {
  const lines: string[] = [];
  if (m.shots.length > 0 && m.shot !== undefined) {
    if (!m.changesPerMinute) lines.push("One shot from beginning to end.");
    else {
      lines.push(`A new picture every ${seconds(60 / m.changesPerMinute)}, ${Math.round(m.changesPerMinute)} times a minute.`);
      const soft = m.soft ?? 0;
      lines.push(soft < 0.04 ? "Every change is a hard cut." : `${soft > 0.96 ? "All" : `${share(soft)[0].toUpperCase()}${share(soft).slice(1)}`} of the changes are soft.`);
      if ((m.jumps ?? 0) > 0.25) lines.push(`${`${share(m.jumps!)[0].toUpperCase()}${share(m.jumps!).slice(1)}`} of the cuts stay on the same person.`);
    }
    if (Math.abs(m.push ?? 0) > 0.012) lines.push(`The camera slowly ${m.push! > 0 ? "closes in" : "pulls back"} by ${Math.round(Math.abs(m.push!) * 100)}% in a shot.`);
  }
  const { tone } = m;
  const feel = [tone.brightness > 0.58 ? "bright" : tone.brightness < 0.3 ? "dark" : "", tone.warmth > 0.14 ? "warm" : tone.warmth < -0.1 ? "cool" : "", tone.contrast > 0.75 ? "contrasty" : tone.contrast < 0.42 ? "soft" : "", tone.saturation < 0.06 ? "without colour" : tone.saturation > 0.45 ? "colourful" : tone.saturation < 0.16 ? "muted" : ""].filter(Boolean);
  if (feel.length > 0 && m.flat < 0.9) lines.push(`Pictures are ${listed(feel)}.`);
  if (m.flat > 0.03 && m.ground) lines.push(m.flat > 0.9 ? `Drawn, on ${colourName(m.ground)}.` : `Graphics fill the frame ${m.flat > 0.3 ? "a lot" : "now and then"}, on ${colourName(m.ground)}.`);
  if (m.captions) lines.push(`${m.captions.y > 0.78 ? "Low" : m.captions.y > 0.6 ? "Raised" : "Centred"} captions in ${colourName(m.captions.color)}${m.captions.highlight ? ` with ${colourName(m.captions.highlight)}` : ""}.`);
  if (m.sound) lines.push(m.sound.bed ? "Something plays under the voices." : "Nothing plays under the voices.");
  if (m.bars) lines.push("Black bars above and below.");
  return lines;
}
export const listed = (parts: string[]): string => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/** A name and a sentence or two for a direction that nobody but the ruler has looked at. */
export function plainSummary(references: Reference[]): { name: string; summary: string } {
  const measured = references.flatMap((r) => (r.measured ? [r.measured] : []));
  const [video] = moving(references);
  const m = video ?? measured[0];
  if (!m) return { name: "My direction", summary: "" };
  const pace = video?.shot === undefined ? "" : video.shot < 2.4 ? "Fast" : video.shot > 6.5 ? "Slow" : "Steady";
  const warmth = m.tone.warmth > 0.14 ? "warm" : m.tone.warmth < -0.1 ? "cool" : m.tone.brightness > 0.58 ? "bright" : m.tone.brightness < 0.3 ? "dark" : "plain";
  return { name: pace ? `${pace} and ${warmth}` : `${warmth[0].toUpperCase()}${warmth.slice(1)}`, summary: factLines(m).slice(0, 5).join(" ") };
}

/* ------------------------------------------------------------------ */
/* For whoever edits                                                   */
/* ------------------------------------------------------------------ */

const FLOW_WORDS = { cut: "hard cuts", dissolve: "dissolves", settle: "soft landings", blur: "soft blurs", glide: "gentle glides" } as const;
const AMOUNTS: Record<Manual["graphics"]["amount"], string> = { none: "no graphics", light: "few graphics, one every 20 seconds or so", balanced: "a graphic about every 10 seconds", rich: "many graphics, one every 6 to 8 seconds" };
const OFTEN: Record<Manual["transitions"]["often"], string> = { never: "No transitions beyond that", chapters: "Transitions only into a new chapter", sometimes: "A transition now and then, where the subject changes", often: "Transitions often" };

/** A typeface by its name. The typefaces themselves cannot be loaded where this runs on the server. */
const faceName = (id: string) => id.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" ");

/** The settings of a direction in words, for the parts of it that are followed. */
export function manualInWords(manual: Manual, parts: readonly Part[] = PARTS): string[] {
  const { theme, captions, colour, flow, camera, transitions, graphics, music } = manual;
  const look = getPreset(manual.look);
  const style = captions.style;
  const lines: Record<Part, string[]> = {
    feel: [
      `Look: ${look.name}${theme?.accent ? `, accent ${theme.accent}` : ""}${theme?.second ? `, second colour ${theme.second}` : ""}${theme?.background ? `, on ${theme.background}` : ""}${theme?.heading ? `, headings in ${faceName(theme.heading)}` : ""}.`,
      ...(colour.look !== "none" ? [`Colour: ${LOOK_NAMES[colour.look]}.`] : []),
    ],
    captions: [captions.on ? `Captions: ${style.mode ? CAPTION_MODE_NAMES[style.mode] : `as in ${look.name}`}${style.uppercase ? ", in capitals" : ""}${style.maxWords ? `, up to ${style.maxWords} words at a time` : ""}${style.highlight ? `, picked out in ${style.highlight}` : ""}.` : "Captions: none."],
    rhythm: [
      `Rhythm: a ${manual.pace} cut. ${flow ? `Between shots ${FLOW_WORDS[flow.change]}${flow.push > 0.01 ? `, with a slow push-in of ${Math.round(flow.push * 100)}%` : ""}` : "Hard cuts everywhere"}. ${OFTEN[transitions.often]}${transitions.often === "never" || transitions.kinds.length === 0 ? "" : `: ${transitions.kinds.map((k) => TRANSITION_NAMES[k]).join(", ")}`}.`,
      ...(camera.moves.length > 0 ? [`Camera: ${camera.moves.map((m) => MOVE_NAMES[m]).join(", ")}.`] : []),
    ],
    graphics: [`Graphics: ${AMOUNTS[graphics.amount]}${graphics.kinds.length > 0 ? `. These suit it best: ${graphics.kinds.join(", ")}` : ""}${graphics.layouts.length > 0 ? `. While one is on screen the speaker goes: ${graphics.layouts.map((s) => `${s} (${STAGE_NAMES[s]})`).join(", ")}` : ""}.`],
    sound: music.track ? [`Music: ${MUSIC.find((t) => t.id === music.track)?.name ?? music.track}, quiet, under the whole talk.`] : [],
  };
  return PARTS.filter((part) => parts.includes(part)).flatMap((part) => lines[part]);
}
const PART_WORDS: Record<Part, string> = { feel: "colours and type", rhythm: "cuts and rhythm", captions: "captions", graphics: "graphics", sound: "sound" };
/** Which parts of a direction count, when not all of them do. */
export const partsInWords = (parts: readonly Part[]): string => (parts.length >= PARTS.length ? "" : parts.length === 0 ? "None of its settings are followed." : `Only its ${listed(PARTS.filter((p) => parts.includes(p)).map((p) => PART_WORDS[p]))} ${parts.length === 1 && (parts[0] === "sound") ? "is" : "are"} followed.`);

/** All of a direction for a model that edits: what it feels like, its settings, and what words are needed for. */
export function briefOf({ summary, manual, parts, shape, rules, avoid }: Pick<EditDirection, "summary" | "manual" | "parts" | "shape" | "rules" | "avoid">): string {
  return [
    summary,
    partsInWords(parts),
    ...manualInWords(manual, parts),
    ...(shape.length > 0 ? ["How such a video is put together:", ...shape.map((line, i) => `${i + 1}. ${line}`)] : []),
    ...(rules.length > 0 ? ["Do:", ...rules.map((line) => `- ${line}`)] : []),
    ...(avoid.length > 0 ? ["Do not:", ...avoid.map((line) => `- ${line}`)] : []),
  ].filter(Boolean).join("\n").slice(0, 6000);
}

/** What a video remembers of the direction it follows. Its words are kept too, so that deleting the preset does not make it forget. */
export const rememberedOf = (direction: EditDirection): { id: string; name: string; brief: string } => ({ id: direction.id, name: direction.name, brief: briefOf(direction) });

/** The part of it the director needs, who only places graphics and has room for little. */
export function notesFor({ name, summary, manual, parts, rules, avoid }: Pick<EditDirection, "name" | "summary" | "manual" | "parts" | "rules" | "avoid">): string {
  const lines = [`Follow this direction, called “${name}”: ${summary}`, ...(parts.includes("graphics") ? [`Graphics: ${AMOUNTS[manual.graphics.amount]}.`] : []), ...rules.map((r) => `Do: ${r}`), ...avoid.map((r) => `Do not: ${r}`)];
  let text = "";
  for (const line of lines) { if (text.length + line.length > 1400) break; text += `${text ? "\n" : ""}${line}`; }
  return text;
}
