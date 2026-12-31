import { legsOf, type Ending, type Opening } from "../../remotion/maps/camera";
import type { MapStop, OverlayBlock, Param, TimelineProject } from "../../types/timeline";
import { blockById, layerIdOf, transformAt, type BlockRef } from "./edit";
import { depthOf, isLayerOn, layerById, videoLayer } from "./layers";
import { stageAt } from "./stage";
import { formatClock } from "./time";
import { resolveTransitions } from "./transitions";

/**
 * Answers "can I see this right now, and if not, why?" for anything on the timeline. Every
 * answer that is a no comes with one step that puts it right.
 */
export type VisibilityFix =
  | { kind: "seek"; frame: number }
  | { kind: "showLayer"; layer: string }
  | { kind: "unsolo" }
  | { kind: "layerOpacity"; layer: string }
  | { kind: "opacity"; id: string }
  | { kind: "recenter"; id: string }
  | { kind: "front"; id: string };

export type Visibility = { seen: true } | { seen: false; reason: string; action?: string; fix?: VisibilityFix };

const no = (reason: string, action?: string, fix?: VisibilityFix): Visibility => ({ seen: false, reason, action, fix });

/**
 * Motion graphics with a ground of their own, and how much of the video that ground hides unless
 * the graphic says otherwise. Written out because this file cannot load the graphics themselves; a test compares the two.
 */
export const GROUNDS: Record<string, number> = {
  article: 0.86, chalkboard: 0.97, chapter: 1, credits: 0.78, end_screen: 1, film_countdown: 1, stacked_type: 1, text_rows: 1, versus: 1,
  read_along: 1, phrase_match: 1, web_search: 1, comment_stream: 1, post_stack: 1, headline_cuts: 1,
  picture_cards: 1, picture_reel: 1, picture_wall: 1, picture_years: 1, photo_flash: 1,
  word_collage: 1, evidence_board: 1, meet: 1, time_journey: 1,
  logo_reveal: 1, intro_card: 1, outro_card: 1,
  giant_title: 1, tile_swap: 1, letter_field: 1, figure_row: 1, share_price: 1, prompt_pill: 1,
  backdrop_flowchart: 1, backdrop_threads: 1,
  map_journey: 1, look_around: 1,
};
const HIDES = 0.9;

/** Graphics that paint over the whole frame, so whatever is behind them cannot be seen. */
export function coversFrame(overlay: OverlayBlock): boolean {
  switch (overlay.type) {
    case "kinetic_quote":
      return true;
    case "title_card":
      return (overlay.props.design ?? "center") === "center" || overlay.props.design === "block";
    case "media":
      return overlay.props.fit === "full" && Boolean(overlay.props.src);
    case "motion":
      if (overlay.props.kind === "map_journey" && overlay.props.params.behind === "video" && overlay.props.params.globe !== false) return false;
      // A backdrop has no such setting unless it says so, and hides everything.
      return Number(overlay.props.params.cover ?? GROUNDS[overlay.props.kind] ?? (overlay.props.kind.startsWith("backdrop_") ? 1 : 0)) >= HIDES;
    default:
      return false;
  }
}

/** Pictures of places that the talk goes on over. They hide the speaker, but not the captions of what is being said. */
const TALKED_OVER = new Set(["map_journey", "look_around"]);
/** Whether something new is a picture that the talk goes on over, and belongs under the captions. */
export const isTalkedOver = (block: { type: OverlayBlock["type"]; props: unknown }): boolean => block.type === "motion" && TALKED_OVER.has((block.props as { kind: string }).kind);

/** How far through a map it has come down to its first place, and a 360° view has unfolded, with its title there. */
function arrival({ stops, opening, ending }: Record<string, Param>): number {
  if (!Array.isArray(stops) || stops.length === 0) return 0.45;
  const legs = legsOf({ stops: stops as MapStop[], opening: (opening ?? "space") as Opening, ending: (ending ?? "stay") as Ending });
  const first = legs.find((leg) => leg.kind === "hold");
  return first ? Math.min(0.95, (first.from + Math.min(1.4, (first.to - first.from) * 0.7)) / legs.at(-1)!.to) : 0.45;
}
/** Whether captions step aside for a graphic, because it says the same or stands in for the words. */
export const quietsCaptions = (overlay: OverlayBlock): boolean => overlay.hushes === true || (coversFrame(overlay) && !(overlay.type === "motion" && TALKED_OVER.has(overlay.props.kind)));

/** Whether a graphic from the library would hide the speaker, and so might want time of its own. */
export const coversByItself = (block: { type: OverlayBlock["type"]; props: unknown }): boolean => coversFrame(block as OverlayBlock);

/** Where a block plays on the timeline, as [first frame, frame after the last]. */
export function spanOf(project: TimelineProject, ref: BlockRef): [number, number] | null {
  if (ref.track === "transition") {
    const found = resolveTransitions(project.aRollSegments, project.transitions, project.sourceDurationInFrames).find((t) => t.id === ref.id);
    return found ? [found.cutFrame - found.effectiveFrames / 2, found.cutFrame + found.effectiveFrames / 2] : null;
  }
  const block = blockById(project, ref) as { startFrame: number; durationInFrames: number } | undefined;
  return block ? [block.startFrame, block.startFrame + block.durationInFrames] : null;
}

/** The frame on which a block is best looked at: settled in, not yet leaving. */
export function bestFrame(project: TimelineProject, ref: BlockRef): number | null {
  const span = spanOf(project, ref);
  if (!span) return null;
  const [from, to] = span;
  // A little before the middle, where both sides are still in the picture.
  if (ref.track === "transition") return Math.round(from + (to - from) * 0.4);
  if (ref.track !== "overlay") return from;
  const overlay = project.overlays.find((o) => o.id === ref.id);
  if (overlay?.type === "motion" && TALKED_OVER.has(overlay.props.kind)) return from + Math.floor((to - from) * arrival(overlay.props.params));
  return from + Math.min(Math.round(project.fps * 1.5), Math.floor((to - from) / 2));
}

export function visibilityOf(project: TimelineProject, ref: BlockRef, frame: number): Visibility {
  const span = spanOf(project, ref);
  if (!span) return ref.track === "transition" ? no("This cut has no room for the transition any more.") : no("This item no longer exists.");
  const sound = ref.track === "audio";
  const layer = layerById(project, layerIdOf(project, ref) ?? "");
  if (layer && !isLayerOn(project, layer)) {
    return layer.hidden
      ? no(`Its layer “${layer.name}” is ${sound ? "muted" : "hidden"}.`, sound ? "Unmute layer" : "Show layer", { kind: "showLayer", layer: layer.id })
      : no("Another layer is soloed.", "Turn off solo", { kind: "unsolo" });
  }
  const [from, to] = span;
  if (frame < from || frame >= to) {
    const clock = (f: number) => formatClock(f / project.fps);
    return no(`Plays ${clock(from)} to ${clock(to)}, not at the playhead.`, "Go to it", { kind: "seek", frame: bestFrame(project, ref) ?? from });
  }
  if (sound || ref.track === "aroll" || ref.track === "transition") return { seen: true };
  if (layer?.opacity !== undefined && layer.opacity < 0.05) return no(`Its layer “${layer.name}” is fully transparent.`, "Reset opacity", { kind: "layerOpacity", layer: layer.id });

  const depth = depthOf(project, layer?.id ?? "");
  const covering = project.overlays.find((o) => o.id !== ref.id && coversFrame(o) && frame >= o.startFrame && frame < o.startFrame + o.durationInFrames && depthOf(project, o.layer) < depth && isLayerOn(project, layerById(project, o.layer)!));
  if (ref.track === "caption") return covering && quietsCaptions(covering) ? no("A full-screen graphic covers it here.") : { seen: true };

  const overlay = project.overlays.find((o) => o.id === ref.id)!;
  const { x, y, scale, opacity } = transformAt(overlay, frame - overlay.startFrame);
  if (opacity < 0.05) return no("It is fully transparent at this moment.", "Reset opacity", { kind: "opacity", id: overlay.id });
  const unit = Math.min(project.width, project.height) / 1080;
  if (Math.abs(x) * unit > project.width * 0.95 || Math.abs(y) * unit > project.height * 0.95 || scale < 0.03) return no("It has been moved outside the frame.", "Bring it back", { kind: "recenter", id: overlay.id });
  if (overlay.type === "adjustment") {
    const effects = overlay.effects ?? [];
    if (effects.length === 0) return no("It has no effects yet. Add one in Properties.");
    if (effects.every((e) => e.off || e.amount === 0)) return no("All of its effects are switched off.");
    return depth > depthOf(project, videoLayer(project).id) ? no("It is behind the video, so it has nothing to change.", "Bring to front", { kind: "front", id: overlay.id }) : { seen: true };
  }
  if (depth > depthOf(project, videoLayer(project).id) && stageAt(project, frame) === "full") return no("It is behind the video.", "Bring to front", { kind: "front", id: overlay.id });
  if (covering) return no("Another full-screen graphic covers it.", "Bring to front", { kind: "front", id: overlay.id });
  return { seen: true };
}
