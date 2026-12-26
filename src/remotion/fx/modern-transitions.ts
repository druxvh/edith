import type { CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import type { TransitionKind } from "../../types/timeline";
import { hue, mix } from "./colour";
import { hash, jitter } from "./noise";
import { regular, toPath, type Point, type Polygon } from "./shapes";
import type { DrawnShape, TransitionLook, TransitionParams } from "./transitions";

/**
 * Transitions that borrow from interfaces and launch films: pages with depth, cards, real motion
 * blur, glass and light. They ease the way modern interfaces do unless another curve is chosen.
 */
export type ModernKind = Extract<
  TransitionKind,
  | "depth_push" | "card_swap" | "feed_swipe" | "parallax" | "glide_blur" | "fluted" | "glass_orb" | "light_edge" | "curve" | "stairs" | "gradient_wash"
  | "shockwave" | "focus_pull" | "warp" | "aperture" | "snapshot" | "paper_tear"
>;

const HIDDEN: CSSProperties = { opacity: 0 };
const COVER: CSSProperties = { position: "absolute", inset: 0 };
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
const between = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));

export function modernLook(kind: ModernKind, p: number, params: TransitionParams): TransitionLook {
  const { direction, intensity, width, height, color, pieces, x: cx, y: cy } = params;
  const curve = params.ease === "smooth" ? "glide" : params.ease;
  const e = ease(curve, p);
  const aspect = width / height;
  const unit = Math.min(width, height) / 1080;
  const px = (n: number) => `${(n * unit).toFixed(2)}px`;
  const [dx, dy] = ({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const)[direction];
  const horizontal = dx !== 0;
  const forward = dx + dy > 0;
  const peak = Math.sin(Math.PI * p);
  const second = p >= 0.5;
  /** From the chosen centre to the corner furthest from it, in heights of the frame. */
  const far = Math.hypot(Math.max(cx, 1 - cx) * aspect, Math.max(cy, 1 - cy));
  const look = (incoming: CSSProperties, outgoing: CSSProperties = {}, extra: Partial<TransitionLook> = {}): TransitionLook => ({ incoming, outgoing, overlays: [], ...extra });
  const shift = (amount: number) => `translate(${pct(dx * amount)}, ${pct(dy * amount)})`;
  const round = (radius: number) => (radius > 0.3 ? `inset(0 round ${px(radius)})` : undefined);
  const drawn = (polygons: Polygon[], smooth = false) => toPath(polygons, 1000 * aspect, 1000, smooth);
  const flash = (strength: number, tint = "#fff"): CSSProperties => ({ ...COVER, background: tint, opacity: clamp01(strength) });
  /** Turns "how far along, how far across" into a point of the frame for the chosen direction. */
  const at = (along: number, across: number): Point => (horizontal ? [forward ? along : 1 - along, across] : [across, forward ? along : 1 - along]);
  /** How fast the scenes are moving, from 0 to about 1, for blur that follows the speed. */
  const speed = clamp01((ease(curve, Math.min(1, p + 0.02)) - ease(curve, Math.max(0, p - 0.02))) / 0.04 / 3.4);

  switch (kind) {
    case "depth_push": {
      // The old page sinks back while the new one slides over it.
      const corner = 64 * Math.min(1, (1 - e) * 6);
      return look(
        { transform: shift(-(1 - e) * 1.02), clipPath: round(corner), filter: `brightness(${1 + (1 - e) * 0.06})` },
        { transform: `${shift(e * 0.12)} scale(${1 - e * (0.08 + intensity * 0.16)})`, clipPath: round(Math.min(1, e * 6) * 64), filter: `brightness(${1 - e * 0.62}) blur(${px(e * intensity * 14)})` },
        { overlays: [{ ...COVER, transform: shift(-(1 - e) * 1.02), borderRadius: px(corner), boxShadow: `inset 0 0 0 ${px(2)} rgba(255,255,255,${(0.32 * Math.min(1, (1 - e) * 5)).toFixed(3)})` }] },
      );
    }
    case "card_swap": {
      // Both scenes become cards on a table, one takes the place of the other, and it opens up.
      const lift = ease("glide", between(p, 0, 0.42)) - ease("glide", between(p, 0.58, 1));
      const size = 1 - lift * (0.2 + intensity * 0.18);
      const slide = ease("glide", between(p, 0.16, 0.84));
      const gap = 1.08;
      const pose = (offset: number): CSSProperties => ({ transform: `${shift(offset * gap * size)} scale(${(size * (1 - Math.abs(offset) * 0.06)).toFixed(4)}) rotate(${(offset * (dx + dy) * lift * 3).toFixed(2)}deg)`, clipPath: round(lift * 60), filter: `brightness(${(1 - Math.abs(offset) * 0.3).toFixed(3)})` });
      return look(pose(slide - 1), pose(slide));
    }
    case "feed_swipe": {
      // A flick through a feed: a gap between the clips, and a small overshoot as it settles.
      const t = ease(params.ease === "smooth" ? "anticipate" : params.ease, p);
      const hold = Math.sin(Math.PI * p);
      const size = 1 - hold * 0.06;
      const pose = (offset: number): CSSProperties => ({ transform: `${shift(offset * 1.06)} scale(${size.toFixed(4)})`, clipPath: round(hold * 54), filter: `blur(${px(speed * intensity * 5)})` });
      return look(pose(t - 1), pose(t));
    }
    case "parallax": {
      // The edge travels the whole frame while the pictures behind it only drift.
      const drift = 0.18 + intensity * 0.32;
      const edge: Polygon = [at(0, 0), at(e, 0), at(e, 1), at(0, 1)];
      return look(
        { transform: shift(-(1 - e) * drift), filter: `brightness(${1 + (1 - e) * 0.18})` },
        { transform: shift(e * drift), filter: `brightness(${1 - e * 0.55})` },
        { clip: { incoming: e > 0.001 ? toPath([edge]) : "M0 0Z" }, shapes: [{ d: drawn([[at(e - 0.0015, -0.1), at(e + 0.0015, -0.1), at(e + 0.0015, 1.1), at(e - 0.0015, 1.1)]]), fill: "#fff", opacity: peak * 0.7, glow: { color: "rgba(0,0,0,0.8)", size: 60 } }] },
      );
    }
    case "glide_blur": {
      // Blur only along the way it moves, as a shutter would leave it.
      const smear = speed * (30 + intensity * 90) * unit;
      const filter = smear > 0.6 ? `<feGaussianBlur stdDeviation="${horizontal ? `${smear.toFixed(1)} 0` : `0 ${smear.toFixed(1)}`}" edgeMode="duplicate"/>` : undefined;
      const pose = (offset: number): CSSProperties => ({ transform: `${shift(offset)} scale(${(1 + peak * 0.02).toFixed(4)})` });
      return look(pose(e - 1), pose(e), { svgFilter: { incoming: filter, outgoing: filter } });
    }
    case "fluted": {
      // Reeded glass passes in front: each rib bends its strip of the picture, and the cut happens behind it.
      const strength = Math.sin(Math.PI * p) ** 0.8;
      const rib = (46 + (1 - intensity) * 70) * unit;
      const steps = 12;
      const stripes = Array.from({ length: steps }, (_, i) => {
        const level = Math.round((1 - (i + 0.5) / steps) * 255);
        return `<feFlood x="${((i * rib) / steps).toFixed(2)}" y="0" width="${(rib / steps + 0.3).toFixed(2)}" height="${height}" flood-color="rgb(${level},128,128)" result="s${i}"/>`;
      }).join("");
      const merge = `<feMerge x="0" y="0" width="${rib.toFixed(2)}" height="${height}" result="rib">${Array.from({ length: steps }, (_, i) => `<feMergeNode in="s${i}"/>`).join("")}</feMerge><feTile in="rib" result="ribs"/>`;
      const filter = strength > 0.02 ? `${stripes}${merge}<feDisplacementMap in="SourceGraphic" in2="ribs" scale="${(strength * rib * 2.4).toFixed(1)}" xChannelSelector="R" yChannelSelector="G"/>` : undefined;
      const change = between(p, 0.36, 0.64);
      const slide = (amount: number) => `translateX(${pct(amount)}) scale(${(1 + strength * 0.1).toFixed(4)})`;
      const bright = `brightness(${(1 + strength * 0.12).toFixed(3)}) saturate(${(1 + strength * 0.2).toFixed(3)}) blur(${px(strength * 2.5)})`;
      const line = `${rib.toFixed(2)}px`;
      return look(
        { transform: slide((1 - e) * 0.08), filter: bright, opacity: change },
        { transform: slide(-e * 0.08), filter: bright },
        { svgFilter: { incoming: filter, outgoing: filter }, overlays: [{ ...COVER, opacity: strength, background: `repeating-linear-gradient(90deg, rgba(255,255,255,0.34) 0, rgba(255,255,255,0.05) calc(${line} * 0.14), rgba(255,255,255,0) calc(${line} * 0.5), rgba(0,0,0,0.2) calc(${line} * 0.93), rgba(0,0,0,0.3) ${line})` }] },
      );
    }
    case "glass_orb": {
      // A drop of glass floats up with the next scene inside it, then swells past the frame.
      const rise = ease("spring", between(p, 0, 0.5));
      const open = ease("glide", between(p, 0.4, 1));
      const reach = Math.hypot(aspect, 1) / 2 + 0.06;
      const radius = 0.21 * ease("back", between(p, 0, 0.32)) * (1 - open) + reach * open;
      const cx = 0.5;
      const cy = 1.25 - rise * 0.75;
      const ball = (r: number, x = cx, y = cy) => regular(x, y, Math.max(0, r), 72, aspect);
      const lit = clamp01((1 - open) * 1.8);
      const crescent = (r: number, thick: number, from: number, sweep: number): Polygon => {
        const n = 26;
        const arc = (rr: number, k: number): Point => { const a = from + (k / n) * sweep; return [cx + (Math.cos(a) * rr) / aspect, cy + Math.sin(a) * rr]; };
        const swell = (k: number) => r - Math.sin((k / n) * Math.PI) * thick;
        return [...Array.from({ length: n + 1 }, (_, k) => arc(r, k)), ...Array.from({ length: n + 1 }, (_, k) => arc(swell(n - k), n - k))];
      };
      const shapes: DrawnShape[] = lit > 0.01 ? [
        { d: drawn([ball(radius)]), stroke: "rgba(0,0,0,0.35)", strokeWidth: 26, opacity: lit * 0.4, glow: { color: "rgba(0,0,0,0.9)", size: 70 } },
        { d: drawn([ball(radius)]), gradient: { from: [cx * 1000 * aspect - radius * 700, cy * 1000 - radius * 900], to: [cx * 1000 * aspect + radius * 700, cy * 1000 + radius * 900], stops: [[0, "rgba(255,255,255,0.4)"], [0.28, "rgba(255,255,255,0.04)"], [0.7, "rgba(255,255,255,0)"], [1, "rgba(255,255,255,0.28)"]] }, opacity: lit },
        { d: drawn([crescent(radius * 0.955, radius * 0.11, -2.75, 1.25)]), fill: "#fff", opacity: lit * 0.85, glow: { color: "#fff", size: 18 } },
        { d: drawn([crescent(radius * 0.965, radius * 0.06, 0.45, 0.9)]), fill: "#fff", opacity: lit * 0.6 },
        { d: drawn([ball(radius)]), stroke: "#fff", strokeWidth: 5, opacity: lit * 0.75 },
      ] : [];
      return look(
        { transform: `translateY(${pct((cy - 0.5) * 0.5)}) scale(${(1 + (1 - open) * (0.18 + intensity * 0.5)).toFixed(4)})`, filter: `saturate(${(1 + lit * 0.3).toFixed(3)}) brightness(${(1 + lit * 0.12).toFixed(3)})` },
        { transform: `scale(${(1 + e * 0.08).toFixed(4)})`, filter: `brightness(${(1 - ease("smooth", between(p, 0, 0.6)) * 0.35).toFixed(3)}) blur(${px(ease("smooth", between(p, 0, 0.7)) * 9)})` },
        { clip: { incoming: open > 0.995 ? undefined : radius > 0.002 ? toPath([ball(radius)]) : "M0 0Z" }, shapes },
      );
    }
    case "light_edge": {
      // A line of light leans across the frame and leaves the next scene glowing behind it.
      const lean = 0.2;
      const front = -lean - 0.05 + ease(params.ease === "smooth" ? "smooth" : params.ease, p) * (1.1 + lean * 2);
      const line = (lead: number, thick: number): Polygon => [at(front + lead + lean, 0), at(front + lead + lean + thick, 0), at(front + lead - lean + thick, 1), at(front + lead - lean, 1)];
      const inside: Polygon = [at(-1, 0), at(front + lean, 0), at(front - lean, 1), at(-1, 1)];
      const heat = 0.35 + intensity * 0.65;
      return look(
        { transform: `scale(${(1.05 - e * 0.05).toFixed(4)})`, filter: `brightness(${(1 + (1 - p) * heat * 0.6).toFixed(3)})` },
        { transform: `scale(${(1 + e * 0.05).toFixed(4)})`, filter: `brightness(${(1 - e * 0.3).toFixed(3)})` },
        {
          clip: { incoming: toPath([inside]) },
          shapes: [
            { d: drawn([line(-0.34, 0.34)]), gradient: { from: [at(front - 0.34, 0.5)[0] * 1000 * aspect, at(front - 0.34, 0.5)[1] * 1000], to: [at(front, 0.5)[0] * 1000 * aspect, at(front, 0.5)[1] * 1000], stops: [[0, "rgba(255,255,255,0)"], [0.7, mix(color, "#ffffff", 0.3)], [1, "#ffffff"]] }, opacity: heat * 0.55 * Math.min(1, (1 - p) * 5), blend: "screen" },
            { d: drawn([line(-0.006, 0.012)]), fill: "#fff", opacity: 1, glow: { color, size: 90 } },
            { d: drawn([line(-0.003, 0.006)]), fill: "#fff", glow: { color: "#fff", size: 26 } },
          ],
        },
      );
    }
    case "curve": {
      // Two sheets with a bowed front edge sweep through, and the next scene follows the second one.
      const bulge = Math.sin(Math.PI * p) * (0.12 + intensity * 0.3);
      const front = (lead: number, bow: number): Point[] => Array.from({ length: 25 }, (_, i) => at(-0.02 + ease("glide", between(p, lead, lead + 0.62)) * 1.04 + Math.sin((i / 24) * Math.PI) * bow * Math.sin(Math.PI * between(p, lead, lead + 0.62)), i / 24));
      const sheet = (points: Point[]): Polygon => [at(-0.6, 0), ...points, at(-0.6, 1)];
      const first = front(0, bulge);
      const next = front(0.13, bulge);
      const last = front(0.3, bulge);
      const [incoming, outgoing] = [{ transform: shift(-(1 - ease("swift", between(p, 0.36, 1))) * 0.12) }, { transform: shift(ease("ease_in", between(p, 0, 0.7)) * 0.14), filter: `brightness(${(1 - between(p, 0, 0.6) * 0.35).toFixed(3)})` }];
      const between2 = (a: Point[], b: Point[]): Polygon => [...a, ...[...b].reverse()];
      return look(incoming, outgoing, {
        clip: { incoming: toPath([sheet(last)]) },
        shapes: p > 0.001 && p < 0.999 ? [{ d: drawn([between2(first, next)]), fill: mix(color, "#ffffff", 0.32) }, { d: drawn([between2(next, last)]), fill: color }] : [],
      });
    }
    case "stairs": {
      const count = pieces;
      const shapes: Polygon[] = [];
      const inside: Polygon[] = [];
      for (let i = 0; i < count; i++) {
        const lag = (i / (count - 1)) * 0.28;
        const head = ease("glide", between(p, lag, lag + 0.42));
        const tail = ease("glide", between(p, lag + 0.3, lag + 0.72));
        const [a, b] = [i / count, (i + 1) / count + 0.001];
        if (head > tail) shapes.push([at(tail, a), at(head, a), at(head, b), at(tail, b)]);
        if (tail > 0) inside.push([at(0, a), at(tail, a), at(tail, b), at(0, b)]);
      }
      return look({ transform: `scale(${(1.08 - ease("swift", between(p, 0.3, 1)) * 0.08).toFixed(4)})` }, { transform: `scale(${(1 + e * 0.05).toFixed(4)})` }, {
        clip: { incoming: inside.length > 0 ? toPath(inside.map((s) => (forward === horizontal ? s : [...s].reverse()))) : "M0 0Z" },
        shapes: [{ d: drawn(shapes), fill: color }],
      });
    }
    case "gradient_wash": {
      const front = -0.75 + ease("smooth", p) * 2.5;
      const edge = clamp01(front - 0.02);
      const tint = [hue(color, 70), hue(color, 35), color];
      const angle = horizontal ? (forward ? 100 : 260) : forward ? 190 : 10;
      const stops = `transparent 0, ${tint[0]} 24%, ${tint[1]} 40%, ${mix(color, "#ffffff", 0.78)} 52%, ${tint[2]} 64%, ${tint[0]} 78%, transparent 100%`;
      const inside: Polygon = [at(-0.1, -0.1), at(edge * 1.2 - 0.1, -0.1), at(edge * 1.2 - 0.1, 1.1), at(-0.1, 1.1)];
      return look({ transform: `scale(${(1.07 - e * 0.07).toFixed(4)})` }, { transform: `scale(${(1 + e * 0.06).toFixed(4)})` }, {
        clip: { incoming: edge >= 1 ? undefined : edge <= 0 ? "M0 0Z" : toPath([inside]) },
        overlays: [{ position: "absolute", inset: horizontal ? "-30% 0" : "0 -30%", transform: `translate(${horizontal ? `${((forward ? front - 0.5 : 0.5 - front) * 100).toFixed(2)}%` : 0}, ${horizontal ? 0 : `${((forward ? front - 0.5 : 0.5 - front) * 100).toFixed(2)}%`}) scale(${horizontal ? `${(1.1 + intensity * 0.7).toFixed(2)}, 1` : `1, ${(1.1 + intensity * 0.7).toFixed(2)}`})`, background: `linear-gradient(${angle}deg, ${stops})`, filter: `blur(${px(46)})`, opacity: Math.min(1, peak * 2.4) }],
      });
    }
    case "shockwave": {
      const t = ease("ease_out", p);
      const reach = far + 0.12;
      const radius = t * reach;
      const force = (0.3 + intensity * 0.7) * (1 - p) ** 1.5;
      const ring = (r: number) => drawn([regular(cx, cy, Math.max(0.001, r), 80, aspect)]);
      const jolt = Math.floor(p * 34);
      const quake = `translate(${px(jitter(jolt) * 26 * force)}, ${px(jitter(jolt + 7) * 26 * force)})`;
      return look(
        { transform: `${quake} scale(${(1 + (1 - t) * (0.27 + intensity * 0.6)).toFixed(4)})`, filter: `brightness(${(1 + (1 - t) * 0.5).toFixed(3)})` },
        { transform: `${quake} scale(${(1 + t * 0.16).toFixed(4)})`, filter: `blur(${px(t * 12)}) brightness(${(1 - t * 0.35).toFixed(3)})` },
        {
          clip: { incoming: radius >= reach - 0.03 ? undefined : toPath([regular(cx, cy, Math.max(0.001, radius), 80, aspect)]) },
          split: force * 30 * unit,
          shapes: [
            { d: ring(radius + 0.03), stroke: color, strokeWidth: 90 * (1 - t) + 6, opacity: 0.28 * (1 - t) ** 0.5, blend: "screen" },
            { d: ring(radius), stroke: "#fff", strokeWidth: 20 * (1 - t) + 2, opacity: clamp01((1 - t) * 3), glow: { color, size: 70 } },
            { d: ring(radius * 0.8), stroke: "#fff", strokeWidth: 3, opacity: 0.4 * clamp01((1 - t) * 2.4) },
          ],
          overlays: [flash(Math.exp(-p * 16) * 0.75)],
        },
      );
    }
    case "focus_pull": {
      const soft = (t: number) => t * (22 + intensity * 60);
      const out = ease("smooth", between(p, 0, 0.6));
      const back = 1 - ease("smooth", between(p, 0.4, 1));
      const discs: DrawnShape[] = Array.from({ length: pieces }, (_, i) => {
        const size = 0.03 + hash(i * 3) * 0.075;
        const x = hash(i * 7 + 1) + (p - 0.5) * (hash(i) - 0.5) * 0.24;
        return { d: drawn([regular(x, hash(i * 5 + 2), size * (0.7 + peak * 0.5), 40, aspect)]), fill: i % 3 === 0 ? mix(color, "#ffffff", 0.45) : i % 3 === 1 ? "#FFE9C7" : "#ffffff", opacity: clamp01(peak * 1.7 - 0.7) * (0.14 + hash(i * 11) * 0.3), blend: "screen" };
      });
      return look(
        { transform: `scale(${(1 + back * 0.1).toFixed(4)})`, filter: `blur(${px(soft(back))}) brightness(${(1 + back * 0.25).toFixed(3)}) saturate(${(1 + back * 0.4).toFixed(3)})`, opacity: ease("smooth", between(p, 0.38, 0.62)) },
        { transform: `scale(${(1 + out * 0.1).toFixed(4)})`, filter: `blur(${px(soft(out))}) brightness(${(1 + out * 0.25).toFixed(3)}) saturate(${(1 + out * 0.4).toFixed(3)})` },
        { shapes: discs },
      );
    }
    case "warp": {
      const pull = Math.sin(Math.PI * p) ** 1.3 * (70 + intensity * 330) * unit;
      const filter = (seed: number) => (pull > 2 ? `<feTurbulence type="fractalNoise" baseFrequency="${(0.0022 / unit).toFixed(5)} ${(0.0042 / unit).toFixed(5)}" numOctaves="2" seed="${seed}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${pull.toFixed(1)}" xChannelSelector="R" yChannelSelector="G"/>` : undefined);
      const big = 1 + peak * (0.16 + intensity * 0.3);
      return look(
        { transform: `scale(${big.toFixed(4)})`, opacity: ease("smooth", between(p, 0.34, 0.66)) },
        { transform: `scale(${big.toFixed(4)})` },
        { svgFilter: { incoming: filter(8), outgoing: filter(8) }, split: peak ** 2 * 9 * unit },
      );
    }
    case "aperture": {
      // Blades close over the picture and open on the next.
      const blades = pieces;
      const closed = second ? 1 - ease("ease_out", between(p, 0.5, 1)) : ease("ease_in", between(p, 0, 0.5));
      const reach = Math.hypot(aspect, 1) / 2 / Math.cos(Math.PI / blades) + 0.02;
      const hole = (1 - closed) * reach;
      const spin = closed * 1.15;
      const corner = (i: number, r: number, turn = 0): Point => { const a = spin + turn + (i / blades) * Math.PI * 2; return [0.5 + (Math.cos(a) * r) / aspect, 0.5 + Math.sin(a) * r]; };
      const shapes = Array.from({ length: blades }, (_, i): DrawnShape => {
        // Each blade starts at one corner of the opening and lies along its next side, over its neighbour.
        const [a, b] = [corner(i, hole), corner(i + 1, hole)];
        const far = 2.4;
        const [ux, uy] = [(b[0] - a[0]) * aspect, b[1] - a[1]];
        const long = Math.hypot(ux, uy) || 1;
        const way: Point = hole < 0.002 ? [Math.cos(spin + (i / blades) * Math.PI * 2 + 1.96), Math.sin(spin + (i / blades) * Math.PI * 2 + 1.96)] : [ux / long, uy / long];
        const next = spin + ((i + 1) / blades) * Math.PI * 2 + 1.96;
        const blade: Polygon = [a, [a[0] + (way[0] * far) / aspect, a[1] + way[1] * far], [b[0] + (Math.cos(next) * far) / aspect, b[1] + Math.sin(next) * far], b];
        const mid = [(a[0] + b[0]) * 500 * aspect, (a[1] + b[1]) * 500];
        return { d: drawn([blade]), gradient: { from: [mid[0], mid[1]], to: [mid[0] + Math.cos(next) * 420, mid[1] + Math.sin(next) * 420], stops: [[0, mix(color, "#ffffff", 0.2)], [0.14, mix(color, "#ffffff", 0.07)], [1, color]] }, stroke: mix(color, "#ffffff", 0.26), strokeWidth: 2 };
      });
      const zoom = 1 + closed * (0.06 + intensity * 0.2);
      const style: CSSProperties = { transform: `scale(${zoom.toFixed(4)})`, filter: `brightness(${(1 - closed * 0.2).toFixed(3)})` };
      return second ? look(style, HIDDEN, { shapes: closed > 0.001 ? shapes : [] }) : look(HIDDEN, style, { shapes: closed > 0.001 ? shapes : [] });
    }
    case "snapshot": {
      // A photo is taken of the scene. It shrinks to a print and drops away from the one behind.
      const shrink = ease("glide", between(p, 0.08, 0.42));
      const fall = ease("ease_in", between(p, 0.56, 1));
      const side = dx + dy > 0 ? 1 : -1;
      const transform = `translate(${pct(fall * 0.16 * side)}, ${pct(fall * 1.25 - shrink * 0.015)}) rotate(${((shrink * -3.5 - fall * 16) * -side).toFixed(2)}deg) scale(${(1 - shrink * (0.26 + intensity * 0.16)).toFixed(4)})`;
      return look(
        { transform: `scale(${(1.12 - ease("swift", between(p, 0.4, 1)) * 0.12).toFixed(4)})`, filter: `blur(${px((1 - ease("smooth", between(p, 0.45, 0.95))) * 18)}) brightness(${(0.6 + ease("smooth", between(p, 0.4, 0.95)) * 0.4).toFixed(3)})` },
        { zIndex: 1, transform, filter: `contrast(${(1 + shrink * 0.08).toFixed(3)}) saturate(${(1 + shrink * 0.1).toFixed(3)})` },
        { overlays: [{ ...COVER, transform, boxShadow: `0 0 0 ${px(shrink * 34)} ${color}, 0 ${px(60)} ${px(140)} rgba(0,0,0,${(shrink * 0.6).toFixed(3)})` }, flash(p < 0.03 ? p / 0.03 : Math.exp(-(p - 0.03) * 15))] },
      );
    }
    case "paper_tear": {
      // Shot by hand, a few frames at a time: the page is ripped across and the torn edge shows its fibres.
      const stages = 9;
      const step = Math.min(stages, Math.floor(p * (stages + 0.999)));
      const front = -0.08 + (step / stages) * 1.18;
      const count = 26;
      const rip = (lead: number, seed: number, rough: number): Point[] => Array.from({ length: count + 1 }, (_, i) => {
        const across = -0.04 + (i / count) * 1.08;
        const slant = (across - 0.5) * 0.16;
        return at(front + lead + slant + Math.sin(across * 7 + step) * 0.018 + jitter(i * 3.1 + seed + step * 0.7) * rough, across);
      });
      const edge = rip(0, 1, 0.011);
      const fibre = rip(0.03 + intensity * 0.03, 60, 0.019);
      const nudge = jitter(step + 3) * peak;
      return look(
        step >= stages ? {} : { transform: `scale(${(1.03 + Math.abs(nudge) * 0.01).toFixed(4)}) rotate(${(nudge * 0.35).toFixed(3)}deg)` },
        step === 0 ? {} : { transform: `${shift(0.012 * step * peak)} rotate(${(jitter(step + 11) * 0.6 * peak).toFixed(3)}deg) scale(1.03)`, filter: `contrast(1.04) saturate(${(1 - peak * 0.25).toFixed(3)})` },
        {
          clip: { incoming: step === 0 ? "M0 0Z" : step >= stages ? undefined : toPath([[at(-0.5, -0.04), ...edge, at(-0.5, 1.04)]]) },
          shapes: step === 0 || step >= stages ? [] : [
            { d: drawn([[...edge, ...[...fibre].reverse()]]), fill: mix(color, "#8a7f6a", 0.25), opacity: 1, glow: { color: "rgba(0,0,0,0.75)", size: 40 } },
            { d: drawn([[...rip(0.004, 1, 0.011), ...[...rip(0.024 + intensity * 0.026, 60, 0.019)].reverse()]]), fill: color },
          ],
        },
      );
    }
  }
}

