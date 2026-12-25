import "server-only";
import { TimelineProjectSchema, type TimelineProject } from "../../types/timeline";

/**
 * Checks a project sent for rendering. Only media this app serves may be opened by the headless
 * browser, or a crafted project could make the server fetch any address it can reach.
 */
export function readProject(value: unknown): { project: TimelineProject } | { problem: string } {
  const parsed = TimelineProjectSchema.safeParse(value);
  if (!parsed.success) return { problem: "That project is not valid." };
  const project = parsed.data;
  const sources = [
    project.aRollSrc,
    ...project.overlays.map((o) => (o.type === "broll_card" ? o.props.imageSrc : o.type === "media" ? o.props.src : undefined)),
    ...(project.audio ?? []).map((a) => a.src),
  ];
  if (sources.some((src) => src && !/^\/(sample|sfx|api\/media)\/[\w.-]+$/.test(src))) {
    return { problem: "That project uses media this app did not store." };
  }
  return { project };
}
