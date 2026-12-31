import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { Measured, Reference } from "../../types/direction";
import { measureShots, TINY, TINY_BYTES, type Stretch } from "../direction/shots";
import { barsOf, groundOf, isFlat, LetterFinder, mostVaried, paintedColours, paletteOf, shrink, toneOf, withoutBars, type Still } from "../direction/stills";
import { DATA_DIR, ensureDir, MEDIA_ROUTE, UPLOAD_DIR } from "./media";
import { eachPiece, runMediaTool } from "./media-tool";
import { NO_TAGS, soundStart } from "./speech/wav";

/** A longer video is looked at in three places: how it opens, how it goes on, and how it ends. */
const SEEN_SECONDS = 180;
/** Stills taken for every second. */
const STILLS = 2;
const STILL_SIZE = 640;
/** Stills kept for the board, and given to a model to look at. */
const KEPT = 12;
const SHOWN = 32;

export interface Watched {
  reference: Pick<Reference, "width" | "height" | "frames" | "measured">;
  /** Pictures for whoever looks at it, in order, as JPEG. */
  pictures: { at?: number; data: Buffer }[];
}

const round = (value: number, digits = 2) => Number(value.toFixed(digits));

async function rgbOf(data: Buffer, at?: number): Promise<Still> {
  const { data: pixels, info } = await sharp(data).rotate().flatten({ background: "#ffffff" }).toColourspace("srgb").resize({ width: STILL_SIZE, height: STILL_SIZE, fit: "inside", withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.length), width: info.width, height: info.height, ...(at !== undefined && { at }) };
}

/** Stores a still like any other picture of the app, and gives back its address. */
async function store(data: Buffer): Promise<string> {
  await ensureDir(UPLOAD_DIR);
  const name = `${randomUUID()}.jpg`;
  await writeFile(path.join(/* turbopackIgnore: true */ UPLOAD_DIR, name), data);
  return `${MEDIA_ROUTE}${name}`;
}

async function facts(file: string, signal?: AbortSignal): Promise<{ seconds: number; width: number; height: number; sound: boolean }> {
  const text = (await runMediaTool("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,duration:stream_side_data=rotation", "-of", "json", file], signal)).toString();
  const { format, streams = [] } = JSON.parse(text) as { format?: { duration?: string }; streams?: { codec_type?: string; width?: number; height?: number; duration?: string; side_data_list?: { rotation?: number }[] }[] };
  const video = streams.find((s) => s.codec_type === "video");
  if (!video?.width || !video.height) throw new Error("There is no picture in that file.");
  const turned = Math.abs(video.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0) % 180 === 90;
  return { seconds: Number.parseFloat(format?.duration ?? video.duration ?? "0") || 0, width: turned ? video.height : video.width, height: turned ? video.width : video.height, sound: streams.some((s) => s.codec_type === "audio") };
}

const stretchesFor = (seconds: number): [number, number][] =>
  seconds <= SEEN_SECONDS ? [[0, seconds]] : [0, seconds * 0.5 - SEEN_SECONDS / 6, seconds - SEEN_SECONDS / 3].map((from) => [from, SEEN_SECONDS / 3]);

/** How loud it is when someone talks, and in between. */
async function hear(file: string, stretches: [number, number][], signal?: AbortSignal): Promise<Measured["sound"]> {
  const rate = 16_000;
  const step = rate / 20;
  const levels: number[] = [];
  for (const [from, length] of stretches) {
    const pcm = await runMediaTool("ffmpeg", ["-v", "error", "-ss", String(from), "-t", String(length), "-i", file, "-map", "0:a:0", "-vn", "-ac", "1", "-ar", String(rate), "-c:a", "pcm_s16le", ...NO_TAGS, "-f", "wav", "pipe:1"], signal);
    const start = soundStart(pcm);
    if (start === null) return undefined;
    const samples = new Int16Array(pcm.buffer.slice(pcm.byteOffset + start, pcm.byteOffset + start + ((pcm.length - start) >> 1) * 2));
    for (let i = 0; i + step <= samples.length; i += step) {
      let sum = 0;
      for (let j = i; j < i + step; j++) sum += samples[j] * samples[j];
      levels.push(10 * Math.log10(sum / step / 32768 ** 2 + 1e-9));
    }
  }
  if (levels.length < 40) return undefined;
  levels.sort((a, b) => a - b);
  const at = (share: number) => levels[Math.floor((levels.length - 1) * share)];
  const [voice, between] = [round(at(0.85), 1), round(at(0.08), 1)];
  // A room is quiet between words. With music under it, the gaps never get far below the voice.
  return { voice, between, bed: voice > -45 && voice - between < 26 && between > -50 };
}

/** Watches a video once and measures everything that can be measured without understanding it. */
export async function watchVideo(file: string, { onShare, signal }: { onShare?: (share: number) => void; signal?: AbortSignal } = {}): Promise<Watched> {
  const { seconds, width, height, sound } = await facts(file, signal);
  if (seconds < 0.5) throw new Error("That video is too short to learn anything from.");
  const stretches = stretchesFor(seconds);
  const folder = path.join(/* turbopackIgnore: true */ DATA_DIR, "tmp", `watch-${randomUUID()}`);
  await mkdir(folder, { recursive: true });
  try {
    const hearing = sound ? hear(file, stretches, signal).catch(() => undefined) : Promise.resolve(undefined);
    const seen: Stretch[] = [];
    const total = stretches.reduce((sum, [, length]) => sum + length, 0) * TINY.fps;
    let done = 0;
    for (const [k, [from, length]] of stretches.entries()) {
      const pictures = new Uint8Array(Math.ceil(length * TINY.fps + 2) * TINY_BYTES);
      let count = 0;
      await eachPiece([
        "-y", "-v", "error", "-ss", String(from), "-t", String(length), "-i", file,
        "-map", "0:v:0", "-an", "-vf", `scale=${STILL_SIZE}:${STILL_SIZE}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=area`, "-r", String(STILLS), "-fps_mode", "cfr", "-pix_fmt", "yuvj420p", "-q:v", "3", "-c:v", "mjpeg", "-f", "image2", path.join(folder, `${k}-%05d.jpg`),
        "-map", "0:v:0", "-an", "-vf", `scale=${TINY.width}:${TINY.height}:flags=area`, "-r", String(TINY.fps), "-fps_mode", "cfr", "-pix_fmt", "yuv444p", "-c:v", "rawvideo", "-f", "image2pipe", "pipe:1",
      ], TINY_BYTES, (picture) => {
        if ((count + 1) * TINY_BYTES > pictures.length) return;
        pictures.set(picture, count * TINY_BYTES);
        count += 1;
        done += 1;
        if (done % 60 === 0) onShare?.(Math.min(0.99, done / total));
      }, signal);
      seen.push({ from, pictures, count });
    }
    if (seen.every((s) => s.count < 2)) throw new Error("That video could not be read.");
    const cut = measureShots(seen);

    const names = (await readdir(folder)).filter((name) => name.endsWith(".jpg")).sort();
    const letters = new LetterFinder();
    const small: { name: string; at: number; still: Still }[] = [];
    for (const name of names) {
      signal?.throwIfAborted();
      const at = round(stretches[Number(name[0])][0] + (Number(name.slice(2, 7)) - 1) / STILLS);
      const still = await rgbOf(await readFile(path.join(folder, name)), at);
      letters.add(still, cut.shots.some((shot) => shot.by && shot.at > at - 1 / STILLS - 0.05 && shot.at <= at + 0.05));
      small.push({ name, at, still: shrink(still, 96) });
    }
    const bars = barsOf(small.map((s) => s.still));
    const clear = small.map((s) => ({ ...s, still: withoutBars(s.still, bars) }));
    const flat = clear.filter((s) => isFlat(s.still));
    const filmed = clear.filter((s) => !flat.includes(s));
    const captions = letters.result();
    const measured: Measured = {
      seconds: round(seconds, 1),
      ...cut,
      tone: toneOf((filmed.length > 0 ? filmed : clear).map((s) => s.still)),
      palette: paletteOf(mostVaried(clear, (s) => s.still, 60).map((s) => s.still)),
      painted: paintedColours(clear.map((s) => s.still)),
      flat: round(flat.length / Math.max(1, clear.length)),
      ...(flat.length > 0 && { ground: usualGround(flat.map((s) => s.still)) }),
      ...(captions && { captions }),
      ...(bars > 0 && { bars }),
    };
    const heard = await hearing;
    if (heard) measured.sound = heard;

    // A still in the middle of a change shows neither of the two pictures.
    const settled = clear.filter((s) => !cut.shots.some((shot) => shot.by && Math.abs(shot.at - s.at) < 0.2));
    const good = settled.length >= KEPT ? settled : clear;
    const read = async (list: typeof clear) => Promise.all(list.map(async (s) => ({ at: s.at, data: await readFile(path.join(folder, s.name)) })));
    const frames = await Promise.all((await read(mostVaried(good, (s) => s.still, KEPT))).map(async (s) => ({ at: s.at, src: await store(s.data) })));
    return { reference: { width, height, frames, measured }, pictures: await read(mostVaried(good, (s) => s.still, SHOWN)) };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

function usualGround(stills: Still[]): string {
  const counts = new Map<string, number>();
  const near = (a: string, b: string) => [1, 3, 5].every((i) => Math.abs(Number.parseInt(a.slice(i, i + 2), 16) - Number.parseInt(b.slice(i, i + 2), 16)) < 14);
  for (const { hex } of stills.map(groundOf)) {
    const known = [...counts.keys()].find((k) => near(k, hex)) ?? hex;
    counts.set(known, (counts.get(known) ?? 0) + 1);
  }
  return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

/** Looks at one picture: a frame, a thumbnail, a page of a brand book. */
export async function watchPicture(file: string): Promise<Watched> {
  const data = await sharp(file, { limitInputPixels: 80_000_000 }).rotate().flatten({ background: "#ffffff" }).resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true });
  const still = await rgbOf(data.data);
  const little = shrink(still, 160);
  const flat = isFlat(little);
  const measured: Measured = { shots: [], tone: toneOf([little]), palette: paletteOf([little]), painted: paintedColours([little]), flat: flat ? 1 : 0, ...(flat && { ground: groundOf(little).hex }) };
  return { reference: { width: data.info.width, height: data.info.height, frames: [{ src: await store(await sharp(data.data).resize({ width: 960, height: 960, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer()) }], measured }, pictures: [{ data: data.data }] };
}

/** Pictures side by side on one sheet, read like a page: left to right, then down. */
export async function sheetOf(pictures: { at?: number; data: Buffer }[], columns: number, cell: number): Promise<Buffer> {
  const first = await sharp(pictures[0].data).metadata();
  const ratio = (first.height ?? 9) / (first.width ?? 16);
  const [w, h, gap] = [cell, Math.round(cell * ratio), 8];
  const rows = Math.ceil(pictures.length / columns);
  const tiles = await Promise.all(pictures.map(async ({ data }, i) => ({ input: await sharp(data).resize({ width: w, height: h, fit: "contain", background: "#000000" }).toBuffer(), left: (i % columns) * (w + gap), top: Math.floor(i / columns) * (h + gap) })));
  return sharp({ create: { width: columns * (w + gap) - gap, height: rows * (h + gap) - gap, channels: 3, background: "#ffffff" } }).composite(tiles).jpeg({ quality: 84 }).toBuffer();
}
