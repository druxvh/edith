import type { Measured, Tone } from "../../types/direction";

/**
 * What stills say about a video: its colours, the ground its graphics stand on, black bars, and lettering
 * that comes and goes while people talk.
 */
export interface Still { /** Red, green and blue, one pixel after another. */ data: Uint8Array; width: number; height: number; at?: number }

const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const hexOf = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const round = (value: number, digits = 3) => Number(value.toFixed(digits));

/** A smaller copy with every pixel the average of what it covers. */
export function shrink({ data, width, height, at }: Still, longest: number): Still {
  const k = Math.max(1, Math.max(width, height) / longest);
  const [w, h] = [Math.max(1, Math.round(width / k)), Math.max(1, Math.round(height / k))];
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const [y0, y1] = [Math.floor((y * height) / h), Math.max(Math.floor((y * height) / h) + 1, Math.floor(((y + 1) * height) / h))];
    for (let x = 0; x < w; x++) {
      const [x0, x1] = [Math.floor((x * width) / w), Math.max(Math.floor((x * width) / w) + 1, Math.floor(((x + 1) * width) / w))];
      let [r, g, b, n] = [0, 0, 0, 0];
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const p = (j * width + i) * 3; r += data[p]; g += data[p + 1]; b += data[p + 2]; n += 1; }
      const q = (y * w + x) * 3;
      out[q] = r / n; out[q + 1] = g / n; out[q + 2] = b / n;
    }
  }
  return { data: out, width: w, height: h, ...(at !== undefined && { at }) };
}

/** Rows that are black at the top and the bottom, as a share of the height on each side. */
export function barsOf(stills: Still[]): number {
  if (stills.length === 0) return 0;
  const shares = stills.map(({ data, width, height }) => {
    const black = (y: number) => { let bright = 0; for (let x = 0; x < width; x++) { const p = (y * width + x) * 3; if (luma(data[p], data[p + 1], data[p + 2]) > 22) bright += 1; } return bright < width * 0.02; };
    let [top, bottom] = [0, 0];
    while (top < height * 0.3 && black(top)) top += 1;
    while (bottom < height * 0.3 && black(height - 1 - bottom)) bottom += 1;
    return Math.min(top, bottom) / height;
  }).sort((a, b) => a - b);
  // Nearly every picture has them, or they are just a dark moment.
  const usual = shares[Math.floor(shares.length * 0.2)];
  return usual > 0.03 && usual < 0.3 ? round(usual) : 0;
}
export function withoutBars(still: Still, bars: number): Still {
  if (bars <= 0) return still;
  const cut = Math.ceil(still.height * bars);
  const height = still.height - cut * 2;
  return { ...still, height, data: still.data.subarray(cut * still.width * 3, (cut + height) * still.width * 3) };
}

/** The colour most of a picture stands on, and how much of it that is. */
export function groundOf({ data, width, height }: Still): { hex: string; share: number } {
  const bins = new Map<number, [number, number, number, number]>();
  const pixels = width * height;
  for (let i = 0; i < pixels; i++) {
    const [r, g, b] = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key);
    if (bin) { bin[0] += 1; bin[1] += r; bin[2] += g; bin[3] += b; } else bins.set(key, [1, r, g, b]);
  }
  const [, top] = [...bins].reduce((a, b) => (b[1][0] > a[1][0] ? b : a));
  const [r, g, b] = [top[1] / top[0], top[2] / top[0], top[3] / top[0]];
  let near = 0;
  for (let i = 0; i < pixels; i++) if (Math.abs(data[i * 3] - r) < 13 && Math.abs(data[i * 3 + 1] - g) < 13 && Math.abs(data[i * 3 + 2] - b) < 13) near += 1;
  return { hex: hexOf(r, g, b), share: near / pixels };
}
/** Whether a picture was drawn: most of it is one even colour. A dark room is not. */
export function isFlat(still: Still): boolean {
  const { hex, share } = groundOf(still);
  const dark = Math.max(...[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))) < 34;
  return share > (dark ? 0.8 : 0.46);
}

/** Colour in numbers, over all pictures together. */
export function toneOf(stills: Still[]): Tone {
  const counts = new Float64Array(256);
  let [n, sum, squares, colour, warm, tint] = [0, 0, 0, 0, 0, 0];
  for (const { data } of stills) {
    for (let i = 0; i + 2 < data.length; i += 3) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      const y = luma(r, g, b);
      counts[Math.round(y)] += 1;
      n += 1; sum += y; squares += y * y;
      colour += Math.max(r, g, b) - Math.min(r, g, b);
      warm += r - b;
      tint += (r + b) / 2 - g;
    }
  }
  if (n === 0) return { brightness: 0.5, contrast: 0.5, saturation: 0.3, warmth: 0, tint: 0, blacks: 0, whites: 1 };
  const mean = sum / n;
  const at = (share: number) => { let seen = 0; for (let i = 0; i < 256; i++) { seen += counts[i]; if (seen >= n * share) return i / 255; } return 1; };
  return {
    brightness: round(mean / 255),
    contrast: round(clamp(Math.sqrt(Math.max(0, squares / n - mean * mean)) / 255 / 0.32)),
    saturation: round(clamp(colour / n / 255 / 0.5)),
    warmth: round(clamp(warm / n / 255 / 0.35, -1, 1)),
    tint: round(clamp(tint / n / 255 / 0.15, -1, 1)),
    blacks: round(at(0.02)),
    whites: round(at(0.98)),
  };
}

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */

/** Oklab, in which equal distances look equally far apart. */
function toLab(r: number, g: number, b: number): [number, number, number] {
  const line = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [lr, lg, lb] = [line(r), line(g), line(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const chromaOf = (hex: string): number => { const [, a, b] = toLab(...rgbOf(hex)); return Math.hypot(a, b); };
export const lightnessOf = (hex: string): number => toLab(...rgbOf(hex))[0];
export const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** The colours a set of pictures is made of. Strong ones count for more than their size, because that is how they are seen. */
export function paletteOf(stills: Still[], size = 6): Measured["palette"] {
  const points: { lab: [number, number, number]; rgb: [number, number, number]; weight: number }[] = [];
  const every = Math.max(1, Math.floor(stills.reduce((sum, s) => sum + s.width * s.height, 0) / 6000));
  let k = 0;
  for (const { data } of stills) {
    for (let i = 0; i + 2 < data.length; i += 3) {
      if (k++ % every !== 0) continue;
      const rgb: [number, number, number] = [data[i], data[i + 1], data[i + 2]];
      const lab = toLab(...rgb);
      points.push({ lab, rgb, weight: 1 + Math.hypot(lab[1], lab[2]) * 14 });
    }
  }
  if (points.length === 0) return [];
  const distance = (a: [number, number, number], b: [number, number, number]) => (a[0] - b[0]) ** 2 * 0.6 + (a[1] - b[1]) ** 2 * 3 + (a[2] - b[2]) ** 2 * 3;
  // Starts as far apart as possible, so that a small bright accent is not lost among the greys.
  const centres = [points.reduce((a, b) => (Math.abs(b.lab[0] - 0.5) < Math.abs(a.lab[0] - 0.5) ? b : a)).lab];
  while (centres.length < size) {
    const next = points.reduce((best, p) => { const d = Math.min(...centres.map((c) => distance(c, p.lab))) * p.weight; return d > best.d ? { d, lab: p.lab } : best; }, { d: -1, lab: points[0].lab });
    centres.push(next.lab);
  }
  let groups: number[][] = [];
  for (let round = 0; round < 12; round++) {
    groups = centres.map(() => []);
    points.forEach((p, i) => { let [best, near] = [0, Infinity]; centres.forEach((c, j) => { const d = distance(c, p.lab); if (d < near) [best, near] = [j, d]; }); groups[best].push(i); });
    groups.forEach((group, j) => { if (group.length === 0) return; const total = group.reduce((s, i) => s + points[i].weight, 0); centres[j] = [0, 1, 2].map((c) => group.reduce((s, i) => s + points[i].lab[c] * points[i].weight, 0) / total) as [number, number, number]; });
  }
  return groups
    .map((group, j) => ({ group, middle: centres[j] }))
    .filter(({ group }) => group.length > points.length * 0.004)
    // A real colour from the pictures, not an average nobody ever saw.
    .map(({ group, middle }) => ({ hex: hexOf(...points[group.reduce((a, b) => (distance(points[b].lab, middle) < distance(points[a].lab, middle) ? b : a))].rgb), share: round(group.length / points.length) }))
    .sort((a, b) => b.share - a.share);
}

/** Strong colours that were painted on: even patches of the same colour, again and again. The first is the accent. */
export function paintedColours(stills: Still[]): string[] {
  const bins = new Map<number, { n: number; r: number; g: number; b: number; seen: Set<number> }>();
  stills.forEach(({ data, width, height }, k) => {
    for (let y = 0; y < height - 2; y += 2) {
      for (let x = 0; x < width - 2; x += 2) {
        const p = (y * width + x) * 3;
        const [r, g, b] = [data[p], data[p + 1], data[p + 2]];
        const top = Math.max(r, g, b);
        if (top < 90 || top - Math.min(r, g, b) < top * 0.5) continue;
        const even = [p + 6, p + width * 6].every((q) => Math.abs(data[q] - r) < 7 && Math.abs(data[q + 1] - g) < 7 && Math.abs(data[q + 2] - b) < 7);
        if (!even) continue;
        const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0, seen: new Set<number>() };
        bin.n += 1; bin.r += r; bin.g += g; bin.b += b; bin.seen.add(k);
        bins.set(key, bin);
      }
    }
  });
  const area = stills.reduce((sum, s) => sum + (s.width * s.height) / 4, 0);
  return [...bins.values()].filter((bin) => bin.n > area * 0.0006 && (stills.length < 3 || bin.seen.size > 1)).sort((a, b) => b.n * Math.sqrt(b.seen.size) - a.n * Math.sqrt(a.seen.size)).slice(0, 6).map((bin) => hexOf(bin.r / bin.n, bin.g / bin.n, bin.b / bin.n));
}

/* ------------------------------------------------------------------ */
/* Lettering                                                           */
/* ------------------------------------------------------------------ */

interface Band { top: number; bottom: number }

/** The band of rows in which letters changed from one picture to the next, if there is one. */
function letteringBetween(a: Still, b: Still): Band | null {
  const { width, height } = a;
  if (b.width !== width || b.height !== height) return null;
  const [left, right] = [Math.floor(width * 0.08), Math.ceil(width * 0.92)];
  const y = (s: Still, i: number) => luma(s.data[i * 3], s.data[i * 3 + 1], s.data[i * 3 + 2]);
  const rows = new Float32Array(height);
  let elsewhere = 0;
  for (let row = 0; row < height; row++) {
    let changed = 0;
    for (let x = left; x < right; x++) {
      const i = row * width + x;
      const [p, q] = [y(a, i), y(b, i)];
      if (Math.abs(p - q) < 70) continue;
      // An edge of a letter is steep: from light to dark within two pixels.
      const steep = (s: Still) => Math.max(Math.abs(y(s, i) - y(s, i - 2)), Math.abs(y(s, i) - y(s, i + 2))) > 75;
      if (steep(a) || steep(b)) changed += 1;
    }
    rows[row] = changed / (right - left);
    if (row < height * 0.4) elsewhere += rows[row] / (height * 0.4);
  }
  // When letters seem to change everywhere, the picture itself has changed.
  if (elsewhere > 0.02) return null;
  let best: Band & { sum: number } | null = null;
  for (let row = Math.floor(height * 0.4); row < height; row++) {
    if (rows[row] < 0.02) continue;
    let [end, gap, sum] = [row, 0, 0];
    for (let r = row; r < height && gap < height * 0.02; r++) { if (rows[r] >= 0.02) { end = r; gap = 0; sum += rows[r]; } else gap += 1; }
    if (!best || sum > best.sum) best = { top: row, bottom: end, sum };
    row = end;
  }
  const size = best ? (best.bottom - best.top + 1) / height : 0;
  return best && size > 0.018 && size < 0.3 ? best : null;
}

/** Looks for captions: letters low in the picture that keep changing while the picture behind them stays. */
export class LetterFinder {
  private before: Still | null = null;
  private pairs = 0;
  private bands: { top: number; bottom: number; still: Still }[] = [];
  private kept = 0;

  /** Stills have to come in order, and close to each other. Across a change of shot there is nothing to compare. */
  add(still: Still, newShot = false): void {
    const { before } = this;
    this.before = still;
    if (!before || newShot || (still.at !== undefined && before.at !== undefined && still.at - before.at > 1.2)) return;
    this.pairs += 1;
    const band = letteringBetween(before, still);
    if (!band) return;
    this.kept += 1;
    const cut = { ...still, data: still.data.slice(band.top * still.width * 3, (band.bottom + 1) * still.width * 3), height: band.bottom - band.top + 1 };
    this.bands.push({ top: band.top / still.height, bottom: (band.bottom + 1) / still.height, still: this.bands.length < 60 ? cut : { ...cut, data: new Uint8Array(0) } });
  }

  result(): Measured["captions"] {
    if (this.pairs < 6 || this.bands.length < 4) return undefined;
    const middle = (b: { top: number; bottom: number }) => (b.top + b.bottom) / 2;
    const middles = this.bands.map(middle).sort((a, b) => a - b);
    const usual = middles[Math.floor(middles.length / 2)];
    const steady = this.bands.filter((b) => Math.abs(middle(b) - usual) < 0.07);
    const share = steady.length / this.pairs;
    // Now and then something with letters appears. Captions are there most of the time, in one place.
    if (share < 0.22 || steady.length < this.bands.length * 0.5) return undefined;
    const heights = steady.map((b) => b.bottom - b.top).sort((a, b) => a - b);
    return { share: round(clamp(share * 1.15)), y: round(usual), height: round(heights[Math.floor(heights.length * 0.4)]), ...lettersIn(steady.map((b) => b.still).filter((s) => s.data.length > 0)) };
  }
}

/** The colour letters are filled with, and the one that picks words out. */
function lettersIn(bands: Still[]): { color: string; highlight?: string; backdrop?: string } {
  const fills = new Map<number, { n: number; r: number; g: number; b: number }>();
  const around = { n: 0, r: 0, g: 0, b: 0, spread: 0 };
  for (const { data, width, height } of bands) {
    const at = (i: number) => luma(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 4; x < width - 4; x++) {
        const i = y * width + x;
        const here = at(i);
        const [l, r] = [at(i - 4), at(i + 4)];
        const [red, green, blue] = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
        // Inside a stroke: as bright as its neighbours up and down, and much brighter than what is beside it.
        if (here > 120 && Math.min(l, r) < here - 80 && Math.abs(at(i - width) - here) < 18 && Math.abs(at(i + width) - here) < 18) {
          const key = ((red >> 5) << 6) | ((green >> 5) << 3) | (blue >> 5);
          const bin = fills.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
          bin.n += 1; bin.r += red; bin.g += green; bin.b += blue;
          fills.set(key, bin);
        } else if (here < 70) { around.n += 1; around.r += red; around.g += green; around.b += blue; }
      }
    }
  }
  const found = [...fills.values()].sort((a, b) => b.n - a.n).map((bin) => ({ n: bin.n, hex: hexOf(bin.r / bin.n, bin.g / bin.n, bin.b / bin.n) }));
  if (found.length === 0) return { color: "#ffffff" };
  const total = found.reduce((sum, f) => sum + f.n, 0);
  const plain = found.find((f) => chromaOf(f.hex) < 0.06) ?? found[0];
  const strong = found.find((f) => chromaOf(f.hex) > 0.1 && f.n > total * 0.05);
  const near = plain.hex.match(/[0-9a-f]{2}/g)!.every((v) => Number.parseInt(v, 16) > 205) ? "#ffffff" : plain.hex;
  return { color: near, ...(strong && strong.hex !== plain.hex && { highlight: strong.hex }) };
}

/* ------------------------------------------------------------------ */
/* Choosing                                                            */
/* ------------------------------------------------------------------ */

/** Picks the pictures that are least like each other, and keeps them in order. */
export function mostVaried<T>(items: T[], small: (item: T) => Still, count: number): T[] {
  if (items.length <= count) return items;
  const signs = items.map((item) => shrink(small(item), 12).data);
  const distance = (a: Uint8Array, b: Uint8Array) => { let sum = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) sum += Math.abs(a[i] - b[i]); return sum; };
  const chosen = [Math.floor(items.length * 0.12)];
  const near = signs.map((s) => distance(s, signs[chosen[0]]));
  while (chosen.length < count) {
    let best = 0;
    near.forEach((d, i) => { if (d > near[best]) best = i; });
    if (near[best] === 0) break;
    chosen.push(best);
    signs.forEach((s, i) => { near[i] = Math.min(near[i], distance(s, signs[best])); });
  }
  return chosen.sort((a, b) => a - b).map((i) => items[i]);
}
