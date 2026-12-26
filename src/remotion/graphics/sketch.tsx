import type { CSSProperties, ReactNode } from "react";
import { ease } from "../../lib/edl/animate";
import { typeface } from "../typefaces";
import { define, field } from "./define";
import { clamp01, hash, inkOn, tone, useGraphic } from "./kit";
import { Art, fit, hue, mix, stepped } from "./material";

/** Drawn, cut and stuck down by hand. Lines have pressure and edges tremble a little, a few times a second. */

type Point = [number, number];
const jitter = (n: number) => hash(n) * 2 - 1;

/** A brush stroke as a closed shape: thin where the pen lands and lifts, thick in between. */
function brush(at: (t: number) => Point, upTo: number, thick: number, seed: number, wobble: number): string {
  if (upTo <= 0.002) return "";
  const steps = Math.max(3, Math.ceil(56 * upTo));
  const line = Array.from({ length: steps + 1 }, (_, i): Point => {
    const t = (i / steps) * upTo;
    const [x, y] = at(t);
    const k = Math.floor(t * 6);
    const part = t * 6 - k;
    const blend = part * part * (3 - 2 * part);
    const drift = (axis: number) => jitter(k + seed * 31 + axis) * (1 - blend) + jitter(k + 1 + seed * 31 + axis) * blend;
    return [x + drift(0) * wobble, y + drift(500) * wobble];
  });
  const [left, right]: [Point[], Point[]] = [[], []];
  line.forEach(([x, y], i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const t = i / steps;
    const press = 0.34 + 0.66 * Math.min(1, t * 7) ** 0.7 * (upTo >= 1 ? Math.min(1, (1 - t) * 6 + 0.12) : 1) * (0.94 + 0.1 * Math.sin(t * 11 + seed * 2));
    const [nx, ny] = [(-(b[1] - a[1]) / long) * thick * press * 0.5, ((b[0] - a[0]) / long) * thick * press * 0.5];
    left.push([x + nx, y + ny]);
    right.push([x - nx, y - ny]);
  });
  const all = [...left, ...right.reverse()];
  const f = (n: number) => n.toFixed(1);
  // Through the middles of the edges, so corners come out round.
  return `${all.map((p, i) => {
    const q = all[(i + 1) % all.length];
    return `${i === 0 ? `M${f((all[all.length - 1][0] + p[0]) / 2)} ${f((all[all.length - 1][1] + p[1]) / 2)}` : ""}Q${f(p[0])} ${f(p[1])} ${f((p[0] + q[0]) / 2)} ${f((p[1] + q[1]) / 2)}`;
  }).join("")}Z`;
}

const straight = (a: Point, b: Point, bow = 0) => (t: number): Point => {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const lift = Math.sin(t * Math.PI) * bow;
  return [a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / long) * lift, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / long) * lift];
};
const through = (points: Point[]) => (t: number): Point => {
  const at = Math.min(points.length - 2, Math.floor(t * (points.length - 1)));
  return straight(points[at], points[at + 1])(t * (points.length - 1) - at);
};

export const SHAPES = [
  ["circle", "Circle"], ["underline", "Underline"], ["arrow", "Arrow"], ["loop_arrow", "Loop arrow"], ["cross", "Cross"], ["tick", "Tick"], ["box", "Box"], ["strike", "Strike out"],
  ["star", "Star"], ["heart", "Heart"], ["burst", "Burst"], ["squiggle", "Squiggle"], ["brackets", "Brackets"], ["crown", "Crown"],
] as const;
type Shape = (typeof SHAPES)[number][0];

/** Strokes of each shape in a box from -1 to 1, in the order a hand would draw them. */
const STROKES: Record<Shape, ((t: number) => Point)[]> = {
  circle: [(t) => { const a = -2.2 + t * Math.PI * 2.32; const r = 1.02 - t * 0.13 + Math.sin(a * 2) * 0.03; return [Math.cos(a) * r, Math.sin(a) * r]; }],
  underline: [straight([-1, -0.1], [0.96, -0.32], 0.12), straight([0.7, 0.18], [-0.62, 0.42], -0.08)],
  arrow: [(t) => [-1 + t * 1.88, 0.66 - Math.sin((t * Math.PI) / 2) * 0.86], straight([0.92, -0.2], [0.46, -0.72], 0.03), straight([0.92, -0.2], [0.42, 0.3], -0.03)],
  loop_arrow: [(t) => (t < 0.34 ? [-1 + (t / 0.34) * 0.96, 0.5 - Math.sin((t / 0.34) * 1.57) * 0.12] : t < 0.72 ? ((a) => [-0.04 + Math.sin(a) * 0.42, -0.04 + Math.cos(a) * 0.44] as Point)(((t - 0.34) / 0.38) * Math.PI * 2 + 0.05) : [-0.02 + ((t - 0.72) / 0.28) * 0.92, 0.4 - Math.sin(((t - 0.72) / 0.28) * 1.5) * 0.44]), straight([0.94, -0.04], [0.56, -0.42], 0.02), straight([0.94, -0.04], [0.58, 0.36], -0.02)],
  cross: [straight([-0.86, -0.88], [0.88, 0.86], 0.09), straight([0.84, -0.9], [-0.9, 0.84], 0.07)],
  tick: [through([[-0.95, 0.12], [-0.34, 0.8], [0.98, -0.86]])],
  box: [straight([-1.04, -0.93], [1.03, -1], 0.03), straight([0.98, -1.08], [1, 1.04], 0.03), straight([1.06, 0.97], [-1.02, 1], 0.03), straight([-0.98, 1.08], [-1, -1.02], 0.03)],
  strike: [straight([-1, 0.12], [1, -0.16], -0.06), straight([0.94, 0.16], [-0.92, 0.24], 0.05)],
  star: [through([[-0.6, 0.94], [0, -1], [0.62, 0.92], [-0.98, -0.26], [1, -0.3], [-0.66, 0.96]])],
  heart: [(t) => { const a = t * Math.PI * 2; return [Math.sin(a) ** 3, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16 - 0.06]; }],
  burst: Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2 - 1.57; const reach = 0.92 + (i % 2) * 0.1; return straight([Math.cos(a) * 0.66, Math.sin(a) * 0.66], [Math.cos(a) * reach, Math.sin(a) * reach], 0.02); }),
  squiggle: [(t) => [-1 + t * 2, Math.sin(t * Math.PI * 7) * (0.62 - t * 0.2)]],
  brackets: [through([[-0.7, -0.96], [-1, -0.92], [-0.99, 0.94], [-0.68, 0.97]]), through([[0.7, -0.96], [1, -0.93], [0.99, 0.95], [0.68, 0.97]])],
  crown: [through([[-0.86, 0.72], [-0.98, -0.62], [-0.44, 0.1], [0.02, -0.96], [0.46, 0.1], [0.98, -0.64], [0.84, 0.74], [-0.84, 0.7]])],
};
const long = (stroke: (t: number) => Point, w: number, h: number) => {
  let sum = 0;
  for (let i = 0; i < 24; i++) {
    const [a, b] = [stroke(i / 24), stroke((i + 1) / 24)];
    sum += Math.hypot((b[0] - a[0]) * w, (b[1] - a[1]) * h);
  }
  return sum;
};

export function Drawn({ shape, width, height, thick, color, from, seconds: drawing, boil }: { shape: Shape; width: number; height: number; thick: number; color: string; from: number; seconds: number; boil: boolean }) {
  const { seconds, exit, u } = useGraphic();
  const strokes = STROKES[shape];
  const lengths = strokes.map((s) => long(s, width / 2, height / 2));
  const total = lengths.reduce((a, b) => a + b, 0);
  const seed = boil ? stepped(seconds, 7) % 4 : 0;
  // Leaves the way it came, a little faster.
  const pen = ease("smooth", (seconds - from) / drawing) * total * (1 - ease("ease_in", exit));
  return (
    <svg viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`} style={{ display: "block", width: u(width), height: u(height), overflow: "visible", filter: `drop-shadow(0 ${u(3)}px ${u(8)}px rgba(0,0,0,0.28))` }}>
      {strokes.map((stroke, i) => {
        const before = lengths.slice(0, i).reduce((a, b) => a + b, 0);
        const done = clamp01((pen - before) / lengths[i]);
        return <path key={i} d={brush((t) => { const [x, y] = stroke(t); return [(x * width) / 2, (y * height) / 2]; }, done, thick, seed + i * 5, boil ? Math.min(5, thick * 0.22) : 0)} fill={color} />;
      })}
    </svg>
  );
}

export const scribble = define({
  name: "Scribble",
  category: "Sketch",
  seconds: 3.5,
  layout: "free",
  fields: {
    shape: field.choice("Shape", "circle", SHAPES),
    width: field.number("Width", 640, 60, 1900, 10),
    height: field.number("Height", 360, 30, 1060, 10),
    thick: field.number("Pen", 18, 3, 70, 1),
    drawing: field.number("Drawn in", 0.6, 0.1, 4, 0.05, "s"),
    boil: field.toggle("Trembling line", true),
    label: field.text("Written note", "", { max: 60 }),
    color: field.color("Colour", "accent"),
  },
  Component: ({ shape, width, height, thick, drawing, boil, label, color }) => {
    const { u, palette, exit, seconds } = useGraphic();
    const paint = tone(palette, color);
    const letters = [...label];
    return (
      <div style={{ position: "relative" }}>
        <Drawn shape={shape} width={width} height={height} thick={thick} color={paint} from={0.1} seconds={drawing} boil={boil} />
        {label ? (
          <div style={{ position: "absolute", left: "50%", top: "100%", transform: "translateX(-50%) rotate(-3deg)", marginTop: u(14), whiteSpace: "pre", ...typeface("caveat", 700), fontSize: u(84), lineHeight: 1, color: paint, textShadow: `0 ${u(3)}px ${u(14)}px rgba(0,0,0,0.5)`, opacity: 1 - exit }}>
            {letters.map((letter, i) => <span key={i} style={{ opacity: clamp01((seconds - 0.1 - drawing - i * 0.035) / 0.08) }}>{letter}</span>)}
          </div>
        ) : null}
      </div>
    );
  },
});

/** A torn edge, as points down one side. Deterministic, so the same paper tears the same way every time. */
const torn = (seed: number, count: number, depth: number, side: "left" | "right") =>
  Array.from({ length: count + 1 }, (_, i) => {
    const y = (i / count) * 100;
    const x = (hash(seed + i * 1.9) * 0.7 + hash(seed * 3 + i * 0.31) * 0.3) * depth;
    return `${side === "left" ? x.toFixed(2) : (100 - x).toFixed(2)}% ${y.toFixed(1)}%`;
  });
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="4"/><feColorMatrix values="0 0 0 0 0.1 0 0 0 0 0.08 0 0 0 0 0.05 0 0 0 0.16 0"/></filter><rect width="240" height="240" filter="url(#n)"/></svg>')}")`;
export const paperGrain: CSSProperties = { backgroundImage: GRAIN };

export const paperStrips = define({
  name: "Torn paper",
  category: "Sketch",
  seconds: 4,
  layout: "free",
  fields: {
    lines: field.list("Strips", ["What really happened", "in room 204"], 4, "Strip"),
    size: field.number("Size", 116, 30, 260, 2),
    font: field.choice("Type", "serif", [["serif", "Serif"], ["typewriter", "Typewriter"], ["marker", "Marker"], ["look", "From the look"]]),
    tape: field.toggle("Tape", true),
    rate: field.number("Frames a second", 12, 4, 30, 1),
    paper: field.color("Paper", "#F6F0E2"),
    ink: field.color("Ink", "#17130C"),
    accent: field.color("Last strip", "accent"),
  },
  Component: ({ lines, size, font, tape, rate, paper, ink, accent }) => {
    const { seconds, exit, u, palette, heading, portrait } = useGraphic();
    const type: CSSProperties = font === "serif" ? { ...typeface("playfair", 800), letterSpacing: "-0.03em" } : font === "typewriter" ? { ...typeface("geist-mono", 600), letterSpacing: "-0.05em" } : font === "marker" ? typeface("marker") : { fontFamily: heading.fontFamily, fontWeight: heading.fontWeight, letterSpacing: heading.letterSpacing };
    const longest = Math.max(1, ...lines.map((l) => l.length));
    const em = u(Math.min(size, (portrait ? 880 : 1640) / (longest * (font === "typewriter" || font === "marker" ? 0.62 : 0.5))));
    // Moves on fewer frames than the video, like paper moved by hand between shots.
    const now = stepped(seconds, rate) / rate;
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
        {lines.map((line, i) => {
          const last = i === lines.length - 1 && lines.length > 1;
          const t = ease("spring", (now - i * 0.22) / 0.6);
          const gone = ease("ease_in", exit * 1.3 - (lines.length - 1 - i) * 0.12);
          const seed = i * 17 + line.length;
          const lean = jitter(seed + 2) * 2.6 + jitter(stepped(seconds, 3) + i * 9) * 0.35;
          const side = i % 2 ? 1 : -1;
          return (
            <div key={i} style={{ position: "relative", marginTop: i ? em * -0.12 : 0, marginLeft: em * 0.5 * side, transform: `translate(${u((1 - t) * 900 * side + gone * 1300 * side)}px, ${u((1 - t) * 60)}px) rotate(${(lean + (1 - t) * 14 * side).toFixed(2)}deg)`, opacity: clamp01(t * 6), filter: `drop-shadow(0 ${u(10)}px ${u(14)}px rgba(0,0,0,0.38))` }}>
              <div style={{ position: "absolute", inset: `0 ${-em * 0.03}px`, background: "#fff", clipPath: `polygon(${[...torn(seed, 13, 2.2, "left"), ...torn(seed + 40, 13, 2.2, "right").reverse()].join(",")})` }} />
              <div style={{ position: "relative", padding: `${em * 0.1}px ${em * 0.42}px ${em * 0.2}px`, background: last ? tone(palette, accent) : tone(palette, paper), color: last ? inkOn(palette, accent) : tone(palette, ink), clipPath: `polygon(${[...torn(seed + 9, 13, 3.2, "left"), ...torn(seed + 60, 13, 3.2, "right").reverse()].join(",")})` }}>
                <span style={{ position: "absolute", inset: 0, ...paperGrain, backgroundSize: u(240) }} />
                <span style={{ ...type, position: "relative", display: "block", fontSize: em, lineHeight: 1.12, whiteSpace: "nowrap" }}>{line}</span>
              </div>
              {tape && i === 0 ? <span style={{ position: "absolute", left: "8%", top: em * -0.16, width: em * 1.1, height: em * 0.36, background: "rgba(255,240,190,0.62)", boxShadow: `0 ${u(2)}px ${u(5)}px rgba(0,0,0,0.18)`, transform: `rotate(-7deg) scale(${ease("back", (now - 0.55) / 0.25)})`, clipPath: "polygon(0 0,3% 14%,0 28%,3% 42%,0 57%,3% 71%,0 86%,2% 100%,98% 100%,100% 86%,97% 71%,100% 57%,97% 42%,100% 28%,97% 14%,100% 0)" }} /> : null}
            </div>
          );
        })}
      </div>
    );
  },
});

const CUTS = [
  { ground: "#F4EEDF", ink: "#15120D", face: () => ({ ...typeface("playfair", 900) }) },
  { ground: "#15120D", ink: "#F4EEDF", face: () => ({ ...typeface("archivo-black") }) },
  { ground: "accent", ink: "", face: () => ({ ...typeface("anton") }) },
  { ground: "#FFFFFF", ink: "#15120D", face: () => ({ ...typeface("geist-mono", 700) }) },
  { ground: "#D8D2C4", ink: "#15120D", face: () => ({ ...typeface("bebas") }) },
  { ground: "#F4EEDF", ink: "accent", face: () => ({ ...typeface("playfair", 800, true) }) },
];
export const cutoutLetters = define({
  name: "Cut-out letters",
  category: "Sketch",
  seconds: 4,
  layout: "free",
  fields: {
    text: field.text("Text", "Who said that?", { max: 60 }),
    size: field.number("Size", 180, 50, 360, 2),
    pace: field.number("Letters a second", 16, 4, 60, 1),
    color: field.color("Colour", "accent"),
  },
  Component: ({ text, size, pace, color }) => {
    const { seconds, exit, u, palette, portrait } = useGraphic();
    const words = text.split(/\s+/).filter(Boolean);
    const longest = Math.max(1, ...words.map((w) => w.length));
    const em = u(Math.min(size, (portrait ? 880 : 1600) / (longest * 0.8)));
    const beat = stepped(seconds, 4);
    const starts = words.map((_, w) => words.slice(0, w).join("").length);
    return (
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: `${em * 0.12}px ${em * 0.42}px`, maxWidth: u(portrait ? 960 : 1700) }}>
        {words.map((word, w) => (
          <span key={w} style={{ display: "flex", gap: em * 0.035 }}>
            {[...word].map((letter, l) => {
              const i = starts[w] + l;
              const cut = CUTS[Math.floor(hash(i * 2.7 + text.length) * CUTS.length)];
              const t = ease("back", (seconds - 0.1 - i / pace) / 0.24);
              const gone = ease("ease_in", exit * 1.5 - hash(i + 3) * 0.5);
              const paint = (name: string) => (name === "accent" ? tone(palette, color) : name);
              const skew = (k: number) => (hash(i * 5 + k) * 9).toFixed(1);
              return (
                <span key={l} style={{ position: "relative", display: "grid", placeItems: "center", minWidth: em * 0.62, height: em * (1 + hash(i) * 0.14), padding: `0 ${em * 0.1}px`, opacity: t > 0 ? 1 - gone : 0, transform: `translateY(${(jitter(i * 3) * 0.07 + gone * 1.6) * em}px) rotate(${(jitter(i * 7) * 8 + jitter(i + beat * 13) * 1.4 + gone * jitter(i) * 60).toFixed(2)}deg) scale(${(1.7 - t * 0.7).toFixed(3)})`, filter: `drop-shadow(0 ${u(6)}px ${u(8)}px rgba(0,0,0,0.42))` }}>
                  <span style={{ position: "absolute", inset: 0, background: paint(cut.ground), clipPath: `polygon(${skew(1)}% ${skew(2)}%, ${100 - Number(skew(3))}% ${skew(4)}%, ${100 - Number(skew(5))}% ${100 - Number(skew(6))}%, ${skew(7)}% ${100 - Number(skew(8))}%)` }}><span style={{ position: "absolute", inset: 0, ...paperGrain, backgroundSize: u(240) }} /></span>
                  <span style={{ position: "relative", ...cut.face(), fontSize: em * (0.74 + hash(i * 11) * 0.18), lineHeight: 1, color: cut.ground === "accent" ? inkOn(palette, color) : paint(cut.ink), textTransform: hash(i * 13) > 0.5 ? "uppercase" : "none" }}>{letter}</span>
                </span>
              );
            })}
          </span>
        ))}
      </div>
    );
  },
});

export const stickyNote = define({
  name: "Sticky note",
  category: "Sketch",
  seconds: 5,
  layout: "free",
  fields: {
    text: field.text("Note", "ask the question everyone is avoiding", { long: true, max: 120 }),
    size: field.number("Size", 520, 200, 900, 10),
    turn: field.number("Tilt", -4, -20, 20, 0.5, "°"),
    underline: field.toggle("Underlined", true),
    color: field.color("Paper", "#FFE27A"),
    ink: field.color("Pen", "#1E1A12"),
  },
  Component: ({ text, size, turn, underline, color, ink }) => {
    const { seconds, exit, u, palette } = useGraphic();
    const t = ease("spring", seconds / 0.7);
    const paper = tone(palette, color);
    const pen = tone(palette, ink);
    const letters = [...text];
    const written = (seconds - 0.45) * 30;
    const em = Math.min(size * 0.19, (size * 0.86) / Math.sqrt(Math.max(8, letters.length) * 0.44));
    const curl = 5 + Math.sin(seconds * 1.6) * 2 + (1 - t) * 40;
    return (
      <div style={{ position: "relative", width: u(size), height: u(size), opacity: clamp01(t * 5) * (1 - exit), transform: `perspective(${u(1400)}px) translateY(${u((1 - t) * -130 - exit * 90)}px) rotate(${turn + (1 - t) * 14 + exit * 9}deg) rotateX(${((1 - t) * -46).toFixed(2)}deg)`, transformOrigin: "50% 0%" }}>
        <span style={{ position: "absolute", inset: `${u(size * 0.5)}px ${u(16)}px ${u(6)}px`, background: "rgba(0,0,0,0.5)", filter: `blur(${u(22)}px)`, transform: `translateY(${u(16 + curl)}px)` }} />
        <span style={{ position: "absolute", inset: 0, borderRadius: `${u(3)}px ${u(3)}px ${u(curl * 6)}px ${u(3)}px / ${u(3)}px ${u(3)}px ${u(curl * 2.4)}px ${u(3)}px`, background: `linear-gradient(178deg, ${mix(paper, "#000000", 0.09)} 0, ${paper} 13%, ${mix(paper, "#ffffff", 0.22)} 72%, ${mix(paper, "#000000", 0.05)})` }}><span style={{ position: "absolute", inset: 0, ...paperGrain, backgroundSize: u(240), opacity: 0.5 }} /></span>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", padding: u(size * 0.1), boxSizing: "border-box", ...typeface("caveat", 700), fontSize: u(em), lineHeight: 0.98, color: pen, textAlign: "center" }}>
          <span>{letters.map((letter, i) => <span key={i} style={{ opacity: clamp01(written - i) }}>{letter}</span>)}</span>
          {underline ? <span style={{ marginTop: u(size * 0.03) }}><Drawn shape="underline" width={size * 0.6} height={size * 0.09} thick={size * 0.013} color={mix(pen, tone(palette, "accent"), 0.7)} from={0.5 + letters.length / 30} seconds={0.45} boil /></span> : null}
        </div>
      </div>
    );
  },
});

export const handList = define({
  name: "Handwritten list",
  category: "Sketch",
  seconds: 6,
  layout: "card",
  fields: {
    title: field.text("Title", "before we record", { max: 40 }),
    items: field.list("Lines", ["water on the table", "phones in the drawer", "one honest question"], 6, "Line"),
    mark: field.choice("Mark", "tick", [["tick", "Tick"], ["cross", "Cross"], ["strike", "Strike out"]]),
    paper: field.color("Paper", "#FBF7EC"),
    ink: field.color("Pen", "#1D2A4A"),
    color: field.color("Marks", "#E2401B"),
  },
  Component: ({ title, items, mark, paper, ink, color }) => {
    const { seconds, length, exit, u, palette, pop } = useGraphic();
    const t = pop(0, { damping: 17, stiffness: 120 });
    const each = Math.max(0.5, Math.min(1.2, (length - 1.6) / Math.max(1, items.length)));
    const sheet = tone(palette, paper);
    const pen = tone(palette, ink);
    return (
      <div style={{ position: "relative", width: u(760), padding: `${u(74)}px ${u(56)}px ${u(64)}px ${u(116)}px`, boxSizing: "border-box", background: `linear-gradient(${sheet}, ${mix(sheet, "#000000", 0.04)})`, borderRadius: u(6), boxShadow: `0 ${u(34)}px ${u(80)}px rgba(0,0,0,0.42)`, opacity: clamp01(t * 2) * (1 - exit), transform: `translateY(${u((1 - t) * 120 + exit * 40)}px) rotate(${(-2 + (1 - t) * 7).toFixed(2)}deg)` }}>
        <span style={{ position: "absolute", inset: 0, ...paperGrain, backgroundSize: u(240), opacity: 0.6 }} />
        <span style={{ position: "absolute", inset: `${u(150)}px 0 0`, backgroundImage: `repeating-linear-gradient(transparent 0 ${u(94)}px, rgba(70,110,170,0.28) ${u(94)}px ${u(96)}px)` }} />
        <span style={{ position: "absolute", left: u(88), top: 0, bottom: 0, width: u(2.5), background: "rgba(214,60,60,0.42)" }} />
        {[0.07, 0.93].map((y) => <span key={y} style={{ position: "absolute", left: u(28), top: `${y * 100}%`, width: u(30), height: u(30), borderRadius: "50%", background: "rgba(0,0,0,0.5)", boxShadow: `inset 0 ${u(3)}px ${u(5)}px rgba(0,0,0,0.6)` }} />)}
        <div style={{ position: "relative", ...typeface("caveat", 700), fontSize: u(86), lineHeight: `${u(96)}px`, color: pen, marginTop: u(-20) }}>{title}</div>
        {items.map((item, i) => {
          const at = 0.5 + i * each;
          const letters = [...item];
          return (
            <div key={i} style={{ position: "relative", ...typeface("caveat", 600), fontSize: u(68), lineHeight: `${u(96)}px`, height: u(96), color: pen, whiteSpace: "nowrap" }}>
              {letters.map((letter, l) => <span key={l} style={{ opacity: clamp01((seconds - at) * 34 - l) }}>{letter}</span>)}
              <span style={mark === "strike" ? { position: "absolute", left: 0, top: u(38) } : { position: "absolute", left: u(-92), top: u(14) }}>
                <Drawn shape={mark} width={mark === "strike" ? Math.min(600, letters.length * 25) : 68} height={mark === "strike" ? 34 : 64} thick={mark === "strike" ? 9 : 11} color={tone(palette, color)} from={at + each * 0.62} seconds={0.26} boil />
              </span>
            </div>
          );
        })}
      </div>
    );
  },
});

export const photoPile = define({
  name: "Photo pile",
  category: "Sketch",
  seconds: 5.5,
  layout: "free",
  fields: {
    first: field.image("First photo"),
    second: field.image("Second photo"),
    third: field.image("Third photo"),
    fourth: field.image("Fourth photo"),
    count: field.number("Photos", 3, 1, 4, 1),
    layout: field.choice("Laid out", "pile", [["pile", "In a pile"], ["row", "In a row"], ["fan", "Fanned"]]),
    caption: field.text("Written under the last", "the first studio", { max: 40 }),
    size: field.number("Size", 520, 200, 900, 10),
    stagger: field.number("Gap between", 0.5, 0.05, 2, 0.05, "s"),
    paper: field.color("Border", "#FBF9F4"),
  },
  Component: ({ first, second, third, fourth, count, layout, caption, size, stagger, paper }) => {
    const { seconds, exit, u, palette, portrait, textIn } = useGraphic();
    const photos = [first, second, third, fourth].slice(0, count);
    const accent = palette.accent;
    const wide = layout === "row" ? Math.min(size, (portrait ? 940 : 1720) / count / 1.06) : Math.min(size, portrait ? (layout === "fan" ? 860 / (1 + (count - 1) * 0.52) : 720) : 900);
    const middle = (count - 1) / 2;
    const place = (i: number): { x: number; y: number; r: number } =>
      layout === "row" ? { x: (i - middle) * wide * 1.06, y: jitter(i + 4) * 16, r: jitter(i * 3 + 1) * 3.4 }
      : layout === "fan" ? { x: (i - middle) * wide * 0.52, y: Math.abs(i - middle) ** 1.6 * 34, r: (i - middle) * 11 }
      : { x: jitter(i * 3 + 2) * wide * 0.16, y: jitter(i * 5 + 1) * wide * 0.07, r: jitter(i * 7 + 3) * 11 };
    const frame = (i: number, src: string): ReactNode => {
      const t = ease("swift", (seconds - i * stagger) / 0.7);
      const land = ease("spring", (seconds - i * stagger) / 0.8);
      const gone = ease("ease_in", exit * 1.3 - (count - 1 - i) * 0.08);
      const { x, y, r } = place(i);
      const last = i === count - 1;
      // Each new photo nudges the ones under it.
      const nudge = photos.reduce((sum, _, k) => (k > i ? sum + Math.exp(-Math.max(0, seconds - k * stagger - 0.16) * 9) * (seconds > k * stagger + 0.16 ? 1 : 0) : sum), 0);
      return (
        <div key={i} style={{ position: "absolute", left: "50%", top: "50%", width: u(wide), marginLeft: u(-wide / 2), marginTop: u(-wide * 0.59), boxSizing: "border-box", padding: `${u(wide * 0.045)}px ${u(wide * 0.045)}px 0`, background: tone(palette, paper), borderRadius: u(4), boxShadow: `0 ${u(18 + (1 - t) * 60)}px ${u(46 + (1 - t) * 60)}px rgba(0,0,0,0.42)`, opacity: clamp01(t * 6) * (1 - gone), transform: `translate(${u(x + (1 - t) * (i % 2 ? 420 : -420) + gone * (i % 2 ? 300 : -300))}px, ${u(y + (1 - t) * 260 + gone * 200)}px) rotate(${(r + (1 - land) * (i % 2 ? 26 : -26) + nudge * 1.6).toFixed(2)}deg) scale(${(1.5 - t * 0.5).toFixed(3)})` }}>
          <div style={{ position: "relative", aspectRatio: "1 / 0.92", overflow: "hidden" }}>
            <Art src={src} colors={[hue(accent, i * 46), hue(accent, i * 46 + 70), mix(accent, "#ffffff", 0.5)]} seed={i + 2} style={{ transform: `scale(${1.04 + seconds * 0.008})` }} />
            <span style={{ position: "absolute", inset: 0, boxShadow: `inset 0 0 ${u(wide * 0.1)}px rgba(0,0,0,0.22)`, background: `linear-gradient(118deg, rgba(255,255,255,0.26), transparent 34%)` }} />
          </div>
          <div style={{ height: u(wide * 0.19), display: "grid", placeItems: "center", ...typeface("caveat", 700), fontSize: u(wide * 0.105), lineHeight: 1, color: textIn("#2A2620"), whiteSpace: "nowrap" }}>{last ? <span>{[...caption].map((letter, k) => <span key={k} style={{ opacity: clamp01((seconds - i * stagger - 0.6) * 30 - k) }}>{letter}</span>)}</span> : null}</div>
        </div>
      );
    };
    const across = layout === "pile" ? wide * 1.4 : layout === "row" ? wide * 1.06 * count : wide * (1 + (count - 1) * 0.52);
    return <div style={{ position: "relative", width: u(fit(across, portrait)), height: u(wide * 1.24) }}>{photos.map((src, i) => frame(i, src))}</div>;
  },
});
