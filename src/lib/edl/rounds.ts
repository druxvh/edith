import type { AudioBlock } from "../../types/timeline";

/** The stretch of a sound in which one track is playing. Frames count from the start of the block. */
export interface Turn {
  name: string;
  src: string;
  from: number;
  /** Where the next track begins. */
  to: number;
  /** Where in its file the track starts, and how long the file is. */
  trim: number;
  frames: number;
  /** Times as loud as the block. */
  level: number;
}

type Sound = Pick<AudioBlock, "name" | "src" | "startFrame" | "durationInFrames" | "sourceStartFrame" | "sourceDurationInFrames" | "repeat" | "turns">;

/** Shorter than this, a track would be gone before anyone has heard it. */
const SHORTEST = 45;

/** Which track plays when. One that has no others to change with is a single turn. */
export function turnsOf(block: Sound, chapters: number[]): Turn[] {
  const { durationInFrames: length } = block;
  const tracks = [{ name: block.name, src: block.src, frames: block.sourceDurationInFrames, level: 1 }, ...(block.turns ?? []).map((t) => ({ name: t.name, src: t.src, frames: t.sourceDurationInFrames, level: t.level ?? 1 }))];
  const cuts: number[] = [];
  if (tracks.length > 1) for (const at of chapters.map((frame) => frame - block.startFrame).sort((a, b) => a - b)) if (at - (cuts.at(-1) ?? 0) >= SHORTEST && length - at >= SHORTEST) cuts.push(at);
  return [0, ...cuts].map((from, i) => ({ ...tracks[i % tracks.length], from, to: cuts[i] ?? length, trim: i === 0 ? block.sourceStartFrame : 0 }));
}

/** One stretch for each time a file is played, so that it can start over without a gap. */
export interface Round {
  src: string;
  from: number;
  length: number;
  trim: number;
  /** How loud it is at a frame of the block, as a share of the block's own level. */
  gain: (frame: number) => number;
}

/** The old track is still fading when the new one comes in, or there would be a hole between them. */
const LINGERS = 10;
const FADES_OVER = 30;
const STARTS_OVER = 3;

export function roundsOf(block: Sound, chapters: number[]): Round[] {
  const turns = turnsOf(block, chapters);
  return turns.flatMap((turn, i) => {
    const last = i === turns.length - 1;
    const end = last ? turn.to : turn.to + LINGERS;
    const gain = (frame: number) => {
      const comes = i === 0 ? 1 : Math.min(1, (frame - turn.from + 1) / STARTS_OVER);
      const goes = last ? 1 : Math.min(1, (end - frame) / FADES_OVER);
      return turn.level * Math.max(0, comes * goes);
    };
    const rounds: Round[] = [];
    let trim = block.repeat && turn.frames > 0 ? turn.trim % turn.frames : turn.trim;
    for (let from = turn.from; from < end; trim = 0) {
      // A file that is not to start over is played for as long as there is any of it.
      const length = block.repeat && turn.frames > 0 ? Math.min(turn.frames - trim, end - from) : end - from;
      rounds.push({ src: turn.src, from, length, trim, gain });
      from += length;
    }
    return rounds;
  });
}
