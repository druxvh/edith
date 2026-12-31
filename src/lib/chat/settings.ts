import { stopsFrom } from "../map/stops";
import { graphicDef, MOTION_GRAPHICS } from "../../remotion/graphics";
import { resolveParams, type Field, type GraphicDef } from "../../remotion/graphics/define";
import { lengthOf, type Ending, type Opening } from "../../remotion/maps/camera";
import { OverlayBlockSchema, OVERLAY_TYPES, type MapStop, type OverlayBlock, type OverlayType, type Param } from "../../types/timeline";
import { DEFAULT_PROPS, type NewOverlay } from "../edl/edit";
import { GRAPHICS, type GraphicTemplate } from "../library/graphics";
import { MOTION_TEMPLATES } from "../library/motion";
import { kindName, OVERLAY_NAMES } from "../library/names";

/**
 * Turns "a map with these stops" or "a title that says this" into a graphic. What comes in was written by
 * a model or typed by a person, so every value is checked against what the graphic can really take, and
 * nothing that was left out is filled with sample words.
 */

export class Unusable extends Error {}

/** Sorts of graphics that are content of their own and not a motion graphic. */
export const PLAIN_TYPES = OVERLAY_TYPES.filter((t): t is Exclude<OverlayType, "motion" | "adjustment" | "media" | "broll_card"> => t !== "motion" && t !== "adjustment" && t !== "media" && t !== "broll_card");

const slug = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** What a graphic is called in a project, for any way of naming it. */
export function kindOf(what: string): { type: OverlayType; kind?: string } | null {
  const wanted = slug(what);
  if (Object.hasOwn(MOTION_GRAPHICS, wanted)) return { type: "motion", kind: wanted };
  if ((PLAIN_TYPES as string[]).includes(wanted)) return { type: wanted as OverlayType };
  const plain = PLAIN_TYPES.find((t) => slug(OVERLAY_NAMES[t]) === wanted);
  if (plain) return { type: plain };
  const motion = Object.entries(MOTION_GRAPHICS).find(([kind, def]) => slug(def.name) === wanted || slug(kindName(kind)) === wanted);
  if (motion) return { type: "motion", kind: motion[0] };
  const template = [...MOTION_TEMPLATES, ...GRAPHICS].find((t) => slug(t.name) === wanted);
  if (!template) return null;
  return template.block.type === "motion" ? { type: "motion", kind: template.block.props.kind } : { type: template.block.type };
}

/** How the library would place a graphic of this sort. */
export const placedLike = (type: OverlayType, kind?: string): Pick<GraphicTemplate, "block" | "seconds"> | undefined =>
  kind ? MOTION_TEMPLATES.find((t) => t.block.type === "motion" && t.block.props.kind === kind) : GRAPHICS.find((t) => t.block.type === type);

/** Files the app itself keeps. Anything else would make the computer that draws the video fetch strange addresses. */
export const isOwnFile = (src: unknown): src is string => typeof src === "string" && /^\/(api\/media\/[\w.-]+|sample\/[\w./-]+)$/.test(src) && !src.includes("..");

const isColor = (value: string) => /^#[0-9a-f]{3,8}$/i.test(value) || /^(accent|second|text|background|surface|muted|onAccent)$/.test(value);
const text = (value: unknown): string | null => (typeof value === "string" ? value : typeof value === "number" ? String(value) : null);
const number = (value: unknown): number | null => {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/[,\s%]/g, "")) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** One value as the field can take it, or null when it cannot. */
export function fitted(spec: Field, value: unknown): Param | null {
  switch (spec.type) {
    case "text":
      return text(value)?.slice(0, spec.max ?? (spec.long ? 2000 : 400)) ?? null;
    case "number": {
      const n = number(value);
      return n === null ? null : Math.min(spec.max, Math.max(spec.min, n));
    }
    case "toggle":
      return typeof value === "boolean" ? value : value === "true" ? true : value === "false" ? false : null;
    case "color":
      return typeof value === "string" && isColor(value.trim()) ? value.trim() : null;
    case "choice": {
      const wanted = text(value);
      const found = wanted === null ? undefined : (spec.options.find(([id]) => id === wanted) ?? spec.options.find(([id, name]) => slug(id) === slug(wanted) || slug(name) === slug(wanted)));
      return found ? found[0] : null;
    }
    case "list": {
      const items = Array.isArray(value) ? value : typeof value === "string" ? value.split(/\n|\s*;\s*/) : null;
      return items ? items.map(text).filter((item): item is string => item !== null && item.trim() !== "").slice(0, spec.max).map((item) => item.slice(0, 300)) : null;
    }
    case "table": {
      if (!Array.isArray(value)) return null;
      const rows = value.flatMap((row) => { const { label, value: amount } = (row ?? {}) as { label?: unknown; value?: unknown }; const [name, n] = [text(label), number(amount)]; return name !== null && n !== null ? [{ label: name.slice(0, 80), value: n }] : []; });
      return rows.length > 0 ? rows.slice(0, spec.max) : null;
    }
    case "image":
    case "panorama":
      return value === "" || isOwnFile(value) ? value : null;
    case "stops":
      return stopsFrom(value);
    case "pictures": {
      const own = Array.isArray(value) ? value.filter(isOwnFile) : [];
      return own.length > 0 ? own.slice(0, spec.max) : null;
    }
    case "icon":
      return text(value);
  }
}

/** Words a person would have to have written. A short mark such as "VS" or "%" is part of the design and stays. */
const isContent = (spec: Field) => (spec.type === "text" && spec.value.replace(/\s/g, "").length > 3) || spec.type === "list" || spec.type === "table" || spec.type === "stops";

/** What of the given settings a motion graphic can use, and which of them it has never heard of. */
export function motionSettings(def: GraphicDef, given: Record<string, unknown>): { params: Record<string, Param>; unknown: string[] } {
  const params: Record<string, Param> = {};
  const unknown: string[] = [];
  for (const [key, value] of Object.entries(given)) {
    if (value === null || value === undefined) continue;
    const name = Object.hasOwn(def.fields, key) ? key : Object.keys(def.fields).find((k) => slug(k) === slug(key) || slug(def.fields[k].label) === slug(key));
    const param = name === undefined ? null : fitted(def.fields[name], value);
    if (name === undefined || param === null) unknown.push(key);
    else params[name] = param;
  }
  return { params, unknown };
}

const fieldsOf = (def: GraphicDef) => Object.keys(def.fields).join(", ");
/** Settings of the plain sorts that say nothing by themselves, so they may be left out. */
const NEUTRAL: Partial<Record<OverlayType, Record<string, unknown>>> = {
  text: { size: 84, align: "center", font: "heading", background: "none", shadow: true },
  lower_third: { subheading: "" },
  bar_chart: { title: "" },
  line_chart: { title: "" },
  comparison: { title: "" },
  donut_chart: { title: "", label: "" },
  stat_counter: { label: "" },
  progress_steps: { title: "", activeIndex: 0 },
  checklist: { title: "" },
  social: { action: "Follow" },
  message: { side: "left" },
  annotation: { width: 420, height: 260, thickness: 10 },
};

/** Text that came as a number and numbers that came as text, put right for the plain sorts. */
function loosely(value: unknown, like: unknown): unknown {
  if (typeof like === "number") return number(value) ?? value;
  if (typeof like === "string") return text(value) ?? value;
  return value;
}

/** Seconds a journey over a map takes. */
export function journeySeconds(params: Record<string, Param>): number {
  const { stops, opening, ending } = resolveParams(MOTION_GRAPHICS.map_journey, params);
  return lengthOf({ stops: stops as MapStop[], opening: opening as Opening, ending: ending as Ending });
}

export interface Built {
  block: NewOverlay;
  seconds: number;
}

/** A new graphic from its name and its settings. Says what is wrong when it cannot be made. */
export function build(what: string, given: Record<string, unknown>): Built {
  const found = kindOf(what);
  if (!found) throw new Unusable(`There is no graphic called “${what}”.`);
  const like = placedLike(found.type, found.kind);
  const seconds = like?.seconds ?? 4;
  if (found.type === "motion") {
    const def = graphicDef(found.kind!)!;
    const { params, unknown } = motionSettings(def, given);
    if (unknown.length > 0 && Object.keys(params).length === 0) throw new Unusable(`“${found.kind}” has no setting called ${unknown.join(", ")}. It has: ${fieldsOf(def)}.`);
    const content = Object.entries(def.fields).filter(([, spec]) => isContent(spec));
    if (def.fields.stops?.type === "stops" && params.stops === undefined) throw new Unusable(`“${found.kind}” needs places in “stops”, each with a name, lng, lat and zoom.`);
    // A list is what most of them are about, and an empty one shows nothing.
    const missing = content.filter(([key, spec]) => (spec.type === "list" || spec.type === "table") && params[key] === undefined && !spec.label.toLowerCase().includes("optional"));
    const said = content.some(([key]) => { const v = params[key]; return Array.isArray(v) ? v.length > 0 : typeof v === "string" && v.trim() !== ""; });
    if (content.length > 0 && !said) throw new Unusable(`“${found.kind}” needs words of its own. Its settings: ${fieldsOf(def)}.`);
    const blank = Object.fromEntries(content.filter(([key]) => params[key] === undefined && !missing.some(([k]) => k === key)).map(([key]) => [key, ""]));
    if (missing.length > 0 && missing.length === content.length) throw new Unusable(`“${found.kind}” needs ${missing.map(([key]) => key).join(" and ")}.`);
    const empty = Object.fromEntries(missing.map(([key]) => [key, [] as string[]]));
    const { block } = like ?? { block: { type: "motion", placement: def.layout === "card" ? "right" : "center", props: { kind: found.kind!, params: {} } } as NewOverlay };
    // The first map of the library shows one place. More of them want a line and time to get about.
    const base = block.type === "motion" && found.kind !== "map_journey" ? block.props.params : {};
    const all = { ...withoutSamples(def, base), ...blank, ...empty, ...params };
    return { block: { ...block, props: { kind: found.kind!, params: all } } as NewOverlay, seconds: found.kind === "map_journey" ? journeySeconds(all) : seconds };
  }
  const sample = DEFAULT_PROPS[found.type] as Record<string, unknown>;
  const props = { ...NEUTRAL[found.type], ...Object.fromEntries(Object.entries(given).filter(([, v]) => v !== null && v !== undefined).map(([key, value]) => [key, loosely(value, sample[key])])) };
  const block = { placement: like?.block.placement ?? "center", ...(like?.block.transform && { transform: like.block.transform }), ...(like?.block.motion && { motion: like.block.motion }), type: found.type, props };
  const checked = OverlayBlockSchema.safeParse({ ...block, id: "new", layer: "new", startFrame: 0, durationInFrames: 1 });
  if (!checked.success) throw new Unusable(`“${found.type}” needs ${problemsOf(checked.error.issues)}.`);
  return { block: { ...block, props: checked.data.props } as NewOverlay, seconds };
}

/** The look of a library entry without the sample words in it. */
const withoutSamples = (def: GraphicDef, params: Record<string, Param>) => Object.fromEntries(Object.entries(params).filter(([key]) => { const spec = def.fields[key]; return spec !== undefined && !isContent(spec) && spec.type !== "image" && spec.type !== "pictures"; }));

const problemsOf = (issues: { path: PropertyKey[]; message: string }[]) => [...new Set(issues.map((i) => i.path.filter((p) => p !== "props").join(".") || i.message))].slice(0, 5).join(", ");

/** The same graphic with some of its settings changed. */
export function rebuilt(overlay: OverlayBlock, given: Record<string, unknown>): OverlayBlock {
  if (overlay.type === "motion") {
    const def = graphicDef(overlay.props.kind);
    if (!def) throw new Unusable("This version of Edith does not know that graphic.");
    const { params, unknown } = motionSettings(def, given);
    if (Object.keys(params).length === 0) throw new Unusable(`“${overlay.props.kind}” has no setting called ${unknown.join(", ")}. It has: ${fieldsOf(def)}.`);
    return { ...overlay, props: { ...overlay.props, params: { ...overlay.props.params, ...params } } };
  }
  const before = overlay.props as Record<string, unknown>;
  const props = { ...before, ...Object.fromEntries(Object.entries(given).filter(([key]) => !["src", "imageSrc"].includes(key) || isOwnFile(given[key])).map(([key, value]) => [key, loosely(value, before[key])])) };
  const checked = OverlayBlockSchema.safeParse({ ...overlay, props });
  if (!checked.success) throw new Unusable(`That does not fit: ${problemsOf(checked.error.issues)}.`);
  return checked.data;
}
