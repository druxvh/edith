import { useId, type ReactNode } from "react";
import { ease } from "../../lib/edl/animate";
import { Card } from "../components/Card";
import { define, field } from "./define";
import { iconFor } from "./icons";
import { alpha, clamp01, hash, inkOn, tone, useGraphic, useSurface } from "./kit";
import { landDots, onGlobe, placeFrom, type Vector } from "./land";
import { nth } from "../fx/colour";
import { decimalsOf, fit, hue, mix, smoothPath, written } from "./material";

/** Numbers worth looking at. Every one is drawn from what is typed in, so it is never a stock picture. */

const useKey = () => useId().replace(/[^a-zA-Z0-9]/g, "");

export const areaChart = define({
  name: "Glowing chart",
  category: "Data",
  seconds: 5,
  layout: "card",
  sheet: true,
  fields: {
    title: field.text("Title", "Weekly listeners", { max: 60 }),
    points: field.table("Points", [{ label: "Jan", value: 1200 }, { label: "Feb", value: 1900 }, { label: "Mar", value: 1700 }, { label: "Apr", value: 3100 }, { label: "May", value: 4200 }, { label: "Jun", value: 6800 }], 14),
    prefix: field.text("Before the number", "", { max: 6 }),
    suffix: field.text("After the number", "", { max: 6 }),
    change: field.toggle("Show the change", true),
    seconds: field.number("Draws in", 1.7, 0.3, 6, 0.1, "s"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, points, prefix, suffix, change, seconds: drawing, color }) => {
    const { ramp, u, palette, heading, body, numeric, seconds, card } = useGraphic();
    const id = useKey();
    const paint = tone(palette, color);
    const list = points.length > 1 ? points : [0, 1].map(() => points[0] ?? { label: "", value: 0 });
    const [W, H] = [1000, 420];
    const values = list.map((p) => p.value);
    const top = Math.max(...values);
    const bottom = Math.min(0, ...values);
    const place = (value: number) => H - 26 - ((value - bottom) / Math.max(1e-6, top - bottom)) * (H - 74);
    const xs = list.map((_, i) => 14 + (i / (list.length - 1)) * (W - 28));
    const t = ramp(0.35, 0.35 + drawing, "glide");
    const head = 14 + t * (W - 28);
    // Follows the same curve as the line, near enough that the dot sits on it.
    const at = Math.min(list.length - 2, Math.floor(t * (list.length - 1)));
    const part = clamp01(t * (list.length - 1) - at);
    const slope = (i: number) => (values[Math.min(list.length - 1, i + 1)] - values[Math.max(0, i - 1)]) / (i === 0 || i === list.length - 1 ? 1 : 2);
    const hermite = (s: number) => {
      const [a, b] = [values[at], values[at + 1]];
      return (2 * s ** 3 - 3 * s ** 2 + 1) * a + (s ** 3 - 2 * s ** 2 + s) * slope(at) * 1.15 + (-2 * s ** 3 + 3 * s ** 2) * b + (s ** 3 - s ** 2) * slope(at + 1) * 1.15;
    };
    const now = t >= 1 ? values[values.length - 1] : hermite(part);
    const line = smoothPath(list.map((p, i) => [xs[i], place(p.value)]));
    const grown = values[0] !== 0 ? ((values[values.length - 1] - values[0]) / Math.abs(values[0])) * 100 : 0;
    const badge = ramp(0.35 + drawing, 0.75 + drawing, "back");
    const decimals = Math.max(...values.map(decimalsOf));
    return (
      <Card width={820} padding={48}>
        <div style={{ ...body, fontSize: u(34), lineHeight: 1.2 }}>{title}</div>
        <div style={{ display: "flex", alignItems: "center", gap: u(24), marginTop: u(14) }}>
          <span style={{ ...numeric, fontSize: u(118), lineHeight: 1.05 }}>{prefix}{written(Math.max(bottom, now), decimals)}{suffix}</span>
          {change && grown !== 0 ? <span style={{ ...heading, textTransform: "none", padding: `${u(8)}px ${u(20)}px`, borderRadius: u(card.radius === 0 ? 0 : 40), background: alpha(paint, 0.18), color: paint, fontSize: u(32), letterSpacing: "-0.01em", opacity: clamp01(badge), transform: `scale(${0.6 + badge * 0.4})` }}>{grown > 0 ? "+" : "−"}{written(Math.abs(grown))}%</span> : null}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ display: "block", width: "100%", marginTop: u(12), overflow: "visible" }}>
          <defs>
            <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={paint} stopOpacity={0.5} /><stop offset="1" stopColor={paint} stopOpacity={0} /></linearGradient>
            <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={hue(paint, 34)} /><stop offset="1" stopColor={mix(paint, "#ffffff", 0.18)} /></linearGradient>
            <clipPath id={`${id}c`}><rect x={-20} y={-60} width={head + 20} height={H + 80} /></clipPath>
          </defs>
          {[0, 1, 2, 3].map((i) => <line key={i} x1={0} x2={W} y1={48 + (i * (H - 74)) / 3} y2={48 + (i * (H - 74)) / 3} stroke={palette.track} strokeWidth={2} strokeDasharray="3 11" strokeLinecap="round" opacity={ramp(0.1 + i * 0.07, 0.5 + i * 0.07)} />)}
          <g clipPath={`url(#${id}c)`}>
            <path d={`${line}L${W - 14} ${H}L14 ${H}Z`} fill={`url(#${id}a)`} />
            <path d={line} fill="none" stroke={paint} strokeWidth={20} strokeLinecap="round" opacity={0.28} style={{ filter: "blur(12px)" }} />
            <path d={line} fill="none" stroke={`url(#${id}b)`} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <line x1={head} x2={head} y1={place(now)} y2={H} stroke={paint} strokeWidth={2.5} strokeDasharray="4 9" opacity={t > 0 ? 0.6 : 0} />
          <g transform={`translate(${head} ${place(now)})`} opacity={clamp01(t * 20)}>
            <circle r={14 + ((seconds * 1.1) % 1) * 34} fill={paint} opacity={0.35 * (1 - ((seconds * 1.1) % 1))} />
            <circle r={15} fill={mix(paint, "#ffffff", 0.9)} /><circle r={9} fill={paint} />
          </g>
        </svg>
        <div style={{ position: "relative", height: u(34), marginTop: u(14) }}>
          {list.map((p, i) => (list.length > 8 && i % 2 ? null : <span key={i} style={{ ...body, position: "absolute", left: `${(xs[i] / W) * 100}%`, transform: `translateX(${i === 0 ? 0 : i === list.length - 1 ? -100 : -50}%)`, fontSize: u(26), whiteSpace: "nowrap", opacity: 0.35 + 0.65 * clamp01((t - i / (list.length - 1)) * 14 + 1) }}>{p.label}</span>))}
        </div>
      </Card>
    );
  },
});

export const activityRings = define({
  name: "Activity rings",
  category: "Data",
  seconds: 4.5,
  layout: "card",
  sheet: true,
  fields: {
    title: field.text("Title", "This week", { max: 60 }),
    rings: field.table("Rings, out of 100", [{ label: "Recorded", value: 92 }, { label: "Edited", value: 74 }, { label: "Published", value: 48 }], 4),
    suffix: field.text("After the number", "%", { max: 6 }),
    spread: field.number("Colour spread", 48, 0, 120, 2, "°"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, rings, suffix, spread, color }) => {
    const { seconds, u, palette, heading, body, numeric } = useGraphic();
    const paint = tone(palette, color);
    const wide = Math.min(34, 104 / Math.max(1, rings.length) - 4);
    return (
      <Card width={760} padding={48}>
        {title ? <div style={{ ...heading, fontSize: u(50), lineHeight: 1.1, marginBottom: u(34) }}>{title}</div> : null}
        <div style={{ display: "flex", alignItems: "center", gap: u(48) }}>
          <svg viewBox="-150 -150 300 300" style={{ width: u(360), flexShrink: 0, overflow: "visible" }}>
            {rings.map((ring, i) => {
              const r = 148 - wide / 2 - i * (wide + 5);
              const t = ease("spring", (seconds - 0.25 - i * 0.16) / 1.5);
              const share = Math.max(0, (ring.value / 100) * t);
              const base = nth(palette, paint, i, spread);
              const steps = Math.max(2, Math.ceil(share * 60));
              const point = (s: number): [number, number] => [Math.sin(s * Math.PI * 2) * r, -Math.cos(s * Math.PI * 2) * r];
              const [ex, ey] = point(share);
              return (
                <g key={i}>
                  <circle r={r} fill="none" stroke={base} strokeWidth={wide} opacity={0.17} />
                  {/* Short pieces, each a little lighter, make a gradient that follows the ring. */}
                  {share > 0.004 ? Array.from({ length: steps }, (_, k) => {
                    const [a, b] = [(k / steps) * share, Math.min(share, ((k + 1.6) / steps) * share)];
                    const [x1, y1] = point(a);
                    const [x2, y2] = point(b);
                    return <path key={k} d={`M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`} fill="none" stroke={mix(base, "#ffffff", (k / steps) * 0.42)} strokeWidth={wide} strokeLinecap={k === 0 ? "round" : "butt"} />;
                  }) : null}
                  {share > 0.004 ? <circle cx={ex} cy={ey} r={wide / 2} fill={mix(base, "#ffffff", 0.42)} style={{ filter: `drop-shadow(${(Math.cos(share * Math.PI * 2) * 5).toFixed(1)}px ${(Math.sin(share * Math.PI * 2) * 5).toFixed(1)}px 5px rgba(0,0,0,0.4))` }} /> : null}
                </g>
              );
            })}
          </svg>
          <div style={{ display: "flex", flexDirection: "column", gap: u(26), minWidth: 0 }}>
            {rings.map((ring, i) => {
              const t = ease("swift", (seconds - 0.35 - i * 0.16) / 1.3);
              return (
                <div key={i} style={{ opacity: clamp01(t * 2), transform: `translateX(${u((1 - t) * 40)}px)` }}>
                  <div style={{ ...body, fontSize: u(28), lineHeight: 1.2, display: "flex", alignItems: "center", gap: u(12) }}><span style={{ width: u(16), height: u(16), borderRadius: "50%", background: nth(palette, paint, i, spread) }} />{ring.label}</div>
                  <div style={{ ...numeric, fontSize: u(66), lineHeight: 1.1 }}>{written(ring.value * t, decimalsOf(ring.value))}{suffix}</div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    );
  },
});

export const bento = define({
  name: "Bento stats",
  category: "Data",
  seconds: 5.5,
  layout: "free",
  fields: {
    value: field.number("Big number", 128, 0, 1000000, 1),
    before: field.text("Before it", "", { max: 6 }),
    after: field.text("After it", "K", { max: 6 }),
    label: field.text("What it is", "downloads this month", { max: 60 }),
    share: field.number("Ring", 73, 0, 100, 1, "%"),
    shareLabel: field.text("Ring label", "listen to the end", { max: 40 }),
    bars: field.table("Bars", [{ label: "M", value: 4 }, { label: "T", value: 6 }, { label: "W", value: 5 }, { label: "T", value: 9 }, { label: "F", value: 7 }, { label: "S", value: 3 }], 8),
    note: field.text("Note", "Best week so far", { max: 60 }),
    icon: field.icon("Icon", "trophy"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ value, before, after, label, share, shareLabel, bars, note, icon, color }) => {
    const { seconds, exit, u, palette, heading, body, numeric, portrait, ramp } = useGraphic();
    const surface = useSurface();
    const id = useKey();
    const paint = tone(palette, color);
    const Icon = iconFor(icon);
    const most = Math.max(1e-6, ...bars.map((b) => b.value));
    const best = bars.findIndex((b) => b.value === most);
    const trend = Array.from({ length: 16 }, (_, i): [number, number] => [i * 40, 150 - (i / 15) ** 1.7 * 110 - Math.sin(i * 1.3) * 13]);
    const draw = ramp(0.5, 2, "glide");
    const tile = (i: number, area: string, children: ReactNode, paintIt?: string) => {
      const t = ease("spring", (seconds - i * 0.09) / 0.9);
      const gone = ease("ease_in", exit * 1.3 - i * 0.08);
      return <div style={{ ...surface, position: "relative", overflow: "hidden", boxSizing: "border-box", gridArea: area, padding: u(38), opacity: clamp01(t * 2.4) * (1 - gone), transform: `translateY(${u((1 - t) * 90 + gone * 40)}px) scale(${0.9 + t * 0.1})`, ...(paintIt && { background: paintIt }) }}>{children}</div>;
    };
    return (
      <div style={{ display: "grid", gap: u(22), width: u(fit(1240, portrait)), gridTemplateColumns: portrait ? "1fr 1fr" : "1.35fr 1fr 1fr", gridTemplateRows: portrait ? `${u(350)}px ${u(350)}px ${u(210)}px` : `${u(330)}px ${u(270)}px`, gridTemplateAreas: portrait ? '"a a" "b c" "d d"' : '"a a b" "d c c"' }}>
        {tile(0, "a", (
          <>
            <svg viewBox="0 0 600 170" preserveAspectRatio="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, width: "100%", height: "62%" }}>
              <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={paint} stopOpacity={0.45} /><stop offset="1" stopColor={paint} stopOpacity={0} /></linearGradient><clipPath id={`${id}c`}><rect width={600 * draw} height={170} /></clipPath></defs>
              <g clipPath={`url(#${id}c)`}><path d={`${smoothPath(trend)}V170H0Z`} fill={`url(#${id})`} /><path d={smoothPath(trend)} fill="none" stroke={paint} strokeWidth={5} vectorEffect="non-scaling-stroke" /></g>
            </svg>
            <div style={{ ...numeric, position: "relative", fontSize: u(156), lineHeight: 0.98 }}>{before}{written(value * ramp(0.2, 1.7, "swift"), decimalsOf(value))}{after}</div>
            <div style={{ ...body, position: "relative", fontSize: u(34), marginTop: u(8) }}>{label}</div>
          </>
        ))}
        {tile(1, "b", (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: u(18) }}>
            <span style={{ position: "relative", display: "block", width: u(180), height: u(180) }}>
              <svg viewBox="0 0 120 120" style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}>
                <circle cx={60} cy={60} r={51} fill="none" stroke={palette.track} strokeWidth={13} />
                <circle cx={60} cy={60} r={51} fill="none" stroke={paint} strokeWidth={13} strokeLinecap="round" pathLength={1} strokeDasharray={`${(share / 100) * ramp(0.4, 1.8, "glide")} 2`} />
              </svg>
              <span style={{ ...numeric, position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: u(56) }}>{Math.round(share * ramp(0.4, 1.8, "glide"))}%</span>
            </span>
            <span style={{ ...body, fontSize: u(28), textAlign: "center", lineHeight: 1.2 }}>{shareLabel}</span>
          </div>
        ))}
        {tile(2, "d", (
          <div style={{ display: "flex", flexDirection: portrait ? "row" : "column", alignItems: portrait ? "center" : "flex-start", justifyContent: "space-between", height: "100%", gap: u(20) }}>
            <span style={{ display: "grid", placeItems: "center", width: u(82), height: u(82), borderRadius: u(24), background: alpha(inkOn(palette, color), 0.14) }}><Icon size={u(46)} strokeWidth={2.2} color={inkOn(palette, color)} style={{ transform: `rotate(${Math.sin(seconds * 3) * 5}deg)` }} /></span>
            <span style={{ ...heading, fontSize: u(46), lineHeight: 1.08, color: inkOn(palette, color), flex: portrait ? 1 : undefined }}>{note}</span>
          </div>
        ), `linear-gradient(150deg, ${mix(paint, "#ffffff", 0.16)}, ${paint})`)}
        {tile(3, "c", (
          <div style={{ display: "flex", alignItems: "flex-end", gap: u(18), height: "100%" }}>
            {bars.map((bar, i) => {
              const t = ease("spring", (seconds - 0.5 - i * 0.06) / 0.9);
              return (
                <span key={i} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", gap: u(12), height: "100%" }}>
                  <span style={{ width: "100%", height: `${(bar.value / most) * 78 * Math.max(0, t)}%`, borderRadius: u(14), background: i === best ? paint : palette.chartMuted }} />
                  <span style={{ ...body, fontSize: u(24), lineHeight: 1 }}>{bar.label}</span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    );
  },
});

export const barRace = define({
  name: "Bar race",
  category: "Data",
  seconds: 6,
  layout: "card",
  sheet: true,
  fields: {
    title: field.text("Title", "Where people listen", { max: 60 }),
    start: field.table("At the start", [{ label: "Radio", value: 62 }, { label: "Car", value: 48 }, { label: "Phone", value: 20 }, { label: "Smart speaker", value: 6 }], 7),
    end: field.table("At the end", [{ label: "Radio", value: 30 }, { label: "Car", value: 44 }, { label: "Phone", value: 81 }, { label: "Smart speaker", value: 52 }], 7),
    from: field.text("First label", "2014", { max: 14 }),
    to: field.text("Last label", "2024", { max: 14 }),
    suffix: field.text("After the number", "%", { max: 6 }),
    color: field.color("Leader", "accent"),
  },
  Component: ({ title, start, end, from, to, suffix, color }) => {
    const { ramp, u, palette, heading, body, numeric, length, card } = useGraphic();
    const paint = tone(palette, color);
    const t = ramp(0.9, Math.max(1.6, length - 1.3), "smooth");
    const enter = ramp(0.15, 0.95, "swift");
    const rows = start.map((row) => {
      const last = end.find((e) => e.label === row.label)?.value ?? row.value;
      return { label: row.label, value: row.value + (last - row.value) * t, decimals: Math.max(decimalsOf(row.value), decimalsOf(last)) };
    });
    const most = Math.max(1e-6, ...rows.map((r) => r.value));
    // Places are worked out softly, so two bars slide past each other instead of jumping.
    const soft = most * 0.035;
    const step = 92;
    const [a, b] = [Number(from), Number(to)];
    const years = Number.isFinite(a) && Number.isFinite(b) && from !== "" && to !== "";
    return (
      <Card width={860} padding={48}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: u(24) }}>
          <span style={{ ...heading, fontSize: u(48), lineHeight: 1.1 }}>{title}</span>
          <span style={{ ...numeric, fontSize: u(60), lineHeight: 1, color: paint }}>{years ? Math.round(a + (b - a) * t) : t < 0.5 ? from : to}</span>
        </div>
        <div style={{ position: "relative", height: u(rows.length * step - 16), marginTop: u(32) }}>
          {rows.map((row, i) => {
            const rank = rows.reduce((sum, other, k) => (k === i ? sum : sum + 1 / (1 + Math.exp((row.value - other.value) / soft))), 0);
            const lead = clamp01(1 - rank * 1.4);
            return (
              <div key={i} style={{ position: "absolute", left: 0, right: 0, top: u(rank * step), height: u(step - 16), display: "flex", alignItems: "center", gap: u(18), zIndex: rows.length - Math.round(rank) }}>
                <div style={{ position: "relative", height: "100%", width: `${(Math.max(0.02, (row.value / most) * 0.8 * enter) * 100).toFixed(2)}%`, borderRadius: u(Math.min(18, card.radius)), background: `linear-gradient(90deg, ${mix(palette.chartMuted, hue(paint, 26), lead)}, ${mix(palette.chartMuted, paint, lead)})` }}>
                  <span style={{ ...body, position: "absolute", left: u(20), top: 0, bottom: 0, display: "flex", alignItems: "center", fontSize: u(30), whiteSpace: "nowrap", color: lead > 0.5 ? inkOn(palette, color) : palette.text, fontWeight: 600 }}>{row.label}</span>
                </div>
                {/* The number stays clear of a name that is longer than its bar. */}
                <span style={{ ...numeric, fontSize: u(38), marginLeft: u(Math.max(0, row.label.length * 17 + 34 - (row.value / most) * 0.8 * enter * 764)), opacity: enter }}>{written(row.value, row.decimals)}{suffix}</span>
              </div>
            );
          })}
        </div>
      </Card>
    );
  },
});

/** The classic five by seven letters, a column to a byte, lowest bit at the top. */
const DOTS: Record<string, string> = {
  "0": "3E5149453E", "1": "00427F4000", "2": "4261514946", "3": "2141454B31", "4": "1814127F10", "5": "2745454539", "6": "3C4A494930", "7": "0171090503", "8": "3649494936", "9": "064949291E",
  A: "7E1111117E", B: "7F49494936", C: "3E41414122", D: "7F4141221C", E: "7F49494941", F: "7F09090901", G: "3E4149497A", H: "7F0808087F", I: "00417F4100", J: "2040413F01", K: "7F08142241", L: "7F40404040", M: "7F020C027F",
  N: "7F0408107F", O: "3E4141413E", P: "7F09090906", Q: "3E4151215E", R: "7F09192946", S: "4649494931", T: "01017F0101", U: "3F4040403F", V: "1F2040201F", W: "3F4038403F", X: "6314081463", Y: "0708700807", Z: "6151494543",
  "%": "2313086462", $: "242A7F2A12", "+": "08083E0808", "-": "0808080808", ".": "0060600000", ",": "0050300000", "!": "00005F0000", "?": "0201510906", ":": "0036360000", "/": "2010080402", "#": "147F147F14", "&": "3649552250", "'": "0005030000", " ": "0000000000",
};
export const dotMatrix = define({
  name: "Dot matrix",
  category: "Data",
  seconds: 4.5,
  layout: "free",
  fields: {
    text: field.text("Number or words", "1,000,000", { max: 18 }),
    label: field.text("Label", "minutes listened", { max: 60 }),
    count: field.toggle("Count up to it", true),
    width: field.number("Width", 1240, 300, 1800, 10),
    glow: field.number("Glow", 0.6, 0, 1, 0.05),
    board: field.toggle("Board behind", true),
    color: field.color("Colour", "accent"),
  },
  Component: ({ text, label, count, width, glow, board, color }) => {
    const { seconds, pop, exit, u, palette, ramp, portrait, textIn } = useGraphic();
    const paint = tone(palette, color);
    const number = /^([^\d]*)([\d,]+(?:\.\d+)?)(.*)$/.exec(text);
    const goal = number ? Number(number[2].replace(/,/g, "")) : 0;
    const t = ramp(0.3, 2, "swift");
    const decimals = number?.[2].split(".")[1]?.length ?? 0;
    const said = count && number ? `${number[1]}${number[2].includes(",") || goal < 1000 ? written(goal * t, decimals) : (goal * t).toFixed(decimals)}${number[3]}` : text;
    const letters = [...said.toUpperCase().padStart(text.length)];
    const columns = letters.length * 6 + 1;
    const cells: ReactNode[] = [];
    letters.forEach((letter, l) => {
      const code = DOTS[letter] ?? DOTS["?"];
      for (let c = 0; c < 6; c++) {
        const bits = c < 5 ? parseInt(code.slice(c * 2, c * 2 + 2), 16) : 0;
        for (let r = 0; r < 9; r++) {
          const lit = r > 0 && r < 8 && ((bits >> (r - 1)) & 1) === 1;
          const x = l * 6 + c + 1;
          const on = ease("spring", (seconds - 0.15 - (x / columns) * 0.5 - hash(x * 3 + r * 17) * 0.25) / 0.5);
          cells.push(<circle key={`${x}-${r}`} cx={x + 0.5} cy={r + 0.5} r={lit ? 0.42 * Math.max(0.2, on) : 0.16} fill={lit ? paint : palette.track} opacity={lit ? 0.25 + clamp01(on) * 0.75 : 0.8} />);
        }
      }
    });
    const enter = pop(0, { damping: 20, stiffness: 130 });
    return (
      <div style={{ width: u(fit(width, portrait)), boxSizing: "border-box", padding: board ? `${u(40)}px ${u(44)}px` : 0, borderRadius: u(46), background: board ? "linear-gradient(160deg, #16171b, #0a0b0d)" : undefined, boxShadow: board ? `0 ${u(36)}px ${u(100)}px rgba(0,0,0,0.5), inset 0 0 0 ${u(1.5)}px rgba(255,255,255,0.1)` : undefined, opacity: clamp01(enter * 2) * (1 - exit), transform: `translateY(${u((1 - enter) * 60)}px) scale(${0.95 + enter * 0.05})` }}>
        <svg viewBox={`0.5 0 ${columns} 9`} style={{ display: "block", width: "100%", overflow: "visible", filter: glow > 0 ? `drop-shadow(0 0 ${u(18 * glow)}px ${alpha(paint, 0.75 * glow)})` : undefined }}>{cells}</svg>
        {label ? <div style={{ fontFamily: '"Geist Mono", ui-monospace, monospace', fontWeight: 500, letterSpacing: "0.02em", color: textIn(board ? "rgba(236,238,244,0.66)" : "rgba(255,255,255,0.86)"), fontSize: u(34), marginTop: u(26), textAlign: "center", opacity: ramp(0.6, 1.1) }}>{label}</div> : null}
      </div>
    );
  },
});

export const bubbles = define({
  name: "To scale",
  category: "Data",
  seconds: 5,
  layout: "free",
  fields: {
    items: field.table("Sizes, true to scale", [{ label: "Then", value: 12 }, { label: "Now", value: 94 }], 4),
    prefix: field.text("Before the number", "", { max: 6 }),
    suffix: field.text("After the number", "M", { max: 6 }),
    size: field.number("Biggest", 620, 200, 900, 10),
    stagger: field.number("Gap between", 0.55, 0, 2, 0.05, "s"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ items, prefix, suffix, size, stagger, color }) => {
    const { seconds, exit, u, palette, heading, body, numeric, portrait } = useGraphic();
    const paint = tone(palette, color);
    const most = Math.max(1e-6, ...items.map((i) => i.value));
    const natural = items.map((item) => Math.sqrt(Math.max(0, item.value) / most) * size);
    const shrink = Math.min(1, (portrait ? 940 : 1720) / (natural.reduce((a, b) => a + b, 0) + (items.length - 1) * 60));
    return (
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", gap: u(60 * shrink) }}>
        {items.map((item, i) => {
          const t = ease("spring", (seconds - 0.1 - i * stagger) / 1) * (1 - ease("ease_in", exit));
          const across = natural[i] * shrink;
          const top = item.value === most;
          const count = ease("swift", (seconds - 0.1 - i * stagger) / 1.4);
          const inside = across > 210;
          const ink = top ? inkOn(palette, color) : palette.text;
          const number = <span style={{ ...numeric, display: "block", fontSize: u(inside ? Math.max(54, across * 0.25) : 62), lineHeight: 1, color: inside ? ink : "#FFFFFF" }}>{prefix}{written(item.value * count, decimalsOf(item.value))}{suffix}</span>;
          const name = <span style={{ ...(inside ? body : heading), display: "block", fontSize: u(inside ? Math.max(26, across * 0.062) : 34), lineHeight: 1.2, color: inside ? alpha(ink, 0.76) : "rgba(255,255,255,0.8)", marginTop: u(8) }}>{item.label}</span>;
          return (
            <span key={i} style={{ position: "relative", display: "grid", placeItems: "center", textAlign: "center", width: u(across), height: u(across), transform: `scale(${Math.max(0, t)})`, transformOrigin: "50% 100%" }}>
              <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: top ? `radial-gradient(circle at 34% 26%, ${mix(paint, "#ffffff", 0.42)}, ${paint} 52%, ${mix(paint, "#000000", 0.24)})` : `radial-gradient(circle at 34% 26%, ${mix(palette.background, palette.text, 0.42)}, ${mix(palette.background, palette.text, 0.2)} 60%)`, boxShadow: `0 ${u(34)}px ${u(80)}px ${top ? alpha(paint, 0.4) : "rgba(0,0,0,0.4)"}, inset 0 ${u(3)}px ${u(8)}px rgba(255,255,255,0.4)` }} />
              {inside ? <span style={{ position: "relative" }}>{number}{name}</span> : <span style={{ position: "absolute", left: "50%", bottom: `calc(100% + ${u(22)}px)`, transform: "translateX(-50%)", whiteSpace: "nowrap", textShadow: `0 ${u(3)}px ${u(20)}px rgba(0,0,0,0.6)` }}>{number}{name}</span>}
            </span>
          );
        })}
      </div>
    );
  },
});

export const activityGrid = define({
  name: "Activity grid",
  category: "Data",
  seconds: 5,
  layout: "card",
  sheet: true,
  fields: {
    total: field.number("Number", 312, 0, 100000, 1),
    title: field.text("What it counts", "days in a row", { max: 60 }),
    weeks: field.number("Columns", 22, 8, 40, 1),
    filled: field.number("How full", 0.7, 0.05, 1, 0.01),
    growth: field.toggle("Fuller over time", true),
    color: field.color("Colour", "accent"),
  },
  Component: ({ total, title, weeks, filled, growth, color }) => {
    const { seconds, ramp, u, palette, body, numeric, card } = useGraphic();
    const paint = tone(palette, color);
    const round = Math.min(4, card.radius / 6);
    return (
      <Card width={900} padding={48}>
        <div style={{ display: "flex", alignItems: "baseline", gap: u(20) }}>
          <span style={{ ...numeric, fontSize: u(128), lineHeight: 1 }}>{written(total * ramp(0.2, 1.9, "swift"))}</span>
          <span style={{ ...body, fontSize: u(36) }}>{title}</span>
        </div>
        <svg viewBox={`0 0 ${weeks * 20 - 3} 137`} style={{ display: "block", width: "100%", marginTop: u(36), overflow: "visible" }}>
          {Array.from({ length: weeks * 7 }, (_, i) => {
            const [c, r] = [Math.floor(i / 7), i % 7];
            const chance = growth ? filled * (0.35 + (c / weeks) * 1.1) : filled;
            const roll = hash(i * 1.7 + 3);
            const level = roll < chance ? 0.28 + Math.ceil(hash(i * 5.1) * (growth ? 1.4 + (c / weeks) * 2.6 : 4)) * 0.18 : 0;
            const t = ease("back", (seconds - 0.25 - c * (1.1 / weeks) - r * 0.03) / 0.4);
            const shine = Math.exp(-((((seconds - 1.9) * weeks * 0.9 - c - r * 0.5) / 2.2) ** 2));
            const size = 17 * (0.2 + 0.8 * Math.max(0, t));
            return <rect key={i} x={c * 20 + (17 - size) / 2} y={r * 20 + (17 - size) / 2} width={size} height={size} rx={round} fill={level > 0 ? mix(paint, "#ffffff", shine * 0.6) : palette.track} opacity={level > 0 ? Math.min(1, level + shine * 0.4) * clamp01(t) : clamp01(t)} />;
          })}
        </svg>
      </Card>
    );
  },
});

export const globe = define({
  name: "Dotted globe",
  category: "Data",
  seconds: 7,
  layout: "free",
  fields: {
    places: field.list("Places, first one is home", ["London", "New York", "Lagos", "Mumbai", "Tokyo", "Sao Paulo"], 8, "Place"),
    arcs: field.toggle("Lines from home", true),
    labels: field.toggle("Names", true),
    spin: field.number("Turning", 9, -60, 60, 1, "°/s"),
    size: field.number("Size", 900, 300, 1500, 10),
    land: field.color("Land", "white"),
    ground: field.color("Globe", "#0B1220"),
    color: field.color("Places", "accent"),
  },
  Component: ({ places, arcs, labels, spin, size, land, ground, color }) => {
    const { seconds, exit, u, palette, ramp, length, portrait, body } = useGraphic();
    const id = useKey();
    const paint = tone(palette, color);
    const dot = tone(palette, land);
    const found = places.map(placeFrom).filter((p) => p !== null);
    const home = found[0];
    // The middle of the turn faces the middle of the places, so they are in view when it matters.
    const middle = found.length > 0 ? (Math.atan2(found.reduce((s, p) => s + Math.sin((p.lon * Math.PI) / 180), 0), found.reduce((s, p) => s + Math.cos((p.lon * Math.PI) / 180), 0)) * 180) / Math.PI : 0;
    const arrive = ease("swift", seconds / 1.8);
    const turn = ((-(middle) + (seconds - length / 2) * spin - (1 - arrive) * 110) * Math.PI) / 180;
    const tilt = (18 * Math.PI) / 180;
    const [ct, st, cx, sx] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)];
    const R = 440;
    const view = ([x, y, z]: Vector): Vector => {
      const [x1, z1] = [x * ct + z * st, z * ct - x * st];
      return [x1 * R, -(y * cx - z1 * sx) * R, y * sx + z1 * cx];
    };
    const layers = ["", "", ""];
    for (const point of landDots()) {
      const [x, y, z] = view(point);
      if (z > 0.03) layers[z > 0.62 ? 2 : z > 0.3 ? 1 : 0] += `M${x.toFixed(1)} ${y.toFixed(1)}h0`;
    }
    const spots = found.map((p) => ({ ...p, at: onGlobe(p.lat, p.lon) }));
    const arc = (to: Vector, i: number) => {
      const from = onGlobe(home!.lat, home!.lon);
      const angle = Math.acos(Math.max(-1, Math.min(1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2])));
      if (angle < 0.01) return null;
      const t = ease("glide", (seconds - 1.1 - i * 0.22) / 1.2);
      const point = (s: number) => {
        const [a, b] = [Math.sin((1 - s) * angle) / Math.sin(angle), Math.sin(s * angle) / Math.sin(angle)];
        const lift = 1 + Math.sin(s * Math.PI) * Math.min(0.42, angle * 0.24);
        return view([(from[0] * a + to[0] * b) * lift, (from[1] * a + to[1] * b) * lift, (from[2] * a + to[2] * b) * lift]);
      };
      // Behind the globe a line is hidden, but high above its edge it still shows.
      const steps = 44;
      let d = "";
      let pen = false;
      for (let k = 0; k <= steps * t; k++) {
        const [x, y, z] = point(k / steps);
        const seen = z > 0 || Math.hypot(x, y) > R;
        d += seen ? `${pen ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}` : "";
        pen = seen;
      }
      const pulse = (seconds * 0.55 + i * 0.27) % 1;
      const [px, py, pz] = point(pulse);
      return <g key={i}><path d={d} fill="none" stroke={paint} strokeWidth={9} opacity={0.18} strokeLinecap="round" /><path d={d} fill="none" stroke={mix(paint, "#ffffff", 0.25)} strokeWidth={3.4} strokeLinecap="round" />{t >= 1 && (pz > 0 || Math.hypot(px, py) > R) ? <circle cx={px} cy={py} r={6.5} fill="#fff" style={{ filter: `drop-shadow(0 0 8px ${paint})` }} /> : null}</g>;
    };
    const ball = tone(palette, ground);
    const shown = ramp(0, 0.5) * (1 - exit);
    return (
      <svg viewBox="-520 -520 1040 1040" style={{ width: u(portrait ? Math.min(size, 1040) : size), height: u(portrait ? Math.min(size, 1040) : size), overflow: "visible", opacity: shown, transform: `scale(${0.7 + arrive * 0.3 - ease("ease_in", exit) * 0.1})` }}>
        <defs>
          <radialGradient id={`${id}g`} cx="0.36" cy="0.28" r="0.85"><stop offset="0" stopColor={mix(ball, paint, 0.34)} /><stop offset="0.55" stopColor={ball} /><stop offset="1" stopColor={mix(ball, "#000000", 0.45)} /></radialGradient>
          <radialGradient id={`${id}h`}><stop offset="0.8" stopColor={paint} stopOpacity={0} /><stop offset="0.845" stopColor={paint} stopOpacity={0.5} /><stop offset="1" stopColor={paint} stopOpacity={0} /></radialGradient>
        </defs>
        <circle r={520} fill={`url(#${id}h)`} />
        <circle r={R} fill={`url(#${id}g)`} />
        {layers.map((d, i) => <path key={i} d={d} stroke={dot} strokeWidth={7.4} strokeLinecap="round" opacity={[0.22, 0.5, 0.86][i]} />)}
        <circle r={R - 1} fill="none" stroke={mix(paint, "#ffffff", 0.5)} strokeWidth={2} opacity={0.4} />
        {arcs && home ? spots.slice(1).map((spot, i) => arc(spot.at, i)) : null}
        {spots.map((spot, i) => {
          const [x, y, z] = view(spot.at);
          const t = ease("back", (seconds - 0.9 - i * 0.22) / 0.5) * clamp01(z * 7);
          if (t <= 0) return null;
          const wave = (seconds * 0.9 + i * 0.3) % 1;
          return (
            <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${t.toFixed(3)})`}>
              <circle r={10 + wave * 32} fill="none" stroke={paint} strokeWidth={3} opacity={1 - wave} />
              <circle r={11} fill="#fff" /><circle r={7} fill={paint} />
              {labels ? <text x={24} y={10} fill="#fff" style={{ fontFamily: body.fontFamily, fontWeight: 600, fontSize: 30, paintOrder: "stroke" }} stroke={mix(ball, "#000000", 0.4)} strokeWidth={7} strokeLinejoin="round">{spot.name}</text> : null}
            </g>
          );
        })}
      </svg>
    );
  },
});

export const connected = define({
  name: "Connected",
  category: "Data",
  seconds: 5.5,
  layout: "free",
  fields: {
    center: field.icon("In the middle", "sparkles"),
    label: field.text("Middle label", "", { max: 30 }),
    a: field.icon("Left, top", "mic"),
    b: field.icon("Left, middle", "video"),
    c: field.icon("Left, bottom", "message"),
    d: field.icon("Right, top", "phone"),
    e: field.icon("Right, middle", "globe"),
    f: field.icon("Right, bottom", "mail"),
    toward: field.choice("Light runs", "through", [["in", "In"], ["out", "Out"], ["through", "Across"]]),
    color: field.color("Colour", "accent"),
  },
  Component: ({ center, label, a, b, c, d, e, f, toward, color }) => {
    const { seconds, pop, exit, u, palette, heading, portrait, theme, textIn } = useGraphic();
    const surface = useSurface();
    const id = useKey();
    const paint = tone(palette, color);
    const W = portrait ? 900 : 1300;
    const H = portrait ? 760 : 620;
    const side = [0.13, 0.5, 0.87];
    const nodes = [a, b, c, d, e, f].map((icon, i) => ({ icon, left: i < 3, x: i < 3 ? 80 : W - 80, y: 80 + side[i % 3] * (H - 160) }));
    const Center = iconFor(center);
    const middle = pop(0, { damping: 12, stiffness: 130 });
    const wire = palette.track;
    return (
      <div style={{ position: "relative", width: u(W), height: u(H), opacity: 1 - exit }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
          {nodes.map((node, i) => {
            const t = ease("glide", (seconds - 0.25 - (i % 3) * 0.1) / 0.8);
            const bend = (W / 2 - 80) * 0.55;
            const path = `M${node.x} ${node.y}C${node.x + (node.left ? bend : -bend)} ${node.y} ${W / 2 + (node.left ? -bend : bend)} ${H / 2} ${W / 2} ${H / 2}`;
            const inward = toward === "in" || (toward === "through" && node.left);
            const run = (seconds * 0.62 + (i % 3) * 0.21 + (node.left ? 0 : 0.45)) % 1.35;
            const at = inward ? run : 1 - run;
            return (
              <g key={i}>
                <path d={path} fill="none" stroke={wire} strokeWidth={4} pathLength={1} strokeDasharray={`${t} 2`} />
                {t >= 1 ? <>
                  <path d={path} fill="none" stroke={paint} strokeWidth={14} pathLength={1} strokeDasharray="0.16 3" strokeDashoffset={-(at - 0.16)} strokeLinecap="round" opacity={0.3} style={{ filter: "blur(6px)" }} />
                  <path d={path} fill="none" stroke={`url(#${id})`} strokeWidth={5} pathLength={1} strokeDasharray="0.16 3" strokeDashoffset={-(at - 0.16)} strokeLinecap="round" />
                </> : null}
              </g>
            );
          })}
          <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2={W} y1="0" y2="0"><stop offset="0" stopColor={hue(paint, 60)} /><stop offset="0.5" stopColor={mix(paint, "#ffffff", 0.4)} /><stop offset="1" stopColor={hue(paint, 30)} /></linearGradient></defs>
        </svg>
        {nodes.map((node, i) => {
          const Icon = iconFor(node.icon);
          const t = pop(0.1 + (i % 3) * 0.1, { damping: 13, stiffness: 160 });
          return <span key={i} style={{ ...surface, position: "absolute", left: u(node.x - 66), top: u(node.y - 66), width: u(132), height: u(132), boxSizing: "border-box", borderRadius: theme.card.radius === 0 ? 0 : u(40), display: "grid", placeItems: "center", color: palette.text, transform: `scale(${t}) translateY(${u(Math.sin(seconds * 1.4 + i) * 5)}px)` }}><Icon size={u(56)} strokeWidth={1.9} /></span>;
        })}
        <span style={{ position: "absolute", left: u(W / 2 - 115), top: u(H / 2 - 115), width: u(230), height: u(230), borderRadius: theme.card.radius === 0 ? 0 : u(66), display: "grid", placeItems: "center", background: `linear-gradient(150deg, ${mix(paint, "#ffffff", 0.28)}, ${paint} 60%, ${mix(paint, "#000000", 0.15)})`, color: inkOn(palette, color), boxShadow: `0 ${u(20)}px ${u(80)}px ${alpha(paint, 0.5)}, inset 0 ${u(3)}px 0 rgba(255,255,255,0.45), 0 0 0 ${u(14 + Math.sin(seconds * 2.4) * 5)}px ${alpha(paint, 0.16)}`, transform: `scale(${middle})` }}><Center size={u(104)} strokeWidth={1.9} /></span>
        {label ? <span style={{ ...heading, position: "absolute", left: "50%", top: u(H / 2 + 148), transform: "translateX(-50%)", whiteSpace: "nowrap", fontSize: u(46), color: textIn("#FFFFFF"), textShadow: `0 ${u(3)}px ${u(18)}px rgba(0,0,0,0.6)`, opacity: middle }}>{label}</span> : null}
      </div>
    );
  },
});
