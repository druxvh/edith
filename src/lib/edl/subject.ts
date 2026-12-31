import type { ARollSegment, Subject, TimelineProject } from "../../types/timeline";
import { DEFAULT_FOCUS, speedOf } from "./segments";
import { clamp } from "./time";

/** Times in the track are rounded to thousandths of a second, which must not make a change of camera a frame late. */
export const ROUNDED_SECONDS = 0.0006;
/** Where the person to look at stands at a moment of the clip, from 0 to 1 across. It changes on the very frame on which the camera does. */
export const subjectAt = (track: Subject[] | undefined, seconds: number): number | null => track?.findLast((subject) => subject.at <= seconds + ROUNDED_SECONDS)?.x ?? track?.[0]?.x ?? null;

/** Whether a clip is framed by where the speaker is. Moving its picture by hand takes over. */
export const followsSpeaker = (project: Pick<TimelineProject, "subject" | "follow">, segment: ARollSegment): boolean =>
  project.follow !== false && (project.subject?.length ?? 0) > 0 && segment.focusX === DEFAULT_FOCUS.focusX && !segment.keyframes?.focusX;

/**
 * The CSS position, from 0 to 1, that puts a point of a wide picture in the middle of a narrower
 * box, or as near to it as the edge of the picture allows.
 */
export function centreOn(x: number, boxAspect: number, sourceAspect: number): number {
  const shown = boxAspect / sourceAspect;
  return shown > 0.99 ? x : clamp((x - shown / 2) / (1 - shown), 0, 1);
}

/** The horizontal framing in use at a frame of a clip, whoever chose it. */
export function focusXAt(project: Pick<TimelineProject, "subject" | "follow" | "width" | "height" | "sourceAspect" | "fps" | "fit">, segment: ARollSegment, frame: number, chosen: number): number {
  if (!followsSpeaker(project, segment)) return chosen;
  const x = subjectAt(project.subject, (segment.sourceStartFrame + frame * speedOf(segment)) / project.fps);
  return x === null ? chosen : centreOn(x, project.fit === "fit" ? Infinity : project.width / project.height, project.sourceAspect ?? 16 / 9);
}
