import { useId } from "react";
import { ease } from "../../lib/edl/animate";
import { Card } from "../components/Card";
import { define, field } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useGraphic } from "./kit";
import { landDots, placeFrom } from "./land";
import { nth } from "../fx/colour";
import { bright, decimalsOf, fit, hue, mix, written } from "./material";

/** More shapes for numbers: webs, funnels, squares, solid columns, prices and places. */

const useKey = () => useId().replace(/[^a-zA-Z0-9]/g, "");

export const radarChart = define({
  name: "Radar",
  category: "Data",
  seconds: 5,
  layout: "card",
  sheet: true,
  fields: {
    title: field.text("Title", "How it scores", { max: 60 }),
    scores: field.table("Scores", [{ label: "Sound", value: 82 }, { label: "Picture", value: 64 }, { label: "Pace", value: 91 }, { label: "Story", value: 76 }, { label: "Reach", value: 48 }], 8),
    rival: field.list("Compare with, one number each", [], 8, "Number"),
    max: field.number("Out of", 100, 1, 1000, 1),
    values: field.toggle("Show the numbers", true),
    color: field.color("Colour", "accent"),
    second: field.color("Second colour", "#8E8E98"),
  },
  Component: ({ title, scores, rival, max, values, color, second }) => {
    const { seconds, u, palette, heading, body, numeric, portrait } = useGraphic();
    const paint = tone(palette, color);
    const other = tone(palette, second);
    const list = scores.length >= 3 ? scores : [...scores, ...Array.from({ length: 3 - scores.length }, () => ({ label: "", value: 0 }))];
    const others = rival.map(Number).filter(Number.isFinite);
    const at = (i: number, r: number): [number, number] => { const a = (i / list.length) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; };
    const web = (share: (i: number) => number) => list.map((_, i) => at(i, 150 * share(i)).map((n) => n.toFixed(1)).join(" ")).join("L");
    const grown = (i: number, late: number) => ease("spring", (seconds - 0.4 - late - i * 0.07) / 1.1);
    // Just as tall as the shape and its words: a web with few corners has none at the very bottom.
    const [top, low] = [-174 - (values ? 48 : 22), Math.max(...list.map((_, i) => at(i, 172)[1])) + (values ? 44 : 18)];
    return (
      <Card width={portrait ? 520 : 760} padding={portrait ? 38 : 48}>
        {title ? <div style={{ ...heading, fontSize: u(48), lineHeight: 1.1 }}>{title}</div> : null}
        <svg viewBox={`-232 ${top} 464 ${(low - top).toFixed(1)}`} style={{ display: "block", width: "100%", marginTop: u(title ? 30 : 0), overflow: "visible" }}>
          {[0.25, 0.5, 0.75, 1].map((ring, i) => <path key={ring} d={`M${web(() => ring * ease("ease_out", (seconds - i * 0.06) / 0.6))}Z`} fill={i % 2 === 1 ? alpha(palette.text, 0.03) : "none"} stroke={palette.track} strokeWidth={1.6} />)}
          {list.map((_, i) => { const [x, y] = at(i, 150 * ease("ease_out", seconds / 0.6)); return <line key={i} x1={0} y1={0} x2={x} y2={y} stroke={palette.track} strokeWidth={1.6} />; })}
          {others.length > 0 ? <path d={`M${web((i) => clamp01((others[i] ?? 0) / max) * grown(i, 0))}Z`} fill={alpha(other, 0.16)} stroke={other} strokeWidth={3} strokeDasharray="7 6" strokeLinejoin="round" /> : null}
          <path d={`M${web((i) => clamp01(list[i].value / max) * grown(i, 0.2))}Z`} fill={alpha(paint, 0.3)} stroke={paint} strokeWidth={4.5} strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 12px ${alpha(paint, 0.5)})` }} />
          {list.map((score, i) => {
            const share = clamp01(score.value / max) * grown(i, 0.2);
            const [x, y] = at(i, 150 * share);
            const [lx, ly] = at(i, 172);
            const side = Math.abs(lx) < 20 ? "middle" : lx > 0 ? "start" : "end";
            const seen = clamp01((seconds - 0.7 - i * 0.07) * 4);
            return (
              <g key={i}>
                <circle cx={x} cy={y} r={6} fill={paint} stroke={palette.surface} strokeWidth={3} />
                <text x={lx} y={ly + (ly > 60 ? 12 : ly < -60 ? -2 : 2)} textAnchor={side} fill={palette.mutedText} opacity={seen} style={{ ...body, fontSize: 21 }}>{score.label}</text>
                {values ? <text x={lx} y={ly + (ly > 60 ? 39 : ly < -60 ? -27 : 29)} textAnchor={side} fill={palette.text} opacity={seen} style={{ ...numeric, fontSize: 27 }}>{written(Math.round(score.value * clamp01(grown(i, 0.2))))}</text> : null}
              </g>
            );
          })}
        </svg>
      </Card>
    );
  },
});

export const funnel = define({
  name: "Funnel",
  category: "Data",
  seconds: 5.5,
  layout: "card",
  sheet: true,
  fields: {
    title: field.text("Title", "From click to customer", { max: 60 }),
    stages: field.table("Stages, widest first", [{ label: "Saw it", value: 12000 }, { label: "Clicked", value: 4800 }, { label: "Signed up", value: 1300 }, { label: "Stayed", value: 420 }], 6),
    drop: field.toggle("Show what is lost", true),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, stages, drop, color }) => {
    const { seconds, u, palette, heading, body, numeric } = useGraphic();
    const paint = tone(palette, color);
    const list = stages.filter((s) => s.label || s.value);
    const top = Math.max(1, ...list.map((s) => s.value));
    // The smallest stage keeps room for its number, so the shape shows order and the numbers show size.
    const share = (value: number) => 0.24 + 0.76 * Math.sqrt(clamp01(value / top));
    return (
      <Card width={840} padding={48}>
        {title ? <div style={{ ...heading, fontSize: u(48), lineHeight: 1.1, marginBottom: u(30) }}>{title}</div> : null}
        <div style={{ display: "grid", gap: u(8) }}>
          {list.map((stage, i) => {
            const t = ease("swift", (seconds - 0.25 - i * 0.22) / 0.9);
            const [a, b] = [share(stage.value), share(list[i + 1]?.value ?? stage.value * 0.72)];
            const edge = (w: number) => (50 - (w / 2) * 100 * t).toFixed(2);
            const lost = i === 0 || list[i - 1].value === 0 ? null : Math.round((1 - stage.value / list[i - 1].value) * 100);
            return (
              <div key={i} style={{ display: "grid", gridTemplateColumns: `1fr ${u(190)}px`, alignItems: "center", gap: u(24) }}>
                <div style={{ position: "relative", height: u(96) }}>
                  <span style={{ position: "absolute", inset: 0, background: `linear-gradient(100deg, ${hue(paint, i * 14)}, ${mix(hue(paint, i * 14), "#ffffff", 0.16)})`, clipPath: `polygon(${edge(a)}% 0, ${(100 - Number(edge(a))).toFixed(2)}% 0, ${(100 - Number(edge(b))).toFixed(2)}% 100%, ${edge(b)}% 100%)`, opacity: 1 - i * 0.07 }} />
                  <span style={{ ...numeric, position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: u(46), color: inkOn(palette, color), opacity: clamp01(t * 2 - 0.8) }}>{written(Math.round(stage.value * clamp01(t)))}</span>
                </div>
                <div style={{ opacity: clamp01(t * 2 - 0.6) }}>
                  <div style={{ ...body, color: palette.text, fontSize: u(30), lineHeight: 1.15 }}>{stage.label}</div>
                  {drop && lost !== null ? <div style={{ ...body, fontSize: u(24), marginTop: u(4) }}>{lost >= 0 ? "−" : "+"}{Math.abs(lost)}%</div> : null}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    );
  },
});

export const waffle = define({
  name: "Hundred squares",
  category: "Data",
  seconds: 5,
  layout: "card",
  sheet: true,
  fields: {
    title: field.text("Title", "Out of every hundred listeners", { max: 80 }),
    parts: field.table("Parts, out of 100", [{ label: "finish the episode", value: 63 }, { label: "come back next week", value: 24 }], 4),
    shape: field.choice("Drawn as", "square", [["square", "Squares"], ["dot", "Dots"], ["person", "People"]]),
    figures: field.toggle("Show the numbers", true),
    spread: field.number("Colour spread", 60, 0, 160, 2, "°"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, parts, figures, shape, spread, color }) => {
    const { seconds, u, palette, heading, body, numeric } = useGraphic();
    const paint = tone(palette, color);
    const list = parts.filter((p) => p.value > 0);
    const ends = list.map((_, i) => list.slice(0, i + 1).reduce((sum, p) => sum + p.value, 0));
    const partOf = (cell: number) => ends.findIndex((end) => cell < Math.round(end));
    return (
      <Card width={860} padding={48}>
        {title ? <div style={{ ...heading, fontSize: u(44), lineHeight: 1.12, marginBottom: u(30) }}>{title}</div> : null}
        <div style={{ display: "flex", alignItems: "center", gap: u(44) }}>
          <svg viewBox="0 0 100 100" style={{ width: u(400), flexShrink: 0, overflow: "visible" }}>
            {Array.from({ length: 100 }, (_, i) => {
              const [x, y] = [(i % 10) * 10 + 5, 95 - Math.floor(i / 10) * 10];
              const part = partOf(i);
              const born = clamp01((seconds - (i % 10) * 0.02 - Math.floor(i / 10) * 0.02) * 5);
              const t = part === -1 ? 0 : ease("back", (seconds - 0.5 - i * 0.014) / 0.32);
              const fill = part === -1 ? palette.track : nth(palette, paint, part, spread);
              const size = 1 + (t > 0 && t < 1 ? 0.25 * Math.sin(clamp01(t) * Math.PI) : 0);
              return (
                <g key={i} transform={`translate(${x} ${y}) scale(${(born * size).toFixed(3)})`}>
                  {shape === "square" ? <rect x={-4.1} y={-4.1} width={8.2} height={8.2} rx={1.7} fill={palette.track} /> : shape === "dot" ? <circle r={4} fill={palette.track} /> : <path d="M0 -4.4a1.9 1.9 0 1 1 0 3.8a1.9 1.9 0 1 1 0 -3.8ZM-3.1 4.4V2.1a2.3 2.3 0 0 1 2.3 -2.3h1.6a2.3 2.3 0 0 1 2.3 2.3v2.3Z" fill={palette.track} />}
                  {t > 0 ? <g opacity={clamp01(t)} fill={fill}>{shape === "square" ? <rect x={-4.1} y={-4.1} width={8.2} height={8.2} rx={1.7} /> : shape === "dot" ? <circle r={4} /> : <path d="M0 -4.4a1.9 1.9 0 1 1 0 3.8a1.9 1.9 0 1 1 0 -3.8ZM-3.1 4.4V2.1a2.3 2.3 0 0 1 2.3 -2.3h1.6a2.3 2.3 0 0 1 2.3 2.3v2.3Z" />}</g> : null}
                </g>
              );
            })}
          </svg>
          <div style={{ display: "grid", gap: u(30), minWidth: 0 }}>
            {list.map((part, i) => {
              const from = 0.5 + (i === 0 ? 0 : ends[i - 1]) * 0.014;
              const t = ease("ease_out", (seconds - from) / Math.max(0.3, part.value * 0.014));
              return (
                <div key={i} style={{ opacity: clamp01((seconds - from + 0.15) * 5) }}>
                  {figures ? <div style={{ ...numeric, fontSize: u(92), lineHeight: 0.95, color: nth(palette, paint, i, spread) }}>{Math.round(part.value * t)}</div> : null}
                  {/* Without the count, the words carry it, in the colour of their dots. */}
                  <div style={figures ? { ...body, fontSize: u(30), lineHeight: 1.22, marginTop: u(8), textWrap: "balance" } : { ...heading, color: nth(palette, paint, i, spread), fontSize: u(46), lineHeight: 1.08, textWrap: "balance" }}>{part.label}</div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    );
  },
});

export const solidColumns = define({
  name: "Solid columns",
  category: "Data",
  seconds: 5,
  layout: "free",
  fields: {
    title: field.text("Title", "Hours listened", { max: 60 }),
    values: field.table("Columns", [{ label: "2021", value: 18 }, { label: "2022", value: 31 }, { label: "2023", value: 44 }, { label: "2024", value: 72 }], 7),
    suffix: field.text("After the number", "k", { max: 6 }),
    height: field.number("Tallest column", 420, 120, 700, 10),
    turn: field.number("Turning", 3, 0, 12, 0.5, "°"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, values, suffix, height, turn, color }) => {
    const { seconds, exit, u, palette, heading, numeric, body, portrait, progress, textIn } = useGraphic();
    const paint = tone(palette, color);
    const list = values.filter((v) => v.label || v.value);
    const top = Math.max(1e-6, ...list.map((v) => v.value));
    const gap = Math.min(230, (portrait ? 860 : 1500) / Math.max(1, list.length));
    const [w, d] = [gap * 0.5, gap * 0.26];
    const wide = gap * list.length + d;
    const decimals = Math.max(0, ...list.map((v) => decimalsOf(v.value)));
    const lean = (progress - 0.5) * turn;
    return (
      <div style={{ opacity: 1 - exit, transform: `perspective(${u(1800)}px) rotateY(${(lean * 2).toFixed(2)}deg) rotateX(${(turn * 0.4).toFixed(2)}deg)`, textAlign: "center" }}>
        {title ? <div style={{ ...heading, color: textIn("#fff"), fontSize: u(60), textShadow: `0 ${u(3)}px ${u(22)}px rgba(0,0,0,0.6)`, marginBottom: u(30), opacity: ease("ease_out", seconds / 0.5) }}>{title}</div> : null}
        <svg viewBox={`0 ${-height - 90} ${wide} ${height + 160}`} style={{ width: u(wide), overflow: "visible", display: "block", margin: "0 auto" }}>
          {list.map((item, i) => {
            const t = ease("spring", (seconds - 0.25 - i * 0.12) / 1.1);
            const tall = Math.max(4, (item.value / top) * height * t);
            const x = i * gap + (gap - w - d) / 2;
            const base = hue(paint, i * 9);
            const last = i === list.length - 1;
            return (
              <g key={i} opacity={clamp01((seconds - 0.15 - i * 0.12) * 6)}>
                <ellipse cx={x + (w + d) / 2} cy={6} rx={w * 0.95} ry={d * 0.42} fill="#000" opacity={0.35} style={{ filter: "blur(10px)" }} />
                <path d={`M${x + w} ${-tall}l${d} ${-d * 0.55}V${-d * 0.55}l${-d} ${d * 0.55}Z`} fill={mix(base, "#000000", 0.42)} />
                <path d={`M${x} ${-tall}l${d} ${-d * 0.55}h${w}l${-d} ${d * 0.55}Z`} fill={mix(base, "#ffffff", 0.38)} />
                <rect x={x} y={-tall} width={w} height={tall} fill={mix(base, "#000000", last ? 0 : 0.08)} />
                <rect x={x} y={-tall} width={w * 0.16} height={tall} fill="#fff" opacity={0.14} />
                <text x={x + (w + d) / 2} y={-tall - d * 0.55 - 20} textAnchor="middle" fill={textIn("#fff")} style={{ ...numeric, color: undefined, fontSize: Math.min(58, gap * 0.28), paintOrder: "stroke", stroke: "rgba(0,0,0,0.35)", strokeWidth: 5 }}>{written(item.value * clamp01(t), t >= 1 ? decimals : 0)}{suffix}</text>
                <text x={x + (w + d) / 2} y={48} textAnchor="middle" fill="rgba(255,255,255,0.9)" style={{ ...body, color: undefined, fontSize: Math.min(34, gap * 0.17), paintOrder: "stroke", stroke: "rgba(0,0,0,0.4)", strokeWidth: 4 }}>{item.label}</text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  },
});

export const candles = define({
  name: "Price candles",
  category: "Data",
  seconds: 5.5,
  layout: "card",
  sheet: true,
  fields: {
    name: field.text("Name", "EDTH", { max: 14 }),
    detail: field.text("Detail", "Edith Pictures", { max: 40 }),
    from: field.number("Starts at", 118, 1, 100000, 1),
    to: field.number("Ends at", 164, 1, 100000, 1),
    count: field.number("Candles", 22, 8, 44, 1),
    rough: field.number("Ups and downs", 0.5, 0, 1, 0.05),
    prefix: field.text("Before the price", "$", { max: 4 }),
    up: field.color("Rising", "#26C281"),
    down: field.color("Falling", "#FF4D5E"),
  },
  Component: ({ name, detail, from, to, count, rough, prefix, up, down }) => {
    const { seconds, u, palette, heading, body, numeric } = useGraphic();
    const swing = Math.max(Math.abs(to - from), from * 0.1) * (0.12 + rough * 0.42);
    const close = (i: number) => (i < 0 ? from : i >= count - 1 ? to : from + (to - from) * ((i + 1) / count) + (hash(i * 7 + 3) - 0.5) * 2 * swing);
    const list = Array.from({ length: count }, (_, i) => { const [a, b] = [close(i - 1), close(i)]; const reach = swing * (0.15 + hash(i * 11) * 0.4); return { a, b, high: Math.max(a, b) + reach * hash(i * 5 + 1), low: Math.min(a, b) - reach * hash(i * 3 + 2) }; });
    const [high, low] = [Math.max(...list.map((c) => c.high)), Math.min(...list.map((c) => c.low))];
    const [W, H] = [1000, 420];
    const y = (value: number) => 14 + (1 - (value - low) / Math.max(1e-6, high - low)) * (H - 28);
    const every = 2.4 / count;
    const head = Math.min(count - 1, Math.max(0, Math.floor((seconds - 0.35) / every)));
    const part = clamp01((seconds - 0.35) / every - head);
    const now = head >= count - 1 && part >= 1 ? to : list[head].a + (list[head].b - list[head].a) * part;
    const [rise, fall] = [tone(palette, up), tone(palette, down)];
    const change = ((now - from) / from) * 100;
    const wide = W / count;
    const cents = Math.max(from, to) < 1000 ? 2 : 0;
    return (
      <Card width={860} padding={46}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: u(20) }}>
          <div><div style={{ ...heading, fontSize: u(50), lineHeight: 1.05 }}>{name}</div><div style={{ ...body, fontSize: u(27), marginTop: u(6) }}>{detail}</div></div>
          <div style={{ textAlign: "right" }}><div style={{ ...numeric, fontSize: u(64), lineHeight: 1 }}>{prefix}{written(now, cents)}</div><div style={{ ...numeric, fontSize: u(30), marginTop: u(8), color: change >= 0 ? rise : fall }}>{change >= 0 ? "+" : "−"}{written(Math.abs(change), 1)}%</div></div>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ display: "block", width: "100%", marginTop: u(22), overflow: "visible" }}>
          {[0, 1, 2, 3].map((i) => <line key={i} x1={0} x2={W} y1={14 + (i * (H - 28)) / 3} y2={14 + (i * (H - 28)) / 3} stroke={palette.track} strokeWidth={1.6} strokeDasharray="3 10" />)}
          {list.slice(0, head + 1).map((c, i) => {
            const live = i === head;
            const end = live ? c.a + (c.b - c.a) * part : c.b;
            const paint = end >= c.a ? rise : fall;
            const x = i * wide + wide / 2;
            return <g key={i} opacity={seconds > 0.35 ? 1 : 0}><line x1={x} x2={x} y1={y(live ? Math.max(c.a, end) : c.high)} y2={y(live ? Math.min(c.a, end) : c.low)} stroke={paint} strokeWidth={3.4} /><rect x={x - wide * 0.31} width={wide * 0.62} y={Math.min(y(c.a), y(end))} height={Math.max(4, Math.abs(y(c.a) - y(end)))} rx={3} fill={paint} /></g>;
          })}
          <line x1={0} x2={W} y1={y(now)} y2={y(now)} stroke={now >= from ? rise : fall} strokeWidth={2} strokeDasharray="8 8" opacity={0.7} />
        </svg>
      </Card>
    );
  },
});

export const pyramid = define({
  name: "Pyramid",
  category: "Data",
  seconds: 5.5,
  layout: "card",
  sheet: true,
  fields: {
    title: field.text("Title", "What people need", { max: 60 }),
    levels: field.list("Levels, from the top", ["Purpose", "Respect", "Belonging", "Safety", "Basics"], 6, "Level"),
    from: field.choice("Builds from", "bottom", [["bottom", "Bottom"], ["top", "Top"]]),
    active: field.number("Highlight", 0, 0, 6, 1),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, levels, from, active, color }) => {
    const { seconds, u, palette, heading, body, portrait } = useGraphic();
    const paint = tone(palette, color);
    const list = levels.filter(Boolean);
    const n = Math.max(1, list.length);
    const tall = portrait ? 80 : 96;
    return (
      <Card width={800} padding={48}>
        {title ? <div style={{ ...heading, fontSize: u(48), lineHeight: 1.1, marginBottom: u(30) }}>{title}</div> : null}
        <div style={{ display: "grid", gap: u(10) }}>
          {list.map((level, i) => {
            const order = from === "bottom" ? n - 1 - i : i;
            const t = ease("back", (seconds - 0.3 - order * 0.22) / 0.55);
            // The tip is cut a little short, so its word has somewhere to stand.
            const share = (k: number) => 0.3 + (k / n) * 0.7;
            const [a, b] = [share(i), share(i + 0.9)];
            const on = active === 0 || active === i + 1;
            const fill = hue(paint, (n - 1 - i) * 12);
            return (
              <div key={i} style={{ position: "relative", height: u(tall), opacity: clamp01(t * 2) * (on ? 1 : 0.32), transform: `translateY(${u((1 - t) * (from === "bottom" ? -70 : 50))}px)` }}>
                <span style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, ${mix(fill, "#ffffff", 0.14)}, ${fill})`, clipPath: `polygon(${(50 - a * 50).toFixed(2)}% 0, ${(50 + a * 50).toFixed(2)}% 0, ${(50 + b * 50).toFixed(2)}% 100%, ${(50 - b * 50).toFixed(2)}% 100%)` }} />
                <span style={{ ...body, position: "absolute", inset: 0, display: "grid", placeItems: "center", color: inkOn(palette, color), fontSize: u(Math.min(34, 560 * a / Math.max(6, level.length) * 1.5)), fontWeight: 650, whiteSpace: "nowrap" }}>{level}</span>
              </div>
            );
          })}
        </div>
      </Card>
    );
  },
});

export const venn = define({
  name: "Overlap",
  category: "Data",
  seconds: 5,
  layout: "free",
  fields: {
    circles: field.list("Circles, two or three", ["What you love", "What people need", "What pays"], 3, "Circle"),
    middle: field.text("Where they meet", "Do this", { max: 24 }),
    size: field.number("Size", 860, 300, 1300, 10),
    spread: field.number("Colour spread", 90, 0, 180, 5, "°"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ circles, middle, size, spread, color }) => {
    const { seconds, exit, u, palette, heading, portrait, textIn } = useGraphic();
    const paint = tone(palette, color);
    const list = circles.filter(Boolean);
    const n = Math.max(1, list.length);
    const wide = fit(size, portrait);
    const near = ease("glide", (seconds - 0.5) / 1.2);
    const met = ease("back", (seconds - 1.5) / 0.6);
    return (
      <svg viewBox="-300 -300 600 600" style={{ width: u(wide), overflow: "visible", opacity: 1 - exit }}>
        {list.map((name, i) => {
          const a = n === 2 ? Math.PI * i : (i / n) * Math.PI * 2 - Math.PI / 2;
          const far = (n === 1 ? 0 : 92) + (1 - near) * 110;
          const [x, y] = [Math.cos(a) * far, Math.sin(a) * far];
          const born = ease("back", (seconds - i * 0.12) / 0.6);
          const out = n === 1 ? 0 : 84;
          const words = name.split(/\s+/);
          const half = Math.ceil(words.length / 2);
          const lines = name.length > 11 && words.length > 1 ? [words.slice(0, half).join(" "), words.slice(half).join(" ")] : [name];
          return (
            <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${Math.max(0, born).toFixed(3)})`}>
              <circle r={152} fill={hue(paint, i * spread)} opacity={0.72} style={{ mixBlendMode: "screen" }} />
              <circle r={152} fill="none" stroke="#fff" strokeWidth={2.5} opacity={0.5} />
              {lines.map((line, k) => <text key={k} x={Math.cos(a) * out} y={Math.sin(a) * out + (k - (lines.length - 1) / 2) * 25 + 8} textAnchor="middle" fill={textIn("#fff")} style={{ ...heading, color: undefined, fontSize: 23, textTransform: "none", paintOrder: "stroke", stroke: "rgba(0,0,0,0.28)", strokeWidth: 3 }}>{line}</text>)}
            </g>
          );
        })}
        {middle && n > 1 ? <g transform={`scale(${Math.max(0, met).toFixed(3)})`}><rect x={-middle.length * 8.2 - 18} y={-25} width={middle.length * 16.4 + 36} height={50} rx={25} fill="#fff" /><text y={9} textAnchor="middle" fill={textIn("#0B0C0F")} style={{ ...heading, color: undefined, fontSize: 25, textTransform: "none" }}>{middle}</text></g> : null}
      </svg>
    );
  },
});

/** Width over height of the flat map, which leaves out the poles. */
const MAP: [left: number, right: number, top: number, bottom: number] = [-168, 180, 78, -56];
export const worldMap = define({
  name: "World map",
  category: "Data",
  seconds: 6.5,
  layout: "free",
  fields: {
    places: field.list("Places, first one is home", ["London", "New York", "Lagos", "Mumbai", "Tokyo", "Sao Paulo", "Sydney"], 10, "Place"),
    lines: field.toggle("Lines from home", true),
    labels: field.toggle("Names", true),
    size: field.number("Width", 1560, 400, 2200, 10),
    land: field.color("Land", "white"),
    color: field.color("Places", "accent"),
    panel: field.toggle("Dark panel behind", true),
  },
  Component: ({ places, lines, labels, size, land, color, panel }) => {
    const { seconds, exit, u, palette, ramp, portrait, body, card } = useGraphic();
    const id = useKey();
    const paint = panel ? bright(tone(palette, color), 0.66) : tone(palette, color);
    const [left, right, top, bottom] = MAP;
    const [W, H] = [1000, (1000 * (top - bottom)) / (right - left) * 1.18];
    const flat = (lat: number, lon: number): [number, number] => [((lon - left) / (right - left)) * W, ((top - lat) / (top - bottom)) * H];
    const spots = places.map(placeFrom).filter((p) => p !== null).map((p) => ({ ...p, at: flat(p.lat, p.lon) }));
    const wave = seconds * 1500;
    const home = spots[0]?.at ?? [W / 2, H / 2];
    // Three tones are enough: dots near the wave that spreads from home are lit for a moment.
    const layers = ["", "", ""];
    for (const [x, y, z] of landDots()) {
      const lat = (Math.asin(y) * 180) / Math.PI;
      const lon = (Math.atan2(x, z) * 180) / Math.PI;
      if (lat > top || lat < bottom || lon < left) continue;
      const [px, py] = flat(lat, lon);
      const far = Math.hypot(px - home[0], py - home[1]);
      if (far > wave) continue;
      const near = wave - far;
      layers[near < 90 ? 2 : near < 220 ? 1 : 0] += `M${px.toFixed(1)} ${py.toFixed(1)}h0`;
    }
    const dot = tone(palette, land);
    return (
      <div style={{ width: u(fit(size, portrait, 1010)), boxSizing: "border-box", padding: u(40), borderRadius: u(Math.max(card.radius, 20)), background: panel ? "rgba(8,10,16,0.8)" : undefined, boxShadow: panel ? `0 ${u(40)}px ${u(120)}px rgba(0,0,0,0.5)` : undefined, opacity: ramp(0, 0.4) * (1 - exit) }}>
        <svg viewBox={`0 0 ${W} ${H.toFixed(0)}`} style={{ display: "block", width: "100%", overflow: "visible" }}>
          <defs><filter id={`${id}g`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5" /></filter></defs>
          <g fill="none" stroke={dot} strokeWidth={4} strokeLinecap="round">
            <path d={layers[0]} opacity={0.5} /><path d={layers[1]} opacity={0.6} /><path d={layers[2]} opacity={1} />
          </g>
          {lines ? spots.slice(1).map((spot, i) => {
            const [[x0, y0], [x1, y1]] = [home, spot.at];
            const far = Math.hypot(x1 - x0, y1 - y0);
            const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2 - Math.min(170, far * 0.36)];
            const d = `M${x0.toFixed(1)} ${y0.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
            const t = ease("glide", (seconds - 0.7 - i * 0.18) / 1.1);
            const s = (seconds * 0.5 + i * 0.21) % 1;
            const q = (a: number, b: number, c: number) => (1 - s) ** 2 * a + 2 * (1 - s) * s * b + s * s * c;
            return <g key={i}><path d={d} fill="none" stroke={paint} strokeWidth={7} opacity={0.2 * t} pathLength={1} strokeDasharray={`${t} 1`} /><path d={d} fill="none" stroke={mix(paint, "#ffffff", 0.25)} strokeWidth={2.6} pathLength={1} strokeDasharray={`${t} 1`} />{t >= 1 ? <circle cx={q(x0, mx, x1)} cy={q(y0, my, y1)} r={4.4} fill="#fff" /> : null}</g>;
          }) : null}
          {spots.map(({ name, at: [x, y] }, i) => {
            const t = ease("back", (seconds - (i === 0 ? 0.25 : 1.5 + (i - 1) * 0.18)) / 0.5);
            const beat = (seconds * 0.8 + i * 0.3) % 1;
            const right0 = x > W * 0.84;
            return (
              <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} opacity={clamp01(t * 3)}>
                <circle r={6 + beat * 22} fill="none" stroke={paint} strokeWidth={2} opacity={1 - beat} />
                <circle r={11} fill={paint} filter={`url(#${id}g)`} /><circle r={6.4 * Math.max(0, t)} fill="#fff" /><circle r={3.6 * Math.max(0, t)} fill={paint} />
                {labels ? <text x={right0 ? -16 : 16} y={6} textAnchor={right0 ? "end" : "start"} fill="#fff" style={{ ...body, color: undefined, fontSize: portrait ? 30 : 19, fontWeight: 600, paintOrder: "stroke", stroke: "rgba(8,10,16,0.85)", strokeWidth: 5 }}>{name}</text> : null}
              </g>
            );
          })}
        </svg>
      </div>
    );
  },
});

