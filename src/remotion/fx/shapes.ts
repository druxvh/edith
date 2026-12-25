import { hash } from "./noise";

/**
 * Shapes for transitions, worked out from numbers alone so a frame looks the same in the
 * preview and in every export. Points are fractions of the frame, from 0 to 1.
 */
export type Point = [number, number];
export type Polygon = Point[];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const soft = (t: number) => t * t * (3 - 2 * t);

/** Smooth noise between 0 and 1. */
export function noise2(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const at = (i: number, j: number) => hash(i * 57.31 + j * 131.7 + seed * 17.13);
  const tx = soft(x - xi);
  const ty = soft(y - yi);
  return lerp(lerp(at(xi, yi), at(xi + 1, yi), tx), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), tx), ty);
}

/** Noise with detail at several sizes, still between 0 and 1. */
export const fbm = (x: number, y: number, seed = 0): number =>
  noise2(x, y, seed) * 0.55 + noise2(x * 2.1, y * 2.1, seed + 3) * 0.3 + noise2(x * 4.3, y * 4.3, seed + 7) * 0.15;

/**
 * Outlines of the area where `field` is above zero, by marching squares. The grid reaches one
 * cell past the frame, so an area that touches an edge still closes.
 */
export function contour(field: (x: number, y: number) => number, columns: number, rows: number): Polygon[] {
  const w = columns + 3;
  const h = rows + 3;
  const px = (i: number) => (i - 1) / columns;
  const py = (j: number) => (j - 1) / rows;
  const values = new Float64Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const outside = i === 0 || j === 0 || i === w - 1 || j === h - 1;
      values[j * w + i] = outside ? -1 : field(px(i), py(j)) || -1e-9;
    }
  }
  // Every crossing sits on a grid edge, named by its number, so segments can be chained.
  const next = new Map<number, number>();
  const where = new Map<number, Point>();
  const crossing = (i: number, j: number, vertical: boolean): number => {
    const key = (j * w + i) * 2 + (vertical ? 1 : 0);
    if (!where.has(key)) {
      const a = values[j * w + i];
      const b = vertical ? values[(j + 1) * w + i] : values[j * w + i + 1];
      const t = a / (a - b);
      where.set(key, vertical ? [px(i), lerp(py(j), py(j + 1), t)] : [lerp(px(i), px(i + 1), t), py(j)]);
    }
    return key;
  };
  for (let j = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const tl = values[j * w + i] > 0;
      const tr = values[j * w + i + 1] > 0;
      const br = values[(j + 1) * w + i + 1] > 0;
      const bl = values[(j + 1) * w + i] > 0;
      const code = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const top = () => crossing(i, j, false);
      const right = () => crossing(i + 1, j, true);
      const bottom = () => crossing(i, j + 1, false);
      const left = () => crossing(i, j, true);
      // Walked with the filled side on the left, so each crossing leads to exactly one other.
      const link = (from: number, to: number) => next.set(from, to);
      switch (code) {
        case 1: link(bottom(), left()); break;
        case 2: link(right(), bottom()); break;
        case 3: link(right(), left()); break;
        case 4: link(top(), right()); break;
        case 5: link(top(), left()); link(bottom(), right()); break;
        case 6: link(top(), bottom()); break;
        case 7: link(top(), left()); break;
        case 8: link(left(), top()); break;
        case 9: link(bottom(), top()); break;
        case 10: link(left(), bottom()); link(right(), top()); break;
        case 11: link(right(), top()); break;
        case 12: link(left(), right()); break;
        case 13: link(bottom(), right()); break;
        case 14: link(left(), bottom()); break;
      }
    }
  }
  const polygons: Polygon[] = [];
  while (next.size > 0) {
    const [start] = next.keys();
    const polygon: Polygon = [];
    let key: number | undefined = start;
    while (key !== undefined && next.has(key)) {
      polygon.push(where.get(key)!);
      const following: number = next.get(key)!;
      next.delete(key);
      key = following;
    }
    if (polygon.length > 2) polygons.push(polygon);
  }
  return polygons;
}

const n = (value: number) => (Math.round(value * 10000) / 10000).toString();

/** SVG path for polygons. `smooth` rounds every corner by drawing through edge midpoints. */
export function toPath(polygons: Polygon[], sx = 1, sy = 1, smooth = false): string {
  return polygons
    .map((points) => {
      if (points.length < 3) return "";
      if (!smooth) return `M${points.map(([x, y]) => `${n(x * sx)} ${n(y * sy)}`).join("L")}Z`;
      const mid = (i: number): Point => {
        const a = points[i % points.length];
        const b = points[(i + 1) % points.length];
        return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      };
      const [mx, my] = mid(points.length - 1);
      return `M${n(mx * sx)} ${n(my * sy)}${points.map(([x, y], i) => {
        const [ex, ey] = mid(i);
        return `Q${n(x * sx)} ${n(y * sy)} ${n(ex * sx)} ${n(ey * sy)}`;
      }).join("")}Z`;
    })
    .join("");
}

export const rect = (x: number, y: number, w: number, h: number): Polygon => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/** A regular shape that looks round or even whatever the frame's proportions. `aspect` is width / height. */
export function regular(cx: number, cy: number, radius: number, sides: number, aspect: number, rotation = 0, inner?: number): Polygon {
  const count = inner === undefined ? sides : sides * 2;
  return Array.from({ length: count }, (_, i): Point => {
    const angle = rotation + (i / count) * Math.PI * 2 - Math.PI / 2;
    const r = inner !== undefined && i % 2 === 1 ? radius * inner : radius;
    return [cx + (Math.cos(angle) * r) / aspect, cy + Math.sin(angle) * r];
  });
}

/** Classic 8 × 8 ordered-dither thresholds, from 0 up to but not including 1. */
export const BAYER: readonly number[] = (() => {
  let matrix = [[0]];
  while (matrix.length < 8) {
    const size = matrix.length;
    const grown = Array.from({ length: size * 2 }, () => new Array<number>(size * 2).fill(0));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = matrix[y][x] * 4;
        grown[y][x] = v;
        grown[y][x + size] = v + 2;
        grown[y + size][x] = v + 3;
        grown[y + size][x + size] = v + 1;
      }
    }
    matrix = grown;
  }
  return matrix.flat().map((v) => (v + 0.5) / 64);
})();
export const bayer = (x: number, y: number) => BAYER[(y & 7) * 8 + (x & 7)];

/** Square cells where `lit` holds, joined along each row so the path stays short. */
export function cells(columns: number, rows: number, lit: (column: number, row: number) => boolean): Polygon[] {
  const runs: Polygon[] = [];
  for (let row = 0; row < rows; row++) {
    let from = -1;
    for (let column = 0; column <= columns; column++) {
      const on = column < columns && lit(column, row);
      if (on && from === -1) from = column;
      if (!on && from !== -1) {
        // A hair taller than the row, so no seam shows between rows.
        runs.push(rect(from / columns, row / rows, (column - from) / columns, 1.02 / rows));
        from = -1;
      }
    }
  }
  return runs;
}

/** The part of a polygon on the side of a line where `side` is positive. */
export function clipHalf(points: Polygon, side: (p: Point) => number): Polygon {
  return points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length];
    const a = side(p);
    const b = side(q);
    const cross: Point = [lerp(p[0], q[0], a / (a - b)), lerp(p[1], q[1], a / (a - b))];
    if (a >= 0) return b >= 0 ? [p] : [p, cross];
    return b >= 0 ? [cross] : [];
  });
}
