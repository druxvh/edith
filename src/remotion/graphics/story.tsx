import { Img } from "remotion";
import { ease } from "../../lib/edl/animate";
import { Card } from "../components/Card";
import { define, field } from "./define";
import { iconFor } from "./icons";
import { alpha, clamp01, inkOn, isDarkInk, tone, useGraphic, useSurface } from "./kit";

/** Splits "1993: Images arrive" into its two halves. */
const pair = (line: string): [string, string] => {
  const at = line.indexOf(":");
  return at === -1 ? [line.trim(), ""] : [line.slice(0, at).trim(), line.slice(at + 1).trim()];
};

export const timelineGraphic = define({
  name: "Timeline",
  category: "Story",
  seconds: 7,
  layout: "free",
  fields: {
    title: field.text("Title", "How it unfolded", { max: 60 }),
    events: field.list("Moments, as “date: what happened”", ["1993: Images arrive", "1994: Cookies are added", "1995: Scripts and frames"], 6, "Moment"),
    active: field.number("Highlight", 0, 0, 6, 1),
    panel: field.toggle("Panel behind", true),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, events, active, panel, color }) => {
    const { pop, ramp, exit, u, palette, heading, body, numeric, portrait } = useGraphic();
    const surface = useSurface();
    const list = events.filter(Boolean).map(pair);
    const ink = tone(palette, color);
    const enter = pop();
    const step = 0.42;
    const line = ramp(0.25, 0.25 + list.length * step, "linear");
    const wide = portrait ? 900 : 1500;
    const on = panel ? palette.text : "#FFFFFF";
    return (
      <div style={{ width: u(wide), boxSizing: "border-box", padding: `${u(44)}px ${u(56)}px ${u(48)}px`, ...(panel ? surface : { textShadow: `0 ${u(2)}px ${u(18)}px rgba(0,0,0,0.7)` }), opacity: clamp01(enter * 1.6) * (1 - exit), transform: `translateY(${u((1 - enter) * 60)}px)` }}>
        {title ? <div style={{ ...heading, color: on, fontSize: u(46), lineHeight: 1.1, marginBottom: u(portrait ? 30 : 44) }}>{title}</div> : null}
        <div style={{ position: "relative", display: "flex", flexDirection: portrait ? "column" : "row", gap: u(portrait ? 34 : 24) }}>
          <div style={{ position: "absolute", background: alpha(on, 0.2), ...(portrait ? { left: u(13), top: u(14), bottom: u(14), width: u(4) } : { left: 0, right: 0, top: u(13), height: u(4) }) }} />
          <div style={{ position: "absolute", background: ink, ...(portrait ? { left: u(13), top: u(14), bottom: u(14), width: u(4), transform: `scaleY(${line})`, transformOrigin: "0 0" } : { left: 0, right: 0, top: u(13), height: u(4), transform: `scaleX(${line})`, transformOrigin: "0 0" }) }} />
          {list.map(([date, what], i) => {
            const t = pop(0.25 + i * step);
            const current = active === 0 ? true : i + 1 === active;
            return (
              <div key={i} style={{ position: "relative", flex: 1, minWidth: 0, ...(portrait && { paddingLeft: u(58) }) }}>
                <div style={{ position: portrait ? "absolute" : "relative", left: 0, top: 0, width: u(30), height: u(30), borderRadius: "50%", background: ink, transform: `scale(${Math.max(0, t) * (current ? 1 : 0.7)})`, boxShadow: `0 0 0 ${u(8)}px ${alpha(ink, current ? 0.25 : 0)}` }} />
                <div style={{ marginTop: u(portrait ? 0 : 24), opacity: clamp01(t) * (current ? 1 : 0.55), transform: `translateY(${u((1 - t) * 26)}px)` }}>
                  <div style={{ ...numeric, color: current ? ink : on, fontSize: u(58), lineHeight: 1 }}>{date}</div>
                  <div style={{ ...body, color: on, fontSize: u(29), lineHeight: 1.25, marginTop: u(10), textWrap: "balance" }}>{what}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  },
});

export const gauge = define({
  name: "Gauge",
  category: "Story",
  seconds: 4,
  layout: "card",
  sheet: true,
  fields: {
    title: field.text("Title", "Confidence", { max: 60 }),
    value: field.number("Value", 82, 0, 1000, 1),
    max: field.number("Out of", 100, 1, 1000, 1),
    suffix: field.text("Suffix", "%", { max: 6 }),
    low: field.text("Low end", "Low", { max: 16 }),
    high: field.text("High end", "High", { max: 16 }),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, value, max, suffix, low, high, color }) => {
    const { ramp, u, palette, heading, body, numeric } = useGraphic();
    const t = ramp(0.2, 1.4, "smooth");
    const share = clamp01(value / max);
    const settle = ramp(0.2, 1.9, "elastic");
    const angle = -90 + 180 * share * settle;
    const arc = (from: number, to: number, r = 150) => {
      const point = (s: number) => `${(200 - Math.cos(s * Math.PI) * r).toFixed(2)} ${(180 - Math.sin(s * Math.PI) * r).toFixed(2)}`;
      return `M${point(from)}A${r} ${r} 0 0 1 ${point(Math.max(from + 0.0001, to))}`;
    };
    return (
      <Card width={620}>
        <div style={{ ...heading, fontSize: u(42), lineHeight: 1.15 }}>{title}</div>
        <svg viewBox="0 0 400 210" style={{ width: "100%", marginTop: u(16), overflow: "visible" }}>
          <path d={arc(0, 1)} fill="none" stroke={palette.track} strokeWidth={30} strokeLinecap="round" />
          <path d={arc(0, share * t)} fill="none" stroke={tone(palette, color)} strokeWidth={30} strokeLinecap="round" />
          {Array.from({ length: 11 }, (_, i) => <line key={i} x1={200 - Math.cos((i / 10) * Math.PI) * 118} y1={180 - Math.sin((i / 10) * Math.PI) * 118} x2={200 - Math.cos((i / 10) * Math.PI) * 108} y2={180 - Math.sin((i / 10) * Math.PI) * 108} stroke={palette.mutedText} strokeWidth={2.5} />)}
          <g transform={`rotate(${angle} 200 180)`}><path d="M194 180L200 74L206 180Z" fill={palette.text} /></g>
          <circle cx={200} cy={180} r={13} fill={palette.text} />
        </svg>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: u(14) }}>
          <span style={{ ...body, fontSize: u(24) }}>{low}</span>
          <span style={{ ...numeric, fontSize: u(84), lineHeight: 1 }}>{Math.round(value * t)}{suffix}</span>
          <span style={{ ...body, fontSize: u(24) }}>{high}</span>
        </div>
      </Card>
    );
  },
});

export const ranking = define({
  name: "Ranking",
  category: "Story",
  seconds: 6,
  layout: "card",
  sheet: true,
  fields: {
    title: field.text("Title", "Top three", { max: 60 }),
    items: field.list("Items, best first", ["First place", "Second place", "Third place"], 5, "Item"),
    order: field.choice("Reveal", "last", [["last", "Last place first"], ["first", "First place first"]]),
    gap: field.number("Time between", 0.8, 0.1, 3, 0.1, "s"),
    color: field.color("Winner colour", "accent"),
  },
  Component: ({ title, items, order, gap, color }) => {
    const { pop, u, palette, heading, body, numeric } = useGraphic();
    const list = items.filter(Boolean);
    return (
      <Card width={720}>
        <div style={{ ...heading, fontSize: u(46), lineHeight: 1.1, marginBottom: u(26) }}>{title}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: u(14) }}>
          {list.map((item, i) => {
            const t = pop(0.35 + (order === "last" ? list.length - 1 - i : i) * gap, { damping: 13 });
            const best = i === 0;
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: u(24), padding: `${u(best ? 20 : 14)}px ${u(22)}px`, borderRadius: u(16), background: best ? tone(palette, color) : palette.track, opacity: clamp01(t * 1.6), transform: `translateX(${u((1 - t) * 90)}px) scale(${best ? 0.94 + t * 0.06 : 1})` }}>
                <span style={{ ...numeric, fontSize: u(best ? 70 : 48), lineHeight: 1, width: u(76), color: best ? inkOn(palette, color) : palette.mutedText }}>{i + 1}</span>
                <span style={{ ...body, fontSize: u(best ? 40 : 34), lineHeight: 1.15, fontWeight: 600, color: best ? inkOn(palette, color) : palette.text }}>{item}</span>
              </div>
            );
          })}
        </div>
      </Card>
    );
  },
});

export const peopleGrid = define({
  name: "People count",
  category: "Story",
  seconds: 4.5,
  layout: "card",
  sheet: true,
  fields: {
    count: field.number("How many", 7, 0, 50, 1),
    total: field.number("Out of", 10, 1, 50, 1),
    label: field.text("Label", "people never notice", { max: 80 }),
    icon: field.icon("Icon", "user"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ count, total, label, icon, color }) => {
    const { pop, ramp, u, palette, body, numeric } = useGraphic();
    const Icon = iconFor(icon);
    const columns = total <= 10 ? 5 : total <= 24 ? 6 : 10;
    const size = 520 / columns;
    return (
      <Card width={640}>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: u(10), justifyItems: "center" }}>
          {Array.from({ length: total }, (_, i) => {
            const arrive = pop(0.1 + i * 0.025);
            const lit = i < count ? ramp(0.8 + i * 0.09, 1.05 + i * 0.09, "back") : 0;
            return <Icon key={i} style={{ width: u(size), height: u(size), color: lit > 0.4 ? tone(palette, color) : palette.track, fill: lit > 0.4 ? alpha(tone(palette, color), 0.3) : "none", opacity: clamp01(arrive), transform: `scale(${0.6 + clamp01(arrive) * 0.4 + Math.sin(clamp01(lit) * Math.PI) * 0.18})` }} strokeWidth={1.8} />;
          })}
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: u(16), marginTop: u(28) }}>
          <span style={{ ...numeric, fontSize: u(76), lineHeight: 1, whiteSpace: "nowrap" }}>{Math.min(count, Math.round(count * ramp(0.8, 1 + count * 0.09, "linear")))} in {total}</span>
          <span style={{ ...body, fontSize: u(30), lineHeight: 1.2 }}>{label}</span>
        </div>
      </Card>
    );
  },
});

export const versus = define({
  name: "Versus",
  category: "Story",
  seconds: 4,
  layout: "fill",
  fields: {
    left: field.text("Left", "Frame", { max: 40 }),
    right: field.text("Right", "Iframe", { max: 40 }),
    leftNote: field.text("Left note", "", { max: 60 }),
    rightNote: field.text("Right note", "", { max: 60 }),
    middle: field.text("Middle", "VS", { max: 6 }),
    leftColor: field.color("Left colour", "accent"),
    rightColor: field.color("Right colour", "background"),
    cover: field.toggle("Fill the frame", true),
  },
  Component: ({ left, right, leftNote, rightNote, middle, leftColor, rightColor, cover }) => {
    const { pop, exit, u, palette, heading, body, portrait, width, height, textIn } = useGraphic();
    const open = pop(0, { damping: 17 });
    const badge = pop(0.28, { damping: 10, stiffness: 210 });
    const band = cover ? 1 : 0.34;
    const side = (index: 0 | 1, title: string, note: string, color: string) => {
      const sign = index === 0 ? -1 : 1;
      const slant = portrait ? 5 : 6;
      const clip = portrait
        ? index === 0 ? `polygon(0 0, 100% 0, 100% ${50 - slant / 2}%, 0 ${50 + slant / 2}%)` : `polygon(0 ${50 + slant / 2}%, 100% ${50 - slant / 2}%, 100% 100%, 0 100%)`
        : index === 0 ? `polygon(0 0, ${50 + slant / 2}% 0, ${50 - slant / 2}% 100%, 0 100%)` : `polygon(${50 + slant / 2}% 0, 100% 0, 100% 100%, ${50 - slant / 2}% 100%)`;
      const ink = textIn(inkOn(palette, color));
      const gone = ease("ease_in", exit);
      const travel = sign * ((1 - clamp01(open)) + gone) * 104;
      return (
        <div key={index} style={{ position: "absolute", inset: 0, clipPath: clip, background: tone(palette, color), transform: portrait ? `translateY(${travel}%)` : `translateX(${travel}%)` }}>
          <div style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: u(40), ...(portrait ? { left: 0, right: 0, top: index === 0 ? 0 : "52%", height: "48%" } : { top: 0, bottom: 0, left: index === 0 ? 0 : "52%", width: "48%" }) }}>
            <div style={{ ...heading, color: ink, fontSize: u(Math.min(150, 1100 / Math.max(6, title.length))), lineHeight: 1.05 }}>{title}</div>
            {note ? <div style={{ ...body, color: ink, opacity: 0.8, fontSize: u(36), lineHeight: 1.25, marginTop: u(16) }}>{note}</div> : null}
          </div>
        </div>
      );
    };
    return (
      <div style={{ position: "absolute", left: 0, right: 0, top: `${(1 - band) * 50}%`, height: `${band * 100}%`, overflow: "hidden" }}>
        {side(0, left, leftNote, leftColor)}
        {side(1, right, rightNote, rightColor)}
        {middle ? (
          <div style={{ position: "absolute", left: "50%", top: "50%", width: u(170), height: u(170), marginLeft: u(-85), marginTop: u(-85), borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: "#FFFFFF", color: "#0B0C0F", ...{ fontFamily: heading.fontFamily, fontWeight: heading.fontWeight }, fontSize: u(68), transform: `scale(${Math.max(0, badge) * (1 - exit)}) rotate(${(1 - badge) * -40}deg)`, boxShadow: `0 0 0 ${u(12)}px rgba(255,255,255,0.25)` }}>{middle}</div>
        ) : null}
        <span style={{ display: "none" }}>{width + height}</span>
      </div>
    );
  },
});

export const quoteCard = define({
  name: "Quote",
  category: "Story",
  seconds: 5,
  layout: "card",
  sheet: true,
  fields: {
    quote: field.text("Quote", "Good design is as little design as possible.", { long: true, max: 220 }),
    name: field.text("Who said it", "Full name", { max: 60 }),
    role: field.text("Role", "Role, company", { max: 60 }),
    image: field.image("Portrait"),
    size: field.number("Size", 50, 26, 90, 1),
    color: field.color("Mark colour", "accent"),
  },
  Component: ({ quote, name, role, image, size, color }) => {
    const { ramp, pop, u, palette, heading, body } = useGraphic();
    const words = quote.split(/\s+/);
    const each = Math.min(0.09, 1.6 / words.length);
    const mark = pop(0.1, { damping: 10 });
    return (
      <Card width={780}>
        <div style={{ fontFamily: "Georgia, serif", fontSize: u(170), lineHeight: 0.7, height: u(72), color: tone(palette, color), transform: `scale(${Math.max(0, mark)})`, transformOrigin: "0 100%" }}>“</div>
        <div style={{ ...heading, textWrap: "pretty", fontSize: u(size), lineHeight: 1.22 }}>
          {words.map((word, i) => <span key={i} style={{ opacity: 0.12 + ramp(0.3 + i * each, 0.6 + i * each) * 0.88 }}>{word} </span>)}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: u(20), marginTop: u(32), opacity: ramp(0.7, 1.1) }}>
          {image ? <Img alt="" src={image} style={{ width: u(76), height: u(76), borderRadius: "50%", objectFit: "cover" }} /> : null}
          <div>
            <div style={{ ...body, color: palette.text, fontWeight: 600, fontSize: u(30), lineHeight: 1.2 }}>{name}</div>
            {role ? <div style={{ ...body, fontSize: u(25), lineHeight: 1.3 }}>{role}</div> : null}
          </div>
        </div>
      </Card>
    );
  },
});

export const definition = define({
  name: "Definition",
  category: "Story",
  seconds: 5,
  layout: "card",
  sheet: true,
  fields: {
    term: field.text("Term", "cookie", { max: 40 }),
    kind: field.text("Kind", "noun", { max: 24 }),
    meaning: field.text("Meaning", "A small piece of data a website asks the browser to keep and send back.", { long: true, max: 240 }),
    example: field.text("Example", "", { long: true, max: 160 }),
    color: field.color("Colour", "accent"),
  },
  Component: ({ term, kind, meaning, example, color }) => {
    const { ramp, u, palette, heading, body } = useGraphic();
    const line = ramp(0.15, 0.7, "smooth");
    const show = (from: number) => ({ opacity: ramp(from, from + 0.4), transform: `translateY(${u((1 - ramp(from, from + 0.4)) * 18)}px)` });
    return (
      <Card width={760}>
        <div style={{ display: "flex", alignItems: "baseline", gap: u(22), flexWrap: "wrap" }}>
          <span style={{ ...heading, textTransform: "none", fontSize: u(92), lineHeight: 1 }}>{term}</span>
          {kind ? <span style={{ ...body, fontStyle: "italic", fontSize: u(32), ...show(0.2) }}>{kind}</span> : null}
        </div>
        <div style={{ height: u(5), background: tone(palette, color), margin: `${u(22)}px 0 ${u(24)}px`, transform: `scaleX(${line})`, transformOrigin: "0 50%" }} />
        <div style={{ ...body, color: palette.text, fontSize: u(36), lineHeight: 1.35, textWrap: "pretty", ...show(0.4) }}>{meaning}</div>
        {example ? <div style={{ ...body, fontStyle: "italic", fontSize: u(30), lineHeight: 1.35, marginTop: u(20), paddingLeft: u(22), borderLeft: `${u(4)}px solid ${palette.track}`, ...show(0.8) }}>{example}</div> : null}
      </Card>
    );
  },
});

export const featureTable = define({
  name: "Feature table",
  category: "Story",
  seconds: 6,
  layout: "card",
  sheet: true,
  fields: {
    left: field.text("First column", "Before", { max: 20 }),
    right: field.text("Second column", "After", { max: 20 }),
    rows: field.list("Rows, as “what: no, yes”", ["Fast: no, yes", "Private: no, yes", "Works offline: yes, yes"], 7, "Row"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ left, right, rows, color }) => {
    const { pop, u, palette, heading, body, card } = useGraphic();
    const ink = tone(palette, color);
    const Yes = iconFor("check");
    const No = iconFor("x");
    const cell = (value: string, t: number) => {
      const text = value.trim().toLowerCase();
      const yes = text === "yes";
      const mark = yes || text === "no";
      const Icon = yes ? Yes : No;
      return (
        <div style={{ width: u(150), display: "flex", justifyContent: "center", ...body, color: palette.text, fontSize: u(29), transform: `scale(${Math.max(0, t)})` }}>
          {mark ? <span style={{ width: u(48), height: u(48), borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: yes ? ink : palette.track, color: yes ? inkOn(palette, color) : palette.mutedText }}><Icon style={{ width: "60%", height: "60%" }} strokeWidth={3} /></span> : value.trim()}
        </div>
      );
    };
    return (
      <Card width={820}>
        <div style={{ display: "flex", alignItems: "center", paddingBottom: u(18), borderBottom: `${u(card.style === "solid" ? 4 : 2)}px solid ${palette.track}` }}>
          <div style={{ flex: 1 }} />
          {[left, right].map((name, i) => <div key={i} style={{ ...heading, width: u(150), textAlign: "center", fontSize: u(32), lineHeight: 1.1, color: i === 1 ? ink : palette.text }}>{name}</div>)}
        </div>
        {rows.filter(Boolean).map((row, i) => {
          const [name, values] = pair(row);
          const [a = "", b = ""] = values.split(",");
          const t = pop(0.25 + i * 0.22);
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", padding: `${u(17)}px 0`, borderBottom: `${u(1.5)}px solid ${palette.track}`, opacity: clamp01(t) }}>
              <div style={{ ...body, flex: 1, color: palette.text, fontSize: u(33), lineHeight: 1.2, transform: `translateX(${u((1 - t) * -20)}px)` }}>{name}</div>
              {cell(a, pop(0.35 + i * 0.22))}
              {cell(b, pop(0.47 + i * 0.22))}
            </div>
          );
        })}
      </Card>
    );
  },
});

export const odometer = define({
  name: "Rolling number",
  category: "Story",
  seconds: 4,
  layout: "free",
  fields: {
    value: field.text("Number", "1,250,000", { max: 16 }),
    label: field.text("Label", "requests every second", { max: 60 }),
    size: field.number("Size", 240, 60, 480, 2),
    seconds: field.number("Roll time", 1.6, 0.4, 5, 0.1, "s"),
    color: field.color("Colour", "white"),
    accent: field.color("Label colour", "accent"),
  },
  Component: ({ value, label, size, seconds: time, color, accent }) => {
    const { ramp, exit, u, palette, numeric, body, pop } = useGraphic();
    const enter = pop();
    const digits = [...value];
    return (
      <div style={{ textAlign: "center", opacity: clamp01(enter * 1.6) * (1 - exit), filter: isDarkInk(tone(palette, color)) ? undefined : `drop-shadow(0 ${u(4)}px ${u(20)}px rgba(0,0,0,0.5))` }}>
        <div style={{ ...numeric, color: tone(palette, color), fontSize: u(size), lineHeight: 1.05, display: "inline-flex" }}>
          {digits.map((digit, i) => {
            if (!/\d/.test(digit)) return <span key={i} style={{ whiteSpace: "pre" }}>{digit}</span>;
            // Later digits spin further and stop last, the way a real counter settles.
            const t = ramp(0.1, 0.1 + time * (0.55 + (i / digits.length) * 0.45), "smooth");
            const turns = 10 * (1 + Math.floor(i / 2)) + Number(digit);
            const at = turns * t;
            const base = Math.floor(at);
            return (
              <span key={i} style={{ position: "relative", display: "inline-block", overflow: "hidden", height: "1.05em" }}>
                <span style={{ opacity: 0 }}>0</span>
                {[base, base + 1].map((n) => <span key={n} style={{ position: "absolute", left: 0, right: 0, top: 0, textAlign: "center", transform: `translateY(${(n - at) * 100}%)` }}>{n % 10}</span>)}
              </span>
            );
          })}
        </div>
        {label ? <div style={{ ...body, color: tone(palette, accent), fontSize: u(size * 0.17), fontWeight: 600, marginTop: u(size * 0.05), opacity: ramp(0.4, 0.8) }}>{label}</div> : null}
      </div>
    );
  },
});

export const flow = define({
  name: "Flow",
  category: "Story",
  seconds: 6,
  layout: "free",
  fields: {
    title: field.text("Title", "", { max: 60 }),
    steps: field.list("Steps", ["Browser", "Request", "Server"], 5, "Step"),
    loop: field.toggle("Send a pulse along", true),
    panel: field.toggle("Panel behind", true),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, steps, loop, panel, color }) => {
    const { pop, ramp, seconds, exit, u: px, unit, width, height, palette, heading, body } = useGraphic();
    const surface = useSurface();
    const list = steps.filter(Boolean);
    const ink = tone(palette, color);
    // One under the other only where the frame is really tall. In a square that would not fit.
    const down = height > width * 1.2;
    const long = list.reduce((sum, name) => sum + name.length * 20 + 80, 104 + Math.max(0, list.length - 1) * 120);
    const fit = down ? 1 : Math.min(1, ((width / unit) * 0.92) / long);
    const u = (value: number) => px(value * fit);
    const enter = pop();
    const done = 0.3 + list.length * 0.4;
    const pulse = loop && seconds > done ? ((seconds - done) * 0.55) % 1 : -1;
    return (
      <div style={{ padding: `${u(44)}px ${u(52)}px`, ...(panel && surface), opacity: clamp01(enter * 1.6) * (1 - exit), transform: `translateY(${u((1 - enter) * 50)}px)` }}>
        {title ? <div style={{ ...heading, color: panel ? palette.text : "#fff", fontSize: u(42), lineHeight: 1.1, marginBottom: u(34), textAlign: "center" }}>{title}</div> : null}
        <div style={{ display: "flex", flexDirection: down ? "column" : "row", alignItems: "center" }}>
          {list.map((name, i) => {
            const t = pop(0.2 + i * 0.4, { damping: 13 });
            const link = ramp(0.35 + i * 0.4, 0.65 + i * 0.4, "smooth");
            const near = pulse >= 0 ? Math.exp(-(((pulse * (list.length - 1) - i) * 3) ** 2)) : 0;
            return (
              <div key={i} style={{ display: "flex", flexDirection: down ? "column" : "row", alignItems: "center" }}>
                <div style={{ ...body, color: palette.text, fontWeight: 600, fontSize: u(36), lineHeight: 1.15, padding: `${u(26)}px ${u(36)}px`, borderRadius: u(18), border: `${u(4)}px solid ${ink}`, background: `color-mix(in srgb, ${ink} ${(10 + near * 45).toFixed(0)}%, ${panel ? "transparent" : palette.background})`, opacity: clamp01(t * 1.6), transform: `scale(${Math.max(0, t) * (1 + near * 0.05)})`, whiteSpace: "nowrap" }}>{name}</div>
                {i < list.length - 1 ? (
                  <svg viewBox="0 0 120 40" style={{ width: u(120), height: u(40), overflow: "visible", margin: down ? `${u(42)}px 0` : 0, transform: down ? "rotate(90deg)" : undefined }}>
                    <path d="M12 20H104" stroke={ink} strokeWidth={5} strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - link} />
                    <path d="M90 8L106 20L90 32" fill="none" stroke={ink} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity={link > 0.85 ? 1 : 0} />
                    {pulse >= 0 && pulse * (list.length - 1) >= i && pulse * (list.length - 1) < i + 1 ? <circle cx={12 + (pulse * (list.length - 1) - i) * 92} cy={20} r={9} fill={palette.text} /> : null}
                  </svg>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    );
  },
});
