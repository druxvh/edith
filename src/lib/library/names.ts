import { blockById, type BlockRef } from "../edl/edit";
import { MARK_NAMES } from "../../remotion/components/marks";
import { effectName } from "../../remotion/effects";
import { graphicDef, graphicParams } from "../../remotion/graphics";
import type { ARollSegment, MapStop, OverlayBlock, OverlayType, TimelineProject } from "../../types/timeline";
import { TRANSITION_NAMES } from "./transitions";

/** What each sort of graphic is called. */
export const OVERLAY_NAMES: Record<OverlayType, string> = {
  stat_counter: "Stat", bar_chart: "Bar chart", donut_chart: "Donut chart", lower_third: "Lower third", progress_steps: "Steps",
  kinetic_quote: "Kinetic title", broll_card: "Visual with caption", title_card: "Title", text: "Text", line_chart: "Line chart",
  comparison: "Before and after", checklist: "Checklist", callout: "Callout", social: "Social prompt", message: "Comment",
  countdown: "Countdown", typewriter: "Typewriter", media: "Media", annotation: "Mark", motion: "Motion graphic", adjustment: "Effects",
};

/** "text_reveal" reads "Text reveal". Kinds are written so that this is their name. */
export const kindName = (kind: string): string => (kind.charAt(0).toUpperCase() + kind.slice(1)).replace(/_/g, " ");
export const overlayKindName = (overlay: OverlayBlock): string => (overlay.type === "motion" ? kindName(overlay.props.kind) : OVERLAY_NAMES[overlay.type]);

const TEXT_PARAMS = ["text", "title", "heading", "term", "name", "word", "query", "question", "quote", "caption", "url", "phrase", "myth", "value"];

/** The words a person would use to point at this graphic: its own name, else what it says. */
export function overlayLabel(overlay: OverlayBlock): string {
  if (overlay.name) return overlay.name;
  switch (overlay.type) {
    case "stat_counter": {
      const { prefix = "", value, suffix = "", label } = overlay.props;
      return `${prefix}${value}${suffix} ${label}`;
    }
    case "lower_third":
      return overlay.props.heading;
    case "kinetic_quote":
      return overlay.props.quote;
    case "text":
    case "typewriter":
    case "callout":
    case "message":
      return overlay.props.text;
    case "social":
      return `${overlay.props.action} ${overlay.props.handle}`;
    case "countdown":
      return `Countdown from ${overlay.props.from}`;
    case "media":
      return overlay.props.kind === "video" ? "Video" : "Picture";
    case "annotation":
      return MARK_NAMES[overlay.props.shape];
    case "adjustment": {
      const [first, ...others] = overlay.effects ?? [];
      return first ? `${effectName(first.kind)}${others.length > 0 ? ` and ${others.length} more` : ""}` : "No effects yet";
    }
    case "motion": {
      const { kind } = overlay.props;
      const params = graphicParams(kind, overlay.props.params);
      const fields = graphicDef(kind)?.fields ?? {};
      const stops = Object.keys(fields).find((key) => fields[key].type === "stops");
      if (stops) return (params[stops] as MapStop[]).map((stop) => stop.name).filter(Boolean).join(" to ") || kindName(kind);
      // A choice can be called "title" as well, and what is chosen is not what the graphic says.
      const said = TEXT_PARAMS.filter((key) => !fields[key] || fields[key].type === "text").map((key) => params[key]).find((value): value is string => typeof value === "string" && value.trim() !== "");
      return said?.replace(/\s+/g, " ") ?? kindName(kind);
    }
    default:
      return overlay.props.title;
  }
}

export const shorten = (text: string, max = 28): string => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);

/** What a clip is called: its own name, else what it is, with clips of the recording counted. */
export function clipName(segments: ARollSegment[], clip: ARollSegment): string {
  if (clip.name) return clip.name;
  if (clip.still) return clip.still.frame === undefined ? "Blank clip" : "Held picture";
  return `Clip ${segments.filter((s) => !s.still).indexOf(clip) + 1}`;
}

/** A name for any block, to use in the history, in messages and for screen readers. */
export function blockLabel(project: TimelineProject, ref: BlockRef): string {
  const block = blockById(project, ref);
  if (!block) return "Item";
  switch (ref.track) {
    case "aroll":
      return clipName(project.aRollSegments, block as ARollSegment);
    case "overlay":
      return overlayLabel(block as OverlayBlock);
    case "caption":
      return (block as TimelineProject["captions"][number]).words.map((w) => w.text).join(" ");
    case "audio":
      return (block as NonNullable<TimelineProject["audio"]>[number]).name;
    case "transition": {
      const { kind } = block as TimelineProject["transitions"][number];
      return kind === "preset" ? "The look’s transition" : TRANSITION_NAMES[kind];
    }
  }
}
