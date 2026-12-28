import { useId, useMemo, type CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import { jitter } from "../fx/noise";
import { typeface } from "../typefaces";
import { define, field, type GraphicDef, type Offers } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useGraphic } from "./kit";
import { Art, bright, hue, isClip, mix } from "./material";
import { paperGrain } from "./sketch";

/** Small things that liven a picture up, and grounds with lines in them. */

const useKey = () => useId().replace(/[^a-zA-Z0-9]/g, "");

/** Where the eyes go next: how long they rest there, then left to right and up to down. Real ones jump, then hold still. */
const GLANCES = {
  around: [[0.55, -1, 0.05], [0.95, 1, 0], [0.6, 0, 0], [0.8, 0.45, -0.9], [0.8, -0.9, 0.4], [0.6, 0, 0]],
  left: [[1.5, -1, 0], [0.4, 0.1, 0], [1.5, -1, 0.1], [0.7, -0.5, -0.1]],
  right: [[1.5, 1, 0], [0.4, -0.1, 0], [1.5, 1, 0.1], [0.7, 0.5, -0.1]],
  up: [[0.8, 0.35, -1], [0.75, -0.4, -0.95], [0.5, 0, 0], [1.4, 0.1, -1]],
} as const;
function glance(look: keyof typeof GLANCES, seconds: number): [x: number, y: number] {
  const moves = GLANCES[look];
  const round = moves.reduce((sum, [rest]) => sum + rest, 0);
  const since = Math.max(0, seconds - 0.55);
  let left = since % round;
  // The first round starts straight ahead, later ones where the last one ended.
  let from: readonly number[] = since < round ? [0, 0] : moves[moves.length - 1].slice(1);
  for (const [rest, x, y] of moves) {
    if (left < rest) {
      const t = ease("swift", left / 0.24);
      return [from[0] + (x - from[0]) * t, from[1] + (y - from[1]) * t];
    }
    left -= rest;
    from = [x, y];
  }
  return [0, 0];
}

/** How far the lids are down, from 0 to 1. Every other blink is a double one. */
function blinking(seconds: number, every: number): number {
  const lids = (since: number) => (since <= 0 ? 0 : ease("smooth", since / 0.1) * (1 - ease("ease_out", (since - 0.13) / 0.22)));
  const latest = Math.floor((seconds - 1) / every) + 1;
  let shut = 0;
  for (let i = Math.max(0, latest - 2); i <= latest; i++) {
    const since = seconds - 1 - (i + jitter(i) * 0.1 * Math.min(1, i)) * every;
    shut = Math.max(shut, lids(since), i % 2 === 1 ? lids(since - 0.3) : 0);
  }
  return shut;
}

/** The larger of two values, with a little rounding where they cross. */
const softMax = (a: number, b: number) => (a + b + Math.sqrt((a - b) ** 2 + 0.006)) / 2;

interface Lids { upper: number; lower: number; slant: number; shut: number }
/** One eye between -1 and 1 both ways: its upper and its lower edge at a place across it. An oval, cut by the lids and pinched to a thin line by a blink. */
function eyeAt(x: number, { upper, lower, slant, shut }: Lids): [top: number, bottom: number] {
  const round = Math.sqrt(Math.max(0, 1 - x * x));
  const under = -softMax(-round, x * x * 0.24 - lower);
  const over = Math.min(under, softMax(-round, upper + slant * x + x * x * 0.26));
  // Corners the lids already hide stay hidden until the very end of a blink.
  const seen = clamp01((under - over) / 0.08);
  // The lids meet low, in a shallow smile, the upper one a moment before the lower one.
  const line = 0.26 - x * x * 0.34;
  const thick = 0.055 * round * Math.max(seen, clamp01(shut * 2.4 - 1.4));
  const up = shut ** 1.3;
  const down = up + (shut ** 0.85 - up) * seen;
  return [over + (line - thick - over) * down, under + (line + thick - under) * up];
}
/** The shape between an upper and a lower edge. */
function between(from: number, to: number, edges: (x: number) => [number, number]): string {
  const across = Array.from({ length: 45 }, (_, i) => from + ((1 - Math.cos((i / 44) * Math.PI)) / 2) * (to - from));
  const side = (which: 0 | 1) => across.map((x) => `${x.toFixed(4)} ${edges(x)[which].toFixed(4)}`);
  return `M${side(0).join("L")}L${side(1).reverse().join("L")}Z`;
}

const peekingEyes = define({
  name: "Blinking eyes",
  category: "Accents",
  seconds: 3,
  layout: "free",
  fields: {
    size: field.number("Size", 230, 60, 800, 5),
    gap: field.number("Gap", 9, 0, 150, 1, "%"),
    mood: field.choice("Mood", "calm", [["calm", "Calm"], ["wide", "Wide awake"], ["sleepy", "Sleepy"], ["cross", "Cross"]]),
    look: field.choice("Look", "around", [["around", "Around"], ["left", "To the left"], ["right", "To the right"], ["up", "Up"]]),
    blinks: field.number("Time between blinks", 1.1, 0.4, 6, 0.1, "s"),
    pupils: field.toggle("Pupils", false),
    color: field.color("Colour", "white"),
  },
  Component: ({ size, gap, mood, look, blinks, pupils, color }) => {
    const { seconds, exit, u, palette, portrait } = useGraphic();
    const shape = { calm: [0.88, 1], wide: [0.96, 1.16], sleepy: [0.92, 0.94], cross: [0.94, 0.96] }[mood];
    const tall = Math.min(size, (portrait ? 940 : 1700) / (shape[0] * (2 + gap / 100)));
    const [w, h] = [shape[0] * tall, shape[1] * tall];
    const apart = w * (1 + gap / 100);
    const [gx, gy] = glance(look, seconds);
    const dash = Math.min(1, Math.abs(glance(look, seconds + 0.02)[0] - glance(look, seconds - 0.02)[0]));
    // Nodding off: the lids sink slowly, then jump back up.
    const nod = (seconds + 1.1) % 2.7;
    const sink = mood === "sleepy" ? ease("smooth", (nod - 0.5) / 1.7) * (1 - ease("back", (nod - 2.3) / 0.3)) : 0;
    // A long suspicious look now and then.
    const doubt = seconds < 1.42 ? 0 : (seconds - 1.42) % 3.6;
    const narrow = mood === "wide" ? 0 : ease("smooth", doubt / 0.16) * (1 - ease("smooth", (doubt - 0.6) / 0.2));
    const upper = Math.max({ calm: -1.5, wide: -1.5, sleepy: -0.28 + sink * 0.78, cross: -0.55 }[mood], -1.5 + narrow * 1.06);
    const lower = Math.min(mood === "cross" ? 0.95 : 1.5, 1.5 - narrow * 0.9);
    // They come in as two closed lines that open, and leave the same way.
    const wake = ease("back", (seconds - 0.12) / 0.36);
    const shut = Math.max(blinking(seconds, blinks), 1 - clamp01(wake), clamp01(exit * 6));
    const line = ease("swift", seconds / 0.24) * (1 - clamp01((exit - 0.3) / 0.7));
    // The two sit on a head that turns, so the far one gets narrower.
    const turn = gx * (pupils ? 0.12 : 0.36);
    const spot = 0.42;
    const pupil = { x: gx * 0.4, y: gy * 0.36 + 0.02, r: mood === "wide" ? 0.33 : 0.52 };
    return (
      <svg viewBox={`${-(w + apart) / 2} ${-h / 2} ${w + apart} ${h}`} style={{ width: u(w + apart), height: u(h), overflow: "visible", filter: `drop-shadow(0 ${u(5)}px ${u(16)}px rgba(0,0,0,0.26))` }}>
        {[-1, 1].map((side) => {
          const lids: Lids = { upper, lower, slant: mood === "cross" ? side * -0.42 : 0, shut };
          const wide = (Math.cos(side * spot + turn) / Math.cos(spot)) * (1 + shut * 0.05 + dash * 0.16 * (1 - shut)) * line;
          const high = (1 - Math.abs(gy) * 0.08 - dash * 0.08) * (1 + Math.max(0, wake - 1) * 0.6);
          const x = (Math.sin(side * spot + turn) / Math.sin(spot)) * (apart / 2);
          const y = (gy * (pupils ? 0.08 : 0.26) + sink * 0.08) * h;
          return (
            <g key={side} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(side * gy * (pupils ? 2 : 6)).toFixed(2)}) scale(${((w / 2) * wide).toFixed(3)} ${((h / 2) * high).toFixed(3)})`}>
              <path d={between(-1, 1, (at) => eyeAt(at, lids))} fill={tone(palette, color)} />
              {pupils && shut < 0.86 ? (
                <path
                  d={between(pupil.x - pupil.r, pupil.x + pupil.r, (at) => {
                    const [top, bottom] = eyeAt(at, lids);
                    const round = Math.sqrt(Math.max(0, pupil.r ** 2 - (at - pupil.x) ** 2));
                    const low = Math.max(top, Math.min(bottom, pupil.y + round));
                    return [Math.min(low, Math.max(top, pupil.y - round)), low];
                  })}
                  fill={inkOn(palette, color)}
                />
              ) : null}
            </g>
          );
        })}
      </svg>
    );
  },
});

type Spot = [x: number, y: number, z: number];
type WebShape = "ball" | "ring" | "cloud";

/** Points in space, about one unit from the middle, and which of them are joined. */
function webOf(shape: WebShape, count: number, upright: boolean): { spots: Spot[]; links: [number, number][]; ways: number[][] } {
  const spots = Array.from({ length: count }, (_, i): Spot => {
    if (shape === "ring") {
      const a = ((i + jitter(i * 3) * 0.45) / count) * Math.PI * 2;
      const b = i * 2.4 + jitter(i * 5);
      const out = 0.82 + Math.cos(b) * 0.18;
      return [Math.cos(a) * out, Math.sin(b) * 0.2, Math.sin(a) * out];
    }
    // Turned by the golden angle from one to the next, so they never line up, then nudged so it looks grown.
    const y = 1 - ((i + 0.5 + jitter(i * 7) * 0.6) / count) * 2;
    const a = i * 2.39996 + jitter(i * 11) * 0.5;
    const flat = Math.sqrt(Math.max(0, 1 - y * y));
    if (shape === "ball") return [Math.cos(a) * flat, y, Math.sin(a) * flat];
    const deep = 0.28 + hash(i * 13) ** 0.7 * 0.72;
    return [Math.cos(a) * flat * deep * (upright ? 1 : 1.5), y * deep * (upright ? 1.4 : 0.82), Math.sin(a) * flat * deep];
  });
  const links: [number, number][] = [];
  const ways: number[][] = spots.map(() => []);
  spots.forEach((a, i) => {
    const closest = spots.map((b, k) => [Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), k]).sort((p, q) => p[0] - q[0]);
    for (const [, k] of closest.slice(1, shape === "ball" ? 5 : 4)) {
      if (ways[i].includes(k)) continue;
      ways[i].push(k);
      ways[k].push(i);
      links.push([i, k]);
    }
  });
  return { spots, links, ways };
}

const DEPTHS = 7;
const webOfDots = define({
  name: "Web of dots",
  category: "Accents",
  seconds: 6,
  layout: "free",
  fields: {
    shape: field.choice("Shape", "ball", [["ball", "Ball"], ["ring", "Ring"], ["cloud", "Cloud"]]),
    points: field.number("Points", 64, 30, 90, 1),
    size: field.number("Size", 860, 200, 1500, 10),
    thickness: field.number("Thickness", 2.4, 0.5, 8, 0.1),
    speed: field.number("Turning", 16, -90, 90, 1, "°/s"),
    grow: field.toggle("Grows from a knot", true),
    signal: field.toggle("Pulses along the lines", true),
    color: field.color("Point colour", "white"),
    lines: field.color("Line colour", "white"),
  },
  Component: ({ shape, points, size, thickness, speed, grow, signal, color, lines }) => {
    const { seconds, exit, u, palette, portrait } = useGraphic();
    const { spots, links, ways } = useMemo(() => webOf(shape, points, portrait), [shape, points, portrait]);
    const [wide, high] = shape !== "cloud" ? [1, 1] : portrait ? [1, 1.4] : [1.5, 0.9];
    const R = Math.min(size, (portrait ? 960 : 1760) / wide) / 2;
    // How far away it is seen from, in radii: near enough for the front to loom a little.
    const eye = 3.4 * Math.max(wide, high);
    const [paint, wire] = [tone(palette, color), tone(palette, lines)];
    // Light points mean a dark picture, where the accent has to be a little lighter to glow.
    const spark = inkOn(palette, color) === "#FFFFFF" ? palette.accent : bright(palette.accent);
    const burst = grow ? ease("swift", seconds / 1.5) : 1;
    const turn = ((seconds * speed - (1 - burst) * 150) * Math.PI) / 180;
    const lean = shape === "ring" ? 1.02 + Math.sin(seconds * 0.35) * 0.08 : 0.32;
    const [ct, st, cx, sx] = [Math.cos(turn), Math.sin(turn), Math.cos(lean), Math.sin(lean)];
    const placed = spots.map(([x, y, z], i) => {
      // Each point leaves the knot in its own time, pulling its lines along.
      const out = (grow ? 0.07 + 0.93 * ease("swift", (seconds - 0.12 - hash(i * 17) * 0.5) / 1.1) : 1) * (1 - exit * 0.12);
      const [x1, z1] = [x * ct + z * st, z * ct - x * st];
      const [y2, z2] = [y * cx - z1 * sx, y * sx + z1 * cx];
      const close = eye / (eye - z2 * out);
      return { x: x1 * out * R * close, y: y2 * out * R * close, near: clamp01((z2 * out + 1) / 2), out, close };
    });
    const depthOf = (value: number) => Math.min(DEPTHS - 1, Math.floor(value * DEPTHS));
    const wires = Array.from({ length: DEPTHS }, () => "");
    for (const [a, b] of links) {
      const [p, q] = [placed[a], placed[b]];
      wires[depthOf((p.near + q.near) / 2)] += `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
    }
    const born = ease("ease_out", seconds / 0.3);
    const dot = (i: number) => (R / 430) * (2.6 + placed[i].near ** 1.6 * 11.5) * placed[i].close * (0.45 + placed[i].out * 0.55) * (0.75 + hash(i * 19) * 0.5);
    /** A walk from point to point along the lines, one step at a time. */
    const walk = (seed: number, steps: number) => {
      let [last, at] = [-1, Math.floor(hash(seed * 29) * points)];
      for (let i = 0; i < steps; i++) {
        const onward = ways[at].filter((k) => k !== last);
        [last, at] = [at, onward[Math.floor(hash(seed * 31 + i * 7) * onward.length)] ?? last];
      }
      return [last, at];
    };
    const pulses = signal ? Array.from({ length: 7 }, (_, i) => {
      const beat = (seconds - (grow ? 1.05 : 0.3) - i * 0.13) / 0.62;
      if (beat < 0) return null;
      const [from, to] = walk(i, Math.floor(beat) + 1);
      return { from, to, t: beat % 1 };
    }).filter((pulse) => pulse !== null) : [];
    return (
      <svg viewBox={`${-R * wide} ${-R * high} ${R * wide * 2} ${R * high * 2}`} style={{ width: u(R * wide * 2), height: u(R * high * 2), overflow: "visible", opacity: born * (1 - exit) }}>
        {wires.map((d, depth) => (
          <g key={depth}>
            {d ? <path d={d} fill="none" stroke={wire} strokeWidth={thickness * (0.7 + (depth / DEPTHS) * 0.6)} strokeLinecap="round" opacity={0.16 + ((depth + 0.5) / DEPTHS) ** 1.5 * 0.8} /> : null}
            {placed.map((p, i) => depthOf(p.near) === depth ? <circle key={i} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r={dot(i).toFixed(2)} fill={paint} opacity={(0.3 + p.near * 0.7).toFixed(3)} /> : null)}
          </g>
        ))}
        {pulses.map(({ from, to, t }, i) => {
          const [p, q] = [placed[from], placed[to]];
          const at = (share: number) => [p.x + (q.x - p.x) * share, p.y + (q.y - p.y) * share];
          const [[x1, y1], [x2, y2]] = [at(ease("smooth", t * 1.3 - 0.34)), at(ease("smooth", t * 1.3))];
          const close = (p.near + q.near) / 2;
          const landed = clamp01((t - 0.66) / 0.1) * (1 - clamp01((t - 0.76) / 0.24));
          return (
            <g key={i} opacity={0.4 + close * 0.6} fill={spark} stroke={spark}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={thickness * 2.6} strokeLinecap="round" />
              <circle cx={x2} cy={y2} r={thickness * (1.6 + close * 2.2)} stroke="none" />
              <circle cx={q.x} cy={q.y} r={dot(to) * (1.15 + landed * 1.3)} stroke="none" opacity={landed * 0.45} />
              <circle cx={q.x} cy={q.y} r={dot(to) * 1.1} stroke="none" opacity={landed} />
            </g>
          );
        })}
      </svg>
    );
  },
});

/** The squares of the chart stand on a loose grid. `along` is the way it flows: to the right in a wide frame, down in a tall one. */
const SQUARE = 132;
const STEP = { along: 306, across: 232 };
/** The height of the main line, in rows. It wanders slowly enough that neighbouring columns are never more than one row apart. */
const mainLine = (column: number) => 1.75 * Math.sin(column * 0.55 + 0.4);
const mainRow = (column: number) => Math.round(mainLine(column));
interface Square { column: number; row: number; along: number; across: number; tone: 0 | 1 | 2 }

/** The part of the chart around one column. A square is the same whenever it is asked for, so the chart has no end. */
function chartAround(middle: number, density: number, portrait: boolean) {
  const squares = new Map<string, Square>();
  let dots = "";
  const point = (along: number, across: number) => (portrait ? `${across.toFixed(1)} ${along.toFixed(1)}` : `${along.toFixed(1)} ${across.toFixed(1)}`);
  for (let column = middle - 10; column <= middle + 10; column++) {
    for (let row = -7; row <= 7; row++) {
      const seed = column * 37.7 + row * 101.3;
      const off = Math.abs(row - mainRow(column));
      // Two squares are either level or clearly not, since almost level looks like a mistake.
      const [along, across] = [column * STEP.along + Math.round(jitter(seed + 3) * 5) * 8, row * STEP.across + Math.round(jitter(seed + 5) * 1.4) * 30];
      if (off === 0 || hash(seed) < density) squares.set(`${column},${row}`, { column, row, along, across, tone: off === 0 ? 0 : off === 1 || hash(seed + 9) > 0.78 ? 1 : 2 });
      // Some of the empty places carry a patch of small dots.
      else if (hash(seed + 11) > 0.6) for (let i = 0; i < 20; i++) dots += `M${point(along - 40 + (i % 5) * 20, across - 30 + Math.floor(i / 5) * 20)}h0`;
    }
  }
  const box = ({ along, across }: Square) => {
    const [half, round] = [SQUARE / 2, 24];
    const side = SQUARE - round * 2;
    const [x, y] = portrait ? [across, along] : [along, across];
    return `M${x - half + round} ${y - half}h${side}q${round} 0 ${round} ${round}v${side}q0 ${round} ${-round} ${round}h${-side}q${-round} 0 ${-round} ${-round}v${-side}q0 ${-round} ${round} ${-round}z`;
  };
  /** From one square to the next: straight on, across, straight on, with rounded corners. */
  const wire = (from: Square, to: Square) => {
    const [a, b] = [from.along + SQUARE / 2, to.along - SQUARE / 2];
    const half = (a + b) / 2;
    const across = to.across - from.across;
    const bend = Math.min(30, Math.abs(across) / 2, (b - a) / 2);
    const side = Math.sign(across) * bend;
    return bend < 5
      ? `M${point(a, from.across)}L${point(b, to.across)}`
      : `M${point(a, from.across)}L${point(half - bend, from.across)}Q${point(half, from.across)} ${point(half, from.across + side)}L${point(half, to.across - side)}Q${point(half, to.across)} ${point(half + bend, to.across)}L${point(b, to.across)}`;
  };
  const [boxes, wires] = [["", "", ""], ["", "", ""]];
  // What the light can run along: the main line, and some of the ways off it.
  const lit: { column: number; box: string; wire: string }[] = [];
  for (const from of squares.values()) {
    boxes[from.tone] += box(from);
    const seed = from.column * 17.3 + from.row * 59.9;
    const aside = from.row + (hash(seed) > 0.5 ? 1 : -1);
    const ways = [...new Set(from.tone === 0 ? [mainRow(from.column + 1), aside] : [from.row, aside])].map((row) => squares.get(`${from.column + 1},${row}`)).filter((to) => to !== undefined);
    for (const to of ways.slice(0, from.tone === 0 || hash(seed + 7) > 0.62 ? 2 : 1)) {
      wires[Math.max(from.tone, to.tone)] += wire(from, to);
      if (from.tone === 0 && (to.tone === 0 || hash(seed + 13) > 0.4)) lit.push({ column: to.column, box: box(to), wire: wire(from, to) });
    }
  }
  return { boxes, wires, dots, lit };
}

const flowchart = define({
  name: "Endless flowchart",
  category: "Backdrops",
  seconds: 8,
  layout: "fill",
  fields: {
    density: field.number("Density", 62, 10, 100, 1, "%"),
    pull: field.toggle("Pulls back", true),
    speed: field.number("Speed", 1, 0, 3, 0.05),
    ground: field.color("Ground", "#0B0C0E"),
    ink: field.color("Lines", "#E9E6DC"),
    color: field.color("Squares that light up", "accent"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ density, pull, speed, ground, ink, color, cover }) => {
    const { seconds, exit, palette, portrait, ramp, width, height, unit } = useGraphic();
    const [line, paint] = [tone(palette, ink), tone(palette, color)];
    const [W, H] = [width / unit, height / unit];
    const t = seconds * speed;
    const back = pull ? ease("glide", (seconds - 0.4) / 3.2) : 1;
    // Pulled back by the same share every moment, which the eye reads as an even speed. It never quite stops.
    const zoom = 1.6 ** (1 - back) * 0.5 ** back * (pull ? 1 - Math.min(0.14, seconds * 0.007) : 1);
    const at = 0.5 + t * 0.14;
    const middle = Math.floor(at);
    const { boxes, wires, dots, lit } = useMemo(() => chartAround(middle, density / 100, portrait), [middle, density, portrait]);
    // Close up it stands over the main line, from far away over the middle that line wanders around.
    const aside = mainLine(at) * (1 - back) * STEP.across;
    const [x, y] = portrait ? [aside, at * STEP.along] : [at * STEP.along, aside];
    // The light sets off from the middle and runs ahead of the camera. Later ones come in from behind.
    const [pace, every] = [1.25, 11];
    const front = (t - 0.3) * pace;
    const thin = (px: number) => px / zoom;
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.3) }} />
        <svg viewBox={`${-W / 2} ${-H / 2} ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: ramp(0, 0.5), maskImage: "radial-gradient(ellipse 72% 72% at 50% 50%, #000 34%, transparent 100%)", WebkitMaskImage: "radial-gradient(ellipse 72% 72% at 50% 50%, #000 34%, transparent 100%)" }}>
          <g transform={`scale(${zoom.toFixed(4)}) translate(${(-x).toFixed(2)} ${(-y).toFixed(2)})`} fill="none">
            <path d={dots} stroke={line} strokeWidth={4} strokeLinecap="round" opacity={0.22} />
            {[0.17, 0.4, 0.94].map((strength, i) => (
              <g key={i} stroke={line} strokeWidth={thin(1.5 + i * 0.4)} opacity={strength}>
                <path d={wires[2 - i]} strokeDasharray="13 13" strokeDashoffset={(-t * 34).toFixed(1)} />
                <path d={boxes[2 - i]} />
              </g>
            ))}
            {t > 0 ? lit.map(({ column, box, wire }, i) => {
              const passed = front - column - (column < 0 ? every : 0);
              if (passed < -1) return null;
              const since = passed < 0 ? passed : passed % every;
              const next = since > every - 1 ? since - every : since;
              const glow = Math.max(0, 1 - ease("smooth", (since - 1.6) / 3.2));
              const arrived = clamp01(since * 6);
              const strength = passed < 0 ? 0 : glow * arrived;
              return (
                <g key={i} stroke={paint} strokeLinecap="round">
                  <path d={wire} pathLength={1} strokeWidth={thin(3)} strokeDasharray={`${clamp01(next < 0 ? 1 + next : 1).toFixed(3)} 2`} opacity={next < 0 ? 1 : strength} />
                  {strength > 0.01 ? (
                    <>
                      <path d={box} fill={paint} fillOpacity={0.12 + Math.exp(-since * 2.6) * 0.75} strokeWidth={thin(2.6)} opacity={strength} />
                      <path d={box} strokeWidth={thin(13)} opacity={strength * 0.16} />
                    </>
                  ) : null}
                </g>
              );
            }) : null}
          </g>
        </svg>
      </div>
    );
  },
});

type Cubic = [x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number];
/** Where a curve is at a share of its way. */
function onCurve([x0, y0, x1, y1, x2, y2, x3, y3]: Cubic, t: number): [number, number] {
  const [a, b, c, d] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t ** 2 * (1 - t), t ** 3];
  return [x0 * a + x1 * b + x2 * c + x3 * d, y0 * a + y1 * b + y2 * c + y3 * d];
}
/** A curve drawn only up to a share of its way. */
function upTo([x0, y0, x1, y1, x2, y2, x3, y3]: Cubic, t: number): string {
  const part = (a: number, b: number) => a + (b - a) * t;
  const [ax, ay, bx, by, cx, cy] = [part(x0, x1), part(y0, y1), part(x1, x2), part(y1, y2), part(x2, x3), part(y2, y3)];
  const [dx, dy, ex, ey] = [part(ax, bx), part(ay, by), part(bx, cx), part(by, cy)];
  return `C${[ax, ay, dx, dy, part(dx, ex), part(dy, ey)].map((n) => n.toFixed(1)).join(" ")}`;
}

const SHADES = 6;
const threadField = define({
  name: "Threads",
  category: "Backdrops",
  seconds: 8,
  layout: "fill",
  fields: {
    threads: field.number("Threads", 100, 20, 140, 1),
    beads: field.number("Beads of light", 28, 0, 60, 1),
    spread: field.number("Spread", 0.1, 0, 1, 0.01),
    speed: field.number("Speed", 1, 0, 3, 0.05),
    ground: field.color("Ground", "background"),
    color: field.color("Colour on the left", "accent"),
    color2: field.color("Colour on the right", "text"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ threads, beads, spread, speed, ground, color, color2, cover }) => {
    const { seconds, exit, palette, portrait, ramp, width, height, unit } = useGraphic();
    const id = useKey();
    const [W, H] = [width / unit, height / unit];
    const [base, left, right] = [tone(palette, ground), tone(palette, color), tone(palette, color2)];
    const night = inkOn(palette, ground) === "#FFFFFF";
    const t = seconds * speed;
    const edge = W * (portrait ? 0.09 : 0.11);
    const tall = H * (portrait ? 0.84 : 0.8);
    const dots = Math.max(9, Math.min(30, Math.round(threads / 4)));
    const bundles = portrait ? 7 : 5;
    const dotAt = (i: number) => (i / (dots - 1) - 0.5) * tall;
    const ends = useMemo(() => {
      /** Shares the threads out evenly. In a tall frame each stays near where it was, or they would cross too steeply to follow. */
      const share = (seed: number, places: number, before: number[]) => {
        const wish = before.map((place, i) => (portrait ? place * 0.62 : 0) + hash(i * seed));
        const order = wish.map((_, i) => i).sort((a, b) => wish[a] - wish[b]);
        const result = new Array<number>(threads).fill(0);
        order.forEach((thread, rank) => { result[thread] = Math.floor((rank / threads) * places); });
        return result;
      };
      const from = share(3.1, dots, new Array<number>(threads).fill(0));
      const bundle = share(7.7, bundles, from.map((n) => (n / dots) * 3));
      const to = share(5.3, dots, bundle.map((n) => (n / bundles) * 3));
      return from.map((_, i) => ({ from: from[i], to: to[i], bundle: bundle[i] }));
    }, [threads, dots, bundles, portrait]);
    const list = ends.map(({ from, to, bundle }, i) => {
      // On its way each thread is gathered into one of a few bundles, which sway a little.
      const x = W * jitter(bundle * 13 + 5) * 0.06;
      const gathered = ((bundle + 0.5) / bundles - 0.5) * tall * 0.84;
      const y = gathered + (jitter(i * 11) * tall * 0.48 - gathered) * spread + Math.sin(t * 0.36 + bundle * 1.9) * 30 * (1 - spread) + Math.sin(t * 0.7 + i) * 7;
      const [a, b] = [edge - W / 2, W / 2 - edge];
      const parts: [Cubic, Cubic] = [
        [a, dotAt(from), a + (x - a) * 0.5, dotAt(from), x - (x - a) * 0.5, y, x, y],
        [x, y, x + (b - x) * 0.5, y, b - (b - x) * 0.5, dotAt(to), b, dotAt(to)],
      ];
      return { from, to, parts, drawn: ease("smooth", (seconds - 0.15 - hash(i * 17) * 0.55) / 1.15) };
    });
    const paths = Array.from({ length: SHADES }, () => "");
    list.forEach(({ parts, drawn }, i) => {
      if (drawn > 0) paths[i % SHADES] += `M${parts[0][0].toFixed(1)} ${parts[0][1].toFixed(1)}${upTo(parts[0], Math.min(1, drawn * 2))}${drawn > 0.5 ? upTo(parts[1], drawn * 2 - 1) : ""}`;
    });
    // Beads run from side to side, each time along another thread, and the dots at both ends answer them.
    const [out, home] = [new Float64Array(dots), new Float64Array(dots)];
    let [cores, tails, trails] = ["", "", ""];
    for (let i = 0; i < beads; i++) {
      const pace = 0.3 + hash(i * 23) * 0.2;
      const run = Math.max(0, t - 0.9) * pace + hash(i * 41) * 0.9;
      const [lap, at] = [Math.floor(run), run % 1];
      const threadOf = (n: number) => list[Math.floor(hash(i * 13.7 + n * 5.1) * threads)];
      const { from, parts, drawn } = threadOf(lap);
      if (drawn < 1) continue;
      const spot = (share: number) => onCurve(parts[share < 0.5 ? 0 : 1], share < 0.5 ? share * 2 : share * 2 - 1);
      const trail = (long: number) => Array.from({ length: 7 }, (_, k) => spot(Math.max(0, at - long * (1 - k / 6))).map((n) => n.toFixed(1)).join(" ")).join("L");
      cores += `M${spot(at).map((n) => n.toFixed(1)).join(" ")}h0`;
      tails += `M${trail(0.035)}`;
      trails += `M${trail(0.1)}`;
      const since = Math.exp((-at / pace) * 4.5);
      out[from] = Math.max(out[from], since);
      if (lap > 0) home[threadOf(lap - 1).to] = Math.max(home[threadOf(lap - 1).to], since);
    }
    const lit = clamp01((seconds - 1) / 0.5);
    const glow = (color: string) => (night ? mix(color, "#ffffff", 0.65) : color);
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: night ? `radial-gradient(ellipse 62% 58% at 50% 50%, ${mix(base, mix(left, right, 0.4), 0.13)}, ${base})` : base, opacity: cover * ramp(0, 0.3) }} />
        <svg viewBox={`${-W / 2} ${-H / 2} ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} fill="none" strokeLinecap="round">
          <defs>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={edge - W / 2} x2={W / 2 - edge} y1="0" y2="0"><stop offset="0.08" stopColor={left} /><stop offset="0.92" stopColor={right} /></linearGradient>
            <linearGradient id={`${id}b`} gradientUnits="userSpaceOnUse" x1={edge - W / 2} x2={W / 2 - edge} y1="0" y2="0"><stop offset="0" stopColor={glow(left)} /><stop offset="1" stopColor={glow(right)} /></linearGradient>
          </defs>
          {paths.map((d, i) => <path key={i} d={d} stroke={`url(#${id})`} strokeWidth={(1.1 + (i / SHADES) * 1.1) * (1 + (1 - threads / 140) * 0.8)} opacity={0.22 + (i / SHADES) ** 1.6 * 0.6} />)}
          <g stroke={`url(#${id})`} opacity={lit}>
            <path d={trails} strokeWidth={3} opacity={0.55} />
            {[46, 33, 22, 13].map((wide, i) => <path key={wide} d={cores} strokeWidth={wide} opacity={(0.05 + i * 0.03) * (night ? 1 : 0.6)} />)}
          </g>
          <g stroke={`url(#${id}b)`} opacity={lit}>
            <path d={tails} strokeWidth={3.6} />
            <path d={cores} strokeWidth={7} />
          </g>
          {[out, home].map((side, s) => Array.from(side, (answer, i) => {
            const born = ease("back", (seconds - 0.02 - (i / dots) * 0.3 - s * 0.75) / 0.4);
            const [x, own] = s === 0 ? [edge - W / 2, left] : [W / 2 - edge, right];
            return <circle key={`${s}${i}`} cx={x} cy={dotAt(i).toFixed(1)} r={(Math.max(0, born) * (5 + answer * 5)).toFixed(2)} fill={answer > 0.3 ? glow(own) : own} />;
          }))}
        </svg>
      </div>
    );
  },
});

/** Light and dark as browsers have them, whatever the look of the video is. */
const BAR = {
  light: { panel: "#F5F5F6", field: "#FFFFFF", text: "#17181B", soft: "#6F737B", line: "rgba(15,17,20,0.13)", wrong: "#D62839" },
  dark: { panel: "#2B2D32", field: "#17181B", text: "#F4F5F7", soft: "#A0A5AE", line: "rgba(255,255,255,0.13)", wrong: "#FF6B74" },
} as const;

const findBar = define({
  name: "Find on the page",
  category: "Mockups",
  seconds: 3.5,
  layout: "free",
  fields: {
    word: field.text("Word", "um", { max: 60 }),
    hits: field.number("Times found", 214, 0, 999, 1),
    pointer: field.toggle("Pointer presses the arrow", true),
    mode: field.choice("Mode", "light", [["light", "Light"], ["dark", "Dark"]]),
    size: field.number("Size", 64, 20, 140, 2),
    color: field.color("Colour", "accent"),
  },
  Component: ({ word, hits, pointer, mode, size, color }) => {
    const { seconds, length, exit, u, palette, portrait, textIn } = useGraphic();
    const c = BAR[mode];
    const letters = [...word];
    // A phrase takes two lines in a tall frame, or its letters would be too small to read there.
    const lines = portrait && letters.length > 18 ? 2 : 1;
    // Widths in letters of the chosen size, so a long word makes everything smaller before it runs off the picture.
    const counter = String(hits).length * 2 * 0.47 + 0.3;
    const box = 0.5 + Math.max(6.4, (letters.length / lines + (lines - 1) * 4) * 0.56 + 0.5) + counter + 0.5;
    const em = Math.min(size, (portrait ? 960 : 1720) / (box + 5.1));
    const deep = 1.6 + (lines - 1) * 1.16;
    const px = (share: number) => u(em * share);
    const paint = mode === "dark" ? bright(tone(palette, color)) : tone(palette, color);
    const born = ease("swift", seconds / 0.6);
    const pace = Math.max(12, letters.length / (length * 0.3));
    const typed = Math.min(letters.length, Math.max(0, Math.floor((seconds - 0.45) * pace)));
    const done = 0.45 + letters.length / pace;
    const found = Math.round(hits * ease("ease_out", (seconds - done - 0.12) / 0.7));
    const presses = pointer ? [0, 1, 2, 3].map((i) => done + 1.32 + i * 0.4).filter((at) => at < length - 0.5) : [];
    const pressed = presses.filter((at) => seconds >= at).length;
    const push = Math.max(0, ...presses.map((at) => Math.exp(-(((seconds - at) * 11) ** 2))));
    const come = ease("glide", (seconds - done - 0.55) / 0.72);
    const wrong = hits === 0 && seconds > done + 0.16;
    const shake = wrong ? Math.exp(-(seconds - done - 0.16) * 7) * Math.sin((seconds - done - 0.16) * 36) * 0.34 : 0;
    const ring = wrong ? c.wrong : paint;
    const blink = seconds < done || Math.floor((seconds - done) * 1.9) % 2 === 0;
    const button = (d: string, on = 0) => (
      <span style={{ display: "grid", placeItems: "center", width: px(1.5), height: px(1.6), borderRadius: px(0.36), background: on > 0 ? alpha(paint, 0.12 + push * 0.24) : undefined, transform: `scale(${(1 - push * on * 0.1).toFixed(3)})` }}>
        <svg viewBox="0 0 24 24" style={{ width: px(0.86), height: px(0.86) }} fill="none" stroke={on > 0 && push > 0.3 ? paint : c.soft} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
      </span>
    );
    return (
      <div style={{ position: "relative", ...typeface("geist", 500), fontSize: px(1), lineHeight: 1, opacity: clamp01(born * 1.8) * (1 - exit), transform: `translate(${px(shake).toFixed(2)}px, ${px((born - 1) * 1.1 - exit * 0.5).toFixed(2)}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: px(0.1), padding: px(0.36), borderRadius: px(0.68), background: c.panel, boxShadow: `0 ${px(0.5)}px ${px(1.5)}px rgba(0,0,0,0.34), 0 ${px(0.06)}px ${px(0.16)}px rgba(0,0,0,0.18), inset 0 0 0 ${Math.max(1, u(1.5))}px ${c.line}` }}>
          <div style={{ display: "flex", alignItems: "center", width: px(box), height: px(deep), boxSizing: "border-box", padding: `0 ${px(0.5)}px`, marginRight: px(0.14), borderRadius: px(0.38), background: wrong ? mix(c.field, c.wrong, 0.12) : c.field, boxShadow: `0 0 0 ${px(0.05)}px ${ring}, 0 0 0 ${px(0.15)}px ${alpha(ring, 0.24)}` }}>
            <span style={{ flex: 1, minWidth: 0, lineHeight: 1.16, whiteSpace: lines > 1 ? "pre-wrap" : "pre", color: textIn(c.text) }}>
              {letters.slice(0, typed).join("")}
              <span style={{ display: "inline-block", width: px(0.045), height: px(1.02), margin: `0 ${px(-0.08)}px ${px(-0.17)}px ${px(0.035)}px`, borderRadius: px(0.03), background: ring, opacity: blink ? 1 : 0 }} />
              {word ? null : <span style={{ marginLeft: px(0.14), color: textIn(c.soft, 0.6), opacity: 0.8 }}>Find</span>}
            </span>
            <span style={{ fontVariantNumeric: "tabular-nums", fontSize: "0.78em", color: wrong ? c.wrong : pressed > 0 && seconds - presses[pressed - 1] < 0.22 ? textIn(c.text) : textIn(c.soft, 0.62), opacity: clamp01((seconds - done - 0.08) / 0.1) }}>{hits === 0 ? 0 : found === 0 ? 0 : (pressed % hits) + 1}/{found}</span>
          </div>
          {button("M6 14.500L12 8.500L18 14.500")}
          {button("M6 9.500L12 15.500L18 9.500", pointer ? clamp01((come - 0.9) * 10) : 0)}
          {button("M7 7L17 17M17 7L7 17")}
        </div>
        {pointer ? (
          <svg viewBox="0 0 24 24" style={{ position: "absolute", right: px(1.5 * 1.5 + 0.36 + 0.1 - 1.32), top: px(0.38 + deep / 2), width: px(1.36), height: px(1.36), overflow: "visible", opacity: clamp01(come * 6), transform: `translate(${px((1 - come) * 3.4).toFixed(2)}px, ${px((1 - come) * 3.6).toFixed(2)}px) scale(${(1 - push * 0.14).toFixed(3)})`, transformOrigin: "16% 8%", filter: `drop-shadow(0 ${px(0.08)}px ${px(0.1)}px rgba(0,0,0,0.36))` }}>
            <path d="M4 2L20 11.500L12.500 13.200L9 20.500Z" fill="#fff" stroke="#111" strokeWidth={1.4} strokeLinejoin="round" />
          </svg>
        ) : null}
      </div>
    );
  },
});

const CORNERS = [["bottom-left", "Bottom left"], ["bottom-right", "Bottom right"], ["top-left", "Top left"], ["top-right", "Top right"]] as const;
const sourceLabel = define({
  name: "Source",
  category: "Story",
  seconds: 6,
  layout: "fill",
  fields: {
    label: field.text("Label", "Source", { max: 24 }),
    text: field.text("Text", "Family album, 1987", { max: 140 }),
    place: field.choice("Place", "bottom-left", CORNERS),
    style: field.choice("Style", "plain", [["plain", "Plain"], ["box", "Box"], ["line", "Line"], ["mono", "Typewriter"]]),
    size: field.number("Size", 32, 16, 80, 1),
    margin: field.number("Margin", 60, 0, 300, 2),
    ink: field.color("Text colour", "white"),
    plate: field.color("Behind the text", "#101010"),
  },
  Component: ({ label, text, place, style, size, margin, ink, plate }) => {
    const { seconds, exit, u, palette, body, portrait, width, textIn } = useGraphic();
    const [paint, back] = [tone(palette, ink), tone(palette, plate)];
    const edge = place.startsWith("top") ? "top" : "bottom";
    const side = place.endsWith("right") ? "right" : "left";
    // A phone shows a tall frame much smaller.
    const em = u(size * (portrait ? 1.16 : 1));
    const px = (share: number) => em * share;
    const t = ease("ease_out", (seconds - 0.1) / 0.5);
    const late = ease("ease_out", (seconds - 0.28) / 0.5);
    const loud = textIn(paint);
    const bare = style === "plain" || style === "line";
    const halo = `0 0 ${px(0.5)}px ${alpha(back, 0.5)}, 0 ${px(0.04)}px ${px(0.12)}px ${alpha(back, 0.6)}`;
    // A plate opens from the side it stands on.
    const hidden = `${((1 - t) * 100).toFixed(2)}%`;
    const open = side === "right" ? `inset(0 0 0 ${hidden})` : `inset(0 ${hidden} 0 0)`;
    const sheets: Record<typeof style, CSSProperties> = {
      plain: { textShadow: halo },
      line: { textShadow: halo, [side === "right" ? "paddingRight" : "paddingLeft"]: px(0.72) },
      box: { padding: `${px(0.42)}px ${px(0.74)}px ${px(0.46)}px`, borderRadius: px(0.36), background: alpha(back, 0.92), clipPath: open },
      mono: { display: "flex", ...typeface("geist-mono", 500), fontSize: px(0.86), textTransform: "uppercase", letterSpacing: "0.02em", clipPath: open },
    };
    const tab = `${px(0.32)}px ${px(0.56)}px`;
    const [first, second]: CSSProperties[] = style === "mono"
      ? [{ padding: tab, background: loud, color: back }, { padding: tab, background: back }]
      : [{ opacity: t, color: textIn(alpha(paint, 0.74), 0.74), ...(style === "line" ? { display: "block" } : { marginRight: text ? px(0.5) : 0 }) }, { opacity: late }];
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", opacity: 1 - exit }}>
        <div style={{ position: "absolute", [edge]: u(margin), [side]: u(margin), maxWidth: Math.min(width - u(margin) * 2, portrait ? width : width * 0.56), ...body, color: loud, fontSize: em, lineHeight: 1.3, fontWeight: 500, textAlign: side, textWrap: "pretty" }}>
          {/* Without a plate, a soft shade behind the words keeps them readable on any picture. */}
          {bare ? <span style={{ position: "absolute", inset: `${px(-0.45)}px ${px(-0.9)}px`, borderRadius: px(1), background: alpha(back, 0.52), filter: `blur(${px(0.6)}px)`, opacity: t }} /> : null}
          <div style={{ position: "relative", ...sheets[style] }}>
            {style === "line" ? <span style={{ position: "absolute", [side]: 0, top: px(0.16), bottom: px(0.12), width: Math.max(2, px(0.09)), background: loud, transform: `scaleY(${t.toFixed(4)})`, transformOrigin: "50% 100%" }} /> : null}
            {label ? <span style={{ whiteSpace: "nowrap", ...first }}>{label}</span> : null}
            {text ? <span style={second}>{text}</span> : null}
          </div>
        </div>
      </div>
    );
  },
});

/** A sheet cut by hand: its edges are straight at a glance and never quite. */
function handCut(seed: number): string {
  const nick = (n: number) => hash(seed * 7.3 + n) * 0.32;
  const along = Array.from({ length: 7 }, (_, i) => (i / 7) * 100);
  const corners = [
    ...along.map((at, i) => [at, nick(i)]),
    ...along.map((at, i) => [100 - nick(i + 10), at]),
    ...along.map((at, i) => [100 - at, 100 - nick(i + 20)]),
    ...along.map((at, i) => [nick(i + 30), 100 - at]),
  ];
  return `polygon(${corners.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(", ")})`;
}

const photoFlash = define({
  name: "Flash of photos",
  category: "Pictures",
  seconds: 3.5,
  layout: "fill",
  fields: {
    pictures: field.pictures("Photos", 12),
    count: field.number("Photos until you add yours", 9, 2, 12, 1),
    pace: field.number("Time for each", 0.13, 0.04, 1, 0.01, "s"),
    slower: field.toggle("Each a little longer", true),
    caption: field.text("Caption", "The first microphone we ever bought", { max: 90 }),
    size: field.number("Size", 86, 30, 110, 1, "%"),
    tilt: field.number("Tilt", 2.4, 0, 12, 0.1, "°"),
    border: field.number("White border", 0, 0, 60, 1),
    mono: field.toggle("Black and white", false),
    ground: field.color("Ground", "#ECEAE3"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ pictures, count, pace, slower, caption, size, tilt, border, mono, ground, cover }) => {
    const { seconds, length, exit, u, palette, heading, portrait, width, height, unit, textIn } = useGraphic();
    const [W, H] = [width / unit, height / unit];
    const base = tone(palette, ground);
    const words = inkOn(palette, base);
    const [light, shade] = words === "#FFFFFF" ? [0.09, "#000000"] : [0.36, mix(base, "#1A0F00", 0.82)];
    const photos = pictures.length > 0 ? pictures : Array.from({ length: count }, () => "");
    const last = photos.length - 1;
    // When each photo gives way to the next. The last one always comes, in time to be looked at: what does not fit before it at this pace is left out.
    const ends: number[] = [];
    for (let i = 0, end = 0; i < last; i++) {
      end += pace * (slower ? 1.08 ** i : 1);
      if (end > Math.max(length * 0.5, length - 1.2)) break;
      ends.push(end);
    }
    const startOf = (i: number) => (i === last ? ends[ends.length - 1] : ends[i - 1]) ?? 0;
    const gone = ends.filter((end) => seconds >= end - 0.001).length;
    const now = gone < ends.length ? gone : last;
    const shapes = portrait ? [0.8, 1.2, 0.76, 1, 1.3, 0.8, 1.1, 0.75, 1.24] : [1.36, 1.5, 1.27, 1.42, 1.1, 1.5, 1.33, 1.44, 1.25];
    const type = portrait ? 54 : 48;
    const told = ease("swift", (seconds - startOf(last) - 0.26) / 0.75);
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: base, opacity: cover }}>
          <span style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse 80% 90% at 42% 36%, rgba(255,255,255,${light}), rgba(255,255,255,0) 60%, ${alpha(shade, 0.12)})` }} />
          <span style={{ position: "absolute", inset: 0, ...paperGrain, backgroundSize: u(240), opacity: 0.7 }} />
        </div>
        {photos.map((src, i) => {
          // Pictures wait out of sight, so a cut never shows an empty sheet. A clip only comes in when it is its turn.
          if (i !== now && (!src || isClip(src))) return null;
          const final = i === last;
          const since = Math.max(0, seconds - startOf(i));
          const share = (size / 100) * (final ? 1 : 1 + jitter(i * 3 + 1) * 0.08);
          // Room for the caption, as if its lines were half full.
          const below = final && caption ? 34 + Math.min(4, Math.ceil(caption.length / 26)) * type * 1.14 : 0;
          const [most, tallest] = [W * Math.min(0.94, 0.93 * share) - border * 2, Math.min(H * (portrait ? 0.74 : 0.9) * share, H * 0.95 - below) - border * 2];
          const shape = shapes[(final ? 3 : i) % shapes.length];
          // Every photo keeps its own shape: as tall as there is room in a wide frame, as wide as there is room in a tall one, where a very flat one loses its sides.
          const fits: CSSProperties = !src ? { width: u(Math.min(most, tallest * shape)), height: u(Math.min(tallest, most / shape)) }
            : portrait ? { width: u(most), height: "auto", minHeight: u(most / 1.3), maxHeight: u(tallest) }
            : { width: "auto", height: u(tallest), maxWidth: u(most) };
          // The last one leans up to the right, away from the words under it.
          const lean = final ? -Math.min(3, tilt * 0.4) : jitter(i * 7 + 2) * tilt;
          const [x, y] = final ? [0, 0] : [jitter(i * 5) * W * 0.018, jitter(i * 11 + 4) * H * 0.014];
          // Until there are photos: colours of one family, far enough apart for the cut to show.
          const turn = (i * 37) % 100;
          return (
            <div key={i} style={{ position: "absolute", inset: 0, display: "grid", placeContent: "center", justifyItems: "start", visibility: i === now ? "visible" : "hidden", transform: `scale(${(1 + Math.min(0.05, since * 0.016)).toFixed(4)})` }}>
              <div style={{ position: "relative", transform: `translate(${u(x)}px, ${u(y)}px) rotate(${lean.toFixed(3)}deg)`, transformOrigin: final ? "0 100%" : undefined }}>
                <span style={{ position: "absolute", inset: u(4), background: alpha(shade, 0.4), boxShadow: `0 ${u(3)}px ${u(8)}px ${alpha(shade, 0.34)}, 0 ${u(26)}px ${u(64)}px ${alpha(shade, 0.34)}` }} />
                <div style={{ position: "relative", padding: u(border), background: "#FDFCF8", clipPath: handCut(i + 1) }}>
                  <Art src={src} colors={[hue(palette.accent, turn), hue(palette.accent, turn + 40), mix(palette.accent, "#ffffff", 0.5)]} seed={i + 2} style={{ ...fits, ...(mono && { filter: "grayscale(1) contrast(1.08)" }) }} />
                </div>
              </div>
              {final && caption ? <div style={{ position: "relative", width: 0, minWidth: `max(100%, ${u(portrait ? 760 : 700)}px)`, marginTop: u(34), ...heading, textTransform: "none", color: textIn(words), fontSize: u(type), lineHeight: 1.14, opacity: clamp01(told * 1.6), transform: `translateY(${u((1 - told) * 20)}px)` }}>{caption}</div> : null}
            </div>
          );
        })}
      </div>
    );
  },
});

export const GRAPHICS: Record<string, GraphicDef> = {
  peeking_eyes: peekingEyes, web_of_dots: webOfDots, backdrop_flowchart: flowchart, backdrop_threads: threadField, find_bar: findBar, source_label: sourceLabel, photo_flash: photoFlash,
};

export const OFFERS: Offers = [
  ["peeking_eyes", { x: 640, y: 290 }],
  ["peeking_eyes", { name: "Sleepy eyes", params: { mood: "sleepy", pupils: true }, x: 640, y: 290 }],
  ["peeking_eyes", { name: "Grumpy eyes", params: { mood: "cross", pupils: true, look: "left" }, x: 640, y: 290 }],
  ["web_of_dots", { stage: "dim" }],
  ["web_of_dots", { name: "Ring of dots", params: { shape: "ring", points: 72 }, stage: "dim" }],
  ["web_of_dots", { name: "Cloud of dots", params: { shape: "cloud", points: 80 }, stage: "dim" }],
  ["backdrop_flowchart"],
  ["backdrop_flowchart", { name: "Flowchart on paper", params: { ground: "#E8E8E0", ink: "#101010" } }],
  ["backdrop_threads"],
  ["backdrop_threads", { name: "Threads on paper", params: { ground: "#E8E8E0", color: "#101010", color2: "accent" } }],
  ["find_bar", { stage: "blur" }],
  ["find_bar", { name: "Nothing found", params: { word: "sorry", hits: 0, mode: "dark", pointer: false }, stage: "blur" }],
  ["source_label"],
  ["source_label", { name: "Source, boxed", params: { style: "box", label: "Footage", text: "Our own archive", place: "top-right", ink: "#101010", plate: "#F4F1E8" } }],
  ["source_label", { name: "Photo credit", params: { style: "mono", label: "Photo", text: "Found in a drawer" } }],
  ["photo_flash"],
  ["photo_flash", { name: "Prints on a table", params: { border: 34, tilt: 7, mono: true, ground: "#2B2723", size: 78 } }],
];
