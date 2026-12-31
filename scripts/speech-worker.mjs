/**
 * Hears a recording on this computer. Runs as its own process so the model's memory, over a
 * gigabyte for the accurate one, is given back the moment it is done.
 *
 *   node scripts/speech-worker.mjs '{"wav":"…","dir":"…","threads":4}'
 *
 * Writes one JSON object on each line: {progress}, then {words}, or {error}.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const say = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const RATE = 16000;
/** The model hears best in stretches of up to this long, cut where the talking stops. */
const LONGEST = 24 * RATE;
const LOOK_BACK = 7 * RATE;
const HOP = 160;

/** 16-bit mono samples of a WAV file, without copying the whole recording again. */
function readWav(file) {
  const raw = readFileSync(file);
  // From part to part, the way the format says. The word "data" can be in a title as well.
  let data = 12;
  while (data + 8 <= raw.length && raw.toString("latin1", data, data + 4) !== "data") { const size = raw.readUInt32LE(data + 4); data += 8 + size + (size % 2); }
  data += 8;
  if (data > raw.length || raw.readUInt32LE(24) !== RATE || raw.readUInt16LE(22) !== 1) throw new Error("Expected a 16 kHz mono WAV file");
  const length = Math.floor((raw.length - data) / 2);
  return raw.byteOffset % 2 === data % 2 ? new Int16Array(raw.buffer, raw.byteOffset + data, length) : new Int16Array(raw.buffer.slice(raw.byteOffset + data, raw.byteOffset + data + length * 2));
}

function openRecognizer(sherpa, dir, threads) {
  const file = (...names) => names.map((name) => path.join(dir, name)).find((name) => existsSync(name));
  const [encoder, decoder, joiner] = [file("encoder.int8.onnx"), file("decoder.int8.onnx", "decoder.onnx"), file("joiner.int8.onnx", "joiner.onnx")];
  if (!encoder || !decoder || !joiner) throw new Error("The speech model is incomplete. Remove it in Settings and download it again.");
  return new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: RATE, featureDim: 80 },
    modelConfig: { transducer: { encoder, decoder, joiner }, modelType: "nemo_transducer", tokens: path.join(dir, "tokens.txt"), numThreads: threads, provider: "cpu", debug: 0 },
  });
}

const { wav, dir, threads = 4 } = JSON.parse(process.argv[2]);
try {
  const { default: sherpa } = await import("sherpa-onnx-node");
  const pcm = readWav(wav);
  const recognizer = openRecognizer(sherpa, dir, threads);

  /** Words in a stretch of the recording, in seconds from its start. */
  const hear = (from, to) => {
    const samples = new Float32Array(to - from);
    for (let i = from; i < to; i++) samples[i - from] = pcm[i] / 32768;
    const stream = recognizer.createStream();
    stream.acceptWaveform({ sampleRate: RATE, samples });
    recognizer.decode(stream);
    const { tokens, timestamps, durations } = recognizer.getResult(stream);
    const words = [];
    tokens.forEach((token, i) => {
      const start = from / RATE + timestamps[i];
      const end = start + (durations?.[i] ?? 0.08);
      if (/^[ ▁]/.test(token) || words.length === 0) words.push({ word: token.replace(/^[ ▁]+/, ""), start, end });
      else {
        const last = words.at(-1);
        last.word += token;
        // Punctuation is written after the word but takes no time to say.
        if (/[\p{L}\p{N}]/u.test(token)) last.end = end;
      }
    });
    return words.filter((w) => /[\p{L}\p{N}]/u.test(w.word));
  };

  const energy = (from, to) => {
    let sum = 0;
    let count = 0;
    for (let i = Math.max(0, from); i < Math.min(pcm.length, to); i += 4) {
      sum += (pcm[i] / 32768) ** 2;
      count += 1;
    }
    return Math.sqrt(sum / Math.max(1, count));
  };

  /** The quietest moment in the last few seconds before a limit. */
  const pauseBefore = (limit, earliest) => {
    let best = limit;
    let low = Infinity;
    for (let i = Math.max(earliest, limit - LOOK_BACK); i < limit; i += HOP) {
      const level = energy(i, i + HOP * 4);
      if (level < low) {
        low = level;
        best = i + HOP * 2;
      }
    }
    return best;
  };

  const words = [];
  for (let at = 0; at < pcm.length; ) {
    const end = at + LONGEST >= pcm.length ? pcm.length : pauseBefore(at + LONGEST, at + RATE);
    // Digital silence has nothing in it, and the model sometimes imagines words there.
    if (energy(at, end) > 0.0004) words.push(...hear(at, end));
    at = end;
    say({ progress: at / pcm.length });
  }

  /*
   * Once in a while the model skips a sentence it hears perfectly well when the recording is
   * cut in another place. Wherever nobody seems to speak for a while but the sound is as loud
   * as speech, that stretch is played to it again with different surroundings.
   */
  const spoken = words.map((w) => energy(Math.round(w.start * RATE), Math.round(w.end * RATE))).sort((a, b) => a - b);
  const typical = spoken[Math.floor(spoken.length / 2)] ?? 0;
  const holes = [];
  let from = 0;
  for (const w of [...words, { start: pcm.length / RATE, end: 0 }]) {
    if (w.start - from > 1.8 && energy(Math.round(from * RATE), Math.round(w.start * RATE)) > typical * 0.3) holes.push([from, w.start]);
    from = Math.max(from, w.end);
  }
  const plain = (w) => w.word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
  /** Drops words at either end of a second hearing that are already there from the first. */
  const withoutEcho = (found, start, end) => {
    const sorted = [...words].sort((a, b) => a.start - b.start);
    const before = sorted.filter((w) => w.end <= start + 0.05).slice(-4).map(plain);
    const after = sorted.filter((w) => w.start >= end - 0.05).slice(0, 4).map(plain);
    const said = found.map(plain);
    for (let n = Math.min(4, said.length); n > 0; n--) {
      if (before.slice(-n).join(" ") === said.slice(0, n).join(" ") && found[n - 1].start - start < 1.2) return withoutEcho(found.slice(n), start, end);
      if (after.slice(0, n).join(" ") === said.slice(-n).join(" ") && end - found[found.length - n].end < 1.2) return withoutEcho(found.slice(0, -n), start, end);
    }
    return found;
  };
  for (const [start, end] of holes) {
    let best = [];
    for (const lead of [0.5, 3]) {
      const found = hear(Math.max(0, Math.round((start - lead) * RATE)), Math.min(pcm.length, Math.round((end + lead) * RATE)));
      const inside = found.filter((w) => w.start >= start - 0.05 && w.end <= end + 0.15);
      if (inside.length > best.length) best = inside;
      if (best.length > (end - start) * 1.2) break;
    }
    words.push(...withoutEcho(best, start, end));
  }

  words.sort((a, b) => a.start - b.start);
  say({ words: words.map((w, i) => ({ word: w.word, start: Number(w.start.toFixed(3)), end: Number(Math.min(Math.max(w.end, w.start + 0.04), Math.max(words[i + 1]?.start ?? Infinity, w.start + 0.04)).toFixed(3)) })) });
} catch (error) {
  say({ error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
}
