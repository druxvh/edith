import type { CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import type { Direction, TransitionKind } from "../../types/timeline";
import { hue, mix } from "./colour";
import { hash } from "./noise";
import { cells, regular, toPath, type Point, type Polygon } from "./shapes";
import type { DrawnShape, TransitionLook, TransitionParams, TransitionUses } from "./transitions";

/** Transitions from explainers and shows: pictures as cards on a page, bars of colour, and a logo that passes by. */
export type CardKind = Extract<TransitionKind, "card_slide" | "slit" | "open_up" | "bar_wipe" | "mosaic" | "stinger">;

/** Which settings each one has, how its controls are called, and where they start. */
export const CARD_USES: Record<CardKind, TransitionUses> = {
  card_slide: { direction: true, intensity: "Shrink", color: "Ground" },
  slit: { direction: true, intensity: "Zoom inside", color: "Line" },
  open_up: { intensity: "Depth", center: true },
  bar_wipe: { direction: true, intensity: "Thickness", color: "First bar", color2: "Second bar" },
  mosaic: { direction: true, intensity: "Unevenness", pieces: ["Squares", 4, 24, 14] },
  stinger: { direction: true, intensity: "Slant", color: "Behind the logo", color2: "Outer panel", image: "Logo" },
};
export const CARD_DIRECTION: Partial<Record<CardKind, Direction>> = { card_slide: "left", slit: "down", bar_wipe: "right", mosaic: "right", stinger: "right" };
/** A colour, or the name of one of the look's own ("accent", "text", "background"). */
export const CARD_COLOR: Partial<Record<CardKind, string>> = { card_slide: "#E9E9E2", slit: "#FFF6E6", bar_wipe: "accent", stinger: "accent" };
export const CARD_COLOR2: Partial<Record<CardKind, string>> = { bar_wipe: "text", stinger: "background" };
export const CARD_NAMES: Record<CardKind, string> = { card_slide: "Through cards", slit: "Slit", open_up: "Open up", bar_wipe: "Colour bar", mosaic: "Mosaic wave", stinger: "Logo sting" };
/** What the library offers: a name, the kind, its length in frames and settings of its own. */
export const CARD_ROWS: readonly (readonly [name: string, kind: CardKind, frames: number, extra?: Partial<Omit<TransitionParams, "accents" | "width" | "height">>])[] = [
  ["Through cards", "card_slide", 34, { direction: "left" }],
  ["Through cards, up", "card_slide", 34, { direction: "up" }],
  ["Slit", "slit", 22, { direction: "down" }],
  ["Slit, across", "slit", 22, { direction: "right" }],
  ["Open up", "open_up", 26],
  ["Open up, from below", "open_up", 26, { x: 0.5, y: 0.9 }],
  ["Colour bar", "bar_wipe", 24, { direction: "right" }],
  ["Colour bar, up", "bar_wipe", 24, { direction: "up" }],
  ["Mosaic wave", "mosaic", 26, { direction: "right" }],
  ["Fine mosaic", "mosaic", 26, { direction: "left", pieces: 22, intensity: 0.2 }],
  ["Logo sting", "stinger", 40, { direction: "right" }],
  ["Logo sting, up", "stinger", 40, { direction: "up" }],
];

const HIDDEN: CSSProperties = { opacity: 0 };
const COVER: CSSProperties = { position: "absolute", inset: 0 };
const NOTHING = "M0 0Z";
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 to 1 between two moments of the transition. */
const between = (p: number, from: number, to: number) => clamp01((p - from) / (to - from));

/**
 * Moves the two halves of a picture away from each other. One video cannot be on the page twice, so a filter
 * copies them. Each half is a pixel wider than it has to be, so that nothing shows between it and the opening.
 */
function apart(by: number, sideways: boolean, width: number, height: number): string {
  const f = (n: number) => n.toFixed(2);
  const [w, h] = sideways ? [width / 2 - by + 1, height] : [width, height / 2 - by + 1];
  const half = (sign: 1 | -1, name: string) => {
    const [x, y] = sign < 0 ? [0, 0] : sideways ? [width - w, 0] : [0, height - h];
    return `<feOffset in="SourceGraphic" dx="${f(sideways ? sign * by : 0)}" dy="${f(sideways ? 0 : sign * by)}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" result="${name}"/>`;
  };
  return `${half(-1, "a")}${half(1, "b")}<feMerge><feMergeNode in="a"/><feMergeNode in="b"/></feMerge>`;
}

/** Rectangles as one mask, each as strong as it says: x, y, width and height in fractions of the frame. */
function patches(list: readonly (readonly [x: number, y: number, w: number, h: number, strength: number])[]): CSSProperties {
  const place = (start: number, size: number) => (size >= 0.9999 ? "0%" : pct(start / (1 - size)));
  const image = list.map(([, , , , strength]) => `linear-gradient(rgba(0,0,0,${strength.toFixed(3)}) 0 0)`).join(",");
  const position = list.map(([x, y, w, h]) => `${place(x, w)} ${place(y, h)}`).join(",");
  const size = list.map(([, , w, h]) => `${pct(w)} ${pct(h)}`).join(",");
  return {
    maskImage: image, WebkitMaskImage: image,
    maskPosition: position, WebkitMaskPosition: position,
    maskSize: size, WebkitMaskSize: size,
    maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat",
  };
}

export function cardLook(kind: CardKind, p: number, params: TransitionParams): TransitionLook {
  const { direction, intensity, width, height, color, color2, pieces, x: cx, y: cy, image } = params;
  const aspect = width / height;
  const short = Math.min(width, height);
  const unit = short / 1080;
  const px = (n: number) => `${(n * unit).toFixed(2)}px`;
  const [dx, dy] = ({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const)[direction];
  const horizontal = dx !== 0;
  const forward = dx + dy > 0;
  const look = (incoming: CSSProperties, outgoing: CSSProperties = {}, extra: Partial<TransitionLook> = {}): TransitionLook => ({ incoming, outgoing, overlays: [], ...extra });
  const shift = (amount: number) => `translate(${pct(dx * amount)}, ${pct(dy * amount)})`;
  /** A corner radius in shares of its box: a library tile is not shown at the size it is drawn for, so pixels would not fit there. */
  const corners = (radius: number, w = width, h = height) => `${pct((radius * unit) / w)} / ${pct((radius * unit) / h)}`;
  const drawn = (polygons: Polygon[]) => toPath(polygons, 1000 * aspect, 1000);
  /** Turns "how far along, how far across" into a point of the frame for the chosen direction. */
  const at = (along: number, across: number): Point => (horizontal ? [forward ? along : 1 - along, across] : [across, forward ? along : 1 - along]);
  if (p <= 0) return look(HIDDEN);
  if (p >= 1) return look({}, HIDDEN);

  switch (kind) {
    case "card_slide": {
      // A camera over a strip of pictures. It draws back and goes in again in one long swell, and moves on by a card
      // in the middle of it, so that it never comes to a stop in between.
      const size = 1 - Math.sin(Math.PI * p ** 0.88) ** 1.8 * (0.14 + intensity * 0.36);
      const moved = ease("glide", between(p, 0.02, 0.94));
      const step = (1 + (60 * unit) / (horizontal ? width : height)) * size;
      const corner = (42 * between(1 - size, 0, 0.08)) / size;
      const card = (offset: number): CSSProperties => ({ transform: `${shift(offset * step)} scale(${size.toFixed(5)})`, clipPath: `inset(0 round ${corners(corner)})` });
      return look(card(moved - 1), card(moved), { overlays: [{ ...COVER, zIndex: -1, background: color }] });
    }
    case "slit": {
      // A line runs through the picture, light falls through it, and the two halves slide apart like doors.
      const across = horizontal ? height : width;
      const run = ease("smooth", between(p, 0, 0.24));
      const open = ease("glide", between(p, 0.16, 1)) / 2;
      const thin = (n: number) => (n * unit) / across;
      // Never thinner than a pixel, or it would be missing from a small preview.
      const hair = Math.max(1 / across, thin(1.6));
      const ajar = open > hair;
      const end = (ajar ? 1 : run) * 1.02 - 0.01;
      const strip = (from: number, to: number): Polygon => [at(-0.01, 0.5 + from), at(end, 0.5 + from), at(end, 0.5 + to), at(-0.01, 0.5 + to)];
      const spot = (out: number): [number, number] => { const [x, y] = at(0.5, 0.5 + out); return [x * 1000 * aspect, y * 1000]; };
      const clear = (share: number) => `rgb(from ${color} r g b / ${share})`;
      const glow = between(p, 0.14, 0.27) * (1 - between(open, 0.03, 0.22));
      const reach = thin(260);
      const depth = thin(90);
      // The filter that moves the halves counts in pixels, and would miss the opening in a library tile, which is not
      // shown at the size it is drawn for. There the old shot only spreads from the middle.
      const tile = short < 400;
      /** Light that falls on the doors, strongest at their edge. */
      const shine = (sign: 1 | -1): DrawnShape => ({ d: drawn([strip(sign * open, sign * (open + reach))]), gradient: { from: spot(sign * open), to: spot(sign * (open + reach)), stops: [[0, clear(0.75)], [0.1, clear(0.4)], [0.3, clear(0.16)], [0.6, clear(0.05)], [1, clear(0)]] }, opacity: glow });
      /** The doors stand in front, so they throw a little shadow on the picture behind them. */
      const shade = (sign: 1 | -1): DrawnShape => ({ d: drawn([strip(sign * open, sign * (open - depth))]), gradient: { from: spot(sign * open), to: spot(sign * (open - depth)), stops: [[0, "rgba(0,0,0,0.45)"], [1, "rgba(0,0,0,0)"]] }, opacity: between(open, 0.04, 0.12) * (1 - between(open, 0.36, 0.49)) });
      return look(
        { transform: `scale(${(1 + (0.08 + intensity * 0.76) * (1 - ease("ease_out", between(p, 0.2, 1)))).toFixed(4)})`, filter: `brightness(${(1 + 0.55 * (1 - between(open, 0.02, 0.2))).toFixed(3)})` },
        { transform: tile ? `scale(${(1 + open * 0.8).toFixed(4)})` : undefined, filter: `brightness(${(1 - ease("smooth", between(p, 0, 0.55)) * 0.35).toFixed(3)})` },
        {
          clip: { incoming: ajar ? toPath([strip(-open, open)]) : NOTHING },
          svgFilter: { outgoing: ajar && !tile && open < 0.4995 ? apart(open * across, !horizontal, width, height) : undefined },
          shapes: [
            shine(-1), shine(1),
            shade(-1), shade(1),
            { d: drawn([strip(-Math.max(open, hair), Math.max(open, hair))]), fill: color, opacity: 1 - between(open, hair * 2, 0.055) },
            { d: drawn([strip(-open - hair, -open + hair), strip(open - hair, open + hair)]), fill: color, opacity: ajar ? 1 - between(open, 0.14, 0.44) : 0 },
          ],
        },
      );
    }
    case "open_up": {
      // Like opening an app: a small card comes up, and grows into the whole frame while the old shot sinks behind it.
      const up = ease("ease_out", between(p, 0, 0.34));
      const grown = ease("glide", between(p, 0, 0.98));
      const sunk = ease("smooth", between(p, 0, 0.66));
      const small = 0.25 * short;
      // Between a square and the shape of the frame, so that it does not have to change much on its way.
      const [w0, h0] = [small * aspect ** 0.3, small / aspect ** 0.3];
      /** The chosen place, or as near to it as the card fits into the frame. */
      const within = (place: number, room: number, size: number) => { const least = size / 2 + 48 * unit; return Math.min(room - least, Math.max(least, place * room)); };
      const [x0, y0] = [within(cx, width, w0), within(cy, height, h0)];
      const [w, h] = [lerp(w0 * (0.4 + 0.6 * up), width, grown), lerp(h0 * (0.4 + 0.6 * up), height, grown)];
      const [x, y] = [lerp(x0, width / 2, grown), lerp(y0 + 130 * unit * (1 - up), height / 2, grown)];
      const size = Math.max(w / width, h / height);
      const corner = 50 * (0.4 + 0.6 * up) * (1 - between(grown, 0.8, 1) ** 2);
      const shown = between(p, 0, 0.08);
      return look(
        { opacity: shown, transform: `translate(${pct(x / width - 0.5)}, ${pct(y / height - 0.5)}) scale(${size.toFixed(5)})`, clipPath: `inset(${pct((1 - h / size / height) / 2)} ${pct((1 - w / size / width) / 2)} round ${corners(corner / size)})` },
        { transform: `scale(${(1 - sunk * (0.03 + intensity * 0.16)).toFixed(4)})`, borderRadius: corners(60 * between(sunk, 0, 0.3)), overflow: "hidden", filter: `brightness(${(1 - sunk * (0.25 + intensity * 0.5)).toFixed(3)}) blur(${px(sunk * (3 + intensity * 22))})` },
        {
          overlays: [
            // The dark behind the old shot, once it no longer fills the frame.
            { ...COVER, zIndex: -1, background: "#08090B" },
            // Only the card's shadow and a thin rim: the middle of this box is empty.
            { position: "absolute", left: pct((x - w / 2) / width), top: pct((y - h / 2) / height), width: pct(w / width), height: pct(h / height), borderRadius: corners(corner, w, h), opacity: shown, boxShadow: `0 ${px(26)} ${px(90)} rgba(0,0,0,0.5), inset 0 0 0 ${px(1.5)} rgba(255,255,255,${(0.28 * (1 - grown)).toFixed(3)})` },
          ],
        },
      );
    }
    case "bar_wipe": {
      // Each edge keeps its own time on the same curve, so a bar is widest where the sweep is fastest, and thin at both ends.
      const slowest = 0.3;
      const fastest = 3 - slowest * 2;
      /** How long an edge waits for the bar to be this many pixels thick in the middle of the frame. */
      const wait = (thick: number) => (thick * unit) / (horizontal ? width : height) / fastest;
      const [first, gap, second] = [wait(60 + intensity * 460), wait(52), wait(24 + intensity * 92)];
      const sweep = (late: number) => { const t = clamp01(p * (1 + first + gap + second) - late); return lerp(ease("smooth", t), t, slowest); };
      const [head, tail, head2, tail2] = [sweep(0), sweep(first), sweep(first + gap), sweep(first + gap + second)];
      const band = (from: number, to: number): Polygon => [at(from, -0.01), at(to, -0.01), at(to, 1.01), at(from, 1.01)];
      return look({ transform: shift(-(1 - head) * 0.05) }, { transform: shift(head * 0.05) }, {
        clip: { incoming: tail > 0 ? toPath([band(-0.2, tail)]) : NOTHING },
        shapes: [{ d: drawn([band(tail - 0.001, head)]), fill: color }, { d: drawn([band(tail2, head2)]), fill: color2 }],
      });
    }
    case "mosaic": {
      const rows = aspect >= 1 ? pieces : Math.round(pieces / aspect);
      const columns = Math.max(2, Math.round(rows * aspect));
      const [w, h] = [1 / columns, 1 / rows];
      // Smaller squares are quicker, so the front stays about as deep whatever their number.
      const life = 0.21 * (14 / pieces) ** 0.4;
      // When the last square may begin. It is as good as full at the end, and nothing has to stand still before that.
      const last = 1 - life * 0.8;
      const uneven = 0.5 * intensity ** 2;
      // Each direction starts in a corner of its own.
      const [mirrorX, mirrorY] = [direction === "left" || direction === "down", direction === "left" || direction === "up"];
      /** 0 when a square begins to appear, 1 once it is part of the picture. */
      const age = (c: number, r: number) => {
        const way = ((mirrorX ? columns - 1 - c : c) + (mirrorY ? rows - 1 - r : r)) / (columns + rows - 2);
        return (p - lerp(way, hash(c * 7.3 + r * 13.7 + 2), uneven) * last) / life;
      };
      // Whole rows of squares that have arrived are one piece, a little larger than they are, or fine seams would show.
      const list: [number, number, number, number, number][] = cells(columns, rows, (c, r) => age(c, r) >= 1).map(([[x, y], , [x2, y2]]) => [x, y, x2 - x + w * 0.06 + 1 / width, y2 - y + h * 0.06 + 1 / height, 1]);
      // The light sits on the newest squares and fades as they settle, in a few steps, so that a few paths are enough.
      const steps = 6;
      const lit: Polygon[][] = Array.from({ length: steps }, () => []);
      for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
        const t = age(c, r);
        if (t <= 0 || t >= 1) continue;
        const size = 0.16 + ease("ease_out", t) * 0.84;
        const [x, y] = [(c + 0.5 - size / 2) * w, (r + 0.5 - size / 2) * h];
        list.push([x, y, w * size, h * size, clamp01(t * 2.6)]);
        lit[Math.floor(t * steps)].push([[x, y], [x + w * size, y], [x + w * size, y + h * size], [x, y + h * size]]);
      }
      return look(list.length > 0 ? patches(list) : HIDDEN, { transform: `scale(${(1 + p * 0.04).toFixed(4)})`, filter: `brightness(${(1 - ease("smooth", p) * 0.3).toFixed(3)})` }, {
        shapes: lit.map((group, i) => ({ d: drawn(group), fill: "#fff", opacity: 0.5 * Math.max(0, 1 - (i + 0.5) / steps / 0.85) })),
      });
    }
    case "stinger": {
      // Three panels come in one behind the other. The last one carries the logo, and is the first to leave.
      const second = p >= 0.5;
      const lean = ((intensity * 0.74 * short) / (horizontal ? width : height)) * (direction === "up" ? -1 : 1);
      const reach = Math.abs(lean) / 2 + 0.02;
      const travel = (t: number) => lerp(-reach, 1 + reach, t);
      const front = (i: number) => travel(1 - (1 - between(p, i * 0.05, 0.26 + i * 0.05)) ** 1.8);
      const back = (i: number) => travel(between(p, 0.74 - i * 0.05, 1 - i * 0.05) ** 1.8);
      const slab = (from: number, to: number): Polygon => [at(from + lean / 2, -0.01), at(to + lean / 2, -0.01), at(to - lean / 2, 1.01), at(from - lean / 2, 1.01)];
      // The logo is printed on the last panel, so it leaves with it.
      const gone = back(2) + reach;
      // Two lighter stripes on the same panel drift on slowly, so that it is never quite still.
      const stripe = (start: number, wide: number) => { const from = start + p * 0.16 + gone; return slab(Math.min(front(2), from), Math.min(front(2), from + wide)); };
      const [bw, bh] = [Math.min(0.66, (1.02 * short) / width), (0.34 * short) / height];
      const size = lerp(Math.min(1.7, 0.94 / bw), 1, ease("spring", between(p, 0.28, 0.64)));
      const shown = between(p, 0.28, 0.33);
      // The panel in the middle is a deeper shade of the same colour, turned a little so that yellow does not go brown.
      const shapes: DrawnShape[] = [color2, mix(hue(color, 12), "#000000", 0.28), color].map((fill, i) => ({ d: drawn([slab(back(i), front(i))]), fill }));
      shapes.push({ d: drawn([stripe(-0.15, 0.2), stripe(0.085, 0.03)]), fill: mix(color, "#ffffff", 0.07) });
      if (!image) shapes.push({ d: drawn([regular(0.5 + dx * gone, 0.5 + dy * gone, 0.13 * Math.min(1, aspect) * size, 80, aspect)]), fill: color2, opacity: shown });
      return look(second ? { transform: `scale(${(1.12 - ease("ease_out", between(p, 0.64, 1)) * 0.12).toFixed(4)})` } : HIDDEN, second ? HIDDEN : { transform: `scale(${(1 + ease("smooth", between(p, 0, 0.36)) * 0.06).toFixed(4)})` }, {
        shapes,
        picture: image ? { src: image, style: { left: pct((1 - bw) / 2 + dx * gone), top: pct((1 - bh) / 2 + dy * gone), width: pct(bw), height: pct(bh), opacity: shown, transform: `scale(${size.toFixed(4)})` } } : undefined,
      });
    }
  }
}
