import type { Subject, TimelineProject } from "../../types/timeline";
import { isStill, segmentAt, segmentEnd, sourceToTimelineExact, speedOf, timelineToSource } from "./segments";

/**
 * Who is in the picture. Nobody tells Edith which camera shows whom, but the cut gives it away: a
 * camera on one person is used far more often than usual while that person talks. Even their
 * reaction shots do not hide it, because there it only has to be more often than for anyone else.
 */
export interface View {
  /** The person this camera is on, if that is clear. */
  who: string | undefined;
  /** First frame of the video on which another camera, or something else altogether, is shown. */
  until: number;
}
type Source = Pick<TimelineProject, "subject" | "captions" | "aRollSegments" | "fps">;

/** Less talk than this in front of a camera says nothing about it. */
const ENOUGH_SECONDS = 1;
const LEAST_SHARE = 0.08;
const angleAt = (subject: Subject[], seconds: number) => subject.findLastIndex((s) => s.at <= seconds + 0.02);

/** Null when the footage was not looked at camera by camera, or nobody is told apart. */
export function cameraOf(project: Source): ((frame: number) => View) | null {
  const { subject = [], captions, aRollSegments: clips, fps } = project;
  if (new Set(subject.map((s) => s.angle)).size < 2 || new Set(captions.flatMap((c) => c.speaker ?? [])).size < 2) return null;
  const secondsAt = (frame: number) => timelineToSource(clips, frame) / fps;

  const talk = new Map<number, Map<string, number>>();
  const overall = new Map<string, number>();
  let all = 0;
  for (const caption of captions) {
    if (!caption.speaker) continue;
    for (const word of caption.words) {
      const angle = subject[angleAt(subject, secondsAt(caption.startFrame + word.from))]?.angle;
      if (angle === undefined) continue;
      const length = (word.to - word.from) / fps;
      const here = talk.get(angle) ?? talk.set(angle, new Map()).get(angle)!;
      here.set(caption.speaker, (here.get(caption.speaker) ?? 0) + length);
      overall.set(caption.speaker, (overall.get(caption.speaker) ?? 0) + length);
      all += length;
    }
  }
  const owners = new Map<number, string>();
  for (const [angle, here] of talk) {
    const seconds = [...here.values()].reduce((a, b) => a + b, 0);
    const usual = [...here].filter(([, s]) => s >= ENOUGH_SECONDS && s / seconds >= LEAST_SHARE).map(([who, s]) => ({ who, more: s / seconds / (overall.get(who)! / all) })).sort((a, b) => b.more - a.more);
    if (usual[0] && usual[0].more > 1.1) owners.set(angle, usual[0].who);
  }

  const angleOn = (frame: number) => subject[angleAt(subject, secondsAt(frame))]?.angle;
  const view = (frame: number): View => {
    const clip = segmentAt(clips, frame);
    if (!clip || isStill(clip)) return { who: undefined, until: clip ? segmentEnd(clip) : frame + 1 };
    const i = angleAt(subject, secondsAt(frame));
    const angle = subject[i]?.angle;
    const next = subject.slice(i + 1).find((s) => s.angle !== angle);
    const cut = next && next.at * fps < clip.sourceStartFrame + clip.durationInFrames * speedOf(clip) ? sourceToTimelineExact([clip], Math.round(next.at * fps)) : null;
    const who = angle === undefined ? undefined : owners.get(angle);
    if (cut !== null) return { who, until: cut };
    // Where words were cut out of a shot, the picture jumps but stays on the same person.
    const after = clips[clips.indexOf(clip) + 1];
    return { who, until: after && !isStill(after) && angle !== undefined && angleOn(after.startFrame) === angle ? view(after.startFrame).until : segmentEnd(clip) };
  };
  return view;
}
