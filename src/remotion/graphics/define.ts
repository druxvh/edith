import type { ComponentType } from "react";
import { isColour } from "../../lib/colour";
import type { MapStop, Param, Placement, Stage } from "../../types/timeline";

/**
 * A motion graphic says what can be changed about it, with defaults and limits. The editor
 * builds its form from that, the library shows the defaults, and the renderer never sees a
 * value outside them, so adding a graphic takes one entry and no other code.
 */
interface Base {
  label: string;
  /** Belongs to an entry of a list, and is only asked for when the list is that long. */
  needs?: { list: string; count: number };
}
export type Field =
  | (Base & { type: "text"; value: string; long?: boolean; max?: number })
  | (Base & { type: "number"; value: number; min: number; max: number; step?: number; unit?: string })
  /** A hex colour, or the name of one of the look's own colours, so it follows a change of look. */
  | (Base & { type: "color"; value: string })
  | (Base & { type: "choice"; value: string; options: readonly (readonly [value: string, name: string])[] })
  | (Base & { type: "toggle"; value: boolean })
  | (Base & { type: "list"; value: string[]; max: number; item: string; /** Letters in one entry, when it holds more than a few words. */ long?: number })
  | (Base & { type: "table"; value: { label: string; value: number }[]; max: number })
  | (Base & { type: "image"; value: string })
  /** Pictures and clips, in the order they appear. */
  | (Base & { type: "pictures"; value: string[]; max: number })
  /** Places on a map, in the order the camera visits them. */
  | (Base & { type: "stops"; value: MapStop[]; max: number })
  /** A photograph that shows everything around one spot. */
  | (Base & { type: "panorama"; value: string })
  | (Base & { type: "icon"; value: string });
export type Fields = Record<string, Field>;
export type Params<F extends Fields> = { [K in keyof F]: F[K]["value"] };

export const field = {
  text: (label: string, value: string, options: { long?: boolean; max?: number } = {}) => ({ type: "text" as const, label, value, ...options }),
  number: (label: string, value: number, min: number, max: number, step?: number, unit?: string) => ({ type: "number" as const, label, value, min, max, step, unit }),
  color: (label: string, value: string) => ({ type: "color" as const, label, value }),
  choice: <const O extends readonly (readonly [string, string])[]>(label: string, value: O[number][0], options: O) => ({ type: "choice" as const, label, value: value as O[number][0], options }),
  toggle: (label: string, value: boolean) => ({ type: "toggle" as const, label, value }),
  list: (label: string, value: string[], max: number, item = "Item", long?: number) => ({ type: "list" as const, label, value, max, item, ...(long !== undefined && { long }) }),
  table: (label: string, value: { label: string; value: number }[], max: number) => ({ type: "table" as const, label, value, max }),
  image: (label: string) => ({ type: "image" as const, label, value: "" as string }),
  pictures: (label: string, max: number) => ({ type: "pictures" as const, label, value: [] as string[], max }),
  stops: (label: string, value: MapStop[], max: number) => ({ type: "stops" as const, label, value, max }),
  panorama: (label: string) => ({ type: "panorama" as const, label, value: "" as string }),
  icon: (label: string, value: string, needs?: Base["needs"]) => ({ type: "icon" as const, label, value, ...(needs && { needs }) }),
};

export const MOTION_CATEGORIES = ["Text effects", "Reading", "Pictures", "Brand", "Glass", "Data", "Maps", "Sketch", "Story", "Mockups", "Accents", "Social", "Camera", "Sound", "Backdrops"] as const;
export type MotionCategory = (typeof MOTION_CATEGORIES)[number];

/**
 * `fill` paints the whole frame, `free` floats in the middle and can be dragged anywhere,
 * `card` sits beside the speaker, and in a tall frame gets the lower half to itself.
 */
export type GraphicLayout = "fill" | "free" | "card";

export interface GraphicDef<F extends Fields = Fields> {
  name: string;
  category: MotionCategory;
  seconds: number;
  layout: GraphicLayout;
  /** One sheet of the look's material, which puts its animations on itself with `useSheet` (as `Card` and `Pane` do). */
  sheet?: boolean;
  fields: F;
  Component: ComponentType<Params<F>>;
}

/** How a graphic is offered in the library: other settings, where it lands, and what the speaker's picture does meanwhile. */
export interface Offer {
  name?: string;
  params?: Record<string, Param>;
  x?: number;
  y?: number;
  scale?: number;
  stage?: Stage;
  placement?: Placement;
  seconds?: number;
}
export type Offers = readonly (readonly [kind: string, offer?: Offer])[];

/** Ties a component's props to its fields, so a wrong default or a missing control cannot compile. */
export const define = <const F extends Fields>(def: GraphicDef<F>): GraphicDef => def as unknown as GraphicDef;

/** The value to draw with: what was set when it fits the field, the default otherwise. */
/** The very same list as long as it is not too long. This runs on every frame, and a copy would look like a change to whatever waits for one. */
const upTo = <T extends Param & unknown[]>(list: T, most: number): T => (list.length > most ? (list.slice(0, most) as T) : list);

export function resolveParam(spec: Field, value: Param | undefined): Param {
  switch (spec.type) {
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? Math.min(spec.max, Math.max(spec.min, value)) : spec.value;
    case "toggle":
      return typeof value === "boolean" ? value : spec.value;
    case "choice":
      return typeof value === "string" && spec.options.some(([option]) => option === value) ? value : spec.value;
    case "list":
    case "pictures":
      return Array.isArray(value) && value.every((item) => typeof item === "string") ? upTo(value, spec.max) : spec.value;
    case "table":
      return Array.isArray(value) && value.every((item) => typeof item === "object" && "value" in item) ? upTo(value, spec.max) : spec.value;
    case "stops":
      return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === "object" && "lng" in item) ? upTo(value, spec.max) : spec.value;
    case "color":
      return typeof value === "string" && isColour(value) ? value : spec.value;
    default:
      return typeof value === "string" ? value : spec.value;
  }
}
export const resolveParams = (def: GraphicDef, params: Record<string, Param>): Record<string, Param> =>
  Object.fromEntries(Object.entries(def.fields).map(([key, spec]) => [key, resolveParam(spec, params[key])]));
