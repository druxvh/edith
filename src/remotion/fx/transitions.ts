import type { CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import type { Direction, Ease, TransitionKind } from "../../types/timeline";
import { coverScale } from "./camera";
import { hash, jitter } from "./noise";
import { drawnLook, type DrawnKind } from "./drawn-transitions";
import { modernLook, type ModernKind } from "./modern-transitions";

/**
 * Every transition as plain styles for a progress from 0 to 1. The video, the export and the
 * library thumbnails all call this, so a thumbnail can never promise something else.
 */
export interface TransitionParams {
  direction: Direction;
  ease: Ease;
  intensity: number;
  /** Used by dips, flashes and panels. */
  color: string;
  accents: [string, string, string];
  width: number;
  height: number;
}

export interface TransitionLook {
  incoming: CSSProperties;
  outgoing: CSSProperties;
  /** Drawn above both scenes. */
  overlays: CSSProperties[];
  /** Pixels between the red and blue channel, when the look needs a channel split. */
  split?: number;
  /** Paths that cut a scene out, in fractions of the frame. */
  clip?: { incoming?: string; outgoing?: string };
  /** Lines and fills drawn above both scenes, in a frame 1000 units tall. */
  shapes?: DrawnShape[];
  /** Markup for an SVG filter on a scene, for what CSS filters cannot do. */
  svgFilter?: { incoming?: string; outgoing?: string };
}
export interface DrawnShape {
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  /** Shading across the shape, from one point to another. Wins over `fill`. */
  gradient?: { from: [number, number]; to: [number, number]; stops: [offset: number, color: string][] };
  /** Spread of a glow around the shape. */
  glow?: { color: string; size: number };
  blend?: CSSProperties["mixBlendMode"];
}

const VECTOR: Record<Direction, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
/** Gradient angle that points the way the wipe travels. */
const ANGLE: Record<Direction, number> = { left: 270, right: 90, up: 0, down: 180 };
const HIDDEN: CSSProperties = { opacity: 0 };
const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** Progress of one item in a staggered group. */
const stagger = (p: number, i: number, count: number, spread = 0.5) => clamp01((p - (i / Math.max(1, count - 1)) * spread) / (1 - spread));
const hump = (p: number) => Math.sin(Math.PI * p);
const cover: CSSProperties = { position: "absolute", inset: 0 };
const mask = (image: string): CSSProperties => ({ maskImage: image, WebkitMaskImage: image });

/** Several rectangles as one mask: [x, y, width, height] in fractions of the frame. */
function rects(list: [number, number, number, number][]): CSSProperties {
  const shown = list.filter(([, , w, h]) => w > 0.0005 && h > 0.0005);
  if (shown.length === 0) return HIDDEN;
  const place = (start: number, size: number) => (size >= 0.9999 ? "0%" : pct(start / (1 - size)));
  const image = shown.map(() => "linear-gradient(#000,#000)").join(",");
  const position = shown.map(([x, y, w, h]) => `${place(x, w)} ${place(y, h)}`).join(",");
  // A hair of overlap hides the seams that rounding would leave between cells.
  const size = shown.map(([, , w, h]) => `${pct(w * 1.002 + 0.0006)} ${pct(h * 1.002 + 0.0006)}`).join(",");
  return {
    maskImage: image, WebkitMaskImage: image,
    maskPosition: position, WebkitMaskPosition: position,
    maskSize: size, WebkitMaskSize: size,
    maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat",
  };
}

const insetFrom = (direction: Direction, hidden: number) => {
  const h = pct(hidden);
  // The edge that travels is the one the wipe moves towards.
  return { left: `inset(0 0 0 ${h})`, right: `inset(0 ${h} 0 0)`, up: `inset(${h} 0 0 0)`, down: `inset(0 0 ${h} 0)` }[direction];
};

const DRAWN: ReadonlySet<TransitionKind> = new Set<DrawnKind>([
  "fold", "tumble", "carousel", "dither", "pixelate", "scanlines", "tiles", "slices", "datamosh", "ink", "liquid", "burn", "ripple", "smoke",
  "circles", "hexagons", "star", "brush", "blocks", "crash_zoom", "dolly", "roll_through", "lens", "stretch", "film_roll", "tv_off", "strobe", "spotlight", "mirror",
]);
const MODERN: ReadonlySet<TransitionKind> = new Set<ModernKind>([
  "depth_push", "card_swap", "feed_swipe", "parallax", "glide_blur", "fluted", "glass_orb", "light_edge", "curve", "stairs", "gradient_wash", "shockwave", "focus_pull", "warp", "aperture", "snapshot", "paper_tear",
]);
const isModern = (kind: TransitionKind): kind is ModernKind => MODERN.has(kind);
const isDrawn = (kind: TransitionKind): kind is DrawnKind => DRAWN.has(kind);

export function transitionLook(kind: TransitionKind, progress: number, params: TransitionParams): TransitionLook {
  const p = clamp01(progress);
  if (isDrawn(kind)) return drawnLook(kind, p, params);
  if (isModern(kind)) return modernLook(kind, p, params);
  const e = ease(params.ease, p);
  const { direction, intensity, width, height, color, accents } = params;
  const [dx, dy] = VECTOR[direction];
  const horizontal = dx !== 0;
  const unit = Math.min(width, height) / 1080;
  const px = (n: number) => `${(n * unit).toFixed(2)}px`;
  const shift = (amount: number) => `translate(${pct(dx * amount)}, ${pct(dy * amount)})`;
  const peak = hump(p);
  const second = p >= 0.5;
  const look = (incoming: CSSProperties, outgoing: CSSProperties = {}, overlays: CSSProperties[] = [], extra: Partial<TransitionLook> = {}): TransitionLook => ({ incoming, outgoing, overlays, ...extra });
  /** A hard cut in the middle, hidden by whatever happens around it. */
  const cut = (incoming: CSSProperties, outgoing: CSSProperties, overlays: CSSProperties[] = [], extra: Partial<TransitionLook> = {}) =>
    second ? look(incoming, HIDDEN, overlays, extra) : look(HIDDEN, outgoing, overlays, extra);

  switch (kind) {
    /* Dissolve */
    case "fade":
      return look({ opacity: e });
    case "dip":
      return cut({}, {}, [{ ...cover, background: color, opacity: clamp01(1 - Math.abs(p - 0.5) * 2.4 + 0.2) }]);
    case "blur_fade": {
      const blur = `blur(${px(peak * (12 + intensity * 50))})`;
      const scale = `scale(${1 + peak * 0.06})`;
      return look({ opacity: e, filter: blur, transform: scale }, { filter: blur, transform: scale });
    }
    case "glow": {
      const filter = `brightness(${1 + peak * (0.6 + intensity * 1.8)}) blur(${px(peak * 14)}) saturate(${1 + peak * 0.4})`;
      return look({ opacity: e, filter }, { filter });
    }
    case "luma": {
      const edge = e * 1.5;
      return look(mask(`radial-gradient(ellipse at 50% 42%, #000 ${pct(edge - 0.42)}, transparent ${pct(edge)})`));
    }

    /* Slide */
    case "slide":
      return look({ transform: shift(e - 1), boxShadow: `0 0 ${px(80)} rgba(0,0,0,${0.5 * (1 - e)})` });
    case "push":
      return look({ transform: shift(e - 1) }, { transform: shift(e) });
    case "cover":
      return look({ transform: shift(e - 1) }, { transform: `scale(${1 - e * 0.14})`, filter: `brightness(${1 - e * 0.65})` });
    case "split": {
      const hidden = pct((1 - e) / 2);
      return look({ clipPath: horizontal ? `inset(0 ${hidden})` : `inset(${hidden} 0)` });
    }
    case "strips": {
      const count = 7;
      return look(
        rects(
          Array.from({ length: count }, (_, i): [number, number, number, number] => {
            const t = ease(params.ease, stagger(p, dx + dy > 0 ? i : count - 1 - i, count));
            const at = i / count;
            const fromEnd = i % 2 === 0;
            return horizontal ? [at, fromEnd ? 0 : 1 - t, 1 / count, t] : [fromEnd ? 0 : 1 - t, at, t, 1 / count];
          }),
        ),
      );
    }

    /* Wipe */
    case "wipe":
      return look({ clipPath: insetFrom(direction, 1 - e) });
    case "soft_wipe": {
      const soft = 0.12 + intensity * 0.5;
      const edge = e * (1 + soft);
      return look(mask(`linear-gradient(${ANGLE[direction]}deg, #000 ${pct(edge - soft)}, transparent ${pct(edge)})`));
    }
    case "clock":
      return look(mask(`conic-gradient(from 0deg, #000 ${(e * 360).toFixed(2)}deg, transparent ${(e * 360 + 0.6).toFixed(2)}deg)`));
    case "iris":
      return look({ clipPath: `circle(${pct(e * 0.73)} at 50% 50%)` });
    case "diamond": {
      const r = e * 1.02;
      return look({ clipPath: `polygon(50% ${pct(0.5 - r)}, ${pct(0.5 + r)} 50%, 50% ${pct(0.5 + r)}, ${pct(0.5 - r)} 50%)` });
    }
    case "blinds": {
      const slats = 9;
      const size = 100 / slats;
      const open = (e * size).toFixed(3);
      return look(mask(`repeating-linear-gradient(${ANGLE[direction]}deg, #000 0 ${open}%, transparent ${open}% ${size.toFixed(3)}%)`));
    }
    case "checker": {
      const columns = width >= height ? 8 : 5;
      const rows = width >= height ? 5 : 8;
      return look(
        rects(
          Array.from({ length: columns * rows }, (_, i): [number, number, number, number] => {
            const column = i % columns;
            const row = Math.floor(i / columns);
            const order = (hash(i + 3) * 0.5 + ((dx < 0 || dy < 0 ? columns - column + rows - row : column + row) / (columns + rows)) * 0.5) * 0.6;
            const t = ease("ease_out", clamp01((p - order) / 0.4));
            const w = t / columns;
            const h = t / rows;
            return [(column + 0.5) / columns - w / 2, (row + 0.5) / rows - h / 2, w, h];
          }),
        ),
      );
    }
    case "zigzag": {
      const teeth = 9;
      const depth = 0.09;
      const edge = e * (1 + depth * 2) - depth;
      const points: string[] = [];
      for (let i = 0; i <= teeth * 2; i++) {
        const along = i / (teeth * 2);
        const reach = edge + (i % 2 === 0 ? -depth : depth);
        const at = dx + dy > 0 ? reach : 1 - reach;
        points.push(horizontal ? `${pct(at)} ${pct(along)}` : `${pct(along)} ${pct(at)}`);
      }
      const back = dx + dy > 0 ? "0%" : "100%";
      const ends = horizontal ? [`${back} 100%`, `${back} 0%`] : [`100% ${back}`, `0% ${back}`];
      return look({ clipPath: `polygon(${[...points, ...ends].join(",")})` });
    }

    /* Zoom */
    case "push_cut": {
      const out = 1 + ease("ease_in", clamp01(p * 2)) * (0.1 + intensity * 0.3);
      const settle = 1 + (1 - ease("ease_out", clamp01(p * 2 - 1))) * (0.08 + intensity * 0.22);
      const flash = second ? Math.max(0, 1 - (p - 0.5) * 6) * 0.35 : 0;
      return cut({ transform: `scale(${settle})` }, { transform: `scale(${out})` }, flash > 0 ? [{ ...cover, background: "#fff", opacity: flash }] : []);
    }
    case "zoom_in": {
      const reach = 0.8 + intensity * 2.2;
      const blur = `blur(${px(peak * 18)})`;
      return look(
        { transform: `scale(${0.72 + e * 0.28})`, opacity: clamp01(e * 1.8 - 0.4), filter: blur },
        { transform: `scale(${1 + e * reach})`, opacity: 1 - clamp01(e * 1.6 - 0.5), filter: blur, zIndex: 1 },
      );
    }
    case "zoom_out": {
      const reach = 0.8 + intensity * 1.6;
      const blur = `blur(${px(peak * 16)})`;
      return look(
        { transform: `scale(${1 + (1 - e) * reach})`, opacity: clamp01(e * 2 - 0.3), filter: blur },
        { transform: `scale(${1 - e * 0.35})`, filter: `${blur} brightness(${1 - e * 0.5})` },
      );
    }
    case "spin": {
      const turn = (60 + intensity * 120) * (dx + dy);
      const a = ease("ease_in", clamp01(p * 2));
      const b = 1 - ease("ease_out", clamp01(p * 2 - 1));
      const spun = (t: number, sign: number) => {
        const angle = sign * turn * t;
        return { transform: `rotate(${angle}deg) scale(${Math.max(1 + t * 1.1, coverScale(angle, width, height))})`, filter: `blur(${px(t * 22)})` };
      };
      return cut(spun(b, -1), spun(a, 1));
    }
    case "whip": {
      // Both scenes travel a full frame, slow at the ends and very fast in the middle.
      const t = p < 0.5 ? 16 * p ** 5 : 1 - (2 - 2 * p) ** 5 / 2;
      const filter = `blur(${px(peak ** 2 * (16 + intensity * 44))})`;
      const stretch = horizontal ? `scaleX(${1 + peak * 0.12})` : `scaleY(${1 + peak * 0.12})`;
      return look({ transform: `${shift(t - 1)} ${stretch}`, filter }, { transform: `${shift(t)} ${stretch}`, filter });
    }

    /* Stylised */
    case "glitch": {
      const step = Math.floor(p * 14);
      const force = peak * (0.35 + intensity);
      const off = (n: number, size: number) => px(jitter(step * 7 + n) * size * force);
      const base: CSSProperties = {
        transform: `translate(${off(1, 90)}, ${off(2, 20)}) skewX(${(jitter(step + 5) * 5 * force).toFixed(2)}deg)`,
        filter: `hue-rotate(${(jitter(step + 9) * 50 * force).toFixed(1)}deg) contrast(${1 + force * 0.4})`,
      };
      const bars = Array.from({ length: 6 }, (_, i): CSSProperties => ({
        position: "absolute",
        left: 0,
        right: 0,
        top: pct(hash(step * 13 + i)),
        height: pct(0.006 + hash(step * 17 + i) * 0.05),
        background: [accents[0], "#00f0ff", "#ff004c", "#ffffff"][i % 4],
        opacity: hash(step * 19 + i) < force * 0.9 ? 0.75 : 0,
        transform: `translateX(${pct(jitter(step * 23 + i) * 0.5)})`,
        mixBlendMode: "screen",
      }));
      return cut(base, base, bars, { split: force * 26 * unit });
    }
    case "rgb_split": {
      const scale = `scale(${1 + peak * 0.08})`;
      return look({ opacity: e, transform: scale }, { transform: scale }, [], { split: peak * (14 + intensity * 60) * unit });
    }
    case "shake": {
      const step = Math.floor(p * 22);
      const force = peak * (20 + intensity * 90);
      const base: CSSProperties = {
        transform: `translate(${px(jitter(step) * force)}, ${px(jitter(step + 50) * force)}) rotate(${(jitter(step + 90) * force * 0.03).toFixed(2)}deg) scale(${1 + peak * 0.14})`,
        filter: `blur(${px(peak * 5)})`,
      };
      return cut(base, base);
    }
    case "flash":
      return cut({}, {}, [{ ...cover, background: color, opacity: second ? Math.max(0, 1 - (p - 0.5) * 2.2) : ease("ease_in", p * 2) }]);
    case "light_leak": {
      const sweep = (from: number, to: number) => pct(from + (to - from) * p);
      const strengthNow = peak * (0.55 + intensity * 0.6);
      return look({ opacity: e }, {}, [
        { ...cover, mixBlendMode: "screen", opacity: clamp01(strengthNow), background: `radial-gradient(ellipse 60% 120% at ${sweep(-0.2, 1.1)} 30%, #ffb347 0%, rgba(255,96,40,0.75) 35%, transparent 72%)` },
        { ...cover, mixBlendMode: "screen", opacity: clamp01(strengthNow * 0.8), background: `radial-gradient(ellipse 45% 90% at ${sweep(1.1, -0.1)} 80%, #ff5f8f 0%, rgba(255,60,90,0.5) 40%, transparent 75%)` },
        { ...cover, background: "#fff3df", opacity: clamp01(strengthNow - 0.55) * 0.8 },
      ]);
    }
    case "color_panels":
      return cut({}, {}, accents.map((accent, i) => {
        // Panels arrive in order, meet in the middle where the cut hides, and leave in the same order.
        const arrive = ease("smooth", clamp01((p - i * 0.08) / 0.34));
        const leave = ease("smooth", clamp01((p - 0.5 - i * 0.08) / 0.34));
        const at = arrive - 1 + leave;
        return { ...cover, background: accent, transform: `translate(${pct(dx * at * 1.01)}, ${pct(dy * at * 1.01)})` };
      }));
    case "shutter": {
      const closed = ease("smooth", 1 - Math.abs(p - 0.5) * 2);
      const size = pct(closed * 0.505);
      const bar = (side: CSSProperties): CSSProperties => ({ position: "absolute", background: color, ...side });
      return cut({ transform: `scale(${1 + closed * 0.06})` }, { transform: `scale(${1 + closed * 0.06})` }, horizontal
        ? [bar({ top: 0, bottom: 0, left: 0, width: size }), bar({ top: 0, bottom: 0, right: 0, width: size })]
        : [bar({ left: 0, right: 0, top: 0, height: size }), bar({ left: 0, right: 0, bottom: 0, height: size })]);
    }

    /* 3D */
    case "cube": {
      const depth = (horizontal ? width : height) / 2;
      const turn = (angle: number) => `perspective(${(width * 1.4).toFixed(0)}px) translateZ(${(-depth).toFixed(1)}px) ${horizontal ? `rotateY(${angle}deg)` : `rotateX(${-angle}deg)`} translateZ(${depth.toFixed(1)}px)`;
      const sign = dx + dy;
      return look(
        { transform: turn(-sign * 90 * (1 - e)), backfaceVisibility: "hidden", filter: `brightness(${0.45 + e * 0.55})`, zIndex: second ? 1 : 0 },
        { transform: turn(sign * 90 * e), backfaceVisibility: "hidden", filter: `brightness(${1 - e * 0.55})`, zIndex: second ? 0 : 1 },
        [],
      );
    }
    case "flip": {
      const sign = dx + dy;
      const turn = (angle: number, t: number) => ({ transform: `perspective(${(width * 1.2).toFixed(0)}px) ${horizontal ? `rotateY(${angle}deg)` : `rotateX(${-angle}deg)`} scale(${1 - t * 0.18})`, filter: `brightness(${1 - t * 0.5})` });
      const a = ease("ease_in", clamp01(p * 2));
      const b = 1 - ease("ease_out", clamp01(p * 2 - 1));
      return cut(turn(-sign * 90 * b, b), turn(sign * 90 * a, a));
    }
    case "doors": {
      const origin = { left: "left center", right: "right center", up: "center top", down: "center bottom" }[direction];
      const angle = 112 * e;
      const swing = horizontal ? `rotateY(${dx < 0 ? angle : -angle}deg)` : `rotateX(${dy < 0 ? -angle : angle}deg)`;
      return look(
        { transform: `scale(${0.88 + e * 0.12})`, filter: `brightness(${0.4 + e * 0.6})` },
        { transform: `perspective(${(width * 1.1).toFixed(0)}px) ${swing}`, transformOrigin: origin, backfaceVisibility: "hidden", zIndex: 1 },
      );
    }
    case "swing": {
      const origin = { left: "right center", right: "left center", up: "center bottom", down: "center top" }[direction];
      const angle = 92 * (1 - e);
      const turn = horizontal ? `rotateY(${dx < 0 ? -angle : angle}deg)` : `rotateX(${dy < 0 ? angle : -angle}deg)`;
      return look(
        { transform: `perspective(${(width * 1.1).toFixed(0)}px) ${turn}`, transformOrigin: origin, filter: `brightness(${0.5 + e * 0.5})` },
        { filter: `brightness(${1 - e * 0.5})`, transform: `scale(${1 - e * 0.05})` },
      );
    }
  }
}

/** Which controls mean something for a transition, so the inspector only shows those. */
export const TRANSITION_USES: Record<TransitionKind, { direction?: boolean; intensity?: boolean; color?: boolean; ease?: boolean }> = {
  fade: { ease: true },
  dip: { color: true },
  blur_fade: { intensity: true, ease: true },
  glow: { intensity: true, ease: true },
  luma: { ease: true },
  slide: { direction: true, ease: true },
  push: { direction: true, ease: true },
  cover: { direction: true, ease: true },
  split: { direction: true, ease: true },
  strips: { direction: true, ease: true },
  wipe: { direction: true, ease: true },
  soft_wipe: { direction: true, intensity: true, ease: true },
  clock: { ease: true },
  iris: { ease: true },
  diamond: { ease: true },
  blinds: { direction: true, ease: true },
  checker: { direction: true },
  zigzag: { direction: true, ease: true },
  push_cut: { intensity: true },
  zoom_in: { intensity: true, ease: true },
  zoom_out: { intensity: true, ease: true },
  spin: { direction: true, intensity: true },
  whip: { direction: true, intensity: true },
  glitch: { intensity: true },
  rgb_split: { intensity: true, ease: true },
  shake: { intensity: true },
  flash: { color: true },
  light_leak: { intensity: true, ease: true },
  color_panels: { direction: true },
  shutter: { direction: true, color: true },
  cube: { direction: true, ease: true },
  flip: { direction: true },
  doors: { direction: true, ease: true },
  swing: { direction: true, ease: true },
  fold: { direction: true, ease: true, color: true },
  tumble: { direction: true },
  carousel: { direction: true, ease: true },
  dither: { direction: true, intensity: true, color: true },
  pixelate: { intensity: true },
  scanlines: { intensity: true, color: true },
  tiles: { direction: true, color: true },
  slices: { direction: true, color: true, ease: true },
  datamosh: { intensity: true },
  ink: { intensity: true, color: true },
  liquid: { direction: true, intensity: true },
  burn: { direction: true, intensity: true },
  ripple: { intensity: true, color: true },
  smoke: { direction: true, color: true },
  circles: { direction: true, color: true },
  hexagons: { color: true },
  star: { ease: true },
  brush: { direction: true, color: true },
  blocks: { direction: true },
  crash_zoom: { intensity: true },
  dolly: { intensity: true, ease: true },
  roll_through: { direction: true, intensity: true },
  lens: { intensity: true, color: true },
  stretch: { direction: true, intensity: true },
  film_roll: { intensity: true },
  tv_off: { color: true },
  strobe: { intensity: true, color: true },
  spotlight: { ease: true },
  mirror: { direction: true, intensity: true },
  depth_push: { direction: true, intensity: true, ease: true },
  card_swap: { direction: true, intensity: true },
  feed_swipe: { direction: true, intensity: true, ease: true },
  parallax: { direction: true, intensity: true, ease: true },
  glide_blur: { direction: true, intensity: true, ease: true },
  fluted: { intensity: true },
  glass_orb: { intensity: true },
  light_edge: { direction: true, intensity: true, color: true, ease: true },
  curve: { direction: true, intensity: true },
  stairs: { direction: true, color: true },
  gradient_wash: { direction: true, intensity: true },
  shockwave: { intensity: true, color: true },
  focus_pull: { intensity: true },
  warp: { intensity: true },
  aperture: { intensity: true, color: true },
  snapshot: { direction: true, intensity: true, color: true },
  paper_tear: { direction: true, intensity: true, color: true },
};

const DEFAULT_DIRECTION: Partial<Record<TransitionKind, Direction>> = { burn: "right", wipe: "right", soft_wipe: "right", shutter: "up", swing: "down", zigzag: "right", spin: "right", dither: "right", tiles: "right", slices: "right", circles: "right", blocks: "right", smoke: "right", brush: "right", feed_swipe: "up", light_edge: "right", curve: "up", stairs: "up", gradient_wash: "right", paper_tear: "right" };
export const defaultDirection = (kind: TransitionKind): Direction => DEFAULT_DIRECTION[kind] ?? "left";
const DEFAULT_COLOR: Partial<Record<TransitionKind, string>> = {
  flash: "#FFFFFF", fold: "#F4F1EA", dither: "#FFFFFF", scanlines: "#BFF3FF", tiles: "#FFFFFF", slices: "#FFFFFF", ink: "#0B0D12", ripple: "#FFFFFF",
  smoke: "#E9EDF5", circles: "#FFFFFF", hexagons: "#7CC4FF", brush: "#FFFFFF", lens: "#FFFFFF", tv_off: "#E8F6FF",
  light_edge: "#9CC9FF", stairs: "#0B0D12", shockwave: "#BFD9FF", aperture: "#0D0E11", snapshot: "#FFFFFF", paper_tear: "#F6F1E6",
};
export const defaultColor = (kind: TransitionKind): string => DEFAULT_COLOR[kind] ?? "#000000";
export const DEFAULT_INTENSITY = 0.5;
