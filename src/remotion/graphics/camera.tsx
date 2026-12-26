import { ease } from "../../lib/edl/animate";
import { define, field } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useGraphic } from "./kit";

/** Dressing for the whole picture: camera screens, bars, borders and progress. */

const MONO = '"Geist Mono", ui-monospace, Menlo, monospace';
const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;
const two = (n: number) => String(Math.floor(n)).padStart(2, "0");

export const viewfinder = define({
  name: "Viewfinder",
  category: "Camera",
  seconds: 5,
  layout: "fill",
  fields: {
    label: field.text("Label", "REC", { max: 12 }),
    detail: field.text("Detail", "4K 24", { max: 20 }),
    guides: field.toggle("Grid lines", false),
    battery: field.toggle("Battery", true),
    margin: field.number("Margin", 60, 10, 200, 2),
    color: field.color("Colour", "white"),
    dot: field.color("Recording dot", "#FF3B30"),
  },
  Component: ({ label, detail, guides, battery, margin, color, dot }) => {
    const { u, seconds, fps, frame, exit, palette, ramp } = useGraphic();
    const ink = tone(palette, color);
    const open = ramp(0, 0.45, "snappy");
    const m = u(margin);
    const corner = (x: 0 | 1, y: 0 | 1) => (
      <div key={`${x}${y}`} style={{ position: "absolute", [x ? "right" : "left"]: m, [y ? "bottom" : "top"]: m, width: u(74), height: u(74), [x ? "borderRight" : "borderLeft"]: `${u(5)}px solid ${ink}`, [y ? "borderBottom" : "borderTop"]: `${u(5)}px solid ${ink}`, transform: `translate(${u((x ? -1 : 1) * (1 - open) * 90)}px, ${u((y ? -1 : 1) * (1 - open) * 90)}px)` }} />
    );
    return (
      <div style={{ ...FRAME, opacity: open * (1 - exit), color: ink, fontFamily: MONO, fontWeight: 500, fontSize: u(32), textShadow: `0 ${u(1)}px ${u(8)}px rgba(0,0,0,0.6)` }}>
        {([[0, 0], [1, 0], [0, 1], [1, 1]] as const).map(([x, y]) => corner(x, y))}
        <div style={{ position: "absolute", left: m + u(34), top: m + u(30), display: "flex", alignItems: "center", gap: u(14) }}>
          <span style={{ width: u(24), height: u(24), borderRadius: "50%", background: tone(palette, dot), opacity: seconds % 1.2 < 0.75 ? 1 : 0.15 }} />{label}
        </div>
        <div style={{ position: "absolute", right: m + u(34), top: m + u(30), display: "flex", alignItems: "center", gap: u(20) }}>
          {detail}
          {battery ? <span style={{ width: u(52), height: u(26), border: `${u(3)}px solid ${ink}`, borderRadius: u(5), padding: u(3), boxSizing: "border-box", display: "flex", gap: u(3) }}>{[0, 1, 2].map((i) => <span key={i} style={{ flex: 1, background: ink }} />)}</span> : null}
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: m + u(26), textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{two(seconds / 3600)}:{two((seconds / 60) % 60)}:{two(seconds % 60)}:{two(frame % fps)}</div>
        {guides ? [1, 2].map((i) => <div key={i}><div style={{ position: "absolute", left: `${(i * 100) / 3}%`, top: 0, bottom: 0, width: u(1.5), background: alpha(ink, 0.35) }} /><div style={{ position: "absolute", top: `${(i * 100) / 3}%`, left: 0, right: 0, height: u(1.5), background: alpha(ink, 0.35) }} /></div>) : null}
      </div>
    );
  },
});

export const letterbox = define({
  name: "Cinema bars",
  category: "Camera",
  seconds: 5,
  layout: "fill",
  fields: {
    size: field.number("Bar height", 12, 2, 40, 0.5, "%"),
    title: field.text("Title in the bar", "", { max: 60 }),
    color: field.color("Colour", "black"),
  },
  Component: ({ size, title, color }) => {
    const { u, exit, palette, ramp, body, seconds, length, textIn } = useGraphic();
    const t = ramp(0, 0.6, "smooth") * (1 - ease("smooth", clamp01((seconds - length + 0.6) / 0.6))) * (exit >= 1 ? 0 : 1);
    const bar = tone(palette, color);
    return (
      <div style={FRAME}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: `${size * t}%`, background: bar }} />
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${size * t}%`, background: bar, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {title ? <span style={{ ...body, color: textIn(inkOn(palette, color)), fontSize: u(28), letterSpacing: "0.3em", textTransform: "uppercase", opacity: ramp(0.5, 1) }}>{title}</span> : null}
        </div>
      </div>
    );
  },
});

export const camcorder = define({
  name: "Camcorder",
  category: "Camera",
  seconds: 5,
  layout: "fill",
  fields: {
    mode: field.text("Mode", "PLAY ▶", { max: 16 }),
    date: field.text("Date", "NOV. 04 1994", { max: 24 }),
    clock: field.text("Time", "PM 8:42", { max: 16 }),
    lines: field.number("Scan lines", 0.5, 0, 1, 0.05),
    tracking: field.number("Tracking noise", 0.5, 0, 1, 0.05),
    color: field.color("Text colour", "white"),
  },
  Component: ({ mode, date, clock, lines, tracking, color }) => {
    const { u, frame, exit, palette, ramp, seconds } = useGraphic();
    const step = Math.floor(frame / 2);
    const band = ((seconds * 0.23) % 1.3) - 0.15;
    const text = { position: "absolute", fontFamily: MONO, fontWeight: 500, fontSize: u(46), lineHeight: 1.25, color: tone(palette, color), textShadow: `${u(3)}px 0 rgba(255,0,80,0.55), ${u(-3)}px 0 rgba(0,220,255,0.55), 0 0 ${u(8)}px rgba(0,0,0,0.6)`, whiteSpace: "pre" } as const;
    return (
      <div style={{ ...FRAME, opacity: ramp(0, 0.15) * (1 - exit) }}>
        <div style={{ position: "absolute", inset: 0, background: `repeating-linear-gradient(0deg, rgba(0,0,0,${lines * 0.55}) 0 ${u(2)}px, transparent ${u(2)}px ${u(5)}px)` }} />
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,0,0.55) 120%)" }} />
        {tracking > 0 ? (
          <div style={{ position: "absolute", left: 0, right: 0, top: `${band * 100}%`, height: "7%", opacity: tracking }}>
            {Array.from({ length: 34 }, (_, i) => <span key={i} style={{ position: "absolute", left: `${hash(step * 3 + i) * 110 - 10}%`, top: `${hash(step * 5 + i * 3) * 100}%`, width: `${4 + hash(step + i * 7) * 22}%`, height: u(3), background: "#fff", opacity: 0.25 + hash(i + step) * 0.6 }} />)}
          </div>
        ) : null}
        <div style={{ ...text, left: u(80), top: u(70) }}>{mode}</div>
        <div style={{ ...text, left: u(80), bottom: u(76) }}>{clock}{"\n"}{date}</div>
      </div>
    );
  },
});

export const progressBar = define({
  name: "Progress bar",
  category: "Camera",
  seconds: 10,
  layout: "fill",
  fields: {
    place: field.choice("Place", "bottom", [["bottom", "Bottom"], ["top", "Top"]]),
    thickness: field.number("Thickness", 12, 2, 60, 1),
    chapters: field.list("Chapters", [], 10, "Chapter"),
    knob: field.toggle("Round end", false),
    color: field.color("Colour", "accent"),
    track: field.color("Track", "white"),
  },
  Component: ({ place, thickness, chapters, knob, color, track }) => {
    const { u, palette, progress, body, seconds, textIn } = useGraphic();
    const ink = tone(palette, color);
    const names = chapters.filter(Boolean);
    const parts = Math.max(1, names.length);
    const at = progress * parts;
    const current = Math.min(parts - 1, Math.floor(at));
    return (
      <div style={FRAME}>
        <div style={{ position: "absolute", left: 0, right: 0, [place]: 0, display: "flex", gap: names.length > 1 ? u(6) : 0 }}>
          {Array.from({ length: parts }, (_, i) => (
            <div key={i} style={{ position: "relative", flex: 1, height: u(thickness), background: alpha(tone(palette, track), 0.24) }}>
              <div style={{ position: "absolute", inset: 0, width: `${clamp01(at - i) * 100}%`, background: ink }}>
                {knob && i === current ? <span style={{ position: "absolute", right: u(-thickness * 0.9), top: "50%", width: u(thickness * 1.8), height: u(thickness * 1.8), marginTop: u(-thickness * 0.9), borderRadius: "50%", background: ink, boxShadow: `0 0 ${u(18)}px ${ink}` }} /> : null}
              </div>
            </div>
          ))}
        </div>
        {names.length > 0 ? <div style={{ ...body, position: "absolute", left: u(34), [place]: u(thickness + 22), color: textIn("#fff"), fontWeight: 600, fontSize: u(38), textShadow: `0 ${u(2)}px ${u(12)}px rgba(0,0,0,0.8)`, opacity: clamp01(Math.min(seconds * 3, (at - current) * 24)) }}>{names[current]}</div> : null}
      </div>
    );
  },
});

export const newsTicker = define({
  name: "News bar",
  category: "Camera",
  seconds: 8,
  layout: "fill",
  fields: {
    label: field.text("Label", "LIVE", { max: 20 }),
    headline: field.text("Headline", "Browsers accept their first cookie", { max: 100 }),
    text: field.text("Moving text", "More at the end of this episode  •  Subscribe for a new one every week", { long: true, max: 300 }),
    speed: field.number("Speed", 1, 0, 4, 0.1),
    color: field.color("Label colour", "#E11D2E"),
    ground: field.color("Bar", "background"),
  },
  Component: ({ label, headline, text, speed, color, ground }) => {
    const { u, palette, pop, exit, seconds, heading, body, portrait, textIn } = useGraphic();
    const enter = clamp01(pop(0, { damping: 18 })) * (1 - ease("ease_in", exit));
    const band = tone(palette, ground);
    const ink = textIn(inkOn(palette, ground === "background" ? palette.background : ground));
    return (
      <div style={FRAME}>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: portrait ? "9%" : 0, transform: `translateY(${(1 - enter) * 130}%)` }}>
          <div style={{ display: "flex", alignItems: "stretch" }}>
            <div style={{ ...heading, background: tone(palette, color), color: inkOn(palette, color), fontSize: u(44), lineHeight: 1, padding: `${u(26)}px ${u(34)}px`, display: "flex", alignItems: "center" }}>{label}</div>
            <div style={{ ...heading, textWrap: "nowrap", flex: 1, minWidth: 0, background: "#FFFFFF", color: "#0B0C0F", fontSize: u(portrait ? 36 : 46), lineHeight: 1.1, padding: `${u(24)}px ${u(34)}px`, overflow: "hidden", whiteSpace: portrait ? "normal" : "nowrap" }}>
              <div style={{ transform: `translateX(${(1 - clamp01(pop(0.2))) * -40}px)`, opacity: clamp01(pop(0.2)) }}>{headline}</div>
            </div>
          </div>
          <div style={{ background: band, color: ink, overflow: "hidden", whiteSpace: "nowrap", padding: `${u(13)}px 0` }}>
            <div style={{ ...body, color: ink, fontSize: u(29), display: "inline-block", transform: `translateX(${u(700 - seconds * speed * 190)}px)`, whiteSpace: "pre" }}>{text}</div>
          </div>
        </div>
      </div>
    );
  },
});

export const borderFrame = define({
  name: "Border",
  category: "Camera",
  seconds: 5,
  layout: "fill",
  fields: {
    style: field.choice("Style", "travel", [["travel", "Travelling light"], ["solid", "Solid"], ["double", "Double line"], ["corners", "Corners"]]),
    margin: field.number("Margin", 30, 0, 160, 2),
    thickness: field.number("Thickness", 8, 1, 60, 1),
    radius: field.number("Corners", 26, 0, 200, 2),
    speed: field.number("Speed", 0.4, 0, 2, 0.05),
    color: field.color("Colour", "accent"),
    second: field.color("Second colour", "white"),
  },
  Component: ({ style, margin, thickness, radius, speed, color, second }) => {
    const { u, palette, ramp, exit, seconds, width, height, unit } = useGraphic();
    const [a, b] = [tone(palette, color), tone(palette, second)];
    const t = ramp(0, 0.8, "smooth") * (1 - exit);
    const m = margin * unit;
    const w = width - m * 2;
    const h = height - m * 2;
    const line = { x: m, y: m, width: w, height: h, rx: radius * unit, fill: "none", strokeWidth: thickness * unit, pathLength: 1 } as const;
    return (
      <svg viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: clamp01(t * 3) }}>
        {style === "travel" ? <rect {...line} stroke={alpha(a, 0.3)} /> : null}
        {style === "travel" ? [0, 0.5].map((offset) => <rect key={offset} {...line} stroke={offset ? b : a} strokeLinecap="round" strokeDasharray="0.17 0.83" strokeDashoffset={-((seconds * speed * 0.5 + offset) % 1)} style={{ filter: `drop-shadow(0 0 ${u(14)}px ${offset ? b : a})` }} />) : null}
        {style === "solid" || style === "double" ? <rect {...line} stroke={a} strokeDasharray="1" strokeDashoffset={1 - t} /> : null}
        {style === "double" ? <rect {...line} x={m + thickness * unit * 2.4} y={m + thickness * unit * 2.4} width={w - thickness * unit * 4.8} height={h - thickness * unit * 4.8} strokeWidth={(thickness * unit) / 3} stroke={b} strokeDasharray="1" strokeDashoffset={1 - t} /> : null}
        {style === "corners" ? [[m, m, 1, 1], [m + w, m, -1, 1], [m, m + h, 1, -1], [m + w, m + h, -1, -1]].map(([x, y, sx, sy], i) => <path key={i} d={`M${x} ${y + sy * 130 * unit * t}V${y}H${x + sx * 130 * unit * t}`} fill="none" stroke={i % 3 === 0 ? a : b} strokeWidth={thickness * unit} />) : null}
      </svg>
    );
  },
});
