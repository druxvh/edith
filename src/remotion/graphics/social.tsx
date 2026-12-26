import { ease } from "../../lib/edl/animate";
import { Card } from "../components/Card";
import { define, field } from "./define";
import { alpha, clamp01, inkOn, tone, useGraphic } from "./kit";

const SANS = "Geist, ui-sans-serif, system-ui, sans-serif";

export const subscribe = define({
  name: "Subscribe",
  category: "Social",
  seconds: 4,
  layout: "free",
  fields: {
    channel: field.text("Channel", "Your channel", { max: 40 }),
    detail: field.text("Detail", "New episode every week", { max: 50 }),
    before: field.text("Button", "Subscribe", { max: 20 }),
    after: field.text("After the click", "Subscribed", { max: 20 }),
    bell: field.toggle("Ring the bell", true),
    color: field.color("Button colour", "#FF0033"),
    size: field.number("Size", 1, 0.5, 2, 0.05, "×"),
  },
  Component: ({ channel, detail, before, after, bell, color, size }) => {
    const { u: base, palette, pop, exit, ramp, seconds, textIn } = useGraphic();
    const u = (n: number) => base(n * size);
    const enter = pop(0, { damping: 15 });
    const width = ramp(0.12, 0.6, "snappy");
    const travel = ramp(0.75, 1.35, "smooth");
    const press = Math.exp(-(((seconds - 1.45) * 10) ** 2)) + (bell ? Math.exp(-(((seconds - 2.15) * 10) ** 2)) : 0);
    const clicked = seconds > 1.45;
    const toBell = bell ? ramp(1.7, 2.05, "smooth") : 0;
    const ringing = bell && seconds > 2.15 ? Math.sin((seconds - 2.15) * 34) * Math.exp(-(seconds - 2.15) * 3.4) * 26 : 0;
    return (
      <div style={{ position: "relative", opacity: clamp01(enter * 1.8) * (1 - exit), transform: `translateY(${u((1 - enter) * 120 + ease("ease_in", exit) * 90)}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: u(22), padding: `${u(18)}px ${u(24)}px`, borderRadius: u(60), background: "#FFFFFF", color: textIn("#0F0F0F"), fontFamily: SANS, boxShadow: `0 ${u(24)}px ${u(70)}px rgba(0,0,0,0.4)`, clipPath: `inset(-40% ${(1 - width) * 100}% -40% -10% round ${u(60)}px)` }}>
          <div style={{ width: u(76), height: u(76), borderRadius: "50%", background: tone(palette, "accent"), color: palette.onAccent, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: u(36) }}>{channel.charAt(0).toUpperCase()}</div>
          <div style={{ marginRight: u(20), whiteSpace: "nowrap" }}>
            <div style={{ fontWeight: 600, fontSize: u(32), lineHeight: 1.2 }}>{channel}</div>
            <div style={{ color: textIn("#606060", 0.66), fontSize: u(23) }}>{detail}</div>
          </div>
          <div style={{ padding: `${u(20)}px ${u(34)}px`, borderRadius: u(40), background: clicked ? "#ECECEC" : tone(palette, color), color: clicked ? "#0F0F0F" : inkOn(palette, color), fontWeight: 600, fontSize: u(29), lineHeight: 1, whiteSpace: "nowrap", transform: `scale(${1 - (seconds < 1.8 ? press * 0.08 : 0)})` }}>{clicked ? after : before}</div>
          {bell ? <svg viewBox="0 0 24 24" style={{ width: u(46), height: u(46), transform: `rotate(${ringing}deg)`, transformOrigin: "50% 10%" }} fill={seconds > 2.15 ? "#0F0F0F" : "none"} stroke="#0F0F0F" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><path d="M6 9.500a6 6 0 0 1 12 0c0 5 2 6.500 2 6.500H4s2-1.500 2-6.500Z" /><path d="M10 19.500a2.200 2.200 0 0 0 4 0" fill="none" /></svg> : null}
        </div>
        <svg viewBox="0 0 24 24" style={{ position: "absolute", right: u(bell ? 160 : 90), top: "58%", width: u(66), height: u(66), overflow: "visible", opacity: travel, transform: `translate(${u((1 - travel) * 300 + toBell * 122)}px, ${u((1 - travel) * 260)}px) scale(${1 - press * 0.18})`, transformOrigin: "10% 10%", filter: `drop-shadow(0 ${u(5)}px ${u(8)}px rgba(0,0,0,0.4))` }}>
          <path d="M4 2L20 11.500L12.500 13.200L9 20.500Z" fill="#fff" stroke="#111" strokeWidth={1.4} strokeLinejoin="round" />
        </svg>
      </div>
    );
  },
});

export const poll = define({
  name: "Poll",
  category: "Social",
  seconds: 5,
  layout: "card",
  sheet: true,
  fields: {
    question: field.text("Question", "Tabs or spaces?", { max: 80 }),
    options: field.table("Answers", [{ label: "Tabs", value: 42 }, { label: "Spaces", value: 58 }], 5),
    votes: field.text("Below", "2,481 votes", { max: 40 }),
    color: field.color("Winner colour", "accent"),
  },
  Component: ({ question, options, votes, color }) => {
    const { u, palette, heading, body, ramp, pop } = useGraphic();
    const total = options.reduce((sum, option) => sum + Math.max(0, option.value), 0) || 1;
    const best = Math.max(...options.map((option) => option.value));
    const t = ramp(1, 2.2, "smooth");
    return (
      <Card width={700}>
        <div style={{ ...heading, fontSize: u(48), lineHeight: 1.12, marginBottom: u(28) }}>{question}</div>
        {options.map(({ label, value }, i) => {
          const share = Math.max(0, value) / total;
          const win = value === best;
          const arrive = pop(0.25 + i * 0.12);
          return (
            <div key={i} style={{ position: "relative", height: u(84), marginBottom: u(16), borderRadius: u(18), overflow: "hidden", border: `${u(3)}px solid ${win && t > 0.6 ? tone(palette, color) : palette.track}`, opacity: clamp01(arrive), transform: `translateY(${u((1 - arrive) * 30)}px)` }}>
              <div style={{ position: "absolute", inset: 0, width: `${share * t * 100}%`, background: win ? alpha(tone(palette, color), 0.45) : palette.track }} />
              <div style={{ position: "relative", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: `0 ${u(26)}px`, ...body, color: palette.text, fontWeight: 600, fontSize: u(34) }}>
                <span>{label}</span><span style={{ opacity: t, fontVariantNumeric: "tabular-nums" }}>{Math.round(share * t * 100)}%</span>
              </div>
            </div>
          );
        })}
        {votes ? <div style={{ ...body, fontSize: u(25), marginTop: u(6) }}>{votes}</div> : null}
      </Card>
    );
  },
});

export const handles = define({
  name: "Where to follow",
  category: "Social",
  seconds: 5,
  layout: "free",
  fields: {
    title: field.text("Title", "Find us everywhere", { max: 60 }),
    items: field.list("Places, as “place: handle”", ["YouTube: Your channel", "Instagram: @yourname", "Web: example.com"], 6, "Place"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, items, color }) => {
    const { u, palette, heading, body, pop, exit, portrait, textIn } = useGraphic();
    return (
      <div style={{ textAlign: "center", opacity: 1 - exit }}>
        {title ? <div style={{ ...heading, color: textIn("#fff"), fontSize: u(70), lineHeight: 1.1, marginBottom: u(34), opacity: clamp01(pop()), textShadow: `0 ${u(3)}px ${u(24)}px rgba(0,0,0,0.6)` }}>{title}</div> : null}
        <div style={{ display: "flex", flexDirection: portrait ? "column" : "row", gap: u(20), justifyContent: "center", alignItems: "stretch" }}>
          {items.filter(Boolean).map((item, i) => {
            const at = item.indexOf(":");
            const [place, handle] = at === -1 ? ["", item] : [item.slice(0, at), item.slice(at + 1).trim()];
            const t = pop(0.2 + i * 0.14, { damping: 12 });
            return (
              <div key={i} style={{ padding: `${u(24)}px ${u(38)}px`, borderRadius: u(26), background: i === 0 ? tone(palette, color) : "#FFFFFF", color: i === 0 ? inkOn(palette, color) : "#0F1115", opacity: clamp01(t * 1.6), transform: `translateY(${u((1 - t) * 70)}px)`, boxShadow: `0 ${u(20)}px ${u(50)}px rgba(0,0,0,0.3)` }}>
                {place ? <div style={{ ...body, color: "inherit", opacity: 0.75, fontSize: u(25), lineHeight: 1.2 }}>{place}</div> : null}
                <div style={{ ...body, color: "inherit", fontWeight: 600, fontSize: u(38), lineHeight: 1.25 }}>{handle}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  },
});

export const endScreen = define({
  name: "End screen",
  category: "Social",
  seconds: 8,
  layout: "fill",
  fields: {
    title: field.text("Title", "Watch this next", { max: 60 }),
    first: field.text("First video", "Best for you", { max: 40 }),
    second: field.text("Second video", "Latest episode", { max: 40 }),
    button: field.text("Button", "Subscribe", { max: 24 }),
    color: field.color("Colour", "accent"),
    ground: field.color("Background", "background"),
    cover: field.toggle("Fill the frame", true),
  },
  Component: ({ title, first, second, button, color, ground, cover }) => {
    const { u, palette, heading, body, pop, exit, portrait, seconds, textIn } = useGraphic();
    const ink = tone(palette, color);
    const text = textIn(inkOn(palette, ground === "background" ? palette.background : ground));
    const slot = (name: string, i: number) => {
      const t = pop(0.25 + i * 0.15);
      return (
        <div key={i} style={{ width: u(portrait ? 800 : 700), opacity: clamp01(t * 1.6), transform: `translateY(${u((1 - t) * 90)}px)` }}>
          <div style={{ aspectRatio: "16 / 9", borderRadius: u(22), border: `${u(5)}px dashed ${alpha(text, 0.35)}`, background: alpha(text, 0.06), display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg viewBox="0 0 24 24" style={{ width: u(96), height: u(96), transform: `scale(${1 + Math.sin(seconds * 3 + i) * 0.05})` }} fill={ink}><path d="M7 4.500V19.500L20 12Z" strokeLinejoin="round" stroke={ink} strokeWidth={2} /></svg>
          </div>
          <div style={{ ...body, color: text, fontWeight: 600, fontSize: u(34), marginTop: u(16) }}>{name}</div>
        </div>
      );
    };
    const enter = clamp01(pop());
    return (
      <div style={{ position: "absolute", inset: 0, background: cover ? tone(palette, ground) : undefined, opacity: enter * (1 - exit), display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: u(46) }}>
        <div style={{ ...heading, color: text, fontSize: u(92), lineHeight: 1.05, transform: `translateY(${u((1 - enter) * -50)}px)` }}>{title}</div>
        <div style={{ display: "flex", flexDirection: portrait ? "column" : "row", gap: u(48) }}>{[first, second].filter(Boolean).map(slot)}</div>
        {button ? <div style={{ ...body, fontWeight: 600, fontSize: u(40), lineHeight: 1, padding: `${u(26)}px ${u(56)}px`, borderRadius: u(50), background: ink, color: inkOn(palette, color), transform: `scale(${pop(0.6) * (1 + Math.max(0, Math.sin(seconds * 4)) * 0.03)})` }}>{button}</div> : null}
      </div>
    );
  },
});
