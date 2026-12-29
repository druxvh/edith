import type { ReactNode } from "react";
import { Img } from "remotion";
import { ease } from "../../lib/edl/animate";
import { define, field } from "./define";
import { alpha, clamp01, inkOn, tone, useGraphic } from "./kit";

const MONO = '"Geist Mono", ui-monospace, Menlo, monospace';
const SANS = "Geist, ui-sans-serif, system-ui, sans-serif";

/** Interfaces have their own light and dark, independent of the look, because that is how people know them. */
const MODES = {
  dark: { page: "#15171C", bar: "#1E2127", line: "#2C3038", text: "#EEF1F6", muted: "#8C93A1", field: "#111317" },
  light: { page: "#FFFFFF", bar: "#F1F2F5", line: "#DFE2E8", text: "#14161B", muted: "#6C7382", field: "#FFFFFF" },
} as const;
const MODE = [["dark", "Dark"], ["light", "Light"]] as const;
const inMode = (mode: keyof typeof MODES, textIn: (auto: string, share?: number) => string) => ({ ...MODES[mode], text: textIn(MODES[mode].text), muted: textIn(MODES[mode].muted, 0.62) });

function Window({ width, mode, title, children, angle = 0 }: { width: number; mode: keyof typeof MODES; title: ReactNode; children: ReactNode; angle?: number }) {
  const { pop, exit, u, textIn } = useGraphic();
  const c = inMode(mode, textIn);
  const enter = pop();
  return (
    <div style={{ width: u(width), maxWidth: "100%", borderRadius: u(20), overflow: "hidden", background: c.page, boxShadow: `0 ${u(50)}px ${u(120)}px rgba(0,0,0,0.5), 0 0 0 ${u(1.5)}px ${mode === "dark" ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)"}`, opacity: clamp01(enter * 1.6) * (1 - exit), transform: `perspective(${u(2200)}px) rotateX(${(1 - enter) * 24 + exit * -10}deg) rotateY(${angle}deg) translateY(${u((1 - enter) * 90)}px)` }}>
      <div style={{ display: "flex", alignItems: "center", gap: u(18), height: u(66), padding: `0 ${u(22)}px`, background: c.bar, borderBottom: `${u(1.5)}px solid ${c.line}` }}>
        <div style={{ display: "flex", gap: u(10) }}>{["#FF5F57", "#FEBC2E", "#28C840"].map((dot) => <span key={dot} style={{ width: u(15), height: u(15), borderRadius: "50%", background: dot }} />)}</div>
        {title}
      </div>
      {children}
    </div>
  );
}
/** Text typed at a steady pace, with a caret that blinks once it is done. */
function useTyped(text: string, from: number, perSecond: number) {
  const { seconds } = useGraphic();
  const count = Math.floor(clamp01((seconds - from) / Math.max(0.01, text.length / perSecond)) * text.length + 0.0001);
  const typing = seconds >= from && count < text.length;
  return { shown: text.slice(0, count), rest: text.slice(count), done: count >= text.length, caret: typing || Math.floor(seconds * 2) % 2 === 0 };
}
const Caret = ({ on, color, width }: { on: boolean; color: string; width: number }) => <span style={{ display: "inline-block", width, height: "1.05em", marginBottom: "-0.18em", background: color, opacity: on ? 1 : 0 }} />;

export const browser = define({
  name: "Browser",
  category: "Mockups",
  seconds: 5,
  layout: "free",
  fields: {
    url: field.text("Address", "example.com", { max: 80 }),
    title: field.text("Headline", "Your page, right here", { max: 80 }),
    note: field.text("Text", "A line about what people will find.", { long: true, max: 160 }),
    image: field.image("Picture instead"),
    width: field.number("Width", 1080, 400, 1800, 10),
    mode: field.choice("Mode", "light", MODE),
    color: field.color("Button colour", "accent"),
  },
  Component: ({ url, title, note, image, width, mode, color }) => {
    const { u, ramp, palette, heading, seconds, textIn } = useGraphic();
    const c = inMode(mode, textIn);
    const typed = useTyped(url, 0.35, 24);
    const loaded = 0.35 + url.length / 24 + 0.15;
    const bar = ramp(loaded - 0.1, loaded + 0.45, "smooth");
    const show = (delay: number) => ({ opacity: ramp(loaded + delay, loaded + delay + 0.35), transform: `translateY(${u((1 - ramp(loaded + delay, loaded + delay + 0.35)) * 20)}px)` });
    return (
      <Window width={width} mode={mode} title={
        <div style={{ position: "relative", flex: 1, height: u(42), borderRadius: u(21), background: c.field, border: `${u(1.5)}px solid ${c.line}`, display: "flex", alignItems: "center", padding: `0 ${u(20)}px`, fontFamily: SANS, fontSize: u(22), color: c.text, overflow: "hidden", whiteSpace: "nowrap" }}>
          {typed.shown || <span style={{ color: c.muted }}>Search or enter address</span>}
          {typed.done ? null : <Caret on={typed.caret} color={c.text} width={u(2.5)} />}
        </div>
      }>
        <div style={{ position: "relative", height: u(width * 0.5), background: c.page }}>
          <div style={{ position: "absolute", left: 0, top: 0, height: u(5), width: `${bar * 100}%`, background: tone(palette, color), opacity: bar < 1 && seconds > loaded - 0.1 ? 1 : 0 }} />
          {image ? (
            <Img alt="" src={image} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 0", ...show(0) }} />
          ) : (
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: u(22), padding: u(50) }}>
              <div style={{ ...heading, color: c.text, fontSize: u(width * 0.062), lineHeight: 1.08, ...show(0.05) }}>{title}</div>
              {note ? <div style={{ fontFamily: SANS, color: c.muted, fontSize: u(width * 0.026), lineHeight: 1.35, maxWidth: "80%", ...show(0.15) }}>{note}</div> : null}
              <div style={{ width: u(width * 0.19), height: u(width * 0.05), borderRadius: u(width * 0.025), background: tone(palette, color), ...show(0.25) }} />
            </div>
          )}
        </div>
      </Window>
    );
  },
});

const KEYWORDS = /^(const|let|var|function|return|if|else|for|while|import|from|export|default|class|new|await|async|def|print|in|and|or|not|SELECT|FROM|WHERE)$/;
/** Enough colouring to read as code in any common language. Not a parser. */
function paint(line: string, c: { text: string; muted: string }, light: boolean): ReactNode[] {
  const hue = light ? { string: "#0B7A4B", tag: "#C0264F", key: "#7A3EC8", number: "#B45309" } : { string: "#9BE7A5", tag: "#FF8FA8", key: "#C9A7FF", number: "#FFC979" };
  if (/^\s*(\/\/|#|<!--)/.test(line)) return [<span key="c" style={{ color: c.muted }}>{line}</span>];
  return line.split(/("[^"]*"|'[^']*'|`[^`]*`|<\/?[\w-]+|\/?>|\b[\w$]+\b)/).map((part, i) => {
    const color = /^["'`]/.test(part) ? hue.string : /^(<\/?[\w-]+|\/?>)$/.test(part) ? hue.tag : KEYWORDS.test(part) ? hue.key : /^\d+$/.test(part) ? hue.number : undefined;
    return <span key={i} style={{ color }}>{part}</span>;
  });
}

export const code = define({
  name: "Code",
  category: "Mockups",
  seconds: 6,
  layout: "free",
  fields: {
    file: field.text("File name", "index.html", { max: 40 }),
    code: field.text("Code", '<img src="photo.jpg">\n<script src="app.js"></script>', { long: true, max: 900 }),
    highlight: field.number("Highlight line", 0, 0, 40, 1),
    speed: field.number("Letters a second", 34, 4, 200, 1),
    width: field.number("Width", 1040, 400, 1800, 10),
    size: field.number("Text size", 34, 16, 70, 1),
    mode: field.choice("Mode", "dark", MODE),
    numbers: field.toggle("Line numbers", true),
    color: field.color("Highlight colour", "accent"),
  },
  Component: ({ file, code: source, highlight, speed, width, size, mode, numbers, color }) => {
    const { u, palette, ramp, length, textIn } = useGraphic();
    const c = inMode(mode, textIn);
    // Long listings type faster, so they always finish with time left to read them.
    const rate = Math.max(speed, source.length / Math.max(1, length * 0.6));
    const typed = useTyped(source, 0.35, rate);
    const lines = source.split("\n");
    const shown = typed.shown.split("\n");
    const lit = ramp(0.35 + source.length / rate + 0.1, 0.35 + source.length / rate + 0.5, "smooth");
    const ink = tone(palette, color);
    return (
      <Window width={width} mode={mode} title={<span style={{ fontFamily: MONO, fontSize: u(22), color: c.muted }}>{file}</span>}>
        <div style={{ padding: `${u(26)}px 0 ${u(32)}px`, fontFamily: MONO, fontSize: u(size), lineHeight: 1.62, color: c.text }}>
          {lines.map((_, i) => {
            const on = highlight === i + 1;
            const current = i === shown.length - 1;
            return (
              <div key={i} style={{ position: "relative", display: "flex", padding: `0 ${u(30)}px`, opacity: highlight > 0 && !on ? 1 - lit * 0.6 : 1 }}>
                {on ? <div style={{ position: "absolute", inset: 0, background: alpha(ink, 0.22), borderLeft: `${u(6)}px solid ${ink}`, transform: `scaleX(${lit})`, transformOrigin: "0 50%" }} /> : null}
                {numbers ? <span style={{ width: u(size * 1.7), flexShrink: 0, color: c.muted, opacity: 0.6 }}>{i + 1}</span> : null}
                <span style={{ position: "relative", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{shown[i] === undefined ? "\u200b" : paint(shown[i], c, mode === "light")}{current ? <Caret on={typed.caret} color={ink} width={u(size * 0.09)} /> : null}</span>
              </div>
            );
          })}
        </div>
      </Window>
    );
  },
});

export const terminal = define({
  name: "Terminal",
  category: "Mockups",
  seconds: 5,
  layout: "free",
  fields: {
    command: field.text("Command", "npm run build", { max: 120 }),
    output: field.list("Output", ["Compiled successfully", "42 pages ready"], 8, "Line"),
    prompt: field.text("Prompt", "~", { max: 20 }),
    width: field.number("Width", 980, 400, 1800, 10),
    size: field.number("Text size", 34, 16, 70, 1),
    color: field.color("Colour", "accent"),
  },
  Component: ({ command, output, prompt, width, size, color }) => {
    const { u, palette, seconds, textIn } = useGraphic();
    const typed = useTyped(command, 0.4, 20);
    const ran = 0.4 + command.length / 20 + 0.35;
    const ink = tone(palette, color);
    const c = inMode("dark", textIn);
    return (
      <Window width={width} mode="dark" title={<span style={{ fontFamily: MONO, fontSize: u(22), color: c.muted }}>Terminal</span>}>
        <div style={{ padding: `${u(28)}px ${u(32)}px ${u(34)}px`, minHeight: u(size * 1.6 * (output.length + 1)), fontFamily: MONO, fontSize: u(size), lineHeight: 1.6, color: c.text }}>
          <div><span style={{ color: ink }}>{prompt} $ </span>{typed.shown}{seconds < ran ? <Caret on={typed.caret} color={c.text} width={u(size * 0.5)} /> : null}</div>
          {output.map((line, i) => seconds > ran + i * 0.28 ? <div key={i} style={{ color: c.muted }}><span style={{ color: "#28C840" }}>✓ </span>{line}</div> : null)}
        </div>
      </Window>
    );
  },
});

export const searchBar = define({
  name: "Search bar",
  category: "Mockups",
  seconds: 4.5,
  layout: "free",
  fields: {
    query: field.text("Search for", "why do videos need captions", { max: 80 }),
    results: field.list("Suggestions", ["why do videos need captions on mobile", "do captions increase watch time"], 5, "Suggestion"),
    width: field.number("Width", 1100, 400, 1800, 10),
    mode: field.choice("Mode", "light", MODE),
    color: field.color("Colour", "accent"),
  },
  Component: ({ query, results, width, mode, color }) => {
    const { u, palette, pop, exit, ramp, textIn } = useGraphic();
    const c = inMode(mode, textIn);
    const enter = pop();
    const typed = useTyped(query, 0.4, 18);
    const list = results.filter(Boolean);
    const open = 0.4 + (query.length / 18) * 0.55;
    const size = width * 0.036;
    return (
      <div style={{ width: u(width), maxWidth: "100%", borderRadius: u(width * 0.042), background: c.page, color: c.text, fontFamily: SANS, fontSize: u(size), overflow: "hidden", boxShadow: `0 ${u(36)}px ${u(100)}px rgba(0,0,0,0.42)`, opacity: clamp01(enter * 1.6) * (1 - exit), transform: `scale(${0.86 + enter * 0.14})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: u(size * 0.6), padding: `${u(size * 0.75)}px ${u(size)}px` }}>
          <svg viewBox="0 0 24 24" style={{ width: u(size * 1.15), height: u(size * 1.15), flexShrink: 0 }} fill="none" stroke={tone(palette, color)} strokeWidth={2.6} strokeLinecap="round"><circle cx={10.5} cy={10.5} r={7} /><path d="M16 16L21 21" /></svg>
          <span>{typed.shown}<Caret on={typed.caret} color={c.text} width={u(3)} /></span>
        </div>
        {list.map((text, i) => {
          const t = ramp(open + i * 0.12, open + i * 0.12 + 0.3, "snappy");
          return t > 0 ? <div key={i} style={{ height: u(size * 1.75 * t), overflow: "hidden", borderTop: `${u(1.5)}px solid ${c.line}`, opacity: t }}><div style={{ padding: `${u(size * 0.42)}px ${u(size)}px`, color: c.muted, fontSize: u(size * 0.8), whiteSpace: "nowrap" }}>{text}</div></div> : null;
        })}
      </div>
    );
  },
});

export const notifications = define({
  name: "Notifications",
  category: "Mockups",
  seconds: 4.5,
  layout: "free",
  fields: {
    app: field.text("App", "Messages", { max: 30 }),
    items: field.list("Notifications, as “who: what”", ["Sam: Did you see this?", "Priya: This is huge", "Dan: Call me now"], 6, "Notification"),
    gap: field.number("Time between", 0.55, 0.1, 2, 0.05, "s"),
    width: field.number("Width", 720, 300, 1400, 10),
    mode: field.choice("Mode", "light", MODE),
    color: field.color("Icon colour", "accent"),
  },
  Component: ({ app, items, gap, width, mode, color }) => {
    const { u, palette, pop, exit, textIn } = useGraphic();
    const c = inMode(mode, textIn);
    const list = items.filter(Boolean);
    const s = width / 720;
    return (
      <div style={{ position: "relative", width: u(width), height: u(158 * s * list.length), opacity: 1 - exit }}>
        {list.map((item, i) => {
          const at = item.indexOf(":");
          const [who, what] = at === -1 ? ["", item] : [item.slice(0, at), item.slice(at + 1).trim()];
          const t = pop(0.05 + i * gap, { damping: 15 });
          // Each new one pushes the older ones down.
          const push = list.slice(i + 1).reduce((sum, _, k) => sum + clamp01(pop(0.05 + (i + 1 + k) * gap, { damping: 15 })), 0);
          return (
            <div key={i} style={{ position: "absolute", left: 0, right: 0, top: 0, display: "flex", gap: u(20 * s), alignItems: "center", padding: u(20 * s), height: u(140 * s), boxSizing: "border-box", borderRadius: u(34 * s), background: alpha(c.page, 0.93), boxShadow: `0 ${u(16)}px ${u(44)}px rgba(0,0,0,0.3)`, fontFamily: SANS, color: c.text, opacity: clamp01(t * 1.8), transform: `translateY(${u(push * 156 * s - (1 - t) * 90)}px) scale(${0.9 + clamp01(t) * 0.1})` }}>
              <div style={{ width: u(84 * s), height: u(84 * s), flexShrink: 0, borderRadius: u(22 * s), background: tone(palette, color), display: "flex", alignItems: "center", justifyContent: "center" }}>
                <svg viewBox="0 0 24 24" style={{ width: "54%" }} fill={inkOn(palette, color)}><path d="M12 3C6.5 3 2 6.6 2 11c0 2.500 1.500 4.800 3.900 6.200L5 21l4.300-2.200c.9.200 1.800.3 2.700.3 5.500 0 10-3.600 10-8.100S17.500 3 12 3Z" /></svg>
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: u(22 * s), color: c.muted }}><span>{app}</span><span>now</span></div>
                {who ? <div style={{ fontSize: u(28 * s), fontWeight: 600, lineHeight: 1.25 }}>{who}</div> : null}
                <div style={{ fontSize: u(27 * s), lineHeight: 1.25, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{what}</div>
              </div>
            </div>
          );
        })}
      </div>
    );
  },
});

export const chat = define({
  name: "Chat",
  category: "Mockups",
  seconds: 6,
  layout: "card",
  fields: {
    name: field.text("Chat with", "Alex", { max: 40 }),
    lines: field.list("Messages. Start yours with “>”", ["Is it live yet?", "> Two more minutes", "You said that an hour ago", "> It’s live!"], 8, "Message"),
    gap: field.number("Time between", 0.95, 0.2, 3, 0.05, "s"),
    mode: field.choice("Mode", "light", MODE),
    color: field.color("Your bubbles", "accent"),
  },
  Component: ({ name, lines, gap, mode, color }) => {
    const { u, palette, pop, exit, seconds, textIn } = useGraphic();
    const c = inMode(mode, textIn);
    const enter = pop();
    const list = lines.filter(Boolean);
    return (
      <div style={{ width: u(620), maxWidth: "100%", borderRadius: u(38), overflow: "hidden", background: c.page, fontFamily: SANS, color: c.text, boxShadow: `0 ${u(40)}px ${u(110)}px rgba(0,0,0,0.45)`, opacity: clamp01(enter * 1.6) * (1 - exit), transform: `translateY(${u((1 - enter) * 80)}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: u(16), padding: `${u(18)}px ${u(26)}px`, borderBottom: `${u(1.5)}px solid ${c.line}`, background: c.bar }}>
          <div style={{ width: u(54), height: u(54), borderRadius: "50%", background: tone(palette, color), color: inkOn(palette, color), display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: u(26) }}>{name.charAt(0).toUpperCase()}</div>
          <span style={{ fontSize: u(28), fontWeight: 600 }}>{name}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: u(12), padding: `${u(24)}px ${u(24)}px ${u(30)}px`, minHeight: u(list.length * 74) }}>
          {list.map((line, i) => {
            const mine = line.startsWith(">");
            const text = mine ? line.slice(1).trim() : line;
            const start = 0.35 + i * gap;
            if (seconds < start - 0.45) return null;
            const typing = seconds < start && !mine;
            if (seconds < start && mine) return null;
            const t = pop(typing ? start - 0.45 : start, { damping: 14 });
            return (
              <div key={`${i}${typing}`} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "80%", padding: `${u(15)}px ${u(24)}px`, borderRadius: u(28), [mine ? "borderBottomRightRadius" : "borderBottomLeftRadius"]: u(7), background: mine ? tone(palette, color) : c.bar, color: mine ? inkOn(palette, color) : c.text, fontSize: u(29), lineHeight: 1.3, transform: `scale(${0.7 + t * 0.3})`, transformOrigin: mine ? "100% 100%" : "0 100%", opacity: clamp01(t * 2) }}>
                {typing ? [0, 1, 2].map((dot) => <span key={dot} style={{ display: "inline-block", width: u(11), height: u(11), margin: `0 ${u(4)}px`, borderRadius: "50%", background: c.muted, transform: `translateY(${u(-Math.max(0, Math.sin(seconds * 9 - dot)) * 8)}px)` }} />) : text}
              </div>
            );
          })}
        </div>
      </div>
    );
  },
});

export const cursorClick = define({
  name: "Click",
  category: "Mockups",
  seconds: 3,
  layout: "free",
  fields: {
    label: field.text("Button", "Try it now", { max: 40 }),
    done: field.text("After the click", "", { max: 40 }),
    size: field.number("Size", 64, 20, 160, 2),
    round: field.number("Corners", 1, 0, 1, 0.05),
    color: field.color("Colour", "accent"),
  },
  Component: ({ label, done, size, round, color }) => {
    const { u, palette, pop, exit, ramp, seconds, textIn } = useGraphic();
    const enter = pop();
    const travel = ramp(0.35, 1.1, "smooth");
    const press = Math.exp(-(((seconds - 1.2) * 9) ** 2));
    const wave = ramp(1.2, 1.9, "ease_out");
    const clicked = seconds > 1.2;
    return (
      <div style={{ position: "relative", opacity: 1 - exit }}>
        <div style={{ position: "relative", overflow: "hidden", fontFamily: SANS, fontWeight: 600, fontSize: u(size), lineHeight: 1, padding: `${u(size * 0.62)}px ${u(size * 1.15)}px`, borderRadius: u(size * 1.15 * round), color: textIn(inkOn(palette, color)), background: tone(palette, color), transform: `scale(${Math.max(0, enter) * (1 - press * 0.08)})`, boxShadow: `0 ${u(18)}px ${u(50)}px rgba(0,0,0,0.35)` }}>
          {clicked && done ? done : label}
          {wave > 0 && wave < 1 ? <span style={{ position: "absolute", left: "62%", top: "60%", width: "160%", aspectRatio: "1", borderRadius: "50%", background: "#fff", opacity: (1 - wave) * 0.45, transform: `translate(-50%, -50%) scale(${wave})` }} /> : null}
        </div>
        <svg viewBox="0 0 24 24" style={{ position: "absolute", left: "62%", top: "60%", width: u(size * 1.5), height: u(size * 1.5), overflow: "visible", opacity: clamp01(travel * 5), transform: `translate(${u((1 - travel) * 420)}px, ${u((1 - travel) * 300)}px) scale(${1 - press * 0.16})`, transformOrigin: "10% 10%", filter: `drop-shadow(0 ${u(6)}px ${u(8)}px rgba(0,0,0,0.4))` }}>
          <path d="M4 2L20 11.500L12.500 13.200L9 20.500Z" fill="#fff" stroke="#111" strokeWidth={1.4} strokeLinejoin="round" />
        </svg>
      </div>
    );
  },
});

export const phone = define({
  name: "Phone",
  category: "Mockups",
  seconds: 5,
  layout: "card",
  fields: {
    image: field.image("Screenshot"),
    title: field.text("Text without a picture", "Your app", { max: 40 }),
    scroll: field.number("Scroll", 0.3, 0, 1, 0.05),
    tilt: field.number("Turn", -14, -40, 40, 1, "°"),
    height: field.number("Height", 860, 300, 1040, 10),
    color: field.color("Screen colour", "accent"),
  },
  Component: ({ image, title, scroll, tilt, height, color }) => {
    const { u, palette, pop, exit, progress, heading, seconds, textIn } = useGraphic();
    const enter = pop();
    const w = height * 0.49;
    return (
      <div style={{ width: u(w), height: u(height), padding: u(height * 0.013), boxSizing: "border-box", borderRadius: u(height * 0.075), background: "#0B0C0F", boxShadow: `0 ${u(50)}px ${u(120)}px rgba(0,0,0,0.5), inset 0 0 0 ${u(3)}px #3A3E48`, opacity: clamp01(enter * 1.6) * (1 - exit), transform: `perspective(${u(1800)}px) translateY(${u((1 - enter) * 240 + Math.sin(seconds * 1.4) * 8)}px) rotateY(${tilt + (1 - enter) * 50}deg) rotateX(4deg)` }}>
        <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", borderRadius: u(height * 0.063), background: `linear-gradient(160deg, ${tone(palette, color)}, ${palette.background})` }}>
          {image ? <Img alt="" src={image} style={{ position: "absolute", left: 0, top: 0, width: "100%", minHeight: "100%", objectFit: "cover", transform: `translateY(${-ease("smooth", progress) * scroll * 40}%)` }} /> : <div style={{ ...heading, position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "12%", color: textIn(inkOn(palette, color)), fontSize: u(height * 0.062), lineHeight: 1.1 }}>{title}</div>}
          <div style={{ position: "absolute", left: "50%", top: "1.8%", width: "31%", height: "3.6%", marginLeft: "-15.500%", borderRadius: u(40), background: "#0B0C0F" }} />
        </div>
      </div>
    );
  },
});

export const post = define({
  name: "Post",
  category: "Mockups",
  seconds: 5,
  layout: "card",
  fields: {
    name: field.text("Name", "Your name", { max: 40 }),
    handle: field.text("Handle", "@yourname", { max: 40 }),
    text: field.text("Post", "The thing nobody tells you about shipping on a Friday.", { long: true, max: 280 }),
    image: field.image("Portrait"),
    likes: field.number("Likes", 1240, 0, 1000000, 1),
    replies: field.number("Replies", 86, 0, 1000000, 1),
    mode: field.choice("Mode", "dark", MODE),
    color: field.color("Heart colour", "#F91880"),
  },
  Component: ({ name, handle, text, image, likes, replies, mode, color }) => {
    const { u, palette, pop, exit, ramp, textIn } = useGraphic();
    const c = inMode(mode, textIn);
    const enter = pop();
    const count = ramp(0.7, 2.6, "ease_out");
    const beat = pop(0.7, { damping: 8, stiffness: 240 });
    const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : Math.round(n).toLocaleString("en-US"));
    return (
      <div style={{ width: u(760), maxWidth: "100%", boxSizing: "border-box", padding: u(34), borderRadius: u(30), background: c.page, color: c.text, fontFamily: SANS, boxShadow: `0 ${u(40)}px ${u(110)}px rgba(0,0,0,0.45), 0 0 0 ${u(1.5)}px ${c.line}`, opacity: clamp01(enter * 1.6) * (1 - exit), transform: `translateY(${u((1 - enter) * 70)}px) scale(${0.95 + enter * 0.05})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: u(18) }}>
          {image ? <Img alt="" src={image} style={{ width: u(72), height: u(72), borderRadius: "50%", objectFit: "cover" }} /> : <div style={{ width: u(72), height: u(72), borderRadius: "50%", background: palette.accent, color: palette.onAccent, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: u(32) }}>{name.charAt(0).toUpperCase()}</div>}
          <div><div style={{ fontWeight: 600, fontSize: u(30), lineHeight: 1.2 }}>{name}</div><div style={{ color: c.muted, fontSize: u(25) }}>{handle}</div></div>
        </div>
        <div style={{ fontSize: u(38), lineHeight: 1.35, margin: `${u(24)}px 0 ${u(26)}px`, textWrap: "pretty" }}>{text}</div>
        <div style={{ display: "flex", gap: u(44), paddingTop: u(20), borderTop: `${u(1.5)}px solid ${c.line}`, fontSize: u(28), color: c.muted }}>
          <span style={{ display: "flex", alignItems: "center", gap: u(12), color: tone(palette, color) }}>
            <svg viewBox="0 0 24 24" style={{ width: u(34), height: u(34), transform: `scale(${0.4 + beat * 0.6})` }} fill="currentColor"><path d="M12 21s-8.500-5.300-8.500-11.400C3.500 6.500 5.800 4.500 8.300 4.500c1.500 0 2.900.8 3.700 2 .8-1.200 2.200-2 3.700-2 2.500 0 4.800 2 4.800 5.100C20.500 15.700 12 21 12 21Z" /></svg>
            {short(likes * count)}
          </span>
          <span>{short(replies * count)} replies</span>
        </div>
      </div>
    );
  },
});
