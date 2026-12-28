import { describe, expect, it } from "vitest";
import { tellApart, VOICE_RATE, type ReadSound } from "./voices";

/** A made-up voice: a buzz of a certain pitch through a throat of a certain shape, saying different vowels in turn. */
function speak(seconds: number, pitch: number, throat: number, seed: number): Int16Array {
  const sound = new Int16Array(Math.round(seconds * VOICE_RATE));
  const states = [0, 1, 2].map(() => [0, 0]);
  const vowels = [[700, 1200, 2500], [400, 2000, 2700], [450, 900, 2400], [300, 2300, 3000]];
  let phase = 0;
  for (let i = 0; i < sound.length; i++) {
    const t = i / VOICE_RATE;
    phase += (pitch * (1 + 0.08 * Math.sin(t * 5 + seed))) / VOICE_RATE;
    const breath = Math.sin(i * 12.9898 + seed) * 43758.5453;
    let x = (phase % 1 < 0.12 ? 1 : 0) + (breath - Math.floor(breath) - 0.5) * 0.06;
    const vowel = vowels[Math.floor(t * 4 + seed) % vowels.length];
    vowel.forEach((formant, k) => {
      const [f, width] = [formant * throat, 90 + k * 60];
      const r = Math.exp((-Math.PI * width) / VOICE_RATE);
      const y = x + 2 * r * Math.cos((2 * Math.PI * f) / VOICE_RATE) * states[k][0] - r * r * states[k][1];
      states[k] = [y, states[k][0]];
      x = y * (1 - r);
    });
    sound[i] = Math.max(-32767, Math.min(32767, x * 26000 * (0.6 + 0.4 * Math.sin(t * 9 + seed))));
  }
  return sound;
}

const PEOPLE = { ana: [205, 1.16], ben: [118, 0.94], cem: [124, 1.06] } as const;
/** Who talks when, one after another. */
const TALK: [keyof typeof PEOPLE, number][] = [["ana", 5], ["ben", 6], ["cem", 5], ["ben", 1.4], ["ana", 2], ["cem", 3], ["ana", 1.2], ["ben", 4], ["cem", 1.6]];
const tape = TALK.map(([who, seconds], i) => speak(seconds, PEOPLE[who][0], PEOPLE[who][1], i * 1.7));
const spans = TALK.map(([who, seconds], i) => { const from = TALK.slice(0, i).reduce((sum, [, s]) => sum + s, 0); return { who, from, to: from + seconds }; });
const all = new Int16Array(tape.reduce((sum, t) => sum + t.length, 0));
tape.reduce((at, t) => (all.set(t, at), at + t.length), 0);
const read: ReadSound = async (from, to) => all.slice(Math.round(from * VOICE_RATE), Math.round(to * VOICE_RATE));

describe("telling voices apart", () => {
  const examples = spans.slice(0, 3).map(({ who, from, to }) => ({ speaker: who, from, to }));

  it("finds the rest of what each person says from one example each", async () => {
    const matches = await tellApart(read, examples, spans.slice(3));
    expect(matches.map((m) => m.speaker)).toEqual(spans.slice(3).map((s) => s.who));
    for (const { sure } of matches) expect(sure).toBeGreaterThan(0);
  });

  it("gives silence to whoever was talking", async () => {
    const quiet: ReadSound = async (from, to) => (from >= 100 ? new Int16Array(Math.round((to - from) * VOICE_RATE)) : read(from, to));
    const matches = await tellApart(quiet, examples, [{ from: spans[4].from, to: spans[4].to }, { from: 100, to: 101 }]);
    expect(matches.map((m) => m.speaker)).toEqual(["ana", "ana"]);
    expect(matches[1].sure).toBe(0);
  });

  it("has nothing to say without examples", async () => {
    expect(await tellApart(read, [], spans)).toEqual([]);
  });
});
