/**
 * Tells voices apart without a model. Someone says who is talking in a few sentences, and this
 * finds the rest of what each of them says.
 *
 * A voice is described by the shape of its sound, 100 times a second (mel-frequency cepstra, the
 * same description old speech recognisers used), and by how high it is. Every speaker gets a handful
 * of typical shapes, learned from the examples, and a stretch belongs to whoever's shapes fit best.
 */
export const VOICE_RATE = 16_000;

/** Seconds of the recording. */
export interface Stretch {
  from: number;
  to: number;
}
export interface VoiceExample extends Stretch {
  speaker: string;
}
export interface VoiceMatch {
  speaker: string;
  /** How far ahead of the next best it is. Below about 0.3 it could be either. */
  sure: number;
}
/** Hands over the samples between two moments, 16 bit, mono, at `VOICE_RATE`. */
export type ReadSound = (from: number, to: number) => Promise<Int16Array>;

const WINDOW = 400;
const HOP = 160;
const SIZE = 512;
const BANDS = 26;
const SHAPES = 16;

const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700);
const hertz = (m: number) => 700 * (10 ** (m / 2595) - 1);
const EDGES = Array.from({ length: BANDS + 2 }, (_, i) => Math.floor(((SIZE + 1) * hertz(mel(100) + ((mel(7000) - mel(100)) * i) / (BANDS + 1))) / VOICE_RATE));
const HANN = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)));
const COSINE = Array.from({ length: SHAPES }, (_, k) => Float64Array.from({ length: BANDS }, (_, n) => Math.cos((Math.PI * (k + 1) * (n + 0.5)) / BANDS)));
const TURN = Array.from({ length: SIZE / 2 }, (_, i) => [Math.cos((2 * Math.PI * i) / SIZE), -Math.sin((2 * Math.PI * i) / SIZE)] as const);

/** Fast Fourier transform, in place. */
function transform(re: Float64Array, im: Float64Array): void {
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let length = 2; length <= SIZE; length <<= 1) {
    for (let start = 0; start < SIZE; start += length) {
      for (let k = 0; k < length / 2; k++) {
        const [c, s] = TURN[(k * SIZE) / length];
        const [a, b] = [start + k, start + k + length / 2];
        const [x, y] = [re[b] * c - im[b] * s, re[b] * s + im[b] * c];
        [re[b], im[b]] = [re[a] - x, im[a] - y];
        re[a] += x;
        im[a] += y;
      }
    }
  }
}

/** The shape of the sound, 100 times a second, for the louder part of a stretch. What is quiet is the room. */
function shapesOf(sound: Int16Array): Float64Array[] {
  const count = Math.floor((sound.length - WINDOW) / HOP);
  const all: { loud: number; shape: Float64Array }[] = [];
  for (let f = 0; f < count; f++) {
    const [re, im] = [new Float64Array(SIZE), new Float64Array(SIZE)];
    let [loud, before] = [0, 0];
    for (let i = 0; i < WINDOW; i++) {
      const x = sound[f * HOP + i] / 32768;
      re[i] = (x - 0.97 * before) * HANN[i];
      before = x;
      loud += x * x;
    }
    transform(re, im);
    const bands = Float64Array.from({ length: BANDS }, (_, b) => {
      const [low, middle, high] = [EDGES[b], EDGES[b + 1], EDGES[b + 2]];
      let sum = 1e-10;
      for (let k = low; k < high; k++) sum += (re[k] ** 2 + im[k] ** 2) * (k < middle ? (k - low) / Math.max(1, middle - low) : (high - k) / Math.max(1, high - middle));
      return Math.log(sum);
    });
    all.push({ loud, shape: Float64Array.from(COSINE, (wave) => wave.reduce((sum, w, n) => sum + w * bands[n], 0)) });
  }
  const floor = all.map((f) => f.loud).sort((a, b) => a - b)[Math.floor(all.length * 0.3)] ?? 0;
  return all.filter((f) => f.loud >= floor && f.loud > 1e-5).map((f) => f.shape);
}

/** How high a voice is, in hertz, or null when there is too little of it. */
function pitchOf(sound: Int16Array): number | null {
  const LENGTH = 640;
  const found: number[] = [];
  for (let at = 0; at + LENGTH + 210 < sound.length; at += LENGTH) {
    let energy = 0;
    for (let i = 0; i < LENGTH; i += 2) energy += sound[at + i] ** 2;
    if (energy / (LENGTH / 2) < 90_000) continue;
    let [best, lag] = [0, 0];
    // From 76 to 400 hertz: from a deep voice to a child's.
    for (let l = 40; l <= 210; l++) {
      let [together, other] = [0, 0];
      for (let i = 0; i < LENGTH; i += 2) {
        together += sound[at + i] * sound[at + i + l];
        other += sound[at + i + l] ** 2;
      }
      const alike = together / Math.sqrt(energy * other + 1);
      if (alike > best * 1.03) [best, lag] = [alike, l];
    }
    if (best > 0.6) found.push(VOICE_RATE / lag);
  }
  return found.length > 3 ? found.sort((a, b) => a - b)[found.length >> 1] : null;
}

interface Shape {
  mean: Float64Array;
  /** One over twice the spread, which is what comparing needs. */
  narrow: Float64Array;
  /** What does not depend on the sound: how common this shape is, and how wide. */
  base: number;
}
interface Voice {
  speaker: string;
  shapes: Shape[];
  /** Middle and spread of the logarithm of its pitch. */
  pitch: { middle: number; spread: number } | null;
}

const averageOf = (list: Float64Array[]) => Float64Array.from({ length: SHAPES }, (_, k) => list.reduce((sum, v) => sum + v[k], 0) / list.length);
function apart(a: Float64Array, b: Float64Array): number {
  let sum = 0;
  for (let k = 0; k < SHAPES; k++) sum += (a[k] - b[k]) ** 2;
  return sum;
}

/** Sorts what was heard of one voice into a few typical shapes. */
function typical(list: Float64Array[]): Shape[] {
  const count = Math.min(8, Math.max(1, Math.floor(list.length / 60)));
  let centres = Array.from({ length: count }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / count)]);
  let groups: Float64Array[][] = [];
  for (let round = 0; round < 12; round++) {
    groups = centres.map(() => []);
    for (const v of list) {
      let [nearest, best] = [0, Infinity];
      centres.forEach((centre, i) => { const d = apart(centre, v); if (d < best) [nearest, best] = [i, d]; });
      groups[nearest].push(v);
    }
    centres = groups.map((group, i) => (group.length > 0 ? averageOf(group) : centres[i]));
  }
  const real = groups.filter((group) => group.length > 20);
  return (real.length > 0 ? real : [list]).map((group) => {
    const mean = averageOf(group);
    const spread = Float64Array.from({ length: SHAPES }, (_, k) => group.reduce((sum, v) => sum + (v[k] - mean[k]) ** 2, 0) / group.length + 0.5);
    return { mean, narrow: spread.map((s) => 0.5 / s), base: Math.log(group.length / list.length) - 0.5 * spread.reduce((sum, s) => sum + Math.log(s), 0) };
  });
}

/** How well a moment fits a voice: as well as the nearest of its shapes. Written for speed, because an hour has 360,000 moments. */
function fits(heard: Float64Array, shapes: Shape[]): number {
  let best = -Infinity;
  for (const { mean, narrow, base } of shapes) {
    let score = base;
    for (let k = 0; k < SHAPES && score > best; k++) score -= (heard[k] - mean[k]) ** 2 * narrow[k];
    if (score > best) best = score;
  }
  return best;
}

/** A minute and a half of a voice says all there is to say about it. */
const ENOUGH = 90;
/** Less than this and the examples describe a word, not a voice. */
export const LEAST_EXAMPLE_SECONDS = 2.5;
/** How high someone speaks changes with their mood, so it only tips the balance. */
const PITCH_SAYS_AT_MOST = 1;
const PITCH_SPREAD = 0.2;

interface Heard {
  shapes: Float64Array[];
  /** Logarithms, one for every two seconds that had a clear one. */
  pitches: number[];
  seconds: number;
}
function listen(sound: Int16Array): Heard {
  const pitches: number[] = [];
  for (let at = 0; at < sound.length; at += VOICE_RATE * 2) { const pitch = pitchOf(sound.subarray(at, at + VOICE_RATE * 2)); if (pitch) pitches.push(Math.log(pitch)); }
  return { shapes: shapesOf(sound), pitches, seconds: sound.length / VOICE_RATE };
}
const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

function learn(speaker: string, heard: Heard[]): Voice | null {
  const shapes = heard.flatMap((h) => h.shapes);
  const pitches = heard.flatMap((h) => h.pitches);
  if (shapes.length === 0) return null;
  const middle = pitches.length > 0 ? average(pitches) : 0;
  return { speaker, shapes: typical(shapes), pitch: pitches.length > 0 ? { middle, spread: Math.max(PITCH_SPREAD, Math.sqrt(average(pitches.map((p) => (p - middle) ** 2)))) } : null };
}

function match({ shapes, pitches }: Heard, voices: Voice[]): VoiceMatch {
  const scores = voices.map(({ speaker, shapes: own, pitch }) => {
    const shape = average(shapes.map((h) => fits(h, own)));
    const height = pitch && pitches.length > 0 ? Math.min(PITCH_SAYS_AT_MOST, 0.5 * ((average(pitches) - pitch.middle) / pitch.spread) ** 2) : 0;
    return { speaker, score: shape - height };
  }).sort((a, b) => b.score - a.score);
  return { speaker: scores[0].speaker, sure: scores.length > 1 ? scores[0].score - scores[1].score : 1 };
}

/** Lines this clear, and at least this long, teach more about a voice than one sentence can. */
const CLEAR = 1.2;
const CLEAR_SECONDS = 1.2;

/** Who is talking in each stretch, out of the people there are examples of. */
export async function tellApart(read: ReadSound, examples: VoiceExample[], stretches: Stretch[]): Promise<VoiceMatch[]> {
  const people = [...new Set(examples.map((e) => e.speaker))];
  const given = new Map<string, Heard[]>(people.map((speaker) => [speaker, []]));
  for (const { speaker, from, to } of examples) given.get(speaker)!.push(listen(await read(from, Math.min(to, from + ENOUGH))));
  const voicesFrom = (heard: Map<string, Heard[]>) => people.flatMap((speaker) => learn(speaker, heard.get(speaker)!) ?? []);

  let voices = voicesFrom(given);
  if (voices.length === 0) return [];
  const lines: Heard[] = [];
  for (const { from, to } of stretches) lines.push(listen(await read(from, Math.min(to, from + ENOUGH))));
  const place = () => lines.map((line) => (line.shapes.length > 0 ? match(line, voices) : null));

  // What was clear the first time teaches the voices, and then everything is heard again.
  let found = place();
  for (let round = 0; round < 2; round++) {
    const taught = new Map(people.map((speaker) => [speaker, [...given.get(speaker)!]]));
    const seconds = new Map(people.map((speaker) => [speaker, given.get(speaker)!.reduce((sum, h) => sum + h.seconds, 0)]));
    const clear = found.flatMap((m, i) => (m && m.sure > CLEAR && lines[i].seconds > CLEAR_SECONDS ? [{ ...m, line: lines[i] }] : [])).sort((a, b) => b.sure - a.sure);
    for (const { speaker, line } of clear) {
      if (seconds.get(speaker)! > ENOUGH) continue;
      taught.get(speaker)!.push(line);
      seconds.set(speaker, seconds.get(speaker)! + line.seconds);
    }
    voices = voicesFrom(taught);
    found = place();
  }
  // A breath, or nothing at all, goes to whoever was talking.
  const matches: VoiceMatch[] = [];
  for (const m of found) matches.push(m ?? { speaker: matches.at(-1)?.speaker ?? voices[0].speaker, sure: 0 });
  return matches;
}
