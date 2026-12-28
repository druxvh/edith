// Composes the built-in music into public/music. Original pieces, so there is no licence to track.
//   node scripts/music.mjs
// Each one is written for a grid of bars and played three times in a row. Only the second time is kept:
// it begins inside the echo of the first and ends with the pick-up of the third, so it goes round without a seam.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const RATE = 32000;
const TAU = Math.PI * 2;
const out = path.resolve(import.meta.dirname, "../public/music");
mkdirSync(out, { recursive: true });

const NAMES = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
/** "A3" to hertz. */
const hz = (note) => { const [, name, octave] = /^([A-G]#?)(\d)$/.exec(note); return 440 * 2 ** ((NAMES[name] - 9) / 12 + Number(octave) - 4); };
let seed = 11;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const noise = () => random() * 2 - 1;

/** A stereo tape of a fixed length that things are played onto. */
class Tape {
  constructor(seconds) {
    this.size = Math.round(seconds * RATE);
    this.left = new Float32Array(this.size);
    this.right = new Float32Array(this.size);
    this.wetLeft = new Float32Array(this.size);
    this.wetRight = new Float32Array(this.size);
  }
  /** Plays `voice(t)` from a moment on, placed between the speakers, with a share sent to the room. */
  play(at, seconds, voice, { gain = 1, pan = 0, room = 0 } = {}) {
    const start = Math.round(at * RATE);
    const count = Math.round(seconds * RATE);
    const [l, r] = [Math.cos(((pan + 1) * Math.PI) / 4) * gain, Math.sin(((pan + 1) * Math.PI) / 4) * gain];
    for (let i = 0; i < count; i++) {
      const k = start + i;
      if (k < 0 || k >= this.size) continue;
      const x = voice(i / RATE, i);
      this.left[k] += x * l;
      this.right[k] += x * r;
      this.wetLeft[k] += x * l * room;
      this.wetRight[k] += x * r * room;
    }
  }
}

/* Instruments. Each returns a function of time, in seconds from its own start. */

const ramp = (t, attack) => (t < attack ? 0.5 - 0.5 * Math.cos((Math.PI * t) / attack) : 1);
/** A soft pad: three slightly detuned waves whose upper partials open and close slowly. */
function pad(frequency, length, { attack = 1.4, release = 2.4, bright = 0.5 } = {}) {
  const phases = [random(), random(), random()].map((p) => p * TAU);
  return (t) => {
    const envelope = ramp(t, attack) * Math.min(1, Math.max(0, (length - t) / release)) ** 1.5;
    const open = bright * (0.75 + 0.25 * Math.sin(t * 0.7 + phases[0]));
    let x = 0;
    for (const [i, detune] of [0.9972, 1, 1.0031].entries()) {
      const p = TAU * frequency * detune * t + phases[i];
      x += Math.sin(p) + open * 0.42 * Math.sin(2 * p) + open * open * 0.2 * Math.sin(3 * p) + open * open * 0.08 * Math.sin(5 * p);
    }
    return (x / 3) * envelope;
  };
}
/** An electric piano: a tine that is struck, bright for a moment and round afterwards. */
const keys = (frequency, velocity = 1) => (t) => {
  const body = Math.exp(-t * (1.1 + frequency / 900));
  const strike = Math.exp(-t * 9) * velocity;
  const tremble = 1 + 0.05 * Math.sin(TAU * 4.6 * t);
  return ramp(t, 0.004) * body * tremble * (Math.sin(TAU * frequency * t + strike * 1.5 * Math.sin(TAU * frequency * 1.001 * t)) + 0.16 * Math.exp(-t * 14) * Math.sin(TAU * frequency * 7.02 * t));
};
/** A small bell, for single notes high up. */
const bell = (frequency) => (t) => ramp(t, 0.006) * Math.exp(-t * 2.1) * (Math.sin(TAU * frequency * t) + 0.3 * Math.exp(-t * 3) * Math.sin(TAU * frequency * 2.756 * t) + 0.12 * Math.exp(-t * 6) * Math.sin(TAU * frequency * 5.404 * t));
/** Something wooden, struck lightly. */
const mallet = (frequency) => (t) => ramp(t, 0.002) * (Math.exp(-t * 7) * Math.sin(TAU * frequency * t) + 0.32 * Math.exp(-t * 22) * Math.sin(TAU * frequency * 3.93 * t) + 0.08 * Math.exp(-t * 40) * Math.sin(TAU * frequency * 9.6 * t));
/** A plucked string that is damped with the hand, worked out the way a string really rings. */
function pluck(frequency, damping = 0.992) {
  const length = Math.max(2, Math.round(RATE / frequency));
  const line = Float32Array.from({ length }, noise);
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < length; i++) line[i] = (line[i] + line[(i + 1) % length]) / 2;
  let at = 0;
  return (t) => {
    const next = (at + 1) % length;
    const x = line[at];
    line[at] = ((line[at] + line[next]) / 2) * damping;
    at = next;
    return x * 1.6 * ramp(t, 0.001);
  };
}
const bass = (frequency, length) => (t) => ramp(t, 0.012) * Math.min(1, Math.max(0, (length - t) / 0.08)) * Math.exp(-t * 1.1) * (Math.sin(TAU * frequency * t) + 0.22 * Math.sin(TAU * 2 * frequency * t) + 0.06 * Math.sin(TAU * 3 * frequency * t));
const kick = (t) => ramp(t, 0.002) * Math.exp(-t * 9) * Math.sin(TAU * (46 * t + 5.5 * (1 - Math.exp(-t * 30)) / 3));
/** Noise with everything below a pitch taken out, for brushes, shakers and hats. */
function brush(cut, decay, attack = 0.002) {
  let low = 0;
  const k = 1 - Math.exp((-TAU * cut) / RATE);
  return (t) => { const x = noise(); low += k * (x - low); return (x - low) * ramp(t, attack) * Math.exp(-t * decay); };
}

/** A room: eight delay lines that feed one another, duller every time round. */
function room(tape, { size = 1, decay = 0.8, dull = 0.35 }) {
  const lengths = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116].map((n) => Math.round(((n * RATE) / 44100) * size * 1.6));
  const lines = lengths.map((n) => new Float32Array(n));
  const heads = lengths.map(() => 0);
  const last = lengths.map(() => 0);
  for (let i = 0; i < tape.size; i++) {
    const outs = lines.map((line, k) => line[heads[k]]);
    const sum = outs.reduce((a, b) => a + b, 0) / 4;
    for (let k = 0; k < 8; k++) {
      const input = k % 2 === 0 ? tape.wetLeft[i] : tape.wetRight[i];
      last[k] += (1 - dull) * (outs[k] - sum - last[k]);
      lines[k][heads[k]] = input * 0.35 + last[k] * decay;
      heads[k] = (heads[k] + 1) % lengths[k];
    }
    tape.left[i] += (outs[0] + outs[2] - outs[4] + outs[6]) * 0.5;
    tape.right[i] += (outs[1] - outs[3] + outs[5] + outs[7]) * 0.5;
  }
}

/** Takes away what is too low for small speakers and too high to sit under a voice. */
function tidy(channel, lowest, highest) {
  const a = Math.exp((-TAU * lowest) / RATE);
  const b = 1 - Math.exp((-TAU * highest) / RATE);
  let [x1, y1, z1, z2] = [0, 0, 0, 0];
  for (let i = 0; i < channel.length; i++) {
    const x = channel[i];
    y1 = a * (y1 + x - x1);
    x1 = x;
    z1 += b * (y1 - z1);
    z2 += b * (z1 - z2);
    channel[i] = z2;
  }
}

function save(name, length, compose, { wet = {}, lowest = 45, highest = 6500, loudness = 0.11 } = {}) {
  const tape = new Tape(length * 2 + 0.01);
  for (const from of [0, length, length * 2]) { seed = 11; compose(tape, from); }
  room(tape, wet);
  for (const channel of [tape.left, tape.right]) tidy(channel, lowest, highest);
  const from = Math.round(length * RATE);
  const count = Math.round(length * RATE);
  const [left, right] = [tape.left.subarray(from, from + count), tape.right.subarray(from, from + count)];
  let [sum, peak] = [0, 0];
  for (let i = 0; i < count; i++) { sum += left[i] ** 2 + right[i] ** 2; peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i])); }
  const gain = loudness / Math.sqrt(sum / count / 2);
  // Peaks are rounded off instead of cut.
  const soft = (x) => Math.tanh(x * gain * 1.05) / 1.05;
  const pcm = Buffer.alloc(44 + count * 4);
  pcm.write("RIFF", 0); pcm.writeUInt32LE(36 + count * 4, 4); pcm.write("WAVEfmt ", 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22);
  pcm.writeUInt32LE(RATE, 24); pcm.writeUInt32LE(RATE * 4, 28); pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write("data", 36); pcm.writeUInt32LE(count * 4, 40);
  for (let i = 0; i < count; i++) {
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, soft(left[i]))) * 32000), 44 + i * 4);
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, soft(right[i]))) * 32000), 46 + i * 4);
  }
  writeFileSync(path.join(out, `${name}.wav`), pcm);
  console.log(name.padEnd(12), `${length.toFixed(1)} s`, `peak before ${(peak * gain).toFixed(2)}`, `${(pcm.length / 1e6).toFixed(1)} MB`);
}

/** Moves a beat off the grid by a hair, the way hands do. */
const loose = (amount) => (random() - 0.5) * amount;

/* ------------------------------------------------------------------ */
/* The pieces                                                          */
/* ------------------------------------------------------------------ */

// Wide, slow chords and a few high notes. No beat.
save("soft-light", 24, (tape, from) => {
  const chords = [["C3", "G3", "B3", "E4", "D4"], ["A2", "E3", "G3", "C4", "B3"], ["F2", "C3", "E3", "A3", "G4"], ["G2", "D3", "G3", "C4", "A3"]];
  chords.forEach((notes, i) => notes.forEach((note, k) => tape.play(from + i * 6 - 0.3, 8.4, pad(hz(note), 8.4, { bright: k === 0 ? 0.3 : 0.55 }), { gain: k === 0 ? 0.5 : 0.3, pan: [0, -0.5, 0.45, -0.25, 0.6][k], room: 0.5 })));
  for (const [beat, note, pan] of [[1.5, "E5", 0.4], [3.75, "G5", -0.4], [7.5, "D5", 0.2], [10.5, "E5", -0.5], [13.5, "C5", 0.5], [15, "G5", -0.2], [19.5, "A5", 0.3], [21.75, "D5", -0.4]]) tape.play(from + beat, 3, bell(hz(note)), { gain: 0.11, pan, room: 0.9 });
}, { wet: { size: 1.35, decay: 0.87, dull: 0.45 }, highest: 4200 });

// A slow head-nod: electric piano, brushed drums, a round bass. 80 beats a minute, eight bars.
save("easy-walk", 24, (tape, from) => {
  const beat = 0.75;
  const bars = [["F2", ["A3", "C4", "E4", "G4"]], ["E2", ["G3", "B3", "D4", "G4"]], ["D2", ["F3", "A3", "C4", "E4"]], ["G2", ["F3", "A3", "B3", "E4"]], ["F2", ["A3", "C4", "E4", "G4"]], ["E2", ["G3", "B3", "D4", "F4"]], ["A2", ["G3", "C4", "E4", "G4"]], ["G2", ["F3", "B3", "D4", "A4"]]];
  bars.forEach(([root, notes], bar) => {
    const at = from + bar * beat * 4;
    for (const [when, share] of [[0, 1], [1.62, 0.55], [2.5, 0.75]]) notes.forEach((note, k) => tape.play(at + when * beat + k * 0.012 + loose(0.01), 2.4, keys(hz(note), 0.9 * share), { gain: 0.15 * share, pan: -0.35 + k * 0.23, room: 0.35 }));
    for (const [when, length] of [[0, 1.3], [1.5, 0.45], [2.5, 1.2]]) tape.play(at + when * beat, length * beat, bass(hz(root), length * beat), { gain: 0.42 });
    for (const when of [0, 1.62, 2.5]) tape.play(at + when * beat, 0.5, kick, { gain: 0.5 });
    for (const when of [1, 3]) tape.play(at + when * beat + 0.008, 0.3, brush(1500, 19, 0.004), { gain: 0.1, pan: 0.1, room: 0.3 });
    for (let i = 0; i < 8; i++) tape.play(at + (i / 2 + (i % 2) * 0.12) * beat + loose(0.012), 0.09, brush(6000, 55), { gain: i % 2 ? 0.035 : 0.05, pan: 0.35 });
  });
  for (const [when, note] of [[7, "E5"], [7.5, "D5"], [15, "G4"], [23, "A4"], [23.5, "C5"], [30.5, "B4"]]) tape.play(from + when * beat, 2, keys(hz(note), 0.6), { gain: 0.1, pan: 0.3, room: 0.7 });
}, { wet: { size: 0.8, decay: 0.72, dull: 0.4 }, highest: 5200 });

// Wooden notes that keep moving, for explaining things. 100 beats a minute, eight bars.
save("forward", 19.2, (tape, from) => {
  const beat = 0.6;
  const bars = [["A2", ["A3", "C4", "E4", "A4"]], ["F2", ["F3", "A3", "C4", "F4"]], ["C3", ["G3", "C4", "E4", "G4"]], ["G2", ["G3", "B3", "D4", "G4"]]];
  const order = [0, 2, 1, 3, 2, 1, 3, 2];
  for (let bar = 0; bar < 8; bar++) {
    const [root, notes] = bars[bar % 4];
    const at = from + bar * beat * 4;
    for (let i = 0; i < 8; i++) {
      const strong = i % 4 === 0 ? 1 : i % 2 === 0 ? 0.78 : 0.58;
      tape.play(at + (i / 2) * beat + loose(0.006), 0.8, mallet(hz(notes[order[i]]) * (bar >= 4 && i % 3 === 2 ? 2 : 1)), { gain: 0.3 * strong, pan: Math.sin(i * 1.7) * 0.5, room: 0.28 });
      tape.play(at + (i / 2) * beat + 0.004, 0.08, brush(5200, 48, 0.006), { gain: i % 2 ? 0.05 : 0.026, pan: -0.3 });
    }
    for (const when of [0, 1.5, 2, 3.5]) tape.play(at + when * beat, 0.42 * beat * 2, bass(hz(root), 0.42 * beat * 2), { gain: when === 0 ? 0.42 : 0.3 });
    for (const when of [0, 2]) tape.play(at + when * beat, 0.4, kick, { gain: 0.36 });
    notes.slice(0, 3).forEach((note, k) => tape.play(at - 0.1, beat * 4 + 0.9, pad(hz(note), beat * 4 + 0.9, { attack: 0.5, release: 0.9, bright: 0.35 }), { gain: 0.1, pan: k * 0.5 - 0.5, room: 0.4 }));
  }
}, { wet: { size: 0.7, decay: 0.68, dull: 0.32 }, highest: 6000 });

// Low, patient and a little uneasy, for a story that is about to turn. 75 beats a minute, eight bars.
save("late-hour", 25.6, (tape, from) => {
  const beat = 0.8;
  const bars = [["D2", ["D3", "A3", "D4", "F4"]], ["D2", ["D3", "A3", "C4", "E4"]], ["A#1", ["D3", "F3", "A#3", "D4"]], ["A1", ["C#3", "E3", "A3", "E4"]]];
  bars.forEach(([root, notes], i) => {
    const at = from + i * beat * 8;
    tape.play(at - 0.2, beat * 8 + 1.4, pad(hz(root) * 2, beat * 8 + 1.4, { attack: 1, release: 1.4, bright: 0.65 }), { gain: 0.5, room: 0.2 });
    notes.forEach((note, k) => tape.play(at + k * 0.25 - 0.2, beat * 8 + 1.6, pad(hz(note), beat * 8 + 1.6, { attack: 2, release: 2, bright: 0.42 }), { gain: 0.22, pan: k * 0.45 - 0.7, room: 0.5 }));
    for (const when of [0, 0.42, 4, 4.42]) tape.play(at + when * beat, 0.6, kick, { gain: when % 1 ? 0.24 : 0.36, room: 0.3 });
    for (const [when, k] of [[2, 3], [5, 2], [6.5, 3]]) tape.play(at + when * beat, 3, keys(hz(notes[k]) * 2, 0.4), { gain: 0.09, pan: 0.45 - k * 0.3, room: 0.9 });
  });
  for (let i = 0; i < 32; i++) tape.play(from + i * beat, 0.05, brush(4200, 90), { gain: i % 4 === 3 ? 0.03 : 0.016, pan: i % 2 ? 0.5 : -0.5, room: 0.4 });
}, { wet: { size: 1.3, decay: 0.86, dull: 0.5 }, highest: 4000 });

// Plucked strings, claps and a bit of sun. 112.5 beats a minute, eight bars.
save("bright-side", 17 + 1 / 15, (tape, from) => {
  const beat = (17 + 1 / 15) / 32;
  const bars = [["D2", ["D3", "A3", "D4", "F#4", "A4"]], ["A2", ["C#3", "A3", "C#4", "E4", "A4"]], ["B2", ["D3", "B3", "D4", "F#4", "B4"]], ["G2", ["D3", "G3", "B3", "D4", "G4"]]];
  for (let bar = 0; bar < 8; bar++) {
    const [root, notes] = bars[bar % 4];
    const at = from + bar * beat * 4;
    for (const [when, share, up] of [[0, 1, 0], [1, 0.6, 0], [1.5, 0.75, 1], [2.5, 0.8, 1], [3, 0.6, 0], [3.5, 0.7, 1]]) notes.forEach((note, k) => tape.play(at + when * beat + (up ? notes.length - 1 - k : k) * 0.011, 0.5, pluck(hz(note), 0.985), { gain: 0.16 * share, pan: k * 0.2 - 0.4, room: 0.18 }));
    for (const [when, length] of [[0, 1.4], [1.5, 0.9], [2.5, 1.3]]) tape.play(at + when * beat, length * beat, bass(hz(root), length * beat), { gain: 0.4 });
    for (const when of [0, 1.5, 2.5]) tape.play(at + when * beat, 0.4, kick, { gain: when === 0 ? 0.46 : 0.32 });
    for (const when of [1, 3]) for (const late of [0, 0.011, 0.023]) tape.play(at + when * beat + late, 0.16, brush(1100, late ? 34 : 60), { gain: 0.09, pan: 0.15 - late * 12, room: 0.35 });
    for (let i = 0; i < 8; i++) tape.play(at + (i / 2) * beat, 0.07, brush(6500, 60, 0.005), { gain: i % 2 ? 0.045 : 0.02, pan: -0.4 });
    if (bar >= 4) for (const [when, k] of [[0.5, 4], [1.5, 3], [2, 4], [3, 2]]) tape.play(at + when * beat, 1.6, bell(hz(notes[k]) * 2), { gain: 0.05, pan: 0.4, room: 0.6 });
  }
}, { wet: { size: 0.75, decay: 0.7, dull: 0.32 }, highest: 7000 });
