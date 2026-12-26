import { ease } from "../../lib/edl/animate";
import { typeface } from "../typefaces";
import { define, field } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useGraphic, useSurface } from "./kit";
import { Art, bright, fit, mix, written } from "./material";

import { paperGrain } from "./sketch";

/** Ways to tell something: who won, what comes next, what is true, what changed. */

const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;
/** Splits "Host: Jake" into its two halves. */
const pair = (line: string): [string, string] => {
  const at = line.indexOf(":");
  return at === -1 ? [line.trim(), ""] : [line.slice(0, at).trim(), line.slice(at + 1).trim()];
};

export const podium = define({
  name: "Podium",
  category: "Story",
  seconds: 6,
  layout: "free",
  fields: {
    title: field.text("Title", "Most asked questions", { max: 60 }),
    places: field.table("Places, first one wins", [{ label: "How did you start?", value: 214 }, { label: "What would you change?", value: 163 }, { label: "Who inspired you?", value: 98 }], 3),
    suffix: field.text("After the number", "", { max: 12 }),
    size: field.number("Size", 1180, 400, 1700, 10),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, places, suffix, size, color }) => {
    const { seconds, exit, u, palette, heading, body, numeric, portrait, textIn } = useGraphic();
    const paint = tone(palette, color);
    const wide = fit(size, portrait);
    // Third comes first, then second, and the winner last, in the middle.
    const order = [1, 0, 2].filter((i) => places[i]);
    const tall = [300, 214, 148];
    const metal = [mix(paint, "#ffffff", 0.05), mix(paint, "#8c93a1", 0.45), mix(paint, "#4b4f59", 0.6)];
    return (
      <div style={{ width: u(wide), textAlign: "center", opacity: 1 - exit }}>
        {title ? <div style={{ ...heading, color: textIn("#fff"), fontSize: u(64), lineHeight: 1.08, textShadow: `0 ${u(3)}px ${u(24)}px rgba(0,0,0,0.6)`, marginBottom: u(34), opacity: ease("ease_out", seconds / 0.5) }}>{title}</div> : null}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", gap: u(14) }}>
          {order.map((i) => {
            const from = 0.3 + (2 - i) * 0.62;
            const t = ease("back", (seconds - from) / 0.6);
            const seen = ease("ease_out", (seconds - from - 0.35) / 0.5);
            const step = metal[i];
            return (
              <div key={i} style={{ flex: "1 1 0", minWidth: 0 }}>
                <div style={{ opacity: seen, transform: `translateY(${u((1 - seen) * 40)}px)`, padding: `0 ${u(10)}px ${u(20)}px`, textShadow: `0 ${u(2)}px ${u(16)}px rgba(0,0,0,0.65)` }}>
                  {i === 0 ? <svg viewBox="0 0 60 44" style={{ width: u(76), display: "block", margin: `0 auto ${u(12)}px`, transform: `scale(${Math.max(0, ease("elastic", (seconds - from - 0.7) / 1)).toFixed(3)}) rotate(${(Math.sin(seconds * 2) * 3).toFixed(2)}deg)` }}><path d="M4 12L17 24L30 4L43 24L56 12L51 40H9Z" fill="#FFCF45" stroke="#fff" strokeWidth={2.5} strokeLinejoin="round" /></svg> : null}
                  <div style={{ ...heading, color: textIn("#fff"), fontSize: u(i === 0 ? 42 : 34), lineHeight: 1.12 }}>{places[i].label}</div>
                  <div style={{ ...body, color: textIn("rgba(255,255,255,0.85)"), fontSize: u(28), marginTop: u(6) }}>{written(Math.round(places[i].value * seen))}{suffix}</div>
                </div>
                <div style={{ position: "relative", height: u(tall[i] * Math.max(0, t)), borderRadius: `${u(14)}px ${u(14)}px 0 0`, background: `linear-gradient(180deg, ${mix(step, "#ffffff", 0.2)}, ${step} 30%, ${mix(step, "#000000", 0.35)})`, boxShadow: `inset 0 ${u(3)}px 0 rgba(255,255,255,0.45), 0 ${u(24)}px ${u(60)}px rgba(0,0,0,0.4)`, overflow: "hidden" }}>
                  <div style={{ ...numeric, color: inkOn(palette, color), fontSize: u(120), lineHeight: 1, marginTop: u(22), opacity: 0.92 }}>{i + 1}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  },
});

export const roadmap = define({
  name: "Roadmap",
  category: "Story",
  seconds: 7,
  layout: "free",
  fields: {
    title: field.text("Title", "Where this is going", { max: 60 }),
    stops: field.list("Stops, as “when: what”", ["Now: Weekly episodes", "Spring: A second show", "Summer: Live on stage", "Autumn: The book"], 5, "Stop"),
    reached: field.number("Reached so far", 1, 0, 5, 1),
    size: field.number("Width", 1500, 500, 1800, 10),
    road: field.color("Road", "#23262E"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, stops, reached, size, road, color }) => {
    const { seconds, exit, u, palette, heading, body, portrait, textIn } = useGraphic();
    const paint = tone(palette, color);
    const list = stops.filter(Boolean).map(pair);
    const n = Math.max(1, list.length);
    const [W, H] = portrait ? [900, 250 * n + 60] : [1500, 500];
    const point = (s: number): [number, number] => {
      const k = s * n;
      // Every stop sits on the outside of a bend, so its words have room beside the road.
      const swing = Math.cos((k - 0.5) * Math.PI);
      return portrait ? [W / 2 - swing * 110, 30 + s * (H - 60)] : [s * W, H / 2 + swing * 78];
    };
    const steps = 90;
    const path = Array.from({ length: steps + 1 }, (_, i) => point(i / steps).map((v) => v.toFixed(1)).join(" ")).join("L");
    const t = ease("smooth", (seconds - 0.2) / 2.2);
    const drive = ease("smooth", (seconds - 0.8) / 2) * (reached === 0 ? 0 : Math.min(1, (Math.min(reached, n) - 0.5) / n));
    const [cx, cy] = point(drive);
    return (
      <div style={{ width: u(fit(size, portrait)), opacity: 1 - exit }}>
        {title ? <div style={{ ...heading, color: textIn("#fff"), fontSize: u(64), textAlign: "center", textShadow: `0 ${u(3)}px ${u(24)}px rgba(0,0,0,0.6)`, marginBottom: u(24), opacity: ease("ease_out", seconds / 0.5) }}>{title}</div> : null}
        <svg viewBox={`0 0 ${W} ${H}`} style={{ display: "block", width: "100%", overflow: "visible" }}>
          <path d={`M${path}`} fill="none" stroke="rgba(0,0,0,0.4)" strokeWidth={64} strokeLinecap="round" pathLength={1} strokeDasharray={`${t} 1`} style={{ filter: "blur(14px)" }} transform="translate(0 14)" />
          <path d={`M${path}`} fill="none" stroke={tone(palette, road)} strokeWidth={56} strokeLinecap="round" pathLength={1} strokeDasharray={`${t} 1`} />
          <path d={`M${path}`} fill="none" stroke={paint} strokeWidth={56} strokeLinecap="round" pathLength={1} strokeDasharray={`${Math.min(drive, t)} 1`} opacity={drive > 0 ? 0.9 : 0} />
          <path d={Array.from({ length: n * 9 }, (_, i) => [(i + 0.25) / (n * 9), (i + 0.75) / (n * 9)]).filter(([, b]) => b < t).map(([a, b]) => `M${point(a).map((v) => v.toFixed(1)).join(" ")}L${point(b).map((v) => v.toFixed(1)).join(" ")}`).join("")} fill="none" stroke="#fff" strokeWidth={4} opacity={0.75} />
          {list.map(([when, what], i) => {
            const s = (i + 0.5) / n;
            const [x, y] = point(s);
            const born = ease("back", (seconds - 0.25 - s * 1.9) / 0.5);
            const up = !portrait && i % 2 === 1;
            const done = i < reached;
            const pin = done ? bright(paint) : textIn("#fff");
            const words = what.split(/\s+/);
            const lines = what.length > 18 ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")] : [what];
            const side = i % 2 === 0 ? -1 : 1;
            const [tx, ty] = portrait ? [x + side * 62, y - 6] : [x, up ? y - (lines.length > 1 ? 116 : 88) : y + 84];
            const align = portrait ? (side > 0 ? "start" : "end") : "middle";
            return (
              <g key={i} opacity={clamp01(born * 2)}>
                <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${Math.max(0, born).toFixed(3)})`}><circle r={24} fill="#fff" /><circle r={17} fill={done ? paint : tone(palette, road)} />{done ? <path d="M-7 0L-2 6L8 -6" fill="none" stroke={inkOn(palette, color)} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" /> : null}</g>
                <text x={tx} y={ty} textAnchor={align} fill={pin} style={{ ...heading, color: undefined, fontSize: 40, paintOrder: "stroke", stroke: "rgba(0,0,0,0.5)", strokeWidth: 6 }}>{when}</text>
                {lines.map((line, k) => <text key={k} x={tx} y={ty + 36 + k * 31} textAnchor={align} fill={textIn("rgba(255,255,255,0.92)")} style={{ ...body, color: undefined, fontSize: 26, paintOrder: "stroke", stroke: "rgba(0,0,0,0.5)", strokeWidth: 5 }}>{line}</text>)}
              </g>
            );
          })}
          {drive > 0 ? <g transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)})`}><circle r={38 + Math.sin(seconds * 5) * 5} fill={paint} opacity={0.3} /><circle r={26} fill="#fff" /><circle r={18} fill={paint} /></g> : null}
        </svg>
      </div>
    );
  },
});

export const prosCons = define({
  name: "For and against",
  category: "Story",
  seconds: 6,
  layout: "free",
  fields: {
    left: field.text("Left heading", "For", { max: 24 }),
    good: field.list("Points for", ["You own your time", "Every week is different", "It adds up"], 5, "Point"),
    right: field.text("Right heading", "Against", { max: 24 }),
    bad: field.list("Points against", ["Nobody reminds you", "Slow at the start"], 5, "Point"),
    width: field.number("Width", 1380, 500, 1700, 10),
    yes: field.color("For", "#2EC27E"),
    no: field.color("Against", "#FF5A52"),
  },
  Component: ({ left, good, right, bad, width, yes, no }) => {
    const { seconds, exit, u, palette, heading, body, portrait, textIn } = useGraphic();
    const surface = useSurface();
    const column = (title: string, points: string[], paint: string, mark: string, side: -1 | 1) => {
      const t = ease("swift", seconds / 0.8);
      return (
        <div style={{ ...surface, ...(portrait ? { width: "100%" } : { flex: 1 }), minWidth: 0, boxSizing: "border-box", overflow: "hidden", opacity: clamp01(t * 2), transform: portrait ? `translateY(${u((1 - t) * 80 * side)}px)` : `translateX(${u((1 - t) * 140 * side)}px)` }}>
          <div style={{ display: "flex", alignItems: "center", gap: u(18), background: paint, padding: `${u(20)}px ${u(34)}px` }}>
            <svg viewBox="-12 -12 24 24" style={{ width: u(46) }}><path d={mark} fill="none" stroke="#fff" strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={`${ease("ease_out", (seconds - 0.35) / 0.4)} 1`} /></svg>
            <span style={{ ...heading, color: textIn("#fff"), fontSize: u(46), lineHeight: 1.1 }}>{title}</span>
          </div>
          <div style={{ display: "grid", gap: u(20), padding: `${u(28)}px ${u(34)}px ${u(34)}px` }}>
            {points.filter(Boolean).map((point, i) => {
              const s = ease("swift", (seconds - 0.55 - i * 0.24 - (side > 0 ? 0.12 : 0)) / 0.6);
              return (
                <div key={i} style={{ display: "flex", gap: u(18), alignItems: "flex-start", opacity: clamp01(s * 1.6), transform: `translateX(${u((1 - s) * 30 * -side)}px)` }}>
                  <svg viewBox="-12 -12 24 24" style={{ width: u(32), flexShrink: 0, marginTop: u(4) }}><path d={mark} fill="none" stroke={paint} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={`${ease("ease_out", (seconds - 0.7 - i * 0.24) / 0.35)} 1`} /></svg>
                  <span style={{ ...body, color: palette.text, fontSize: u(34), lineHeight: 1.22 }}>{point}</span>
                </div>
              );
            })}
          </div>
        </div>
      );
    };
    return (
      <div style={{ width: u(fit(width, portrait)), display: "flex", flexDirection: portrait ? "column" : "row", alignItems: "flex-start", gap: u(24), opacity: 1 - exit }}>
        {column(left, good, tone(palette, yes), "M-7 0L-2 6L8 -6", -1)}
        {column(right, bad, tone(palette, no), "M-6 -6L6 6M6 -6L-6 6", 1)}
      </div>
    );
  },
});

export const mythFact = define({
  name: "Myth and fact",
  category: "Story",
  seconds: 6,
  layout: "free",
  fields: {
    myth: field.text("Myth", "You need expensive gear to start", { long: true, max: 120 }),
    fact: field.text("Fact", "A quiet room does more than any microphone", { long: true, max: 120 }),
    mythWord: field.text("First stamp", "Myth", { max: 14 }),
    factWord: field.text("Second stamp", "Fact", { max: 14 }),
    turn: field.number("Turns over at", 2.4, 0.6, 8, 0.1, "s"),
    width: field.number("Width", 1120, 500, 1600, 10),
    wrong: field.color("Myth colour", "#FF4B3E"),
    right: field.color("Fact colour", "#2EC27E"),
  },
  Component: ({ myth, fact, mythWord, factWord, turn, width, wrong, right }) => {
    const { seconds, exit, u, palette, heading, portrait, textIn } = useGraphic();
    const surface = useSurface();
    const arrive = ease("back", seconds / 0.7);
    const flip = ease("glide", (seconds - turn) / 0.8);
    const angle = flip * 180;
    const back = angle > 90;
    const paint = tone(palette, back ? right : wrong);
    const stamped = ease("ease_in", (seconds - (back ? turn + 0.75 : 0.85)) / 0.18);
    const strike = back ? 0 : ease("ease_out", (seconds - turn + 0.7) / 0.5);
    const words = back ? fact : myth;
    return (
      <div style={{ width: u(fit(width, portrait)), perspective: u(2200), opacity: clamp01(arrive * 2) * (1 - exit), transform: `scale(${(0.8 + arrive * 0.2).toFixed(4)})` }}>
        <div style={{ ...surface, position: "relative", minHeight: u(360), boxSizing: "border-box", padding: `${u(60)}px ${u(64)}px`, display: "grid", placeItems: "center", textAlign: "center", background: palette.surface, transform: `rotateY(${(back ? angle - 180 : angle).toFixed(2)}deg)`, boxShadow: `0 ${u(40)}px ${u(110)}px rgba(0,0,0,0.5), inset 0 0 0 ${u(8)}px ${paint}` }}>
          <span style={{ ...heading, position: "relative", fontSize: u(portrait ? 62 : 70), lineHeight: 1.14 }}>
            <span style={{ backgroundImage: `linear-gradient(${paint}, ${paint})`, backgroundRepeat: "no-repeat", backgroundPosition: "0 56%", backgroundSize: `${(strike * 100).toFixed(1)}% ${u(7)}px`, opacity: 1 - strike * 0.35 }}>{words}</span>
          </span>
          <span style={{ ...typeface("archivo-black", 400), position: "absolute", top: u(-38), right: u(44), padding: `${u(8)}px ${u(26)}px`, background: paint, color: textIn("#fff"), fontSize: u(50), lineHeight: 1.1, textTransform: "uppercase", letterSpacing: "0.02em", borderRadius: u(10), boxShadow: `0 ${u(10)}px ${u(30)}px rgba(0,0,0,0.35)`, opacity: clamp01(stamped * 3), transform: `rotate(6deg) scale(${(1 + (1 - clamp01(stamped)) * 1.6).toFixed(3)})` }}>{back ? factWord : mythWord}</span>
        </div>
      </div>
    );
  },
});

export const beforeAfter = define({
  name: "Before and after",
  category: "Story",
  seconds: 6,
  layout: "free",
  fields: {
    first: field.image("Before"),
    second: field.image("After"),
    before: field.text("First label", "Before", { max: 20 }),
    after: field.text("Second label", "After", { max: 20 }),
    width: field.number("Width", 1280, 400, 1920, 10),
    shape: field.choice("Shape", "wide", [["wide", "Wide"], ["square", "Square"], ["tall", "Tall"]]),
    swings: field.number("Swings", 1, 0, 4, 1),
    rest: field.number("Rests at", 50, 0, 100, 1, "%"),
    color: field.color("Handle", "white"),
  },
  Component: ({ first, second, before, after, width, shape, swings, rest, color }) => {
    const { seconds, length, exit, u, palette, heading, portrait, card, textIn } = useGraphic();
    const paint = tone(palette, color);
    const wide = fit(width, portrait);
    const tall = wide * { wide: 0.5625, square: 1, tall: 1.25 }[shape];
    const born = ease("swift", seconds / 0.9);
    // Opens on the first picture, sweeps across and back, then settles where it was asked to.
    const s = clamp01((seconds - 0.7) / Math.max(0.8, Math.min(length - 1.4, 1.2 + swings * 1.7)));
    const wave = (1 - Math.cos(s * Math.PI * 2 * swings)) / 2;
    const at = swings === 0 ? 1 - ease("glide", s) * (1 - rest / 100) : 0.96 - wave * 0.92 + ease("smooth", (s - 0.72) / 0.28) * (rest / 100 - (0.96 - wave * 0.92));
    const colors: [string, string, string] = [tone(palette, "accent"), "#3B82F6", "#F59E0B"];
    const tag = (text: string, side: "left" | "right", seen: number) => (text ? <span style={{ ...heading, position: "absolute", top: u(26), [side]: u(26), padding: `${u(8)}px ${u(22)}px`, borderRadius: u(40), background: "rgba(8,9,12,0.7)", color: textIn("#fff"), fontSize: u(32), lineHeight: 1.2, textTransform: "none", opacity: clamp01(seen) }}>{text}</span> : null);
    return (
      <div style={{ position: "relative", width: u(wide), height: u(tall), overflow: "hidden", borderRadius: u(Math.max(card.radius, 6)), boxShadow: `0 ${u(40)}px ${u(120)}px rgba(0,0,0,0.5)`, opacity: clamp01(born * 2) * (1 - exit), transform: `scale(${(0.92 + born * 0.08).toFixed(4)})` }}>
        <span style={{ position: "absolute", inset: 0 }}><Art src={second} colors={colors} seed={4} /></span>
        <span style={{ position: "absolute", inset: 0, clipPath: `inset(0 ${((1 - at) * 100).toFixed(3)}% 0 0)` }}><Art src={first} colors={["#5b606b", "#8a909c", "#3a3e47"]} seed={9} style={first ? undefined : { filter: "grayscale(1)" }} /></span>
        {tag(before, "left", (at - 0.12) * 8)}{tag(after, "right", (0.88 - at) * 8)}
        <span style={{ position: "absolute", top: 0, bottom: 0, left: `${(at * 100).toFixed(3)}%`, width: u(6), marginLeft: u(-3), background: paint, boxShadow: `0 0 ${u(24)}px rgba(0,0,0,0.6)` }}>
          <span style={{ position: "absolute", top: "50%", left: "50%", width: u(84), height: u(84), margin: `${u(-42)}px 0 0 ${u(-42)}px`, borderRadius: "50%", background: paint, display: "grid", placeItems: "center", boxShadow: `0 ${u(8)}px ${u(30)}px rgba(0,0,0,0.5)` }}><svg viewBox="-20 -12 40 24" style={{ width: u(46) }}><path d="M-7 -8L-15 0L-7 8M7 -8L15 0L7 8" fill="none" stroke={inkOn(palette, color)} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" /></svg></span>
        </span>
      </div>
    );
  },
});

export const kanban = define({
  name: "Task board",
  category: "Story",
  seconds: 6.5,
  layout: "free",
  fields: {
    columns: field.list("Columns", ["To do", "Doing", "Done"], 4, "Column"),
    tasks: field.list("Cards that move across", ["Book the guest", "Record", "Cut the first draft", "Publish"], 5, "Card"),
    done: field.number("Cards that get there", 3, 0, 5, 1),
    width: field.number("Width", 1360, 500, 1700, 10),
    color: field.color("Colour", "accent"),
  },
  Component: ({ columns, tasks, done, width, color }) => {
    const { seconds, exit, u, palette, heading, body, portrait } = useGraphic();
    const surface = useSurface();
    const paint = tone(palette, color);
    const names = columns.filter(Boolean);
    const list = tasks.filter(Boolean);
    const wide = fit(width, portrait);
    const lane = wide / Math.max(1, names.length);
    const row = portrait ? 118 : 108;
    // How far across each card is now, in columns. They set off one after another.
    const at = list.map((_, i) => {
      if (i >= done) return i === done && names.length > 2 ? ease("glide", (seconds - 1 - i * 0.55) / 0.7) : 0;
      const t = (seconds - 1 - i * 0.55) / 0.7;
      return Array.from({ length: names.length - 1 }, (_, k) => ease("glide", t - k * 1.15)).reduce((a, b) => a + b, 0);
    });
    // Cards that share a column stack, and slide up when one of them leaves.
    const slot = (i: number) => at.slice(0, i).reduce((sum, other) => sum + Math.max(0, 1 - Math.abs(other - at[i])), 0);
    const born = ease("swift", seconds / 0.8);
    return (
      <div style={{ ...surface, position: "relative", width: u(wide + 40), boxSizing: "border-box", height: u(150 + row * Math.max(3, list.length)), opacity: clamp01(born * 2) * (1 - exit), transform: `translateY(${u((1 - born) * 80)}px)` }}>
        {names.map((name, c) => (
          <div key={c} style={{ position: "absolute", left: u(20 + c * lane), top: u(24), bottom: u(24), width: u(lane - 14), borderRadius: u(14), background: alpha(palette.text, 0.045) }}>
            <div style={{ ...heading, fontSize: u(portrait ? 28 : 34), padding: `${u(18)}px ${u(20)}px`, display: "flex", justifyContent: "space-between", lineHeight: 1.1 }}><span>{name}</span><span style={{ color: palette.mutedText }}>{Math.round(at.reduce((sum, a) => sum + Math.max(0, 1 - Math.abs(a - c)), 0))}</span></div>
          </div>
        ))}
        {list.map((task, i) => {
          const pop = ease("back", (seconds - 0.35 - i * 0.1) / 0.45);
          const moving = Math.abs(at[i] - Math.round(at[i])) * 2;
          const finished = at[i] > names.length - 1.05;
          return (
            <div key={i} style={{ position: "absolute", zIndex: moving > 0 ? 2 : 1, left: u(34 + at[i] * lane), top: u(106 + slot(i) * row), width: u(lane - 42), height: u(row - 16), boxSizing: "border-box", display: "flex", alignItems: "center", gap: u(14), padding: `0 ${u(18)}px`, borderRadius: u(12), background: mix(palette.background, palette.text, 0.08), border: `${u(1.5)}px solid ${palette.surfaceBorder}`, boxShadow: `0 ${u(4 + moving * 22)}px ${u(12 + moving * 40)}px rgba(0,0,0,${(0.2 + moving * 0.3).toFixed(2)})`, opacity: clamp01(pop * 2), transform: `scale(${(Math.max(0, pop) * (1 + moving * 0.05)).toFixed(4)}) rotate(${(moving * 3).toFixed(2)}deg)` }}>
              <span style={{ width: u(30), height: u(30), flexShrink: 0, borderRadius: u(8), background: finished ? paint : "transparent", boxShadow: `inset 0 0 0 ${u(3)}px ${finished ? paint : palette.mutedText}`, display: "grid", placeItems: "center" }}>{finished ? <svg viewBox="-12 -12 24 24" style={{ width: u(22) }}><path d="M-7 0L-2 6L8 -6" fill="none" stroke={inkOn(palette, color)} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" /></svg> : null}</span>
              <span style={{ ...body, color: palette.text, fontSize: u(portrait ? 25 : 29), lineHeight: 1.15 }}>{task}</span>
            </div>
          );
        })}
      </div>
    );
  },
});

export const credits = define({
  name: "Credits",
  category: "Story",
  seconds: 10,
  layout: "fill",
  fields: {
    title: field.text("At the top", "Thanks for watching", { max: 60 }),
    people: field.list("Lines, as “role: name”", ["Host: Jake Archibald", "Guest: Surma", "Camera: Sam Lee", "Sound: Ada Obi", "Edited in: Edith"], 24, "Line"),
    end: field.text("At the end", "See you next week", { max: 60 }),
    look: field.choice("Layout", "sides", [["sides", "Side by side"], ["stacked", "Stacked"]]),
    size: field.number("Text size", 46, 20, 100, 1),
    cover: field.number("Cover the video", 0.78, 0, 1, 0.01),
    ground: field.color("Ground", "black"),
    color: field.color("Names", "white"),
  },
  Component: ({ title, people, end, look, size, cover, ground, color }) => {
    const { seconds, length, exit, u, palette, heading, body, height, ramp } = useGraphic();
    const ink = tone(palette, color);
    const list = people.filter(Boolean).map(pair);
    const line = size * (look === "sides" ? 1.7 : 2.75);
    const tall = size * 4.6 + list.length * line + size * 3;
    const frame = height / u(1);
    // From just below the frame until the last line rests in the middle.
    const t = clamp01((seconds - 0.2) / Math.max(1, length - 1.6));
    const y = frame + (frame / 2 - tall + size * 1.2 - frame) * (t < 0.9 ? t * 1.055 : 1 - (1 - t) ** 2 * 5.05);
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.6) }} />
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, transform: `translateY(${u(y).toFixed(2)}px)`, textAlign: "center" }}>
          <div style={{ ...heading, color: ink, fontSize: u(size * 2.1), lineHeight: 1.1, height: u(size * 4.6) }}>{title}</div>
          {list.map(([role, name], i) => look === "sides" ? (
            <div key={i} style={{ display: "grid", gridTemplateColumns: name ? "1fr 1fr" : "1fr", gap: u(size * 0.8), height: u(line), alignItems: "center", fontSize: u(size) }}><span style={{ ...body, color: alpha(ink, 0.6), textAlign: name ? "right" : "center" }}>{role}</span>{name ? <span style={{ ...heading, color: ink, textAlign: "left", textTransform: "none" }}>{name}</span> : null}</div>
          ) : (
            <div key={i} style={{ height: u(line) }}><div style={{ ...body, color: alpha(ink, 0.6), fontSize: u(size * 0.62), lineHeight: 1.4 }}>{name ? role : ""}</div><div style={{ ...heading, color: ink, fontSize: u(size * 1.12), lineHeight: 1.2, textTransform: "none" }}>{name || role}</div></div>
          ))}
          <div style={{ ...heading, color: ink, fontSize: u(size * 1.6), lineHeight: 1.1, marginTop: u(size * 1.5) }}>{end}</div>
        </div>
      </div>
    );
  },
});

export const chapter = define({
  name: "Chapter",
  category: "Story",
  seconds: 3.6,
  layout: "fill",
  fields: {
    number: field.text("Number", "02", { max: 4 }),
    label: field.text("Small line", "Chapter two", { max: 40 }),
    title: field.text("Title", "The part nobody warns you about", { long: true, max: 80 }),
    split: field.choice("Opens", "sides", [["sides", "From the middle"], ["rise", "From below"], ["bars", "In bars"]]),
    ground: field.color("Ground", "background"),
    color: field.color("Number", "accent"),
    cover: field.number("Cover the video", 1, 0.3, 1, 0.01),
  },
  Component: ({ number, label, title, split, ground, color, cover }) => {
    const { seconds, length, u, palette, heading, body, portrait, width, height, textIn } = useGraphic();
    const paint = tone(palette, color);
    const base = tone(palette, ground);
    const ink = textIn(inkOn(palette, ground === "accent" ? "accent" : base));
    const enter = (late: number) => ease("glide", (seconds - late) / 0.62);
    const leave = ease("ease_in", (seconds - (length - 0.6)) / 0.55);
    const bars = 6;
    const text = (late: number) => { const t = ease("swift", (seconds - late) / 0.8); return { opacity: clamp01(t * 1.6) * (1 - clamp01(leave * 2.2)), transform: `translateY(${u((1 - t) * 90 - leave * 60)}px)` }; };
    const open = enter(0) - leave;
    return (
      <div style={FRAME}>
        {split === "bars" ? Array.from({ length: bars }, (_, i) => { const t = enter(i * 0.05) - ease("ease_in", (seconds - (length - 0.62 + i * 0.03)) / 0.42); return <div key={i} style={{ position: "absolute", left: 0, right: 0, top: `${(i * 100) / bars}%`, height: `${100 / bars + 0.8}%`, background: base, opacity: cover, transform: `scaleX(${clamp01(t).toFixed(4)})`, transformOrigin: i % 2 ? "100% 50%" : "0% 50%" }} />; }) : (
          <div style={{ position: "absolute", inset: 0, background: base, opacity: cover, clipPath: split === "sides" ? `inset(0 ${((1 - clamp01(open)) * 50).toFixed(3)}%)` : `inset(${((1 - clamp01(open)) * 100).toFixed(3)}% 0 0 0)` }} />
        )}
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: portrait ? "column" : "row", alignItems: portrait ? "flex-start" : "center", justifyContent: "center", gap: u(portrait ? 20 : 70), padding: `0 ${u(portrait ? 80 : 150)}px` }}>
          <div style={{ overflow: "hidden", flexShrink: 0 }}><div style={{ ...heading, color: "transparent", WebkitTextStroke: `${u(5)}px ${paint}`, fontSize: Math.min(width * 0.3, height * 0.48), lineHeight: 0.95, letterSpacing: "-0.04em", ...text(0.22) }}>{number}</div></div>
          <div style={{ minWidth: 0 }}>
            <div style={{ ...body, color: paint, fontSize: u(36), fontWeight: 650, ...text(0.34) }}>{label}</div>
            <div style={{ width: u(220 * enter(0.5)), height: u(6), background: paint, margin: `${u(20)}px 0 ${u(24)}px`, opacity: 1 - clamp01(leave * 2) }} />
            <div style={{ ...heading, color: ink, fontSize: u(title.length > 34 ? 82 : 108), lineHeight: 1.05, maxWidth: u(1050), ...text(0.44) }}>{title}</div>
          </div>
        </div>
      </div>
    );
  },
});

export const magazineCover = define({
  name: "Magazine cover",
  category: "Story",
  seconds: 5,
  layout: "fill",
  fields: {
    name: field.text("Magazine", "PEOPLE WHO MAKE", { max: 22 }),
    issue: field.text("Issue", "Issue 41, the honest one", { max: 60 }),
    headline: field.text("Main story", "How the web went cross-origin", { max: 80 }),
    lines: field.list("Other stories", ["The cookie that broke everything", "Images, 1993", "Why it still matters"], 4, "Story"),
    barcode: field.toggle("Barcode", true),
    frame: field.toggle("White border", true),
    color: field.color("Name and headline", "white"),
    accent: field.color("Accent", "accent"),
  },
  Component: ({ name, issue, headline, lines, barcode, frame, color, accent }) => {
    const { seconds, exit, u, palette, portrait, width, height, ramp } = useGraphic();
    const ink = tone(palette, color);
    const paint = tone(palette, accent);
    const word = (late: number) => { const t = ease("swift", (seconds - late) / 0.9); return { opacity: clamp01(t * 1.8), transform: `translateY(${u((1 - t) * 60)}px)` }; };
    const pad = u(portrait ? 70 : 90);
    const big = Math.min((width * (portrait ? 1.33 : 1.42)) / Math.max(6, name.length), height * 0.27);
    const shade = `0 ${u(2)}px ${u(26)}px rgba(0,0,0,0.45)`;
    return (
      <div style={{ ...FRAME, opacity: ramp(0, 0.25) * (1 - exit), color: ink, textShadow: shade }}>
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0.5), transparent 34%, transparent 52%, rgba(0,0,0,0.62))" }} />
        <div style={{ position: "absolute", inset: 0, ...paperGrain, backgroundSize: u(260), opacity: 0.35, mixBlendMode: "multiply" }} />
        {frame ? <div style={{ position: "absolute", inset: 0, boxShadow: `inset 0 0 0 ${u(26 * ease("glide", seconds / 0.7))}px #fff` }} /> : null}
        <div style={{ position: "absolute", left: pad, right: pad, top: u(portrait ? 90 : 62) }}>
          <div style={{ ...typeface("playfair", 900), fontSize: big, lineHeight: 0.9, letterSpacing: "-0.045em", textAlign: "center", whiteSpace: "nowrap", ...word(0.1) }}>{name}</div>
          <div style={{ display: "flex", alignItems: "center", gap: u(24), marginTop: u(22), ...word(0.3) }}><span style={{ flex: 1, height: u(2), background: ink }} /><span style={{ ...typeface("geist", 600), fontSize: u(27) }}>{issue}</span><span style={{ flex: 1, height: u(2), background: ink }} /></div>
        </div>
        <div style={{ position: "absolute", left: pad, bottom: u(portrait ? 420 : 90), width: u(portrait ? 900 : 860) }}>
          <div style={{ width: u(120 * ease("glide", (seconds - 0.5) / 0.6)), height: u(12), background: paint, marginBottom: u(24) }} />
          <div style={{ ...typeface("playfair", 900), fontSize: u(portrait ? 104 : 96), lineHeight: 0.98, letterSpacing: "-0.03em", textWrap: "balance", ...word(0.45) }}>{headline}</div>
        </div>
        <div style={{ position: "absolute", right: pad, bottom: u(portrait ? 110 : 90), left: portrait ? pad : undefined, width: portrait ? undefined : u(420), textAlign: portrait ? "left" : "right", display: "grid", gap: u(18), justifyItems: portrait ? "start" : "end" }}>
          {lines.filter(Boolean).map((line, i) => <div key={i} style={{ ...typeface("geist", 650), fontSize: u(31), lineHeight: 1.18, textWrap: "balance", ...word(0.65 + i * 0.12) }}>{line}</div>)}
          {barcode ? <svg viewBox="0 0 120 54" style={{ width: u(170), background: "#fff", padding: u(10), marginTop: u(8), ...word(1) }}>{Array.from({ length: 38 }, (_, i) => <rect key={i} x={i * 3.1} y={0} width={hash(i * 3) > 0.55 ? 2.2 : 1.1} height={i % 12 === 0 ? 54 : 46} fill="#000" />)}</svg> : null}
        </div>
      </div>
    );
  },
});


