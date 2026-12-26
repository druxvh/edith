import type { Rgb } from "./define";

/**
 * Building blocks for SVG filters, as text. Everything is worked out from numbers, with no image
 * to load, so a frame looks the same in the preview and in every export.
 */
export const n = (value: number, digits = 3): string => String(Number(value.toFixed(digits)));
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** `#abc`, `#aabbcc`, `rgb(…)` or `rgba(…)` as numbers from 0 to 1. */
export function parseColor(color: string): Rgb {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(color);
  if (short) return [1, 2, 3].map((i) => parseInt(short[i] + short[i], 16) / 255) as Rgb;
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(color);
  if (long) return [1, 2, 3].map((i) => parseInt(long[i], 16) / 255) as Rgb;
  const parts = /rgba?\(([^)]+)\)/i.exec(color)?.[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
  return parts?.length === 3 && parts.every(Number.isFinite) ? (parts.map((p) => clamp01(p / 255)) as Rgb) : [0.5, 0.5, 0.5];
}

export const LUMA: Rgb = [0.2126, 0.7152, 0.0722];

type Io = { in?: string; result?: string };
const io = ({ in: from, result }: Io) => `${from ? ` in="${from}"` : ""}${result ? ` result="${result}"` : ""}`;

/** Rows of red, green, blue and alpha, each made from the four channels and a constant. */
export const matrix = (rows: number[], names: Io = {}) => `<feColorMatrix${io(names)} type="matrix" values="${rows.map((v) => n(v, 4)).join(" ")}"/>`;

/** Brightness in all three channels. `gain` and `lift` stretch it around the middle. */
export const luminance = (names: Io = {}, contrast = 1, weights: Rgb = LUMA) => {
  const row = [...weights.map((w) => w * contrast), 0, (1 - contrast) / 2];
  return matrix([...row, ...row, ...row, 0, 0, 0, 1, 0], names);
};

/** Colours from dark to light, laid over the brightness of what comes in. */
export const gradient = (stops: Rgb[], names: Io = {}) =>
  `<feComponentTransfer${io(names)}>${(["R", "G", "B"] as const).map((c, i) => `<feFunc${c} type="table" tableValues="${stops.map((s) => n(s[i])).join(" ")}"/>`).join("")}</feComponentTransfer>`;

/** Makes a value jump from 0 to 1 at `level`. A softness of 0 is a hard edge. */
export const step = (level: number, softness: number, names: Io = {}, channels: ("R" | "G" | "B" | "A")[] = ["R", "G", "B"]) => {
  const slope = 1 / Math.max(0.012, softness);
  return `<feComponentTransfer${io(names)}>${channels.map((c) => `<feFunc${c} type="linear" slope="${n(slope)}" intercept="${n(0.5 - level * slope)}"/>`).join("")}</feComponentTransfer>`;
};

export const blur = (x: number, y = x, names: Io = {}) => `<feGaussianBlur${io(names)} stdDeviation="${n(Math.max(0, x), 2)}${y === x ? "" : ` ${n(Math.max(0, y), 2)}`}"/>`;
export const flood = (color: string, opacity = 1, result?: string, box?: [x: number, y: number, w: number, h: number]) =>
  `<feFlood${box ? ` x="${n(box[0], 2)}" y="${n(box[1], 2)}" width="${n(box[2], 2)}" height="${n(box[3], 2)}"` : ""} flood-color="${color}" flood-opacity="${n(opacity)}"${result ? ` result="${result}"` : ""}/>`;
export const merge = (...parts: string[]) => `<feMerge>${parts.map((p) => `<feMergeNode in="${p}"/>`).join("")}</feMerge>`;
export const inside = (what: string, where: string, result?: string) => `<feComposite in="${what}" in2="${where}" operator="in"${result ? ` result="${result}"` : ""}/>`;

/** Lays the finished effect over the untouched picture at a strength, as the last step of a filter. */
export const fadeIn = (k: number, from: string) => (k >= 0.999 ? `<feMerge><feMergeNode in="${from}"/></feMerge>` : `<feComposite in="${from}" in2="SourceGraphic" operator="arithmetic" k1="0" k2="${n(k)}" k3="${n(1 - k)}" k4="0"/>`);

const invert = (from: string, result: string) => `<feComponentTransfer in="${from}" result="${result}">${["R", "G", "B"].map((c) => `<feFunc${c} type="table" tableValues="1 0"/>`).join("")}</feComponentTransfer>`;
/**
 * `a × ka + b × kb + add` for two opaque pictures. The filter does the same sum on opacity and then
 * holds colours below it, so a plain subtraction would come out black. Taking away is done by
 * adding the negative instead, and what opacity is left is put back at the end.
 */
export const sum = (a: string, ka: number, b: string, kb: number, add: number, result?: string): string => {
  const flips: string[] = [];
  const side = (name: string, k: number) => {
    if (k >= 0) return name;
    const flipped = `${name}-neg`;
    flips.push(invert(name, flipped));
    return flipped;
  };
  const [from, to] = [side(a, ka), side(b, kb)];
  const [x, y] = [Math.abs(ka), Math.abs(kb)];
  const rest = add - (ka < 0 ? x : 0) - (kb < 0 ? y : 0);
  const solid = x + y + rest;
  const body = `<feComposite in="${from}" in2="${to}" operator="arithmetic" k1="0" k2="${n(x)}" k3="${n(y)}" k4="${n(rest)}"${solid >= 1 && result ? ` result="${result}"` : ""}/>`;
  return `${flips.join("")}${body}${solid >= 1 ? "" : matrix([solid, 0, 0, 0, 0, 0, solid, 0, 0, 0, 0, 0, solid, 0, 0, 0, 0, 0, 0, 1], { result })}`;
};

/** Moves pixels by the red and green of a map, where a half means staying put. */
export const displace = (map: string, scale: number, names: Io = {}, axes: "RG" | "RR" | "GR" = "RG") => {
  const [x, y] = { RG: ["R", "G"], RR: ["R", "B"], GR: ["B", "R"] }[axes];
  return `<feDisplacementMap in="${names.in ?? "SourceGraphic"}" in2="${map}" scale="${n(scale, 2)}" xChannelSelector="${x}" yChannelSelector="${y}"${names.result ? ` result="${names.result}"` : ""}/>`;
};

/** Displacement copies whole pixels, which leaves edges jagged. A blur of half a screen pixel takes that away. */
export const smoothJags = (screen: number, result?: string) => blur(0.55 / screen, 0.55 / screen, { result });

/**
 * Rounds a pattern's step to whole screen pixels, and keeps it large enough to be told apart. A
 * step that falls between pixels shows as broad false stripes in a small preview.
 */
export const legible = (size: number, screen: number, least: number): number => Math.max(least, Math.round(size * screen)) / screen;

/**
 * A mosaic: one patch from the middle of every block, taken from a blurred copy so that it is
 * close to the average of the block, and then grown to fill it. A graphic keeps soft blocks
 * where only a part of one is covered.
 */
export const mosaic = (size: number, screen: number, names: Io & { graphic?: boolean } = {}) => {
  const block = legible(size, screen, 3);
  // In whole screen pixels, and two of them at least, or a small preview would lose the patch.
  const across = Math.round(block * screen);
  const wide = Math.min(across - 1, Math.max(2, Math.round(across * 0.28)));
  const first = Math.floor((across - wide) / 2);
  const reach = Math.max(first, across - wide - first) + 0.75;
  const from = names.in ?? "SourceGraphic";
  const average = names.graphic ? blur(block * 0.3, block * 0.3, { in: from, result: "mosaic-soft" }) : softened(block * 0.3, from, "mosaic-soft");
  return `${average}${flood("#000", 1, "mosaic-patch", [first / screen, first / screen, wide / screen, wide / screen])}<feComposite in="mosaic-patch" in2="mosaic-patch" x="0" y="0" width="${n(block, 2)}" height="${n(block, 2)}"/><feTile result="mosaic-grid"/><feComposite in="mosaic-soft" in2="mosaic-grid" operator="in"/><feComponentTransfer><feFuncA type="linear" slope="${names.graphic ? 1 : 40}"/></feComponentTransfer><feMorphology operator="dilate" radius="${n(reach / screen, 2)}"${names.result ? ` result="${names.result}"` : ""}/>`;
};

/** The step of a halftone screen: an even number of screen pixels, so that dark and light squares are the same size. */
export const dotCell = (size: number, screen: number): number => legible(size / 2, screen, 3) * 2;

/**
 * Soft hills and hollows on a lattice turned by 45 degrees: a chess board, blurred until its
 * squares are round. Cut where a picture is brighter than it, they become halftone dots that
 * grow with the shade and turn into holes in the dark parts.
 */
export const dotScreen = (cell: number, result: string) => {
  const half = cell / 2;
  return `${flood("#000", 1, "b0", [0, 0, cell, cell])}${flood("#fff", 1, "b1", [0, 0, half, half])}${flood("#fff", 1, "b2", [half, half, half, half])}<feMerge x="0" y="0" width="${n(cell, 2)}" height="${n(cell, 2)}" result="cell"><feMergeNode in="b0"/><feMergeNode in="b1"/><feMergeNode in="b2"/></feMerge><feTile in="cell"/>${blur(cell * 0.16)}${matrix([1.55, 0, 0, 0, -0.275, 1.55, 0, 0, 0, -0.275, 1.55, 0, 0, 0, -0.275, 0, 0, 0, 0, 1], { result })}`;
};
/** Dots where `tone` is darker than the screen. Edges stay a little soft, by as much as one pixel of the screen needs. */
export const dots = (tone: string, screenName: string, cell: number, screen: number, lift: number, result: string) => `${sum(tone, 1, screenName, -0.94, 0.47 + lift, `${result}-cut`)}${step(0.5, Math.min(0.6, 2.6 / (cell * screen)), { in: `${result}-cut`, result })}`;

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** The classic four by four dither pattern, one cell to a pixel of the given size. */
export const ditherScreen = (pixel: number, result: string) => {
  const cells = BAYER4.map((level, i) => {
    const grey = Math.round(((level + 0.5) / 16) * 255);
    return flood(`rgb(${grey},${grey},${grey})`, 1, `d${i}`, [(i % 4) * pixel, Math.floor(i / 4) * pixel, pixel + 0.4, pixel + 0.4]);
  }).join("");
  const side = n(pixel * 4, 2);
  return `${cells}<feMerge x="0" y="0" width="${side}" height="${side}" result="tile">${BAYER4.map((_, i) => `<feMergeNode in="d${i}"/>`).join("")}</feMerge><feTile in="tile" result="${result}"/>`;
};

/** A map that swings from side to side along one axis, for waves. `phase` moves it without a seam. */
export const waveMap = (length: number, phase: number, upright: boolean, extent: number, result: string) => {
  const parts = 16;
  const size = length / parts;
  const strips = Array.from({ length: parts }, (_, i) => {
    const level = Math.round((0.5 + 0.5 * Math.sin(((i + 0.5) / parts) * Math.PI * 2 + phase)) * 255);
    return flood(`rgb(${level},128,${level})`, 1, `w${i}`, upright ? [i * size, 0, size + 0.4, extent] : [0, i * size, extent, size + 0.4]);
  }).join("");
  const box = upright ? `width="${n(length, 2)}" height="${n(extent, 0)}"` : `width="${n(extent, 0)}" height="${n(length, 2)}"`;
  return `${strips}<feMerge x="0" y="0" ${box} result="wave">${Array.from({ length: parts }, (_, i) => `<feMergeNode in="w${i}"/>`).join("")}</feMerge><feTile in="wave"/>${upright ? blur(size * 0.7, 0) : blur(0, size * 0.7)}${matrix([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1], { result })}`;
};

/** Ribs of glass: a map that restarts at every rib, so each one bends its own strip. */
export const ribMap = (rib: number, upright: boolean, extent: number, result: string) => {
  const parts = 12;
  const strips = Array.from({ length: parts }, (_, i) => {
    const level = Math.round((1 - (i + 0.5) / parts) * 255);
    const at = (i * rib) / parts;
    const wide = rib / parts + 0.3;
    return flood(upright ? `rgb(${level},128,128)` : `rgb(128,${level},128)`, 1, `r${i}`, upright ? [at, 0, wide, extent] : [0, at, extent, wide]);
  }).join("");
  const box = upright ? `width="${n(rib, 2)}" height="${n(extent, 0)}"` : `width="${n(extent, 0)}" height="${n(rib, 2)}"`;
  return `${strips}<feMerge x="0" y="0" ${box} result="rib">${Array.from({ length: parts }, (_, i) => `<feMergeNode in="r${i}"/>`).join("")}</feMerge><feTile in="rib" result="${result}"/>`;
};

/**
 * Noise that drifts without scrolling: the three channels of one pattern are mixed in a
 * proportion that turns with time, so it never repeats within a clip and never jumps.
 */
export const livingNoise = (frequency: [number, number], turn: number, result: string, seed = 3, octaves = 2) => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const [c2, s2] = [Math.cos(turn * 0.83 + 1.7), Math.sin(turn * 0.83 + 1.7)];
  // Around a half, so that no movement is the average.
  return `<feTurbulence type="fractalNoise" baseFrequency="${frequency.map((f) => n(f, 5)).join(" ")}" numOctaves="${octaves}" seed="${seed}"/>${matrix([c, s, 0, 0, 0.5 - (c + s) / 2, 0, c2, s2, 0, 0.5 - (c2 + s2) / 2, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1], { result })}`;
};

/** Splits the red and blue channels apart. `hold` keeps the picture's own edge where a channel has moved away from it. */
export const channelSplit = (dx: number, dy: number, hold: boolean, names: Io = {}) => {
  const from = names.in ?? "SourceGraphic";
  const channel = (row: number[], name: string, x: number, y: number) => `${matrix([...row, 0, 0, 0, 1, 0], { in: from, result: `${name}0` })}<feOffset in="${name}0" dx="${n(x, 2)}" dy="${n(y, 2)}" result="${name}"/>${hold ? `<feMerge result="${name}"><feMergeNode in="${name}0"/><feMergeNode in="${name}"/></feMerge>` : ""}`;
  return `${channel([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], "cr", dx, dy)}${matrix([0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0], { in: from, result: "cg" })}${channel([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], "cb", -dx, -dy)}<feBlend in="cr" in2="cg" mode="screen" result="crg"/><feBlend in="crg" in2="cb" mode="screen"${names.result ? ` result="${names.result}"` : ""}/>`;
};

/** A blur with the picture itself behind it, so the edges of the frame do not go dark or see-through. */
export const softened = (radius: number, from: string, result: string) => `${blur(radius, radius, { in: from, result: `${result}-b` })}<feMerge result="${result}"><feMergeNode in="${from}"/><feMergeNode in="${result}-b"/></feMerge>`;

/**
 * Lines where the picture changes, white on black: the difference between two blurs, taken both
 * ways round. Their width is in pixels of the video, so an export has the same lines as the preview.
 */
export const edges = (strength: number, width: number, names: Io = {}) => {
  const g = strength * 5;
  return `${luminance({ in: names.in ?? "SourceGraphic", result: "e-l" })}${blur(width * 0.45, width * 0.45, { in: "e-l", result: "e-near" })}${blur(width * 1.15, width * 1.15, { in: "e-l", result: "e-far" })}${sum("e-near", g, "e-far", -g, -0.05, "e-up")}${sum("e-near", -g, "e-far", g, -0.05, "e-down")}${sum("e-up", 1, "e-down", 1, 0, names.result)}`;
};

/** Sharpens by taking away some of the picture's own blur. */
export const unsharp = (strength: number, radius: number, names: Io = {}) => {
  const from = names.in ?? "SourceGraphic";
  return `${softened(radius, from, "u-soft")}<feComposite in="${from}" in2="u-soft" operator="arithmetic" k1="0" k2="${n(1 + strength)}" k3="${n(-strength)}" k4="0"${names.result ? ` result="${names.result}"` : ""}/>`;
};

/** A few flat steps of light with the hues left as they are, like cel paint. */
export const flatTones = (levels: number, vivid: number, smooth: number, result: string) => {
  const values = Array.from({ length: levels }, (_, i) => n(0.05 + (i / (levels - 1)) * 0.95)).join(" ");
  return `${softened(smooth, "SourceGraphic", "t-soft")}${luminance({ in: "t-soft" })}<feComponentTransfer result="t-steps">${["R", "G", "B"].map((c) => `<feFunc${c} type="discrete" tableValues="${values}"/>`).join("")}</feComponentTransfer>${softened(smooth * 1.5, "SourceGraphic", "t-wash")}<feColorMatrix type="saturate" values="${n(vivid)}" result="t-hue"/><feBlend in="t-steps" in2="t-hue" mode="luminosity" result="${result}"/>`;
};

/** Cuts a pattern that fills the whole box to the shape of the graphic it is on. A picture fills its box already. */
export const ownShape = (graphic: boolean, name: string) => (graphic ? `<feComposite in="${name}" in2="SourceAlpha" operator="in" result="${name}"/>` : "");

/** The solid parts of a graphic, without the soft shadow it may already have. */
export const solidShape = (solid: boolean, result: string) => step(solid ? 0.62 : 0.12, 0.2, { in: "SourceAlpha", result }, ["A"]);
