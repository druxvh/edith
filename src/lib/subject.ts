import type { Subject } from "../types/timeline";

/**
 * Finds the person to look at in each shot, so that a tall crop of a wide picture lands on them.
 *
 * It works on tiny pictures taken every so often and on two facts about filmed conversations: whoever
 * matters moves, and shows skin. Cameras are usually fixed, so shots are first grouped by angle and
 * judged together, which gives enough to go on even for a shot of a second. When nothing stands out,
 * as in a close-up of a screen, the answer is the middle.
 */
export const SAMPLE_WIDTH = 96;
export const SAMPLE_HEIGHT = 54;
const PIXELS = SAMPLE_WIDTH * SAMPLE_HEIGHT;
/** Brightness, blue and red, one plane after another. */
export const SAMPLE_BYTES = PIXELS * 3;

/** Hands, tables and name plates live lower down. */
const FACES_ABOVE = 0.68;
/** Width of a head and shoulders, as a share of the picture. */
const PERSON = 0.2;
/** Less movement than this is not worth moving the picture for. */
const ENOUGH = 45;

interface Spot {
  x: number;
  weight: number;
  /** Runs off the side of the picture, from 0 to 0.75. */
  cut: number;
}
interface Angle {
  frames: number[];
  spots: Spot[];
}

/**
 * `cuts` are pictures already known to start a new shot. Others are found by how much the picture
 * jumps. `talking` says who speaks at a moment, once that is known: then a shot of two people
 * looks at the one of them who is talking.
 */
export function findSubjects(pictures: Uint8Array, times: number[], cuts: ReadonlySet<number> = new Set(), talking?: (seconds: number) => string | undefined): Subject[] {
  const count = Math.min(times.length, Math.floor(pictures.length / SAMPLE_BYTES));
  const at = (frame: number, plane: 0 | 1 | 2, i: number) => pictures[frame * SAMPLE_BYTES + plane * PIXELS + i];

  const picture = (frame: number) => pictures.subarray(frame * SAMPLE_BYTES, (frame + 1) * SAMPLE_BYTES);
  const distance = (a: number, b: number) => jump(picture(a), picture(b));
  /** Share of the picture that is the same, which is most of it when a camera has not moved. */
  const alike = (a: number, b: number) => {
    let same = 0;
    for (let i = 0; i < PIXELS; i += 2) if (Math.abs(at(a, 0, i) - at(b, 0, i)) < 16 && Math.abs(at(a, 2, i) - at(b, 2, i)) < 7) same += 1;
    return same / (PIXELS / 2);
  };
  const isSkin = (frame: number, i: number) => {
    const y = at(frame, 0, i);
    const cb = at(frame, 1, i);
    const cr = at(frame, 2, i);
    return y > 55 && cb > 96 && cb < 130 && cr > 135 && cr < 168 && cr - cb > 10;
  };

  const shots: { frames: number[]; angle?: Angle }[] = [];
  for (let f = 0; f < count; f++) {
    const last = shots.at(-1);
    if (last && !cuts.has(f) && distance(f, last.frames.at(-1)!) < 17) last.frames.push(f);
    else shots.push({ frames: [f] });
  }
  const angles: Angle[] = [];
  for (const shot of shots) {
    const [first] = shot.frames;
    const score = (angle: Angle) => Math.max(...angle.frames.slice(0, 8).map((f) => alike(first, f)));
    const best = angles.map((angle) => ({ angle, score: score(angle) })).sort((a, b) => b.score - a.score)[0];
    shot.angle = best && best.score > 0.52 ? best.angle : { frames: [], spots: [] };
    if (shot.angle.frames.length === 0) angles.push(shot.angle);
    shot.angle.frames.push(...shot.frames);
  }

  /** Places where something the colour of skin moves about, strongest first. */
  const look = (frames: number[]): Spot[] => {
    if (frames.length < 2) return [];
    const columns = new Float64Array(SAMPLE_WIDTH);
    /** How much each column moves at all, from 0 to 1, whatever its colour. */
    const stir = new Float64Array(SAMPLE_WIDTH);
    for (let i = 0; i < PIXELS; i++) {
      const x = i % SAMPLE_WIDTH;
      const y = Math.floor(i / SAMPLE_WIDTH) / SAMPLE_HEIGHT;
      let mean = 0;
      let skin = 0;
      for (const f of frames) {
        mean += at(f, 0, i) / frames.length;
        if (isSkin(f, i)) skin += 1 / frames.length;
      }
      let moves = 0;
      for (const f of frames) moves += Math.min(50, Math.abs(at(f, 0, i) - mean)) / frames.length;
      stir[x] += Math.min(1, moves / 7) / SAMPLE_HEIGHT;
      if (y > FACES_ABOVE || skin < 0.12) continue;
      // Something always the colour of skin is as likely to be a wooden wall.
      columns[x] += Math.min(1, moves / 9) * (skin > 0.97 ? 0.35 : 1) * (y < 0.5 ? 1 : 0.4);
    }
    /**
     * Someone cut off by the side of the picture is the one being talked to, over whose shoulder we
     * look. Their movement runs on without a break until it leaves the picture.
     */
    const cutOff = (x: number): number => {
      const [from, to] = x < 0.5 ? [0, Math.round(x * SAMPLE_WIDTH)] : [Math.round(x * SAMPLE_WIDTH), SAMPLE_WIDTH];
      const edge = Math.min(...(x < 0.5 ? stir.slice(0, 5) : stir.slice(-5)));
      const other = Math.max(...(x < 0.5 ? stir.slice(-5) : stir.slice(0, 5)));
      // Both sides moving means the camera moves, which says nothing about anyone.
      if (other > 0.5 || Math.min(...stir.slice(from, to)) < edge * 0.5) return 0;
      return Math.min(0.75, Math.max(0, (edge - 0.3) / 0.35));
    };
    const width = Math.round(PERSON * SAMPLE_WIDTH);
    const spots: Spot[] = [];
    for (let from = 0; from + width <= SAMPLE_WIDTH; from++) {
      let weight = 0;
      let centre = 0;
      for (let x = from; x < from + width; x++) {
        weight += columns[x];
        centre += columns[x] * (x + 0.5);
      }
      if (weight <= 0) continue;
      const x = centre / weight / SAMPLE_WIDTH;
      const cut = cutOff(x);
      spots.push({ x, cut, weight: weight * (1 - cut) * (Math.min(x, 1 - x) < 0.12 ? 0.3 : 1) });
    }
    const best: Spot[] = [];
    for (const spot of spots.sort((a, b) => b.weight - a.weight)) if (best.every((s) => Math.abs(s.x - spot.x) > 0.24)) best.push(spot);
    return best.slice(0, 3);
  };
  for (const angle of angles) angle.spots = look(angle.frames).filter((spot) => spot.weight > ENOUGH);

  /**
   * Where each person sits in a shot of two. Whoever talks moves more than they do while they
   * listen, so each of them gets the place that comes alive with their voice. Who the two are
   * shows as well: this camera is used more than usual while either of them talks.
   */
  const seats = new Map<Angle, Map<string, number>>();
  if (talking) {
    const heard = angles.map((angle) => Map.groupBy(angle.frames, (f) => talking(times[f])));
    const people = [...new Set(heard.flatMap((said) => [...said.keys()]))].filter((who) => who !== undefined);
    const talks = (said: (typeof heard)[number] | undefined) => people.reduce((sum, who) => sum + (said?.get(who)?.length ?? 0), 0);
    const all = heard.reduce((sum, said) => sum + talks(said), 0);
    angles.forEach((angle, k) => {
      const places = angle.spots.slice(0, 2);
      if (places.length < 2) return;
      const here = people
        .map((who) => ({ who, frames: heard[k].get(who) ?? [], more: (heard[k].get(who)?.length ?? 0) / Math.max(1, talks(heard[k])) / (heard.reduce((sum, said) => sum + (said.get(who)?.length ?? 0), 0) / Math.max(1, all)) }))
        .filter(({ frames, more }) => frames.length >= 3 && more > 1.2)
        .sort((x, y) => y.more - x.more)
        .slice(0, 2);
      if (here.length < 2) return;
      /** How much of the liveliness is at the first place while somebody talks. */
      const [one, two] = here.map(({ frames }) => {
        const lively = look(frames);
        const [p, q] = places.map((place) => Math.max(1, ...lively.filter((s) => Math.abs(s.x - place.x) < 0.14).map((s) => s.weight)));
        return p / (p + q);
      });
      if (Math.abs(one - two) > 0.03) seats.set(angle, new Map([[here[0].who, places[one > two ? 0 : 1].x], [here[1].who, places[one > two ? 1 : 0].x]]));
    });
  }

  const track: Subject[] = [];
  const push = (frame: number, x: number, angle: number) => {
    const rounded = Math.round(x * 100) / 100;
    if (track.at(-1)?.x !== rounded || track.at(-1)?.angle !== angle) track.push({ at: times[frame], x: rounded, angle });
  };
  for (const shot of shots) {
    const [first, second] = shot.angle!.spots;
    let x = first?.x ?? 0.5;
    if (first && second && second.cut < 0.1 && second.weight > first.weight * 0.5 && shot.frames.length >= 3) {
      // Two people facing the camera: whoever is livelier in this very shot.
      const here = look(shot.frames);
      const lively = (spot: Spot) => Math.max(0, ...here.filter((s) => Math.abs(s.x - spot.x) < 0.14).map((s) => s.weight));
      if (lively(second) > lively(first) * 1.5) x = second.x;
    }
    const angle = angles.indexOf(shot.angle!);
    const own = seats.get(shot.angle!);
    // Whoever has no seat here is off camera, and the picture stays with the one it was on.
    let now = x;
    shot.frames.forEach((f, i) => {
      const seat = own?.get(talking?.(times[f]) ?? "");
      if (seat !== undefined) now = seat;
      if (i === 0 || own) push(f, now, angle);
    });
  }
  // Always looking at the middle is what happens without any of this.
  return angles.length < 2 && track.every((subject) => subject.x === 0.5) ? [] : track;
}

/** How much one picture jumps from the one before, on the same scale for every clip. */
export function jump(before: Uint8Array, after: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < PIXELS; i += 2) sum += Math.min(70, Math.abs(after[i] - before[i])) + Math.abs(after[2 * PIXELS + i] - before[2 * PIXELS + i]) * 1.5;
  return sum / (PIXELS / 2);
}
/** A cut jumps this much from one frame to the next. Even fast gestures stay well below. */
export const IS_CUT = 14;
