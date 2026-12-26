import type { CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import type { TransitionKind } from "../../types/timeline";
import { mix } from "./colour";
import { hash, jitter } from "./noise";
import { fbm, rect, regular, toPath, type Point, type Polygon } from "./shapes";
import type { DrawnShape, TransitionLook, TransitionParams } from "./transitions";

/** Transitions with a bit of theatre: cards, jelly, zips, hearts, speed lines and rain. */
export type PlayfulKind = Extract<
  TransitionKind,
  | "shuffle" | "jelly_push" | "drop_in" | "newspaper" | "room" | "zipper" | "digital_rain" | "tunnel" | "heart" | "bubbles" | "chevrons" | "speed_lines" | "equalizer" | "soundwave"
>;

const HIDDEN: CSSProperties = { opacity: 0 };
const COVER: CSSProperties = { position: "absolute", inset: 0 };
const NOTHING = "M0 0Z";
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
const between = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));

/** Small marks on a 3 by 5 grid that read as letters from far away. */
const GLYPHS = [0b111101101101111, 0b010110010010111, 0b111001111100111, 0b111001011001111, 0b101101111001001, 0b111100111001111, 0b100100111101111, 0b111001010100100, 0b101010101010101, 0b010111010101101, 0b110011110011110, 0b001011101110100];

export function playfulLook(kind: PlayfulKind, p: number, params: TransitionParams): TransitionLook {
  const { direction, intensity, width, height, color, color2, x: cx, y: cy } = params;
  const count = params.pieces;
  const e = ease(params.ease, p);
  const aspect = width / height;
  const unit = Math.min(width, height) / 1080;
  const px = (n: number) => `${(n * unit).toFixed(2)}px`;
  const [dx, dy] = ({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const)[direction];
  const horizontal = dx !== 0;
  const sign = dx + dy;
  const forward = sign > 0;
  const peak = Math.sin(Math.PI * p);
  const second = p >= 0.5;
  const look = (incoming: CSSProperties, outgoing: CSSProperties = {}, extra: Partial<TransitionLook> = {}): TransitionLook => ({ incoming, outgoing, overlays: [], ...extra });
  const drawn = (polygons: Polygon[], smooth = false) => toPath(polygons, 1000 * aspect, 1000, smooth);
  const shift = (amount: number) => `translate(${pct(dx * amount)}, ${pct(dy * amount)})`;
  const round = (radius: number) => (radius > 0.3 ? `inset(0 round ${px(radius)})` : undefined);
  const flash = (strength: number): CSSProperties => ({ ...COVER, background: "#fff", opacity: clamp01(strength) });
  /** Turns "how far along, how far across" into a point of the frame for the chosen direction. */
  const at = (along: number, across: number): Point => (horizontal ? [forward ? along : 1 - along, across] : [across, forward ? along : 1 - along]);
  /** From the chosen centre to the corner that is furthest from it, in heights of the frame. */
  const reach = Math.hypot(Math.max(cx, 1 - cx) * aspect, Math.max(cy, 1 - cy));
  if (p <= 0) return look(HIDDEN);
  if (p >= 1) return look({}, HIDDEN);

  switch (kind) {
    case "shuffle": {
      // Two cards: the front one slides aside and goes under, and the other takes its place.
      const lift = ease("smooth", between(p, 0, 0.26)) - ease("smooth", between(p, 0.74, 1));
      const size = 1 - lift * (0.3 + intensity * 0.16);
      const apart = Math.sin(Math.PI * ease("smooth", between(p, 0.08, 0.92))) * (size / 2 + 0.03);
      const pose = (side: number, front: boolean): CSSProperties => ({
        transform: `${shift(side * apart)} scale(${(size * (front ? 1 : 1 - lift * 0.08)).toFixed(4)}) rotate(${(side * lift * (3 + intensity * 7)).toFixed(2)}deg)`,
        clipPath: round(lift * 46),
        filter: `brightness(${(front ? 1 : 1 - lift * 0.35).toFixed(3)})`,
        zIndex: front ? 2 : 1,
      });
      return look(pose(-1, second), pose(1, !second), { overlays: [{ ...COVER, zIndex: -1, background: color }] });
    }
    case "jelly_push": {
      // The pictures push like jelly: squeezed while they rush, stretched where they overshoot.
      const t = ease(params.ease, between(p, 0, 0.56));
      const speed = Math.sin(Math.PI * between(p, 0, 0.56));
      const squeeze = speed * (0.1 + intensity * 0.32);
      // Once it has arrived it wobbles, longer and then wider, until it comes to rest.
      const after = Math.max(0, p - 0.5);
      const wobble = Math.sin(after * Math.PI * 7) * Math.exp(-after * 7) * (0.06 + intensity * 0.2) * (1 - between(p, 0.85, 1));
      const [enter, leave] = { left: ["100% 50%", "0% 50%"], right: ["0% 50%", "100% 50%"], up: ["50% 100%", "50% 0%"], down: ["50% 0%", "50% 100%"] }[direction];
      const long = (amount: number, wide: number) => (horizontal ? `scale(${amount.toFixed(4)}, ${wide.toFixed(4)})` : `scale(${wide.toFixed(4)}, ${amount.toFixed(4)})`);
      return look(
        { transform: t < 1 ? `${shift(t - 1)} ${long(1 + squeeze * 0.5, 1 - squeeze * 0.35)}` : long(1 + Math.max(0, wobble), 1 + Math.max(0, -wobble)), transformOrigin: t < 1 ? "50% 50%" : enter, borderRadius: px(speed * 60), overflow: "hidden" },
        { transform: `${shift(t * 1.02)} ${long(1 - squeeze * 0.6, 1 + squeeze * 0.12)}`, transformOrigin: leave, filter: `brightness(${(1 - t * 0.25).toFixed(3)})` },
        { overlays: [{ ...COVER, zIndex: -1, background: color }] },
      );
    }
    case "drop_in": {
      const t = ease(params.ease === "smooth" ? "bounce" : params.ease, p);
      // The landing is felt by the picture underneath, a little less each time.
      const hits = [0.36, 0.73, 0.91].map((hit, i) => (p > hit ? Math.exp(-(p - hit) * 22) * 0.5 ** i : 0));
      const thud = hits.reduce((sum, hit) => sum + hit, 0) * (0.4 + intensity);
      return look(
        { transform: `${shift(t - 1)} rotate(${((1 - t) * jitter(3) * 5 * intensity).toFixed(2)}deg)`, boxShadow: `0 0 ${px(90)} rgba(0,0,0,0.55)` },
        { transform: `${shift(thud * 0.035)} scale(${(1 - thud * 0.02).toFixed(4)})`, filter: `brightness(${(1 - clamp01(t) * 0.5).toFixed(3)})` },
      );
    }
    case "newspaper": {
      const t = ease(params.ease === "smooth" ? "ease_out" : params.ease, between(p, 0, 0.82));
      const turns = (1 + Math.round(intensity * 3)) * 360 * (forward ? 1 : -1);
      const land = p > 0.82 ? Math.exp(-(p - 0.82) * 30) : 0;
      return look(
        { zIndex: 1, transform: `scale(${(t * (1 + land * 0.05)).toFixed(4)}) rotate(${((1 - t) * -turns).toFixed(2)}deg)`, boxShadow: `0 ${px(30)} ${px(120)} rgba(0,0,0,0.65)`, filter: `blur(${px((1 - t) * 7)})` },
        { transform: `scale(${(1 - t * 0.06).toFixed(4)})`, filter: `brightness(${(1 - t * 0.6).toFixed(3)}) blur(${px(t * 6)})` },
      );
    }
    case "room": {
      // The camera turns inside a room, and each picture is one of its walls.
      const depth = (horizontal ? width : height) / 2;
      const turn = (angle: number) => `perspective(${(depth * (4.4 - intensity * 2)).toFixed(0)}px) translateZ(${depth.toFixed(1)}px) ${horizontal ? `rotateY(${angle.toFixed(3)}deg)` : `rotateX(${(-angle).toFixed(3)}deg)`} translateZ(${(-depth).toFixed(1)}px)`;
      const shade = (away: number) => `brightness(${(1 - Math.sin((away * Math.PI) / 2) * 0.5).toFixed(3)})`;
      return look({ transform: turn(sign * 90 * (1 - e)), filter: shade(1 - e) }, { transform: turn(-sign * 90 * e), filter: shade(e) }, { overlays: [{ ...COVER, zIndex: -1, background: "#000" }] });
    }
    case "zipper": {
      const pull = ease(params.ease, between(p, 0.08, 0.68)) * 1.16 - 0.08;
      const open = ease("smooth", between(p, 0.54, 1)) * 0.66;
      const wide = 0.1 + intensity * 0.22;
      const n = 40;
      /** Half of the opening at a place along the zip: closed ahead of the slider, wider the longer ago it passed. */
      const gap = (a: number) => (a >= pull ? 0 : ((pull - a) / 1.1) ** 1.25 * wide + open);
      const across = horizontal ? 1 : 1 / aspect;
      const spot = (a: number, out: number): Point => at(a, 0.5 + out * across);
      const hole: Polygon = [];
      for (let i = 0; i <= n; i++) hole.push(spot((i / n) * Math.min(1, pull), gap((i / n) * Math.min(1, pull))));
      for (let i = n; i >= 0; i--) hole.push(spot((i / n) * Math.min(1, pull), -gap((i / n) * Math.min(1, pull))));
      const tape = (side: number, from: number, to: number): Polygon => [...Array.from({ length: n + 1 }, (_, i) => spot(-0.02 + (i / n) * 1.04, side * (gap(-0.02 + (i / n) * 1.04) + from))), ...Array.from({ length: n + 1 }, (_, i) => spot(1.02 - (i / n) * 1.04, side * (gap(1.02 - (i / n) * 1.04) + to)))];
      const teeth = Array.from({ length: count * 2 }, (_, i): Polygon => {
        const side = i % 2 === 0 ? 1 : -1;
        const a = (i + 0.5) / (count * 2);
        const half = 0.36 / count;
        const g = gap(a);
        const lean = gap(a - half) - gap(a + half);
        return [spot(a - half, side * (g + lean * 0.5 - 0.009)), spot(a + half, side * (g - lean * 0.5 - 0.009)), spot(a + half, side * (g - lean * 0.5 + 0.017)), spot(a - half, side * (g + lean * 0.5 + 0.017))];
      });
      const body: Polygon = [spot(pull - 0.045, -0.034), spot(pull - 0.045, 0.034), spot(pull + 0.012, 0.03), spot(pull + 0.04, 0.012), spot(pull + 0.04, -0.012), spot(pull + 0.012, -0.03)];
      const sway = Math.sin(p * 26) * 0.012 * peak;
      const tab: Polygon = [spot(pull + 0.02, -0.011), spot(pull + 0.02, 0.011), spot(pull + 0.13, 0.017 + sway), spot(pull + 0.13, -0.017 + sway)];
      const gone = Math.min(between(p, 0, 0.07), 1 - between(p, 0.9, 1));
      const metal = (shade: number) => mix(color, shade > 0 ? "#ffffff" : "#000000", Math.abs(shade));
      return look({ transform: `scale(${(1.06 - e * 0.06).toFixed(4)})` }, {}, {
        clip: { incoming: pull > 0 ? toPath([hole]) : NOTHING },
        shapes: [
          { d: drawn([tape(1, 0, 0.034), tape(-1, 0, 0.034)]), fill: color2, opacity: gone, glow: { color: "rgba(0,0,0,0.7)", size: 34 } },
          { d: drawn(teeth), fill: metal(0.2), stroke: metal(-0.45), strokeWidth: 1.6, opacity: gone },
          { d: drawn([tab]), fill: metal(-0.12), stroke: metal(-0.5), strokeWidth: 2, opacity: gone },
          { d: drawn([body]), fill: metal(0.34), stroke: metal(-0.5), strokeWidth: 2.4, opacity: gone, glow: { color: "rgba(0,0,0,0.7)", size: 22 } },
        ],
      });
    }
    case "digital_rain": {
      const columns = aspect >= 1 ? count : Math.round(count * aspect * 1.4);
      const cell = aspect / columns;
      const rows = Math.ceil(1 / (cell * 1.35));
      const tail = 7 + Math.round(intensity * 12);
      const tick = Math.floor(p * 30);
      const bright: Polygon[] = [];
      const soft: Polygon[] = [];
      const dim: Polygon[] = [];
      const open: Polygon[] = [];
      for (let c = 0; c < columns; c++) {
        const late = hash(c * 7 + 3) * 0.38;
        const head = between(p, late, late + 0.6) * (rows + tail + 1);
        const shown = Math.min(rows, Math.max(0, head - tail));
        if (shown > 0) open.push(rect(c / columns, 0, 1.01 / columns, shown / rows));
        for (let r = Math.max(0, Math.floor(head - tail)); r < Math.min(rows, head); r++) {
          const age = (head - r) / tail;
          const glyph = GLYPHS[Math.floor(hash(c * 31 + r * 17 + (hash(r + c) > 0.7 ? tick : 0)) * GLYPHS.length)];
          const list = age < 1.2 / tail ? bright : age < 0.5 ? soft : dim;
          for (let bit = 0; bit < 15; bit++) {
            if (!((glyph >> (14 - bit)) & 1)) continue;
            list.push(rect((c + 0.16 + (bit % 3) * 0.23) / columns, (r + 0.14 + Math.floor(bit / 3) * 0.15) / rows, 0.2 / columns, 0.125 / rows));
          }
        }
      }
      return look(open.length > 0 ? { transform: `scale(${(1.05 - e * 0.05).toFixed(4)})` } : HIDDEN, { filter: `brightness(${(1 - between(p, 0, 0.5) * 0.72).toFixed(3)}) saturate(${(1 - between(p, 0, 0.5) * 0.6).toFixed(3)})` }, {
        clip: open.length > 0 ? { incoming: toPath(open) } : undefined,
        shapes: [{ d: drawn(dim), fill: color, opacity: 0.45 }, { d: drawn(soft), fill: color, opacity: 0.9 }, { d: drawn(bright), fill: mix(color, "#ffffff", 0.75), glow: { color, size: 22 } }],
      });
    }
    case "tunnel": {
      // Frames inside frames rush at the camera, and the next scene is what lies at the end.
      const hole = ease(params.ease === "smooth" ? "ease_in" : params.ease, p) ** 1.25 * 1.1;
      const frame = (size: number): Polygon => {
        const [w, h] = [size * Math.max(cx, 1 - cx) * 2, size * Math.max(cy, 1 - cy) * 2];
        const r = 0.06 * Math.min(1, size * 2) * (1 - between(size, 0.8, 1.2));
        const twist = (1 - Math.min(1, size)) * intensity * 0.9 * peak;
        const corners: [number, number, number][] = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]];
        return corners.flatMap(([sx, sy, q]) => Array.from({ length: 7 }, (_, i): Point => {
          const a = (q + i / 6) * (Math.PI / 2);
          const [ox, oy] = [(sx * w * aspect) / 2 - sx * r + Math.cos(a) * r, (sy * h) / 2 - sy * r + Math.sin(a) * r];
          return [cx + (ox * Math.cos(twist) - oy * Math.sin(twist)) / aspect, cy + ox * Math.sin(twist) + oy * Math.cos(twist)];
        }));
      };
      const step = 1.32;
      const shapes = Array.from({ length: count }, (_, i): DrawnShape => {
        const inner = hole * step ** i + 0.012 * i * Math.min(1, p * 12);
        const outer = hole * step ** (i + 1) + 0.012 * (i + 1) * Math.min(1, p * 12);
        return { d: `${drawn([frame(outer)])}${drawn([[...frame(inner)].reverse()])}`, fill: mix(i % 2 === 0 ? color : color2, "#000000", (i / count) * 0.35) };
      });
      return look({ transform: `scale(${(0.5 + Math.min(1, hole) * 0.5).toFixed(4)})`, transformOrigin: `${pct(cx)} ${pct(cy)}` }, { transform: `scale(${(1 + e * (0.3 + intensity * 0.7)).toFixed(4)})`, transformOrigin: `${pct(cx)} ${pct(cy)}` }, {
        clip: { incoming: toPath([frame(Math.max(0.001, hole))]) },
        shapes: shapes.reverse(),
        overlays: [],
      });
    }
    case "heart": {
      const size = (lead: number) => ease(params.ease === "smooth" ? "ease_in" : params.ease, clamp01(p * 1.12 + lead)) * reach * 0.205;
      const shape = (s: number): Polygon => Array.from({ length: 72 }, (_, i): Point => {
        const a = (i / 72) * Math.PI * 2;
        const beat = 1 + Math.sin(p * Math.PI * 6) * 0.06 * intensity * peak;
        return [cx + (0.95 * Math.sin(a) ** 3 * s * beat * 16) / 16 / aspect * 16, cy - ((13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16) * s * beat * 16 * 0.95 - s * 1.2];
      });
      const [a, b, c] = [shape(size(0)), shape(size(-0.06)), shape(size(-0.12))];
      return look({ transform: `scale(${(1.1 - e * 0.1).toFixed(4)})` }, { transform: `scale(${(1 + e * 0.08).toFixed(4)})` }, {
        clip: { incoming: size(-0.12) > 0.0005 ? toPath([c]) : NOTHING },
        shapes: [
          { d: `${drawn([a])}${drawn([[...b].reverse()])}`, fill: color, glow: { color: "rgba(0,0,0,0.4)", size: 40 } },
          { d: `${drawn([b])}${drawn([[...c].reverse()])}`, fill: color2 },
        ],
      });
    }
    case "bubbles": {
      // Each bubble grows in colour, then a second one inside it opens onto the next scene.
      const columns = Math.max(1, Math.round(Math.sqrt(count * aspect)));
      const rows = Math.ceil(count / columns);
      const grid = Array.from({ length: columns * rows }, (_, i) => {
        const [c, r] = [i % columns, Math.floor(i / columns)];
        return { x: (c + 0.5 + jitter(i * 3 + 1) * 0.36) / columns, y: (r + 0.5 + jitter(i * 5 + 2) * 0.36) / rows, big: 1.25 / Math.min(columns / aspect, rows) };
      });
      const late = (i: number, y: number) => (1 - y) * 0.2 + hash(i * 7) * (0.06 + intensity * 0.2);
      const rise = 0.12 * (1 - e);
      const ball = (i: number, start: number): Polygon | null => {
        const { x, y, big } = grid[i];
        const t = ease("ease_out", between(p, late(i, y) + start, late(i, y) + start + 0.42));
        return t > 0 ? regular(x, y + rise, t * big, 30, aspect) : null;
      };
      const all = grid.map((_, i) => i);
      const paint = (start: number, which: number) => all.filter((i) => i % 2 === which).map((i) => ball(i, start)).filter((b) => b !== null);
      const inside = all.map((i) => ball(i, 0.24)).filter((b) => b !== null);
      const done = p > 0.94;
      // Colour only where the next scene is not through yet, so it sits under the scene's own cut-out.
      return look({ transform: `scale(${(1.06 - e * 0.06).toFixed(4)})`, zIndex: 1 }, {}, {
        clip: done ? undefined : { incoming: inside.length > 0 ? toPath(inside) : NOTHING },
        under: [{ d: drawn(paint(0, 0)), fill: color }, { d: drawn(paint(0.02, 1)), fill: color2 }],
      });
    }
    case "chevrons": {
      const depth = 0.2 + intensity * 0.5;
      const gapped = 0.085 + 0.12 / count;
      const run = ease(params.ease, p) * (1 + depth + gapped * (count + 1)) - depth * 0.02;
      const front = (lead: number): Point[] => [at(run + lead - depth, -0.01), at(run + lead, 0.5), at(run + lead - depth, 1.01)];
      const inside: Polygon = [at(-2, -0.01), ...front(-gapped * (count + 0.4)), at(-2, 1.01)];
      const shapes = Array.from({ length: count }, (_, i): DrawnShape => {
        const [a, b] = [front(-gapped * i), front(-gapped * (i + 1))];
        return { d: drawn([[...a, ...[...b].reverse()]]), fill: i % 2 === 0 ? color : color2, glow: { color: "rgba(0,0,0,0.35)", size: 24 } };
      });
      const last = front(-gapped * count);
      shapes.push({ d: drawn([[...last, ...[...front(-gapped * (count + 0.4))].reverse()]]), fill: mix(color, "#000000", 0.35) });
      return look({ transform: shift((1 - e) * -0.08) }, { transform: shift(e * 0.12), filter: `brightness(${(1 - e * 0.3).toFixed(3)})` }, { clip: { incoming: toPath([forward === horizontal ? inside : [...inside].reverse()]) }, shapes });
    }
    case "speed_lines": {
      const step = Math.floor(p * 18);
      const force = peak ** 0.7;
      const rays = Array.from({ length: count }, (_, i): Polygon => {
        const a = ((i + jitter(step * 13 + i) * 0.45) / count) * Math.PI * 2;
        const half = ((0.1 + hash(step * 7 + i * 3) * 0.42) / count) * Math.PI;
        const inner = reach * (1 - force * (0.35 + intensity * 0.4) * (0.55 + hash(step * 5 + i) * 0.45));
        const edge = (angle: number, r: number): Point => [cx + (Math.cos(angle) * r) / aspect, cy + Math.sin(angle) * r];
        return [edge(a, inner), edge(a - half, reach * 1.5), edge(a + half, reach * 1.5)];
      });
      const [a, b] = [ease("ease_in", between(p, 0, 0.5)), 1 - ease("ease_out", between(p, 0.5, 1))];
      const origin = `${pct(cx)} ${pct(cy)}`;
      const pose = (t: number): CSSProperties => ({ transform: `scale(${(1 + t * (0.35 + intensity * 1.2)).toFixed(4)})`, transformOrigin: origin, filter: `contrast(${(1 + t * 0.35).toFixed(3)}) blur(${px(t * 10)})` });
      const extra = { shapes: [{ d: drawn(rays), fill: color, opacity: clamp01(force * 1.3) }], overlays: [flash(Math.exp(-Math.abs(p - 0.5) * 34) * 0.85)] };
      return second ? look(pose(b), HIDDEN, extra) : look(HIDDEN, pose(a), extra);
    }
    case "equalizer": {
      const bars: Polygon[] = [];
      const caps: Polygon[] = [];
      const inside: Polygon[] = [];
      const long = 1 / count;
      for (let i = 0; i < count; i++) {
        const late = fbm(i * 0.9, 2, 6) * 0.26;
        const bob = (seed: number) => jitter(Math.floor(p * 22) * 3 + i * 7 + seed) * 0.12 * (0.3 + intensity) * peak;
        const head = Math.max(0, ease("ease_out", between(p, late, late + 0.42)) * 1.12 + (p > late + 0.03 && p < late + 0.36 ? bob(1) : 0));
        const tail = ease("smooth", between(p, late + 0.28, late + 0.72)) * 1.1;
        const [a, b] = [i * long, (i + 1) * long + 0.0008];
        const slab = (from: number, to: number): Polygon => [at(from, a), at(to, a), at(to, b), at(from, b)];
        if (head > tail) {
          bars.push(slab(tail, head));
          if (head < 1.05) caps.push(slab(Math.max(tail, head - 0.014), head));
        }
        if (tail > 0) inside.push(slab(-0.01, tail));
      }
      return look({ transform: `scale(${(1.08 - ease("glide", between(p, 0.3, 1)) * 0.08).toFixed(4)})` }, { transform: `scale(${(1 + e * 0.05).toFixed(4)})` }, {
        clip: { incoming: inside.length > 0 ? toPath(inside.map((s) => (forward === horizontal ? s : [...s].reverse()))) : NOTHING },
        shapes: [{ d: drawn(bars), fill: color }, { d: drawn(caps), fill: color2 }],
      });
    }
    case "soundwave": {
      const front = -0.06 + ease(params.ease, p) * 1.12;
      const tall = (0.08 + intensity * 0.3) * clamp01(peak * 1.8);
      const long = 1 / count;
      const inside: Polygon[] = [];
      const bars: Polygon[] = [];
      const ghosts: Polygon[] = [];
      for (let i = 0; i < count; i++) {
        const sound = Math.abs(Math.sin(i * 0.9 + p * 15) * 0.5 + Math.sin(i * 2.3 - p * 23) * 0.32 + jitter(i * 5) * 0.3);
        const tip = front + sound * tall;
        const [a, b] = [i * long, (i + 1) * long + 0.0008];
        inside.push([at(-0.2, a), at(tip, a), at(tip, b), at(-0.2, b)]);
        const [c, d] = [a + long * 0.22, a + long * 0.78];
        bars.push([at(tip - 0.004, c), at(tip + sound * tall * 0.55 + 0.006, c), at(tip + sound * tall * 0.55 + 0.006, d), at(tip - 0.004, d)]);
        ghosts.push([at(tip + sound * tall * 0.55, c), at(tip + sound * tall * 1.2 + 0.01, c), at(tip + sound * tall * 1.2 + 0.01, d), at(tip + sound * tall * 0.55, d)]);
      }
      const lit = clamp01(peak * 4);
      return look({ transform: `scale(${(1.05 - e * 0.05).toFixed(4)})` }, { transform: `scale(${(1 + e * 0.05).toFixed(4)})`, filter: `brightness(${(1 - e * 0.25).toFixed(3)})` }, {
        clip: { incoming: toPath(inside.map((s) => (forward === horizontal ? s : [...s].reverse()))) },
        shapes: [{ d: drawn(ghosts), fill: color, opacity: lit * 0.4 }, { d: drawn(bars), fill: color, opacity: lit, glow: { color, size: 26 } }],
      });
    }
  }
}
