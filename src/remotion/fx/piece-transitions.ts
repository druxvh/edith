import type { CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import type { TransitionKind } from "../../types/timeline";
import { hash, jitter } from "./noise";
import { cells, fbm, toPath, type Point, type Polygon } from "./shapes";
import type { TransitionLook, TransitionParams } from "./transitions";

/**
 * Transitions that cut the picture into pieces and move every piece by itself: strips, tiles,
 * grains, shards. One video cannot be in two places on a page, so an SVG filter copies the
 * pieces instead. That way there is still a single video to load and to keep in step.
 */
export type PieceKind = Extract<
  TransitionKind,
  "reels" | "ribbons" | "tiles_fall" | "melt" | "dust" | "video_wall" | "echo_slide" | "colour_echo" | "shatter" | "puzzle" | "spiral"
>;

const HIDDEN: CSSProperties = { opacity: 0 };
const COVER: CSSProperties = { position: "absolute", inset: 0 };
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const between = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));
const f = (n: number) => n.toFixed(1);

interface Piece {
  /** Where this piece is to be seen, in pixels of the frame. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** How far it has moved from its own place in the picture. */
  dx: number;
  dy: number;
}
/** Copies parts of the picture to where they should be. A hair of overlap hides the seams between them. */
function pieces(list: Piece[], width: number, height: number, after = ""): string | undefined {
  const seen = list.filter(({ x, y, w, h }) => w > 0.5 && h > 0.5 && x < width && y < height && x + w > 0 && y + h > 0);
  if (seen.length === 0) return undefined;
  const copies = seen.map(({ x, y, w, h, dx, dy }, i) => `<feOffset in="SourceGraphic" dx="${f(dx)}" dy="${f(dy)}" x="${f(x)}" y="${f(y)}" width="${f(w + 0.6)}" height="${f(h + 0.6)}" result="p${i}"/>`).join("");
  return `${copies}<feMerge>${seen.map((_, i) => `<feMergeNode in="p${i}"/>`).join("")}</feMerge>${after}`;
}
const smear = (amount: number, upright: boolean) => (amount > 0.6 ? `<feGaussianBlur stdDeviation="${upright ? `0 ${f(amount)}` : `${f(amount)} 0`}"/>` : "");

export function pieceLook(kind: PieceKind, p: number, params: TransitionParams): TransitionLook {
  const { direction, intensity, width, height, color, color2, blur, x: cx, y: cy } = params;
  const count = params.pieces;
  const e = ease(params.ease, p);
  const aspect = width / height;
  const unit = Math.min(width, height) / 1080;
  const px = (n: number) => `${(n * unit).toFixed(2)}px`;
  const [dx, dy] = ({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const)[direction];
  const horizontal = dx !== 0;
  const sign = dx + dy;
  const peak = Math.sin(Math.PI * p);
  const look = (incoming: CSSProperties, outgoing: CSSProperties = {}, extra: Partial<TransitionLook> = {}): TransitionLook => ({ incoming, outgoing, overlays: [], ...extra });
  const drawn = (polygons: Polygon[]) => toPath(polygons, 1000 * aspect, 1000);
  const along = (x: number, y: number) => (horizontal ? (dx > 0 ? x : 1 - x) : dy > 0 ? y : 1 - y);
  const flash = (strength: number): CSSProperties => ({ ...COVER, background: "#fff", opacity: clamp01(strength) });
  if (p <= 0) return look(HIDDEN);
  if (p >= 1) return look({}, HIDDEN);

  switch (kind) {
    case "reels": {
      // Strips of both pictures roll past like the wheels of a slot machine, and stop one after another.
      const spread = 0.42;
      const long = horizontal ? width : height;
      const thick = (horizontal ? height : width) / count;
      const curve = params.ease === "smooth" ? "glide" : params.ease;
      const turned = (i: number, at: number) => ease(curve, between(at, (i / Math.max(1, count - 1)) * spread, (i / Math.max(1, count - 1)) * spread + 1 - spread));
      const strip = (shift: number) => (i: number): Piece => {
        const move = (turned(i, p) + shift) * long * sign;
        return horizontal ? { x: 0, y: i * thick, w: width, h: thick, dx: move, dy: 0 } : { x: i * thick, y: 0, w: thick, h: height, dx: 0, dy: move };
      };
      const all = Array.from({ length: count }, (_, i) => i);
      const speed = Math.max(...all.map((i) => turned(i, Math.min(1, p + 0.02)) - turned(i, Math.max(0, p - 0.02)))) / 0.04;
      const after = smear(speed * blur * 26 * unit, !horizontal);
      const edge = `${f(thick)}px`;
      return look({}, {}, {
        svgFilter: { incoming: pieces(all.map(strip(-1)), width, height, after) ?? '<feFlood flood-opacity="0"/>', outgoing: pieces(all.map(strip(0)), width, height, after) ?? '<feFlood flood-opacity="0"/>' },
        // The wheels are round: a little darker towards the edges of each one.
        overlays: [{ ...COVER, opacity: clamp01(peak * 1.4) * (0.35 + intensity * 0.65), background: `repeating-linear-gradient(${horizontal ? 180 : 90}deg, rgba(0,0,0,0.6) 0, transparent calc(${edge} * 0.16), transparent calc(${edge} * 0.84), rgba(0,0,0,0.6) ${edge})` }],
      });
    }
    case "ribbons": {
      // Cuts are drawn across the picture, and the ribbons between them pull away to both sides.
      const thick = (horizontal ? height : width) / count;
      const long = horizontal ? width : height;
      const all = Array.from({ length: count }, (_, i) => i);
      const middle = (count - 1) / 2;
      const gone = (i: number, at: number) => ease(params.ease === "smooth" ? "ease_in" : params.ease, between(at, 0.16 + (Math.abs(i - middle) / Math.max(1, middle)) * 0.22 * intensity, 0.78 + (Math.abs(i - middle) / Math.max(1, middle)) * 0.22 * intensity));
      const ribbon = (i: number): Piece => {
        const move = gone(i, p) * long * 1.02 * sign * (i % 2 === 0 ? 1 : -1);
        return horizontal ? { x: Math.max(0, move), y: i * thick, w: width - Math.abs(move), h: thick, dx: move, dy: 0 } : { x: i * thick, y: Math.max(0, move), w: thick, h: height - Math.abs(move), dx: 0, dy: move };
      };
      const speed = (gone(0, Math.min(1, p + 0.02)) - gone(0, p)) / 0.02;
      const cut = ease("ease_out", between(p, 0, 0.2));
      const lines = Array.from({ length: count - 1 }, (_, i): Polygon => {
        const at = (i + 1) / count;
        const half = 0.0016;
        const [a, b] = (i % 2 === 0) === sign > 0 ? [0, cut] : [1 - cut, 1];
        return horizontal ? [[a, at - half], [b, at - half], [b, at + half], [a, at + half]] : [[at - half, a], [at + half, a], [at + half, b], [at - half, b]];
      });
      return look({ transform: `scale(${(1.08 - e * 0.08).toFixed(4)})`, filter: `brightness(${(0.6 + between(p, 0.2, 0.8) * 0.4).toFixed(3)})` }, { zIndex: 1 }, {
        svgFilter: { outgoing: pieces(all.map(ribbon), width, height, smear(speed * blur * 22 * unit, !horizontal)) ?? '<feFlood flood-opacity="0"/>' },
        shapes: [{ d: drawn(lines), fill: color, opacity: clamp01(1 - between(p, 0.24, 0.42)), glow: { color, size: 40 } }],
      });
    }
    case "tiles_fall": {
      const rows = aspect >= 1 ? count : Math.round(count / aspect);
      const columns = Math.max(2, Math.round(rows * aspect));
      const [w, h] = [width / columns, height / rows];
      const list: Piece[] = [];
      // The far rows are drawn first, so what falls passes in front of what has not let go yet.
      for (let i = rows * columns - 1; i >= 0; i--) {
        const c = i % columns;
        const r = Math.floor(i / columns);
        const late = (1 - along((c + 0.5) / columns, (r + 0.5) / rows)) * 0.3 + hash(i * 3 + 7) * (0.08 + intensity * 0.22);
        const t = between(p, late, late + 0.5);
        const drop = t ** 2.1 * 1.35;
        const drift = jitter(i * 5 + 1) * t * intensity * 0.12;
        const [mx, my] = horizontal ? [drop * width * dx, drift * height] : [drift * width, drop * height * dy];
        list.push({ x: c * w + mx, y: r * h + my, w: w * (1 - t * 0.02), h: h * (1 - t * 0.02), dx: mx, dy: my });
      }
      return look({ transform: `scale(${(1.1 - e * 0.1).toFixed(4)})`, filter: `brightness(${(0.55 + between(p, 0.1, 0.8) * 0.45).toFixed(3)})` }, { zIndex: 1 }, { svgFilter: { outgoing: pieces(list, width, height) ?? '<feFlood flood-opacity="0"/>' } });
    }
    case "melt": {
      // Neighbouring columns let go at nearly the same time, so the picture runs instead of tearing.
      const w = (horizontal ? height : width) / count;
      const long = horizontal ? width : height;
      const list = Array.from({ length: count }, (_, i): Piece => {
        const late = fbm(i * (7 / count) * 2, 3, 5) * (0.35 + intensity * 0.45);
        const t = Math.max(0, p * (1.32 + intensity * 0.42) - late);
        const move = Math.min(1.05, t ** 1.7 * 1.25) * long * sign;
        return horizontal ? { x: Math.max(0, move), y: i * w, w: width - Math.abs(move), h: w, dx: move, dy: 0 } : { x: i * w, y: Math.max(0, move), w, h: height - Math.abs(move), dx: 0, dy: move };
      });
      const last = between(p, 0.9, 1);
      return look({}, { zIndex: 1, opacity: 1 - last }, { svgFilter: { outgoing: pieces(list, width, height) ?? '<feFlood flood-opacity="0"/>' } });
    }
    case "dust": {
      // A soft edge crosses the picture. Where it is half gone it breaks into grains, and the thinner it gets the further they blow.
      const band = 0.34 + intensity * 0.3;
      const edge = p * (1 + band);
      const angle = { left: 270, right: 90, up: 0, down: 180 }[direction];
      const mask = `linear-gradient(${angle}deg, transparent ${((edge - band) * 100).toFixed(2)}%, #000 ${(edge * 100).toFixed(2)}%)`;
      const grain = (3.4 + intensity * 2.6) * unit;
      const blow = (120 + intensity * 260) * unit;
      const noise = `<feTurbulence type="fractalNoise" baseFrequency="${(1 / (grain * 2)).toFixed(4)}" numOctaves="1" seed="4" result="n"/>`;
      const wind = `<feTurbulence type="fractalNoise" baseFrequency="${(0.012 / unit).toFixed(5)}" numOctaves="3" seed="9"/><feColorMatrix values="${sign > 0 ? 1.5 : -1.5} 0 0 0 ${sign > 0 ? -0.55 : 1.55} 0 1.6 0 0 -0.3 0 0 1 0 0 0 0 0 0 1" result="w"/>`;
      // Which grains are left: thinner picture, fewer of them.
      const left = '<feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0" result="nA"/><feColorMatrix in="SourceGraphic" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="a"/><feComposite in="a" in2="nA" operator="arithmetic" k1="0" k2="1.5" k3="-1" k4="0"/><feComponentTransfer result="grains"><feFuncA type="linear" slope="14"/></feComponentTransfer><feComponentTransfer in="SourceGraphic" result="solid"><feFuncA type="linear" slope="400"/></feComponentTransfer><feComposite in="solid" in2="grains" operator="in" result="dusty"/>';
      const still = `<feFlood flood-color="${horizontal ? "rgb(128,128,128)" : "rgb(128,128,128)"}"/><feComposite in2="a" operator="in" result="calm"/><feMerge result="map"><feMergeNode in="w"/><feMergeNode in="calm"/></feMerge>`;
      return look({ transform: `scale(${(1.06 - e * 0.06).toFixed(4)})` }, { zIndex: 1, maskImage: mask, WebkitMaskImage: mask }, {
        stageFilter: { outgoing: `${noise}${wind}${left}${still}<feDisplacementMap in="dusty" in2="map" scale="${f(blow)}" xChannelSelector="${horizontal ? "R" : "G"}" yChannelSelector="${horizontal ? "G" : "R"}"/>` },
      });
    }
    case "video_wall": {
      // Pull back until the picture is one screen of many, let the screens change over, and dive into the next.
      const across = count % 2 === 0 ? count + 1 : count;
      const away = ease("smooth", between(p, 0, 0.42));
      const near = ease("smooth", between(p, 0.58, 1));
      const size = 1 / (1 + (across - 1) * (away - near));
      const gap = 1 - 0.035 * Math.min(1, (away - near) * 3);
      const [w, h] = [width * size, height * size];
      const wall = size < 0.999 ? `<feOffset in="SourceGraphic" dx="0" dy="0" x="${f((width - w) / 2)}" y="${f((height - h) / 2)}" width="${f(w)}" height="${f(h)}"/><feTile/>` : undefined;
      const pose: CSSProperties = { transform: `scale(${(size * gap).toFixed(5)})` };
      const changed = cells(across, across, (c, r) => p > 0.3 + hash(c * 7 + r * 13 + 3) * 0.36 && !(c === (across - 1) / 2 && r === c) || (c === (across - 1) / 2 && r === c && p > 0.5));
      if (changed.length === 0) return look(HIDDEN, pose, { stageFilter: { outgoing: wall } });
      return look(pose, pose, { clip: p > 0.67 ? undefined : { incoming: toPath(changed) }, stageFilter: { incoming: wall, outgoing: wall }, overlays: [{ ...COVER, zIndex: -1, background: color }] });
    }
    case "echo_slide": {
      // Faint copies run ahead of the picture, each a little further.
      const reach = 0.03 + intensity * 0.07;
      const at = (lead: number) => ease(params.ease, clamp01(p * 1.02 + lead * Math.min(1, p * 6))) - 1;
      const [mx, my] = [dx * width, dy * height];
      const move = (t: number) => `dx="${f(t * mx)}" dy="${f(t * my)}"`;
      const copies = Array.from({ length: count }, (_, i) => {
        const j = count - i;
        const strength = 0.75 * (1 - (j - 0.3) / (count + 0.6));
        return `<feOffset in="SourceGraphic" ${move(at(j * reach))}/><feComponentTransfer result="c${i}"><feFuncA type="linear" slope="${strength.toFixed(3)}"/></feComponentTransfer>`;
      }).join("");
      const markup = `${copies}<feOffset in="SourceGraphic" ${move(at(0))} result="top"/><feMerge>${Array.from({ length: count }, (_, i) => `<feMergeNode in="c${i}"/>`).join("")}<feMergeNode in="top"/></feMerge>`;
      return look({}, { transform: `translate(${(dx * e * 12).toFixed(2)}%, ${(dy * e * 12).toFixed(2)}%)`, filter: `brightness(${(1 - e * 0.5).toFixed(3)})` }, { svgFilter: { incoming: at(0) > -0.0005 ? undefined : markup } });
    }
    case "colour_echo": {
      // The red, green and blue of the next scene arrive one after another and lock together.
      const reach = 0.08 + intensity * 0.36;
      const at = (lead: number) => ease(params.ease, between(p, (lead / 2) * reach, 1 - (1 - lead / 2) * reach)) - 1;
      const row = (channel: number) => [0, 1, 2].map((c) => [0, 1, 2].map((k) => (c === channel && k === channel ? 1 : 0)).join(" ") + " 0 0").join(" ");
      const layer = (channel: number, lead: number) => `<feColorMatrix in="SourceGraphic" values="${row(channel)} 0 0 0 1 0"/><feOffset dx="${f(at(lead) * dx * width)}" dy="${f(at(lead) * dy * height)}" result="k${channel}"/>`;
      const settled = at(2) > -0.0005;
      return look({}, { transform: `translate(${(dx * e * 10).toFixed(2)}%, ${(dy * e * 10).toFixed(2)}%)`, filter: `saturate(${(1 - e * 0.7).toFixed(3)}) brightness(${(1 - e * 0.55).toFixed(3)})` }, {
        svgFilter: { incoming: settled ? undefined : `${layer(0, 0)}${layer(1, 1)}${layer(2, 2)}<feBlend in="k0" in2="k1" mode="screen" result="kk"/><feBlend in="kk" in2="k2" mode="screen"/>` },
      });
    }
    case "shatter": {
      // A pane of glass: cracks run out from one point, then the shards let go from the middle outwards.
      const reach = Math.hypot(Math.max(cx, 1 - cx) * aspect, Math.max(cy, 1 - cy)) * 1.06;
      const rings = [0, 0.1, 0.24, 0.44, 0.7, 1];
      const corner = (ring: number, sector: number): Point => {
        const s = ((sector % count) + count) % count;
        const a = ((s + (ring === 0 ? 0 : jitter(ring * 31 + s * 7) * 0.32)) / count) * Math.PI * 2;
        const r = ring === 0 ? 0 : (rings[ring] + (ring < rings.length - 1 ? jitter(ring * 17 + s * 3) * 0.045 : 0.02)) * reach;
        return [cx + (Math.cos(a) * r) / aspect, cy + Math.sin(a) * r];
      };
      const left: Polygon[] = [];
      const flying: Polygon[] = [];
      for (let ring = 0; ring < rings.length - 1; ring++) {
        for (let s = 0; s < count; s++) {
          const shard: Polygon = ring === 0 ? [corner(0, s), corner(1, s), corner(1, s + 1)] : [corner(ring, s), corner(ring + 1, s), corner(ring + 1, s + 1), corner(ring, s + 1)];
          const seed = ring * 19 + s * 5;
          const go = 0.26 + rings[ring] * 0.3 + hash(seed) * 0.1;
          const t = between(p, go, go + 0.32 + (1 - intensity) * 0.12);
          if (t <= 0) { left.push(shard); continue; }
          if (t >= 1) continue;
          const [mx, my] = [shard.reduce((sum, q) => sum + q[0], 0) / shard.length, shard.reduce((sum, q) => sum + q[1], 0) / shard.length];
          const push = (0.12 + intensity * 0.4) * t;
          const turn = jitter(seed + 1) * t * (1.4 + intensity * 3);
          const thin = Math.cos(t * (2 + hash(seed + 2) * 3));
          const size = 1 - t * 0.35;
          flying.push(shard.map(([x, y]): Point => {
            const [ox, oy] = [(x - mx) * aspect * size * thin, (y - my) * size];
            return [mx + (mx - cx) * push * 1.6 + (ox * Math.cos(turn) - oy * Math.sin(turn)) / aspect, my + (my - cy) * push + t * t * 0.7 + ox * Math.sin(turn) + oy * Math.cos(turn)];
          }));
        }
      }
      const cracked = ease("ease_out", between(p, 0.02, 0.2));
      const cracks: Polygon[] = [];
      const crack = (a: Point, b: Point, wide: number) => {
        const [ux, uy] = [(b[0] - a[0]) * aspect, b[1] - a[1]];
        const long = Math.hypot(ux, uy) || 1;
        const [nx, ny] = [(-uy / long) * wide / aspect, (ux / long) * wide];
        cracks.push([[a[0] - nx, a[1] - ny], [b[0] - nx * 0.4, b[1] - ny * 0.4], [b[0] + nx * 0.4, b[1] + ny * 0.4], [a[0] + nx, a[1] + ny]]);
      };
      for (let ring = 1; ring < rings.length; ring++) for (let s = 0; s < count; s++) {
        if (rings[ring - 1] >= cracked) continue;
        const grown = clamp01((cracked - rings[ring - 1]) / (rings[ring] - rings[ring - 1]));
        const [a, b] = [corner(ring - 1, s), corner(ring, s)];
        crack(a, [a[0] + (b[0] - a[0]) * grown, a[1] + (b[1] - a[1]) * grown], 0.0014);
        if (grown >= 1 && ring < rings.length - 1) crack(corner(ring, s), corner(ring, s + 1), 0.0011);
      }
      const jolt = Math.exp(-p * 18) * (0.5 + intensity) * 16;
      const quake = `translate(${px(jitter(Math.floor(p * 40)) * jolt)}, ${px(jitter(Math.floor(p * 40) + 9) * jolt)})`;
      return look({ transform: `scale(${(1.12 - ease("glide", between(p, 0.2, 1)) * 0.12).toFixed(4)})` }, left.length > 0 ? { zIndex: 1, transform: `${quake} scale(${(1 + Math.min(1, p * 8) * 0.012).toFixed(4)})` } : HIDDEN, {
        clip: left.length > 0 && left.length < (rings.length - 1) * count ? { outgoing: toPath(left) } : undefined,
        shapes: [
          { d: drawn(cracks), fill: "#fff", opacity: 0.85 * (1 - between(p, 0.3, 0.62)) },
          { d: drawn(flying), gradient: { from: [0, 0], to: [1000 * aspect, 1000], stops: [[0, "rgba(255,255,255,0.55)"], [0.45, color], [1, "rgba(255,255,255,0.3)"]] }, stroke: "rgba(255,255,255,0.85)", strokeWidth: 2, opacity: 0.62 * (1 - between(p, 0.72, 0.98)) },
        ],
        overlays: [flash(Math.exp(-p * 30) * 0.5)],
      });
    }
    case "puzzle": {
      const rows = aspect >= 1 ? count : Math.round(count / aspect);
      const columns = Math.max(2, Math.round(rows * aspect));
      const [w, h] = [1 / columns, 1 / rows];
      /** One side of a piece from corner to corner, with a knob on it that points one way or the other. */
      const side = (from: Point, to: Point, knob: number): Point[] => {
        if (knob === 0) return [from];
        const [ux, uy] = [to[0] - from[0], to[1] - from[1]];
        // Knobs are as deep as they are wide on screen, whatever the shape of the frame. They point the
        // same way whichever end the side is drawn from, so the two pieces that share it fit together.
        const [nx, ny] = Math.abs(ux) > Math.abs(uy) ? [0, Math.abs(ux) * aspect * knob] : [(Math.abs(uy) * knob) / aspect, 0];
        const at = (a: number, out: number): Point => [from[0] + ux * a + nx * out, from[1] + uy * a + ny * out];
        const round = Array.from({ length: 11 }, (_, i): Point => { const a = -0.72 + (i / 10) * (Math.PI + 1.44); return at(0.5 - Math.cos(a) * 0.115, 0.115 + Math.sin(a) * 0.105); });
        return [from, at(0.36, -0.012), ...round, at(0.64, -0.012)];
      };
      const knob = (c: number, r: number, upright: boolean) => (hash(c * 11 + r * 29 + (upright ? 5 : 0)) > 0.5 ? 1 : -1);
      const shown: Polygon[] = [];
      const fresh: Polygon[] = [];
      for (let i = 0; i < rows * columns; i++) {
        const c = i % columns;
        const r = Math.floor(i / columns);
        const late = along((c + 0.5) / columns, (r + 0.5) / rows) * 0.34 + hash(i * 7 + 3) * 0.32;
        const t = between(p, late, late + 0.3);
        if (t <= 0) continue;
        const [x0, y0, x1, y1] = [c * w, r * h, (c + 1) * w, (r + 1) * h];
        const outline: Polygon = [
          ...side([x0, y0], [x1, y0], r === 0 ? 0 : knob(c, r, false)),
          ...side([x1, y0], [x1, y1], c === columns - 1 ? 0 : knob(c + 1, r, true)),
          ...side([x1, y1], [x0, y1], r === rows - 1 ? 0 : knob(c, r + 1, false)),
          ...side([x0, y1], [x0, y0], c === 0 ? 0 : knob(c, r, true)),
        ];
        const size = 0.4 + ease("back", t) * 0.602;
        const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
        const lift = (1 - ease("ease_out", t)) * (0.05 + intensity * 0.12);
        const piece = outline.map(([x, y]): Point => [mx + (x - mx) * size - dx * lift, my + (y - my) * size - dy * lift]);
        shown.push(piece);
        if (p < 0.97) fresh.push(piece);
      }
      if (shown.length === 0) return look(HIDDEN);
      const edges = 1 - between(p, 0.86, 0.98);
      return look({ transform: `scale(${(1.04 - e * 0.04).toFixed(4)})` }, { filter: `brightness(${(1 - e * 0.45).toFixed(3)})` }, {
        clip: p > 0.985 ? undefined : { incoming: toPath(shown) },
        shapes: [{ d: drawn(fresh), stroke: "rgba(0,0,0,0.5)", strokeWidth: 6, opacity: edges }, { d: drawn(fresh), stroke: color, strokeWidth: 2.5, opacity: edges * 0.9 }],
      });
    }
    case "spiral": {
      const rows = aspect >= 1 ? count : Math.round(count / aspect);
      const columns = Math.max(2, Math.round(rows * aspect));
      // Counted along a path that winds in from the first corner to the middle.
      const order = new Map<number, number>();
      let [top, bottom, start, end] = [0, rows - 1, 0, columns - 1];
      while (top <= bottom && start <= end) {
        for (let c = start; c <= end; c++) order.set(top * columns + c, order.size);
        top += 1;
        for (let r = top; r <= bottom; r++) order.set(r * columns + end, order.size);
        end -= 1;
        for (let c = end; top <= bottom && c >= start; c--) order.set(bottom * columns + c, order.size);
        bottom -= 1;
        for (let r = bottom; start <= end && r >= top; r--) order.set(r * columns + start, order.size);
        start += 1;
      }
      const total = rows * columns;
      const outward = direction === "right" || direction === "down";
      const when = (c: number, r: number) => { const at = order.get(r * columns + c)! / total; return (outward ? 1 - at : at) * 0.8; };
      const tail = 0.05 + intensity * 0.12;
      const inside = cells(columns, rows, (c, r) => p > when(c, r) + tail);
      const lit = (part: number) => cells(columns, rows, (c, r) => { const age = (p - when(c, r)) / tail; return age > part && age <= 1; });
      return look(inside.length === 0 ? HIDDEN : { transform: `scale(${(1.05 - e * 0.05).toFixed(4)})` }, { transform: `scale(${(1 + e * 0.05).toFixed(4)})` }, {
        clip: inside.length === 0 ? undefined : { incoming: toPath(inside) },
        shapes: [{ d: drawn(lit(0)), fill: color2 }, { d: drawn(lit(0.45)), fill: color }],
      });
    }
  }
}
