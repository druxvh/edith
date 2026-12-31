import type { Flow, Join, Subject, TimelineProject } from "../../types/timeline";
import { LOUDNESS_RATE } from "./loudness";
import { isStill, segmentEnd, sourceEnd, speedOf } from "./segments";
import { ROUNDED_SECONDS } from "./subject";
import { resolveTransitions } from "./transitions";

/**
 * How shots pass into one another.
 *
 * The footage plays as the edit says, with hard cuts. On top of it, for a few frames after every change
 * of picture, the shot that just ended goes on and fades away. That way the sound and the timing of
 * everything else stay exactly as they were, and the next person is heard a moment before they are
 * fully seen, which is how a good cut feels.
 */
export const DEFAULT_FLOW: Flow = { jump: "dissolve", jumpFrames: 8, change: "settle", changeFrames: 12, push: 0.045, least: 20, settle: 60 };

export const JOIN_NAMES: Record<Join, string> = { cut: "Hard cut", dissolve: "Dissolve", settle: "Soft landing", blur: "Soft blur", glide: "Gentle glide" };

type Source = Pick<TimelineProject, "aRollSegments" | "transitions" | "sourceDurationInFrames" | "subject" | "flow">;
interface Switch { frame: number; angle: number | undefined }

/** First source frame on which each camera of the recording is seen, in order. */
export function cameraSwitches(subject: Subject[] | undefined, fps: number): Switch[] {
  const switches: Switch[] = [];
  // A picture is on screen from its own time on, so a switch between two frames is seen on the later one.
  for (const { at, angle } of subject ?? []) if (switches.length === 0 || switches.at(-1)!.angle !== angle) switches.push({ frame: Math.max(0, Math.ceil((at - ROUNDED_SECONDS) * fps)), angle });
  return switches;
}

/** A stretch of the video in which nothing changes about the picture but what is filmed. */
interface Look {
  from: number;
  to: number;
  /** Clips that play it, by index. More than one where a clip was split without anything being taken out. */
  first: number;
  last: number;
  angle: number | undefined;
  still: boolean;
  /** Frames for which the same camera really goes on after the end, and really was on before the start. */
  ahead: number;
  back: number;
  /** It begins with a transition someone put there, which looks after itself. */
  dressed: boolean;
}

/** Frames of a clip, counted from its start, on which the right camera is on. Outside them the nearest picture is held. */
export interface Reach { first: number; last: number }

/** Something drawn over the footage for a moment, to carry one shot over into another. */
export interface Cover extends Reach {
  key: string;
  /** Index of the clip whose footage it shows. */
  clip: number;
  /** First frame on which it is drawn, and the frame after the last. */
  from: number;
  to: number;
  /** From here on it fades, until it is gone at `to`. */
  fades: number;
  style: Exclude<Join, "cut">;
  /** Frames after the end of its clip for which its sound fades out under the next one. */
  heard: number;
  /** The slow move it is part of. */
  take: Take | null;
}
/** What the shot that is just beginning does while the one before fades. */
export interface Arrival { from: number; frames: number; style: Exclude<Join, "cut"> }
/** A run of footage from one camera, however often it was cut. The slow move goes on through its cuts. */
export interface Take { from: number; to: number }

export interface Joins {
  covers: Cover[];
  arrivals: Arrival[];
  takes: Take[];
  /** What may be shown of each clip, by index, for the ones where it matters. */
  reach: Map<number, Reach>;
  /** Clips, by index, whose sound comes in or goes on past their end over this many frames. */
  soundIn: Map<number, number>;
  soundOut: Map<number, number>;
  counts: { jumps: number; changes: number; hidden: number };
}

/** Longest a picture may stand still to hide a flash. More than this looks like a hiccup. */
const MOST_HELD = 9;
/** The end of one piece of talk and the start of the next overlap by this much, where the first has gone quiet. */
const SOUND_OVERLAP = 3;
const QUIET = 90;

function looksOf({ aRollSegments: clips, transitions, sourceDurationInFrames, subject }: Source, fps: number): Look[] {
  const switches = cameraSwitches(subject, fps);
  const angleAt = (frame: number) => (switches.findLast((s) => s.frame <= frame) ?? switches[0])?.angle;
  const dressed = new Set(resolveTransitions(clips, transitions, sourceDurationInFrames).map((t) => t.segmentIndex));
  const looks: Look[] = [];
  clips.forEach((clip, i) => {
    if (isStill(clip)) {
      looks.push({ from: clip.startFrame, to: segmentEnd(clip), first: i, last: i, angle: undefined, still: true, ahead: 0, back: 0, dressed: dressed.has(i) });
      return;
    }
    const speed = speedOf(clip);
    const [start, end] = [clip.sourceStartFrame, sourceEnd(clip)];
    const edges = [start, ...switches.filter((s) => s.frame > start && s.frame < end).map((s) => s.frame), end];
    const onTimeline = (source: number) => (source === end ? segmentEnd(clip) : clip.startFrame + Math.ceil((source - start) / speed));
    for (let k = 0; k + 1 < edges.length; k++) {
      const [a, b] = [edges[k], edges[k + 1]];
      const [from, to] = [onTimeline(a), onTimeline(b)];
      if (to <= from) continue;
      const on = switches.findLast((s) => s.frame <= a)?.frame ?? 0;
      const off = switches.find((s) => s.frame >= b)?.frame ?? sourceDurationInFrames;
      const look: Look = { from, to, first: i, last: i, angle: angleAt(a), still: false, ahead: Math.max(0, Math.floor((off - b) / speed)), back: Math.max(0, Math.floor((a - on) / speed)), dressed: k === 0 && dressed.has(i) };
      const last = looks.at(-1);
      const previous = clips[i - 1];
      // Split without a gap, as for a zoom: the picture simply goes on.
      const goesOn = k === 0 && last && !last.still && previous && !look.dressed && sourceEnd(previous) === start && last.angle === look.angle && clip.join === undefined && !previous.mirrored === !clip.mirrored;
      if (goesOn) Object.assign(last, { to, last: i, ahead: look.ahead });
      else looks.push(look);
    }
  });
  return looks;
}

/** A look as it is seen: longer than it was filmed when it stands in for a flash beside it. */
interface Seen {
  look: Look;
  from: number;
  to: number;
  dressed: boolean;
  /** Its clip holds the picture itself, so nothing has to be drawn over it. */
  own: boolean;
}

/** For how many frames, up to `SOUND_OVERLAP`, nothing is said in the recording from here on. */
const quietFor = (levels: Uint8Array | null, sourceFrame: number, fps: number): number => {
  let frames = 0;
  while (levels && frames < SOUND_OVERLAP && (levels[Math.floor(((sourceFrame + frames) / fps) * LOUDNESS_RATE)] ?? 0) < QUIET) frames += 1;
  return frames;
};

const HARD: Flow = { ...DEFAULT_FLOW, jump: "cut", change: "cut", push: 0, least: 0, settle: 0 };

export function joinsOf(project: Source, fps: number, levels: Uint8Array | null = null): Joins {
  const { aRollSegments: clips, flow } = project;
  const result: Joins = { covers: [], arrivals: [], takes: [], reach: new Map(), soundIn: new Map(), soundOut: new Map(), counts: { jumps: 0, changes: 0, hidden: 0 } };
  const looks = looksOf(project, fps);
  const rules = flow ?? HARD;

  // Whatever is shown of a clip before its start or after its end, in a transition or a fade, stays on the same camera.
  clips.forEach((clip, i) => {
    if (isStill(clip)) return;
    const [first, last] = [looks.find((l) => l.last >= i)!, looks.findLast((l) => l.first <= i)!];
    result.reach.set(i, { first: first.first === i ? -first.back : -Infinity, last: clip.durationInFrames - 1 + (last.last === i ? last.ahead : Infinity) });
  });

  /* Which looks are too short to be seen, and who stands in for them. The shortest go first. */
  const shown: Seen[] = looks.map((look) => ({ look, from: look.from, to: look.to, dressed: look.dressed, own: false }));
  const stuck = new Set<Seen>();
  for (;;) {
    const flash = shown.filter((s) => !s.look.still && !stuck.has(s) && s.to - s.from < rules.least && clips[s.look.first].join !== "cut").sort((a, b) => a.to - a.from - (b.to - b.from))[0];
    if (!flash) break;
    const at = shown.indexOf(flash);
    const [before, next] = [shown[at - 1], shown[at + 1]];
    const reachOf = (seen: Seen) => result.reach.get(seen.look.first)!;
    const startOf = (seen: Seen) => clips[seen.look.first].startFrame;
    /** Frames on which a neighbour would only hold a picture, or null where it cannot stand in at all. */
    const late = !before || before.look.still || flash.dressed ? null : Math.max(0, flash.to - before.look.to - before.look.ahead);
    const early = !next || next.look.still || next.dressed ? null : Math.max(0, next.look.from - flash.from - next.look.back);
    if (flash.dressed && early !== null) {
      // A transition is on its way in. The clip itself waits on its first good picture.
      if (next.look.first === flash.look.first && next.look.from - flash.from <= MOST_HELD) {
        reachOf(flash).first = next.look.from - startOf(flash);
        Object.assign(next, { from: flash.from, dressed: true, own: true });
        shown.splice(at, 1);
      } else stuck.add(flash);
      continue;
    }
    if (late !== null && (!next || next.dressed || next.look.still)) {
      // A transition, or a card, is about to come. The clip waits on its last good picture.
      if (next?.dressed && before.look.last === flash.look.first && flash.to - before.look.to <= MOST_HELD) {
        reachOf(flash).last = before.look.to - 1 - startOf(flash);
        Object.assign(before, { to: flash.to });
        shown.splice(at, 1);
        continue;
      }
      if (next?.dressed) { stuck.add(flash); continue; }
    }
    const [l, e] = [late ?? Infinity, early ?? Infinity];
    if (Math.min(l, e) > MOST_HELD) stuck.add(flash);
    // Whoever was really filmed for that long, and of two who were, the one that is short itself.
    else if (e < l || (e === l && next.to - next.from < before.to - before.from)) { next.from = flash.from; shown.splice(at, 1); }
    else { before.to = flash.to; shown.splice(at, 1); }
  }
  result.counts.hidden = looks.length - shown.length;

  /* What happens at each change that is left. */
  let take: Take | null = null;
  shown.forEach(({ look, from, to, dressed, own }, i) => {
    const previous = shown[i - 1];
    const before = previous?.look;
    const was = take;
    const same = before !== undefined && !before.still && !look.still && before.angle === look.angle;
    if (!same || dressed) {
      take = look.still ? null : { from, to };
      if (take) result.takes.push(take);
    } else if (take) (take as Take).to = to;
    if (from < look.from && !own) {
      const start = clips[look.first].startFrame;
      result.covers.push({ key: `early-${from}`, clip: look.first, from, to: look.from, fades: look.from, first: look.from - start - look.back, last: look.to - 1 - start, style: "dissolve", heard: 0, take });
    }
    if (!before) return;
    /** Draws the shot before for as long as it stands in for a flash, and then lets it fade. */
    const carry = (until: number, style: Cover["style"], heard: number) => {
      const start = clips[before.last].startFrame;
      const reach: Reach = before.still ? { first: 0, last: clips[before.last].durationInFrames - 1 } : { first: before.from - start, last: before.to - 1 - start + before.ahead };
      if (until > before.to) result.covers.push({ key: `join-${before.to}`, clip: before.last, from: before.to, to: until, fades: from, ...reach, style, heard, take: was });
    };
    // Next to a transition the clip holds its own picture, see above.
    if (dressed) return;
    const cutHere = clips[look.first].startFrame === look.from;
    const style = (cutHere ? clips[look.first].join : undefined) ?? (same ? rules.jump : rules.change);
    result.counts[same ? "jumps" : "changes"] += 1;
    if (style === "cut") return carry(from, "dissolve", 0);
    const frames = Math.min(same ? rules.jumpFrames : rules.changeFrames, Math.max(2, Math.floor((to - from) / 2)));
    const heard = cutHere && !before.still && !look.still && previous.to === before.to && before.last === look.first - 1 && sourceEnd(clips[before.last]) !== clips[look.first].sourceStartFrame ? quietFor(levels, sourceEnd(clips[before.last]), fps) : 0;
    if (heard > 0) {
      result.soundOut.set(before.last, heard);
      result.soundIn.set(look.first, heard);
    }
    carry(from + frames, style, heard);
    result.arrivals.push({ from, frames, style });
  });
  return result;
}

/* ------------------------------------------------------------------ */
/* What it looks like, frame by frame                                  */
/* ------------------------------------------------------------------ */

/** Seconds for the camera to go in and come back out again. */
const BREATH = 26;
/** Every shot begins a little way into the move, so that even a short one is alive. */
const UNDER_WAY = 0.08;

export const takeAt = (takes: Take[], frame: number): Take | null => takes.findLast((t) => t.from <= frame) ?? null;
/** How far in the camera is, as a scale. Slow enough that only its absence would be noticed. */
export function pushOf(take: Take | null, frame: number, push: number, fps: number): number {
  if (!take || push <= 0) return 1;
  return 1 + (push * (1 - Math.cos(2 * Math.PI * ((frame - take.from) / fps / BREATH + UNDER_WAY)))) / 2;
}

export interface Touch { opacity: number; scale: number; /** Pixels of the 1080px design. */ blur: number; /** Sideways, as a share of the picture. */ x: number }
const STILL: Touch = { opacity: 1, scale: 1, blur: 0, x: 0 };

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
/** Softly in and out, from 0 to 1. */
const soften = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
const land = (t: number) => 1 - (1 - clamp01(t)) ** 3;

/** The shot that is leaving, on a frame of the video. */
export function leaving({ to, fades, style }: Cover, frame: number): Touch {
  if (frame < fades || to <= fades) return STILL;
  const t = (frame - fades + 1) / (to - fades + 1);
  const opacity = 1 - soften(t);
  switch (style) {
    case "settle":
      return { opacity, scale: 1 + 0.012 * t, blur: 0, x: 0 };
    case "blur":
      return { opacity, scale: 1 + 0.02 * t, blur: 16 * soften(t), x: 0 };
    case "glide":
      return { opacity, scale: 1 + 0.06 * soften(t), blur: 5 * soften(t), x: -0.03 * soften(t) };
    default:
      return { ...STILL, opacity };
  }
}

/** The shot that has just begun. It comes to rest a little after the other one is gone. */
export function arriving(arrivals: Arrival[], frame: number): Touch {
  const arrival = arrivals.findLast((a) => a.from <= frame);
  if (!arrival || arrival.style === "dissolve") return STILL;
  const t = (frame - arrival.from) / (arrival.frames * 2.2);
  if (t >= 1) return STILL;
  const left = 1 - land(t);
  switch (arrival.style) {
    case "settle":
      return { ...STILL, scale: 1 + 0.028 * left };
    case "blur":
      return { ...STILL, scale: 1 + 0.02 * left, blur: 14 * left };
    case "glide":
      return { ...STILL, scale: 1 + 0.07 * left, x: 0.035 * left, blur: 4 * left };
  }
}
