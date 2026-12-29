import type { Stage } from "../types/timeline";
import type { OverlayBlock } from "../types/timeline";

/** The free part of the frame next to a speaker's picture, as shares of its width. */
export interface BesidePicture {
  from: number;
  to: number;
  /** Colour for words that would not show on the ground there. */
  ink?: string;
}

export interface CaptionPlace {
  beside?: BesidePicture;
  /** The picture is still on its way before this frame, and words would stand half on it. */
  clearFrom?: number;
  /** It begins to move away at this frame, and the last of the line goes with it. */
  clearUntil?: number;
}

/** Frames the picture needs to get out of the way of the words, or back under them. */
const MOVES_FOR = 11;
type Cue = { startFrame: number; stage: Stage | "split" };
/** Beside the picture, on the ground around it, or on the picture itself. */
type Spot = "left" | "right" | "ground" | null;

/**
 * Where a line belongs that is on from `from` until `to`, by what the picture does half way through it.
 * `below` says for which layouts the usual place of the captions is not on the picture.
 */
export function placeAt(cues: Cue[], from: number, to: number, ink: string | undefined, opens: [number, number][], wide: boolean, below: (stage: Cue["stage"]) => boolean = () => false): CaptionPlace {
  // In a tall frame the picture takes the whole width, so there is no side to go to. On a dark ground white words can stay as they are.
  const spotOf = ({ stage }: Cue): Spot => (wide && (stage === "left" || stage === "right") ? stage : ink !== undefined && below(stage) ? "ground" : null);
  const middle = Math.floor((from + to) / 2);
  const now = cues.findLastIndex((cue) => cue.startFrame <= middle);
  const spot = now === -1 ? null : spotOf(cues[now]);
  const comes = now > 0 && spotOf(cues[now - 1]) !== spot ? cues[now].startFrame + MOVES_FOR : undefined;
  const next = cues[now + 1];
  const goes = next && next.startFrame < to && spotOf(next) !== spot ? next.startFrame : undefined;
  // On its way through a transition the picture is small, and words would stand on the ground behind it.
  const lands = opens.find(([start, end]) => from >= start && from < end)?.[1];
  const leaves = opens.find(([start, end]) => start > from && start < to && to <= end)?.[0];
  const room = { left: { from: 0.51, to: 0.98, ink }, right: { from: 0.02, to: 0.49, ink }, ground: { from: 0, to: 1, ink } };
  return { ...(spot && { beside: room[spot] }), clearFrom: comes ?? lands, clearUntil: leaves ?? goes };
}

/**
 * Whether too little of a line is left to read at this frame, because a statement covers the rest of it.
 * What would be seen for a blink before or after the statement is better not seen at all.
 */
export function isScrap(covering: Pick<OverlayBlock, "startFrame" | "durationInFrames">[], from: number, to: number, frame: number, fps: number): boolean {
  let [start, end] = [from, to];
  for (const o of covering) {
    const until = o.startFrame + o.durationInFrames;
    if (until <= frame) start = Math.max(start, until);
    else if (o.startFrame > frame) end = Math.min(end, o.startFrame);
  }
  return end - start < Math.min(fps * 0.8, (to - from) * 0.6);
}
