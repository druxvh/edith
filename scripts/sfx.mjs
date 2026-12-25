// Synthesises the built-in sound effects into public/sfx. Original audio, so there is no licence to track.
//   node scripts/sfx.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const RATE = 44100;
const out = path.resolve(import.meta.dirname, "../public/sfx");
mkdirSync(out, { recursive: true });

let seed = 7;
const noise = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
};
const TAU = Math.PI * 2;

/** State-variable filter whose cut-off can move, which is what makes noise sound like air. */
function sweep(kind) {
  let low = 0;
  let band = 0;
  return (x, hz, q) => {
    const f = 2 * Math.sin((Math.PI * Math.min(hz, RATE / 6.5)) / RATE);
    low += f * band;
    const high = x - low - q * band;
    band += f * high;
    return kind === "low" ? low : kind === "high" ? high : band;
  };
}

function render(name, seconds, sample) {
  const count = Math.round(seconds * RATE);
  const data = new Float32Array(count);
  let peak = 0;
  for (let i = 0; i < count; i++) {
    data[i] = sample(i / RATE, i / count);
    peak = Math.max(peak, Math.abs(data[i]));
  }
  const pcm = Buffer.alloc(44 + count * 2);
  pcm.write("RIFF", 0);
  pcm.writeUInt32LE(36 + count * 2, 4);
  pcm.write("WAVEfmt ", 8);
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20);
  pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(RATE, 24);
  pcm.writeUInt32LE(RATE * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write("data", 36);
  pcm.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) {
    // The last few milliseconds always reach silence, so nothing ends on a click.
    const tail = Math.min(1, (count - i) / 300);
    pcm.writeInt16LE(Math.round((data[i] / peak) * 0.82 * tail * 32767), 44 + i * 2);
  }
  writeFileSync(path.join(out, `${name}.wav`), pcm);
}

const bell = (p, centre, width) => Math.exp(-(((p - centre) / width) ** 2));

{ const f = sweep("band"); render("whoosh", 0.7, (t, p) => f(noise(), 250 + 3200 * bell(p, 0.52, 0.24), 0.55) * bell(p, 0.5, 0.2)); }
{ const f = sweep("band"); render("swoosh-soft", 0.9, (t, p) => f(noise(), 180 + 1100 * p, 0.8) * bell(p, 0.45, 0.24)); }
{ const f = sweep("band"); render("whip", 0.32, (t, p) => f(noise(), 700 + 5200 * p, 0.4) * bell(p, 0.62, 0.18)); }
render("pop", 0.16, (t) => Math.sin(TAU * (420 * t + 2600 * t * t)) * Math.exp(-t * 34));
{ const f = sweep("high"); render("click", 0.07, (t) => f(noise(), 2600, 0.9) * Math.exp(-t * 210) + Math.sin(TAU * 1900 * t) * Math.exp(-t * 160) * 0.5); }
render("ding", 1.5, (t) => [1, 2.76, 5.4, 8.93].reduce((sum, h, i) => sum + Math.sin(TAU * 1046 * h * t) * Math.exp(-t * (3 + i * 3.4)) / (i * 1.9 + 1), 0));
{ const f = sweep("low"); render("impact", 1.3, (t) => Math.sin(TAU * (46 * t + 34 * (1 - Math.exp(-t * 22)) / 22)) * Math.exp(-t * 3.6) * 1.5 + f(noise(), 160 + 2600 * Math.exp(-t * 24), 0.8) * Math.exp(-t * 8)); }
{ const f = sweep("band"); render("riser", 2, (t, p) => (f(noise(), 260 + 5200 * p ** 2.4, 0.35) * 0.9 + Math.sin(TAU * (150 * t + 150 * t ** 2.4 / 2.4)) * 0.28) * p ** 1.8); }
{ let held = 0; render("glitch", 0.45, (t, p) => { const step = Math.floor(t * 46); if (Math.floor((t - 1 / RATE) * 46) !== step) held = noise(); return (Math.sign(Math.sin(TAU * (240 + 1500 * Math.abs(held)) * t)) * 0.5 + noise() * 0.35) * (held > -0.35 ? 1 : 0) * (1 - p * 0.5); }); }
{ const f = sweep("high"); const tick = (t, at, d) => (t < at ? 0 : Math.exp(-(t - at) * d)); render("shutter", 0.26, (t) => f(noise(), 1700, 0.8) * (tick(t, 0, 150) + tick(t, 0.075, 110) * 0.9 + tick(t, 0.09, 40) * 0.2)); }
{ const f = sweep("high"); const hits = [0, 0.11, 0.19, 0.33, 0.42, 0.55, 0.64, 0.79, 0.9]; render("typing", 1.05, (t) => f(noise(), 1500, 0.9) * hits.reduce((sum, at, i) => sum + (t < at ? 0 : Math.exp(-(t - at) * (120 + (i % 3) * 40)) * (0.6 + (i % 4) * 0.13)), 0)); }
render("sparkle", 1.2, (t) => [0, 0.07, 0.13, 0.2, 0.28].reduce((sum, at, i) => sum + (t < at ? 0 : Math.sin(TAU * [1568, 1976, 2349, 3136, 3951][i] * (t - at)) * Math.exp(-(t - at) * 6.5)), 0));
console.log("12 sounds in public/sfx");
