import type { CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import type { TransitionKind } from "../../types/timeline";
import { coverScale } from "./camera";
import { hash, jitter } from "./noise";
import { bayer, cells, clipHalf, contour, fbm, noise2, rect, regular, toPath, type Point, type Polygon } from "./shapes";
import type { DrawnShape, TransitionLook, TransitionParams } from "./transitions";

/**
 * Transitions with an edge of their own: cut-out shapes, lit rims, filters. Every one moves
 * light or the camera as well, so it reads even when the same person is on both sides.
 */
export type DrawnKind = Extract<
  TransitionKind,
  | "fold" | "tumble" | "carousel" | "dither" | "pixelate" | "scanlines" | "tiles" | "slices" | "datamosh" | "ink" | "liquid" | "burn" | "ripple" | "smoke"
  | "circles" | "hexagons" | "star" | "brush" | "blocks" | "crash_zoom" | "dolly" | "roll_through" | "lens" | "stretch" | "film_roll" | "tv_off" | "strobe" | "spotlight" | "mirror"
>;

const HIDDEN: CSSProperties = { opacity: 0 };
const COVER: CSSProperties = { position: "absolute", inset: 0 };
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
/** 0 to 1 between two moments of the transition. */
const between = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));
const mask = (image: string): CSSProperties => ({ maskImage: image, WebkitMaskImage: image });

/** A mosaic: one patch of every block is kept, then grown to fill it. The patch stays big enough to survive a small preview. */
const mosaic = (size: number) => {
  const patch = Math.max(4, size * 0.28);
  const at = ((size - patch) / 2).toFixed(2);
  return `<feFlood x="${at}" y="${at}" width="${patch.toFixed(2)}" height="${patch.toFixed(2)}" flood-color="#000"/><feComposite width="${size.toFixed(2)}" height="${size.toFixed(2)}"/><feTile result="grid"/><feComposite in="SourceGraphic" in2="grid" operator="in"/><feMorphology operator="dilate" radius="${((size - patch) / 2 + 0.5).toFixed(2)}"/>`;
};

export function drawnLook(kind: DrawnKind, p: number, params: TransitionParams): TransitionLook {
  const { direction, intensity, width, height, color, color2, pieces, x: cx, y: cy, accents } = params;
  const e = ease(params.ease, p);
  const aspect = width / height;
  const unit = Math.min(width, height) / 1080;
  const px = (n: number) => `${(n * unit).toFixed(2)}px`;
  const [dx, dy] = ({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const)[direction];
  const horizontal = dx !== 0;
  const peak = Math.sin(Math.PI * p);
  const second = p >= 0.5;
  /** From the chosen centre to the corner furthest from it, in heights of the frame. */
  const far = Math.hypot(Math.max(cx, 1 - cx) * aspect, Math.max(cy, 1 - cy));
  /** Rows of a grid with a number of cells along the shorter side of the frame. */
  const gridRows = aspect >= 1 ? pieces : Math.round(pieces / aspect);
  const look = (incoming: CSSProperties, outgoing: CSSProperties = {}, extra: Partial<TransitionLook> = {}): TransitionLook => ({ incoming, outgoing, overlays: [], ...extra });
  const cut = (incoming: CSSProperties, outgoing: CSSProperties, extra: Partial<TransitionLook> = {}) => (second ? look(incoming, HIDDEN, extra) : look(HIDDEN, outgoing, extra));
  /** The incoming scene shows inside the shapes; the same outline is lit above it. */
  const reveal = (polygons: Polygon[], smooth: boolean, shapes: DrawnShape[] = [], incoming: CSSProperties = {}, outgoing: CSSProperties = {}, overlays: CSSProperties[] = []): TransitionLook =>
    polygons.length === 0 ? look(HIDDEN, outgoing, { shapes, overlays }) : look(incoming, outgoing, { clip: { incoming: toPath(polygons, 1, 1, smooth) }, shapes, overlays });
  const drawn = (polygons: Polygon[], smooth = false) => toPath(polygons, 1000 * aspect, 1000, smooth);
  /** How far along the travel direction a point is, from 0 to 1. */
  const along = (x: number, y: number) => (horizontal ? (dx > 0 ? x : 1 - x) : dy > 0 ? y : 1 - y);
  const shift = (amount: number) => `translate(${pct(dx * amount)}, ${pct(dy * amount)})`;
  // A slow push on both scenes keeps the picture alive while the edge travels.
  const breathe = (amount = 0.05) => [{ transform: `scale(${1 + (1 - e) * amount})` }, { transform: `scale(${1 + e * amount})` }] as const;
  const flash = (strength: number, tint = "#fff"): CSSProperties => ({ ...COVER, background: tint, opacity: clamp01(strength) });

  switch (kind) {
    /* 3D */
    case "fold": {
      // The page corner travels across; the fold is the line half way between where it was and is.
      const from: Point = [dx < 0 ? aspect : dx > 0 ? 0 : aspect, dy > 0 ? 0 : 1];
      const to: Point = [dx < 0 ? -aspect * 1.05 : dx > 0 ? aspect * 2.05 : -aspect * 0.4, dy > 0 ? 2.05 : dy < 0 ? -1.05 : 0.35];
      const at: Point = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e - peak * (horizontal ? 0.35 : 0)];
      const mid: Point = [(from[0] + at[0]) / 2, (from[1] + at[1]) / 2];
      const nx = at[0] - from[0];
      const ny = at[1] - from[1];
      const length = Math.hypot(nx, ny) || 1;
      const side = ([x, y]: Point) => ((x - mid[0]) * nx + (y - mid[1]) * ny) / length;
      const page: Polygon = [[0, 0], [aspect, 0], [aspect, 1], [0, 1]];
      const lifted = clipHalf(page, (point) => -side(point));
      const flap = lifted.map((point): Point => {
        const d = side(point);
        return [point[0] - (2 * d * nx) / length, point[1] - (2 * d * ny) / length];
      });
      if (p <= 0.001) return look(HIDDEN);
      const unitise = (poly: Polygon): Polygon => poly.map(([x, y]) => [x / aspect, y]);
      const stays = clipHalf(page, side);
      const d = toPath([flap], 1000, 1000);
      return look({}, stays.length > 2 ? { zIndex: 1 } : { opacity: 0 }, {
        clip: stays.length > 2 ? { outgoing: toPath([unitise(stays)]) } : undefined,
        shapes: flap.length > 2 ? [
          { d, fill: "#000", opacity: 0.35, glow: { color: "rgba(0,0,0,0.85)", size: 46 } },
          { d, fill: color },
          // Lighter where the page curls up, darker along the crease.
          { d, gradient: { from: [mid[0] * 1000, mid[1] * 1000], to: [at[0] * 1000, at[1] * 1000], stops: [[0, "rgba(0,0,0,0.5)"], [0.1, "rgba(0,0,0,0.12)"], [0.28, "rgba(255,255,255,0.55)"], [0.5, "rgba(0,0,0,0.04)"], [1, "rgba(0,0,0,0.26)"]] } },
        ] : [],
      });
    }
    case "tumble": {
      const t = ease("ease_in", between(p, 0, 0.75));
      const back = ease("back", between(p, 0.3, 1));
      const sign = dx + dy;
      return look(
        { transform: `scale(${0.72 + back * 0.28})`, filter: `brightness(${0.25 + between(p, 0.25, 0.85) * 0.75})` },
        { zIndex: 1, transformOrigin: "50% 60%", transform: `perspective(${(width * 0.9).toFixed(0)}px) translate3d(${pct(dx * t * 0.7)}, ${pct(t * 1.25)}, ${(t * 260 * unit).toFixed(0)}px) rotateX(${(-t * 62).toFixed(2)}deg) rotateZ(${(sign * t * 34).toFixed(2)}deg)`, boxShadow: `0 0 ${px(120)} rgba(0,0,0,0.6)` },
      );
    }
    case "carousel": {
      const turn = Math.sin(Math.PI * e);
      const pose = (offset: number): CSSProperties => ({
        transform: `perspective(${(width * 0.95).toFixed(0)}px) translateX(${pct(horizontal ? offset * (1 - turn * 0.24) : 0)}) translateY(${pct(horizontal ? 0 : offset * (1 - turn * 0.24))}) translateZ(${(-turn * 420 * unit).toFixed(1)}px) ${horizontal ? `rotateY(${(-offset * 46 * turn - Math.sign(offset) * 6 * turn).toFixed(2)}deg)` : `rotateX(${(offset * 46 * turn).toFixed(2)}deg)`}`,
        borderRadius: px(turn * 46),
        overflow: "hidden",
        filter: `brightness(${1 - Math.abs(offset) * 0.45})`,
      });
      return look(pose(-(dx + dy) * (1 - e)), pose((dx + dy) * e));
    }

    /* Digital */
    case "dither": {
      const rows = Math.round(30 + (1 - intensity) * 34);
      const columns = Math.round(rows * aspect);
      const band = 0.3 + intensity * 0.35;
      const lit = (lead: number) => (c: number, r: number) => {
        const front = p * (1 + band) - along((c + 0.5) / columns, (r + 0.5) / rows) + lead;
        return front / band > bayer(c, r);
      };
      const inside = cells(columns, rows, lit(0));
      const ahead = cells(columns, rows, (c, r) => lit(band * 0.16)(c, r) && !lit(0)(c, r));
      const [incoming, outgoing] = breathe();
      return reveal(inside, false, [
        { d: drawn(ahead), fill: color, opacity: clamp01(peak * 1.6), glow: { color, size: 14 } },
      ], incoming, outgoing);
    }
    case "pixelate": {
      const size = 2 + peak ** 1.4 * (24 + intensity * 130) * unit;
      const settings = size >= 7 ? { svgFilter: second ? { incoming: mosaic(size) } : { outgoing: mosaic(size) } } : {};
      const style: CSSProperties = { transform: `scale(${1 + peak * 0.1})`, filter: `saturate(${1 + peak * 0.5}) brightness(${1 + peak * 0.12})` };
      return cut(style, style, settings);
    }
    case "scanlines": {
      const rows = pieces;
      const sweep = p * 1.35;
      const bands = Array.from({ length: rows }, (_, i): Polygon => {
        const t = ease("ease_out", between(sweep - (i / rows) * 0.9 - hash(i) * 0.08, 0, 0.32));
        return t > 0 ? rect(0, i / rows, 1, (t * 1.03) / rows) : [];
      }).filter((b) => b.length > 0);
      const line = clamp01(sweep * 1.02);
      const roll: CSSProperties = { transform: `translateY(${pct(Math.sin(p * 40) * 0.006 * peak * (1 + intensity * 3))}) scaleY(${1 + peak * 0.03})`, filter: `contrast(${1 + peak * 0.3}) brightness(${1 + peak * 0.2})` };
      return reveal(bands, false, [
        { d: drawn([rect(0, line - 0.004, 1, 0.008)]), fill: color, opacity: clamp01(peak * 2), glow: { color, size: 60 } },
      ], roll, roll, [{ ...COVER, background: `repeating-linear-gradient(0deg, rgba(0,0,0,0.5) 0 ${px(3)}, transparent ${px(3)} ${px(8)})`, opacity: peak * 0.8 }]);
    }
    case "tiles": {
      const rows = gridRows;
      const columns = Math.max(2, Math.round(rows * aspect));
      const shown: Polygon[] = [];
      const fresh: Polygon[] = [];
      for (let i = 0; i < rows * columns; i++) {
        const c = i % columns;
        const r = Math.floor(i / columns);
        const order = along((c + 0.5) / columns, (r + 0.5) / rows) * 0.45 + hash(i + 11) * 0.2;
        const t = between(p, order, order + 0.32);
        if (t <= 0) continue;
        const size = ease("back", t);
        const w = Math.min(1.04, size) / columns;
        const h = Math.min(1.04, size) / rows;
        const tile = rect((c + 0.5) / columns - w / 2, (r + 0.5) / rows - h / 2, w, h);
        shown.push(tile);
        if (t < 0.75) fresh.push(tile);
      }
      const [incoming, outgoing] = breathe(0.08);
      return reveal(shown, false, [
        { d: drawn(fresh), fill: color, opacity: 0.55 * clamp01(peak * 1.8) },
        { d: drawn(fresh), stroke: color, strokeWidth: 3, opacity: 0.9 },
      ], incoming, outgoing);
    }
    case "slices": {
      const count = pieces;
      const lean = 0.22;
      const slab = (i: number, grow: number): Polygon => {
        const width = (1 + lean * 2) / count;
        const centre = -lean + (i + 0.5) * width;
        const half = (width / 2) * grow;
        const strip: Polygon = [[centre - half + lean, 0], [centre + half + lean, 0], [centre + half - lean, 1], [centre - half - lean, 1]];
        return horizontal ? strip : strip.map(([x, y]) => [y, x]);
      };
      const order = (i: number) => (dx + dy > 0 ? i : count - 1 - i) / (count - 1);
      const grown = (i: number, lead: number) => ease(params.ease, between(p + lead, order(i) * 0.45, order(i) * 0.45 + 0.5)) * 1.03;
      const inside = Array.from({ length: count }, (_, i) => i).filter((i) => grown(i, 0) > 0.003);
      const [incoming, outgoing] = breathe(0.1);
      return reveal(inside.map((i) => slab(i, grown(i, 0))), false, [
        { d: drawn(Array.from({ length: count }, (_, i) => i).filter((i) => grown(i, 0.07) > 0.003 && grown(i, 0) < 1).flatMap((i) => {
          // Two thin bars that run ahead of the opening slab.
          const outer = slab(i, Math.min(1.03, grown(i, 0.07)));
          const inner = slab(i, grown(i, 0));
          return horizontal
            ? [[outer[0], inner[0], inner[3], outer[3]], [inner[1], outer[1], outer[2], inner[2]]]
            : [[outer[0], inner[0], inner[3], outer[3]], [inner[1], outer[1], outer[2], inner[2]]];
        })), fill: color, glow: { color, size: 26 }, opacity: 0.95 },
      ], incoming, outgoing);
    }
    case "datamosh": {
      const step = Math.floor(p * 16);
      const force = peak * (90 + intensity * 260) * unit;
      const smear = `<feTurbulence type="fractalNoise" baseFrequency="${(0.004 / unit).toFixed(5)} ${(0.022 / unit).toFixed(5)}" numOctaves="1" seed="${step + 3}" result="n"/><feComponentTransfer in="n" result="b"><feFuncR type="discrete" tableValues="0 0.2 0.35 0.5 0.65 0.8 1"/><feFuncG type="discrete" tableValues="0.3 0.5 0.7"/></feComponentTransfer><feDisplacementMap in="SourceGraphic" in2="b" scale="${force.toFixed(1)}" xChannelSelector="R" yChannelSelector="G"/>`;
      const style: CSSProperties = { filter: `saturate(${1 + peak * 1.4}) contrast(${1 + peak * 0.25}) hue-rotate(${(jitter(step) * 24 * peak).toFixed(1)}deg)`, transform: `scale(${1 + 0.02 * Math.min(1, peak * 3) + peak * 0.1})` };
      const settled = peak < 0.05 ? undefined : smear;
      const blocks = cells(16, 9, (c, r) => hash(c * 7 + r * 31 + 5) < between(p, 0.2, 0.8) * 1.15);
      return blocks.length === 0
        ? look(HIDDEN, style, { svgFilter: { outgoing: settled } })
        : look(style, style, { clip: p > 0.8 ? undefined : { incoming: toPath(blocks) }, svgFilter: { incoming: settled, outgoing: settled } });
    }

    /* Organic */
    case "ink":
    case "burn": {
      const burning = kind === "burn";
      const seeds = burning ? [[0.5, 0.5]] : [[0.32, 0.4], [0.72, 0.62], [0.55, 0.15]];
      const rough = 0.28 + intensity * 0.5;
      const field = (grow: number) => (x: number, y: number) => {
        const reach = burning
          ? 0.62 - along(x, y) * 0.95
          : 0.62 - Math.min(...seeds.map(([cx, cy]) => Math.hypot((x - cx) * aspect, y - cy))) * 0.95;
        return reach + (fbm(x * 5 * aspect, y * 5, 4) - 0.5) * rough * 2 + grow;
      };
      // From nothing at all to every corner, whatever the noise does.
      const grow = p * ((burning ? 0.96 : 0.78) + rough * 2) - 0.62 - rough;
      const columns = Math.round(34 * aspect);
      const inside = contour(field(grow), columns, 34);
      const [incoming, outgoing] = breathe(0.07);
      if (!burning) {
        const halo = contour(field(grow + 0.09 * peak + 0.02), columns, 34);
        return reveal(inside, true, [
          { d: drawn(inside, true), stroke: color, strokeWidth: 10 + peak * 26, opacity: clamp01(peak * 2.4) },
          { d: drawn(halo, true), stroke: color, strokeWidth: 5, opacity: clamp01(peak * 1.4) * 0.5 },
        ], incoming, { ...outgoing, filter: `contrast(${1 + peak * 0.15})` });
      }
      const d = drawn(inside, true);
      const heat = clamp01(peak * 2.6);
      const embers = Array.from({ length: 26 }, (_, i): Polygon => {
        const life = (p * 1.6 + hash(i + 3)) % 1;
        const front = clamp01(p * 1.15 - 0.05);
        const a = front + jitter(i * 3) * 0.16;
        const b = hash(i * 5 + 1);
        const [x, y] = horizontal ? [dx > 0 ? a : 1 - a, b - life * 0.25] : [b, (dy > 0 ? a : 1 - a) - life * 0.2];
        return regular(x, y, (1 - life) * (0.003 + hash(i) * 0.006), 6, aspect);
      });
      return reveal(inside, true, [
        { d, stroke: "#120500", strokeWidth: 34, opacity: heat * 0.9 },
        { d, stroke: "#ff5a00", strokeWidth: 15, opacity: heat, glow: { color: "#ff4d00", size: 60 }, blend: "screen" },
        { d, stroke: "#ffd27a", strokeWidth: 5, opacity: heat, glow: { color: "#ffb347", size: 18 }, blend: "screen" },
        { d: drawn(embers), fill: "#ffb347", opacity: heat, glow: { color: "#ff7a1a", size: 14 }, blend: "screen" },
      ], incoming, { ...outgoing, filter: `sepia(${(peak * 0.5).toFixed(3)}) brightness(${1 + peak * 0.12})` });
    }
    case "liquid": {
      const samples = 26;
      const wave = (lead: number, seed: number): Polygon => {
        const front = ease("smooth", clamp01(p * 1.12 + lead)) * 1.36 - 0.18;
        const swell = (0.05 + intensity * 0.12) * clamp01(peak * 1.6);
        const edge = Array.from({ length: samples + 1 }, (_, i): Point => {
          const b = i / samples;
          const bulge = Math.sin(b * Math.PI) * swell * 1.5 + Math.sin(b * 9 + p * 9 + seed) * swell * 0.55 + Math.sin(b * 17 - p * 12 + seed * 2) * swell * 0.22;
          return [front + bulge, b];
        });
        const shape: Polygon = [[-0.3, 0], ...edge.map(([a, b]): Point => [a, b]), [-0.3, 1]];
        return shape.map(([a, b]): Point => {
          const reach = dx + dy > 0 ? a : 1 - a;
          return horizontal ? [reach, b] : [b, reach];
        });
      };
      const inside = wave(-0.12, 0);
      const [incoming, outgoing] = breathe(0.1);
      return reveal([inside], false, [
        { d: `${drawn([wave(0.1, 2)])}${drawn([[...wave(-0.0, 1)].reverse()])}`, fill: color, opacity: clamp01(peak * 5) },
        { d: `${drawn([wave(0, 1)])}${drawn([[...inside].reverse()])}`, fill: color2, opacity: clamp01(peak * 5) },
      ], incoming, outgoing);
    }
    case "ripple": {
      const rings = pieces;
      const reach = far + 0.05;
      const step = reach / rings;
      const polygons: Polygon[] = [];
      const lines: Polygon[] = [];
      for (let i = 0; i < rings; i++) {
        const t = ease("smooth", between(p, (i / rings) * 0.55, (i / rings) * 0.55 + 0.45));
        if (t <= 0) continue;
        const inner = i * step;
        polygons.push(regular(cx, cy, inner + step * t * 1.02, 48, aspect));
        if (i > 0) polygons.push(regular(cx, cy, inner, 48, aspect).reverse());
        if (t < 1) lines.push(regular(cx, cy, inner + step * t, 48, aspect));
      }
      const wobble = Math.sin(p * Math.PI * 4) * peak * (0.02 + intensity * 0.05);
      // Spare picture round the edges for the wobble, eased in and out so neither end jumps.
      const room = 0.04 * Math.min(1, peak * 2.5);
      return reveal(polygons, false, [
        { d: drawn(lines), stroke: color, strokeWidth: 4, opacity: 0.85 * clamp01(peak * 2), glow: { color, size: 22 } },
      ], { transform: `scale(${1 + room + wobble})` }, { transform: `scale(${1 + room - wobble})`, filter: `brightness(${1 + peak * 0.1})` });
    }
    case "smoke": {
      const puffs = Array.from({ length: pieces }, (_, i) => {
        const x = hash(i * 3 + 1);
        const y = hash(i * 5 + 2);
        const late = along(x, y) * 0.42 + hash(i + 9) * 0.12;
        return { x: x + (dx * 0.12 + jitter(i) * 0.05) * p, y: y + (dy * 0.12 - 0.05) * p, r: ease("ease_out", between(p, late, late + 0.52)) };
      }).filter((puff) => puff.r > 0);
      if (puffs.length === 0) return look(HIDDEN);
      const blob = ({ x, y, r }: (typeof puffs)[number], size: number) => `radial-gradient(circle ${((r * size * width) / 100).toFixed(0)}px at ${pct(x)} ${pct(y)}, #000 38%, transparent 100%)`;
      const full = between(p, 0.78, 1);
      const [incoming, outgoing] = breathe(0.08);
      return look(
        { ...incoming, ...mask([...puffs.map((puff) => blob(puff, 46)), `linear-gradient(rgba(0,0,0,${full.toFixed(3)}), rgba(0,0,0,${full.toFixed(3)}))`].join(",")) },
        outgoing,
        {
          overlays: puffs.map(({ x, y, r }): CSSProperties => ({
            position: "absolute",
            left: pct(x),
            top: pct(y),
            width: pct(r * 0.8),
            aspectRatio: "1",
            transform: "translate(-50%, -50%)",
            background: `radial-gradient(circle, transparent 34%, ${color} 58%, transparent 74%)`,
            opacity: clamp01(peak * 1.3) * (1 - r) * 0.75,
            filter: `blur(${px(26)})`,
          })),
        },
      );
    }

    /* Shapes */
    case "circles":
    case "hexagons": {
      const hex = kind === "hexagons";
      const rows = gridRows;
      const size = 1 / rows;
      const stepX = (hex ? size * 1.1547 * 0.9 : size) / aspect;
      const columns = Math.ceil(1 / stepX) + 2;
      const full = size * (hex ? 0.72 : 0.76);
      const shown: Polygon[] = [];
      const fresh: Polygon[] = [];
      for (let r = -1; r <= rows + 1; r++) {
        for (let c = -1; c <= columns; c++) {
          const x = (c + (r % 2 === 0 ? 0 : 0.5)) * stepX;
          const y = (r + 0.5) * size;
          const order = hex ? Math.min(1, Math.hypot((x - cx) * aspect, y - cy) / far) * 0.5 + noise2(c, r, 2) * 0.1 : along(x, y) * 0.58;
          const t = between(p, order, order + 0.4);
          if (t <= 0) continue;
          const shape = regular(x, y, ease(hex ? "back" : "ease_out", t) * full, hex ? 6 : 14, aspect);
          shown.push(shape);
          if (t < (hex ? 0.5 : 0.42)) fresh.push(shape);
        }
      }
      const [incoming, outgoing] = breathe(0.08);
      return reveal(shown, false, hex
        ? [{ d: drawn(fresh), stroke: color, strokeWidth: 4, opacity: clamp01(peak * 2), glow: { color, size: 20 } }, { d: drawn(fresh), fill: color, opacity: 0.18 }]
        : [{ d: drawn(fresh), stroke: color, strokeWidth: 3, opacity: 0.7 * clamp01(peak * 2) }], incoming, outgoing);
    }
    case "star": {
      const size = (lead: number) => ease(params.ease, clamp01(p * 1.1 + lead)) ** 1.5 * far * 2.7;
      // More points need a shallower star, or it turns into a hedgehog.
      const shape = (lead: number) => regular(cx, cy + 0.02, size(lead), pieces, aspect, (p - 0.5) * 1.5, pieces <= 5 ? 0.46 : Math.min(0.8, 0.46 + (pieces - 5) * 0.05));
      const [incoming, outgoing] = breathe(0.14);
      return reveal([shape(-0.1)], false, [
        { d: `${drawn([shape(0)])}${drawn([shape(-0.05).reverse()])}`, fill: color, opacity: clamp01(peak * 6) },
        { d: `${drawn([shape(-0.05)])}${drawn([shape(-0.1).reverse()])}`, fill: color2, opacity: clamp01(peak * 6) },
      ], incoming, outgoing);
    }
    case "brush": {
      const strokes = aspect >= 1 ? pieces : Math.round(pieces * 1.4);
      const shapes: Polygon[] = [];
      const wet: { outer: Polygon; inner: Polygon }[] = [];
      for (let i = 0; i < strokes; i++) {
        const start = (i / strokes) * 0.55;
        const t = ease("smooth", between(p, start, start + 0.42));
        if (t <= 0) continue;
        const forwards = (i % 2 === 0) === dx + dy > 0;
        const make = (reach: number): Polygon => {
          const half = 0.72 / strokes;
          const centre = (i + 0.5) / strokes;
          const tilt = 0.05;
          const top: Point[] = [];
          const bottom: Point[] = [];
          const end = reach * 1.16 - 0.04;
          // Always the same places along the stroke, so its sides hold still while the tip moves on.
          for (let a = -0.06; ; a = Math.min(end, a + 0.045)) {
            const thin = 0.4 + 0.6 * Math.sqrt(clamp01((end - a) / 0.09));
            const wobble = (seed: number) => (fbm(a * 9, i * 3 + seed, seed) - 0.5) * 0.09;
            top.push([a, centre - half * thin + wobble(1) + tilt * (a - 0.5)]);
            bottom.push([a, centre + half * thin + wobble(5) + tilt * (a - 0.5)]);
            if (a >= end) break;
          }
          const outline = [...top, ...bottom.reverse()].map(([a, b]): Point => [forwards ? a : 1 - a, b]);
          return horizontal ? outline : outline.map(([a, b]): Point => [b, a]);
        };
        shapes.push(make(t));
        // Paint that has just been laid down, still in one colour, at the tip of each stroke.
        const tip = Math.min(1, t + 0.16 * Math.sin(Math.PI * t));
        if (t < 1) wet.push({ outer: make(tip), inner: shapes.at(-1)! });
      }
      const [incoming, outgoing] = breathe(0.06);
      // Strokes alternate their winding with their direction; make them all agree so overlaps stay filled.
      const area = (poly: Polygon) => poly.reduce((sum, [x, y], i) => sum + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y, 0);
      const agree = (list: Polygon[]) => list.map((poly) => (area(poly) < 0 ? [...poly].reverse() : poly));
      return p > 0.985 ? look(incoming, outgoing) : reveal(agree(shapes), true, wet.map(({ outer, inner }) => {
        const [a, b] = agree([outer, inner]);
        return { d: `${drawn([a], true)}${drawn([[...b].reverse()], true)}`, fill: color, opacity: 0.94 };
      }), incoming, outgoing);
    }
    case "blocks": {
      const rows = gridRows;
      const columns = Math.round(rows * aspect);
      const when = (c: number, r: number) => along((c + 0.5) / columns, (r + 0.5) / rows) * 0.52 + hash(c * 13 + r * 7 + 2) * 0.24;
      const inside = cells(columns, rows, (c, r) => p > when(c, r) + 0.2);
      const tinted = (which: number) => cells(columns, rows, (c, r) => {
        const age = p - when(c, r);
        return age > 0 && age <= 0.2 && Math.floor(hash(c * 3 + r * 17) * 3) === which;
      });
      const [incoming, outgoing] = breathe(0.06);
      return reveal(inside, false, [color, color2, accents[2]].map((fill, i) => ({ d: drawn(tinted(i)), fill })), incoming, outgoing);
    }

    /* Camera */
    case "crash_zoom": {
      const a = ease("ease_in", between(p, 0, 0.5));
      const b = 1 - ease("back", between(p, 0.5, 1));
      const force = Math.exp(-between(p, 0.5, 1) * 6) * (second ? 1 : 0) * (0.4 + intensity);
      const step = Math.floor(p * 40);
      return cut(
        { transform: `translate(${px(jitter(step) * 34 * force)}, ${px(jitter(step + 9) * 34 * force)}) scale(${1 + Math.min(0.02, Math.abs(b) * 0.6) + Math.abs(b) * (0.7 + intensity * 1.4)})`, filter: `blur(${px(clamp01(b) * 26)}) brightness(${1 + clamp01(b) * 0.4})` },
        { transform: `scale(${1 + a * (1.2 + intensity * 2.6)}) rotate(${(a * 3).toFixed(2)}deg)`, filter: `blur(${px(a * 22)}) brightness(${1 + a * 0.35})` },
        { overlays: [flash(second ? 0.5 * Math.exp(-(p - 0.5) * 20) : 0)], split: (a * (second ? 0 : 1) + force) * 18 * unit },
      );
    }
    case "dolly": {
      const hole = ease("ease_in", between(p, 0.12, 0.92)) * far * 1.12;
      const circle = regular(cx, cy - 0.02, hole, 60, aspect);
      return look(
        { transform: `scale(${0.7 + e * 0.3})`, filter: `brightness(${0.35 + e * 0.65}) blur(${px((1 - e) * 10)})` },
        { zIndex: 1, transformOrigin: `${pct(cx)} ${pct(cy)}`, transform: `scale(${1 + ease("ease_in", p) * (1.2 + intensity * 2.4)})`, filter: `blur(${px(ease("ease_in", p) * 14)})` },
        { clip: { outgoing: `M-1 -1H2V2H-1Z${toPath([[...circle].reverse()])}` } },
      );
    }
    case "roll_through": {
      const t = p < 0.5 ? 8 * p ** 4 : 1 - (2 - 2 * p) ** 4 / 2;
      const angle = (18 + intensity * 40) * (dx + dy);
      const pose = (offset: number): CSSProperties => ({
        transform: `${shift(offset)} rotate(${(offset * angle).toFixed(2)}deg) scale(${(coverScale(offset * angle, width, height) * (1 + peak * 0.12)).toFixed(4)})`,
        filter: `blur(${px(peak ** 2 * (12 + intensity * 26))})`,
      });
      // Turned and enlarged, the next scene already reaches into the frame, so it waits behind the first one.
      return look(pose(t - 1), { ...pose(t), ...(!second && { zIndex: 1 }) });
    }
    case "lens": {
      const a = ease("smooth", between(p, 0, 0.5));
      const b = ease("smooth", between(p, 0.5, 1));
      const open = second ? b : 1 - a;
      const radius = 0.09 + open * far * 1.04;
      const zoom = 1 + (1 - open) * (0.5 + intensity * 1.6);
      const ring = [regular(cx, cy, radius, 60, aspect)];
      const style: CSSProperties = { transformOrigin: `${pct(cx)} ${pct(cy)}`, transform: `scale(${zoom}) rotate(${((second ? 1 - b : -a) * 14).toFixed(2)}deg)` };
      const shapes: DrawnShape[] = open < 0.98 ? [{ d: drawn(ring), stroke: color, strokeWidth: 9, opacity: clamp01((1 - open) * 2), glow: { color, size: 46 } }, { d: drawn(ring), stroke: color2, strokeWidth: 3, opacity: 1 - open }] : [];
      const clip = open < 0.98 ? toPath(ring) : undefined;
      return cut(style, style, { clip: second ? { incoming: clip } : { outgoing: clip }, shapes, split: (1 - open) * (10 + intensity * 26) * unit });
    }
    case "stretch": {
      const a = ease("ease_in", between(p, 0, 0.5));
      const b = 1 - ease("back", between(p, 0.5, 1));
      const long = 1.2 + intensity * 3.4;
      const pull = (t: number) => (horizontal ? `scaleX(${(1 + Math.abs(t) * long).toFixed(4)})` : `scaleY(${(1 + Math.abs(t) * long).toFixed(4)})`);
      const origin = (leaving: boolean) => {
        const near = dx + dy > 0 === leaving ? "100%" : "0%";
        return horizontal ? `${near} 50%` : `50% ${near}`;
      };
      return cut(
        { transform: pull(b), transformOrigin: origin(false), filter: `blur(${px(clamp01(b) * 14)})` },
        { transform: pull(a), transformOrigin: origin(true), filter: `blur(${px(a * 14)})` },
        { overlays: [flash(Math.exp(-Math.abs(p - 0.5) * 24) * 0.35)] },
      );
    }

    /* Film and light */
    case "film_roll": {
      const frames = 1.12;
      const travel = ease("smooth", p) * frames;
      const blur = `blur(${px(peak * (6 + intensity * 22))})`;
      const bar = (at: number): CSSProperties => ({
        position: "absolute", left: 0, right: 0, top: pct(at), height: pct(frames - 1),
        background: `repeating-linear-gradient(90deg, #0b0b0b 0 ${px(46)}, #f3efe4 ${px(46)} ${px(76)}, #0b0b0b ${px(76)} ${px(112)})`,
        backgroundSize: `100% 46%`, backgroundPosition: "0 50%", backgroundRepeat: "no-repeat", backgroundColor: "#0b0b0b", filter: blur,
      });
      const jolt = jitter(Math.floor(p * 26)) * peak * 0.006;
      return look(
        { transform: `translate(${pct(jolt)}, ${pct(frames - travel)})`, filter: `${blur} sepia(${(peak * 0.35).toFixed(3)})` },
        { transform: `translate(${pct(jolt)}, ${pct(-travel)})`, filter: `${blur} sepia(${(peak * 0.35).toFixed(3)})` },
        { overlays: [bar(1 - travel), { ...COVER, background: "radial-gradient(ellipse at 50% 50%, transparent 45%, rgba(20,8,0,0.7) 115%)", opacity: peak }] },
      );
    }
    case "tv_off": {
      const flat = (t: number) => {
        const tall = Math.max(0.004, 1 - ease("ease_in", between(t, 0, 0.62)));
        const wide = Math.max(0.0, 1 - ease("ease_in", between(t, 0.62, 1)));
        return { transform: `scale(${wide.toFixed(4)}, ${tall.toFixed(4)})`, filter: `brightness(${(1 + between(t, 0.2, 0.65) * 5).toFixed(2)}) saturate(${(1 - between(t, 0.2, 0.7)).toFixed(2)})`, tall, wide };
      };
      const { tall, wide, ...style } = flat(second ? (1 - p) * 2 : p * 2);
      const line: CSSProperties = { position: "absolute", left: "50%", top: "50%", width: pct(wide * 1.02), height: px(7), transform: "translate(-50%, -50%)", borderRadius: "50%", background: color, boxShadow: `0 0 ${px(70)} ${px(16)} ${color}`, opacity: tall < 0.12 ? clamp01(wide * 4) : 0 };
      return { incoming: second ? style : HIDDEN, outgoing: second ? HIDDEN : style, overlays: [{ ...COVER, background: "#000", zIndex: -1 }, line] };
    }
    case "strobe": {
      // Two blinks at most: faster flashing can harm people with photosensitive epilepsy.
      const showNew = (p > 0.3 && p < 0.48) || p >= 0.66;
      const near = (at: number) => Math.exp(-Math.abs(p - at) * 34);
      const scale = `scale(${1 + peak * (0.04 + intensity * 0.12)})`;
      const glare = Math.max(near(0.3), near(0.66)) * (0.25 + intensity * 0.45);
      const dark = Math.max(near(0.48), 0) * 0.55;
      return { incoming: showNew ? { transform: scale, filter: `contrast(${1 + peak * 0.35})` } : HIDDEN, outgoing: showNew ? HIDDEN : { transform: scale, filter: `contrast(${1 + peak * 0.35})` }, overlays: [flash(glare, color === "#000000" ? "#fff" : color), flash(dark, "#000")] };
    }
    case "spotlight": {
      const close = ease("smooth", between(p, 0, 0.4));
      const open = ease("smooth", between(p, 0.58, 1));
      // The lamp swings across on its way, and narrows down further the stronger it is.
      const narrow = 0.26 - intensity * 0.2;
      const r = second ? narrow + open * (far * 2 + 0.3) : far * 2 + 0.3 - close * (far * 2 + 0.3 - narrow);
      const x = cx + Math.sin(p * Math.PI * 2) * 0.24 * peak;
      const y = cy - Math.sin(p * Math.PI * 4) * 0.12 * peak;
      const rim = pct(r);
      return cut({ transform: `scale(${1 + (1 - open) * 0.12})` }, { transform: `scale(${1 + close * 0.12})` }, {
        overlays: [
          { ...COVER, background: `radial-gradient(circle ${((r * height)).toFixed(0)}px at ${pct(x)} ${pct(y)}, transparent 72%, rgba(0,0,0,0.97) 100%)` },
          { ...COVER, background: `radial-gradient(circle ${((r * height)).toFixed(0)}px at ${pct(x)} ${pct(y)}, rgba(255,246,220,0.32), rgba(255,246,220,0.1) 70%, transparent 100%)`, mixBlendMode: "screen", opacity: rim ? clamp01(peak * 1.5) : 0 },
        ],
      });
    }
    case "mirror": {
      // A mirrored copy beside each scene fills the gap, so a fast slide never shows an empty edge.
      const t = p < 0.5 ? 16 * p ** 5 : 1 - (2 - 2 * p) ** 5 / 2;
      const filter = `blur(${px(peak ** 2 * (12 + intensity * 36))})`;
      const behind = { left: "right", right: "left", up: "below", down: "above" }[direction];
      const ahead = { left: "left", right: "right", up: "above", down: "below" }[direction];
      const reflect = (side: string) => ({ WebkitBoxReflect: `${side} 0` }) as CSSProperties;
      return look(
        second ? { transform: shift((t - 1) * 2), filter, ...reflect(ahead) } : HIDDEN,
        second ? HIDDEN : { transform: shift(t * 2), filter, ...reflect(behind) },
      );
    }
  }
}
