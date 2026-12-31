import "server-only";
import { TimelineProjectSchema, type OverlayBlock, type TimelineProject } from "../../types/timeline";
import { upgradeProject } from "../edl/upgrade";
import { PICTURE_PARAMS } from "../library/pictures";
import { mended } from "../mend";

/** Every address a graphic would load. */
function pictures(overlay: OverlayBlock): unknown[] {
  if (overlay.type === "broll_card") return [overlay.props.imageSrc];
  if (overlay.type === "media") return [overlay.props.src];
  if (overlay.type !== "motion") return [];
  const { kind, params } = overlay.props;
  return (PICTURE_PARAMS[kind] ?? []).flatMap((key) => params[key] as unknown);
}

/**
 * Checks a project sent for rendering. Only media this app serves may be opened by the headless
 * browser, or a crafted project could make the server fetch any address it can reach.
 */
export function readProject(value: unknown): { project: TimelineProject } | { problem: string } {
  const project = mended(TimelineProjectSchema, upgradeProject(value));
  if (!project) return { problem: "That project is not valid." };
  const sources = [project.aRollSrc, ...project.overlays.flatMap(pictures), ...project.transitions.map((transition) => transition.image), ...(project.audio ?? []).flatMap((sound) => [sound.src, ...(sound.turns ?? []).map((track) => track.src)])];
  if (sources.some((src) => src && !(typeof src === "string" && /^\/(sample|demo|sfx|music|api\/media)\/[\w.-]+$/.test(src)))) {
    return { problem: "That project uses media this app did not store." };
  }
  return { project };
}
