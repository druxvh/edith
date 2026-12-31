import { graphicDef } from "../../remotion/graphics";
import type { MapStop, OverlayBlock } from "../../types/timeline";

/** The words someone most likely wants to change about a graphic, so they can be typed right on the picture. */
export interface MainText {
  label: string;
  value: string;
  /** One entry on each line. */
  lines?: boolean;
  set: (value: string) => OverlayBlock;
}

export function mainText(overlay: OverlayBlock): MainText | null {
  const field = <K extends string>(key: K, label: string): MainText => ({
    label,
    value: String((overlay.props as Record<K, unknown>)[key] ?? ""),
    set: (value) => ({ ...overlay, props: { ...overlay.props, [key]: value } }) as OverlayBlock,
  });
  switch (overlay.type) {
    case "text":
    case "typewriter":
    case "callout":
    case "message":
      return field("text", "Text");
    case "kinetic_quote":
      return field("quote", "Quote");
    case "lower_third":
      return field("heading", "Name");
    case "stat_counter":
      return field("label", "Label");
    case "social":
      return field("handle", "Handle");
    case "checklist":
      return { label: "Items, one on each line", lines: true, value: overlay.props.items.join("\n"), set: (value) => ({ ...overlay, props: { ...overlay.props, items: value.split("\n").slice(0, 6) } }) };
    case "motion": {
      const def = graphicDef(overlay.props.kind);
      if (!def) return null;
      const set = (key: string, value: string | string[] | MapStop[]): OverlayBlock => ({ ...overlay, props: { ...overlay.props, params: { ...overlay.props.params, [key]: value } } });
      for (const [key, spec] of Object.entries(def.fields)) {
        const current = overlay.props.params[key];
        if (spec.type === "stops") {
          const stops = Array.isArray(current) && current.length > 0 ? (current as MapStop[]) : spec.value;
          return { label: "Names of the places, one on each line", lines: true, value: stops.map((stop) => stop.name).join("\n"), set: (value) => { const names = value.split("\n"); return set(key, stops.map((stop, i) => ({ ...stop, name: (names[i] ?? "").slice(0, 80) }))); } };
        }
        if (spec.type === "text") return { label: spec.label, value: typeof current === "string" ? current : spec.value, set: (value) => set(key, value) };
        if (spec.type === "list") return { label: `${spec.label}, one on each line`, lines: true, value: (Array.isArray(current) ? (current as string[]) : spec.value).join("\n"), set: (value) => set(key, value.split("\n").slice(0, spec.max)) };
      }
      return null;
    }
    case "media":
    case "adjustment":
    case "annotation":
    case "countdown":
      return null;
    default:
      return field("title", "Title");
  }
}
