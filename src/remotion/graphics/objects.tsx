import { useMemo } from "react";
import { ease } from "../../lib/edl/animate";
import { typeface } from "../typefaces";
import { define, field } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useGraphic, useSurface } from "./kit";
import { Art, fit, hue, mix, Pane, smoothPath, written } from "./material";
import { qrMatrix } from "./qr";
import { paperGrain } from "./sketch";

/** Things people use every day: mail, calls, players, tickets, receipts, maps. */

const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;
const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${two(seconds % 60)}`;
const pair = (line: string): [string, string] => {
  const at = line.indexOf(":");
  return at === -1 ? [line.trim(), ""] : [line.slice(0, at).trim(), line.slice(at + 1).trim()];
};

export const email = define({
  name: "Email",
  category: "Mockups",
  seconds: 6,
  layout: "free",
  fields: {
    from: field.text("From", "Maya Chen", { max: 40 }),
    subject: field.text("Subject", "We would love to have you on", { max: 80 }),
    text: field.text("Message", "I heard last week’s episode twice. Could we record something together this month?", { long: true, max: 320 }),
    reply: field.text("Your reply", "Yes. Thursday?", { max: 120 }),
    opens: field.toggle("Arrives as a notice first", true),
    width: field.number("Width", 1080, 480, 1600, 10),
    color: field.color("Colour", "accent"),
  },
  Component: ({ from, subject, text, reply, opens, width, color }) => {
    const { seconds, length, exit, u, palette, heading, body, portrait } = useGraphic();
    const surface = useSurface();
    const paint = tone(palette, color);
    const born = ease("swift", seconds / 0.7);
    const open = opens ? ease("glide", (seconds - 1.1) / 0.8) : 1;
    const start = opens ? 1.7 : 0.5;
    const typed = clamp01((seconds - start - 1.3) / Math.max(0.5, Math.min(reply.length * 0.05, length - start - 2.6)));
    const sent = ease("ease_in", (seconds - (length - 0.95)) / 0.35);
    return (
      <div style={{ ...surface, width: u(fit(width, portrait)), boxSizing: "border-box", overflow: "hidden", opacity: clamp01(born * 2) * (1 - exit), transform: `translateY(${u((1 - born) * 140)}px) scale(${(0.9 + open * 0.1).toFixed(4)})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: u(24), padding: `${u(32)}px ${u(40)}px` }}>
          <span style={{ width: u(84), height: u(84), flexShrink: 0, borderRadius: "50%", display: "grid", placeItems: "center", background: `linear-gradient(140deg, ${hue(paint, 30)}, ${paint})`, color: inkOn(palette, color), ...heading, fontSize: u(42), lineHeight: 1 }}>{from.trim().charAt(0).toUpperCase()}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "flex", justifyContent: "space-between", gap: u(20) }}><span style={{ ...heading, fontSize: u(38), lineHeight: 1.15, textTransform: "none" }}>{from}</span><span style={{ ...body, fontSize: u(26), whiteSpace: "nowrap" }}>now</span></span>
            <span style={{ ...body, color: palette.text, display: "block", fontSize: u(32), lineHeight: 1.25, marginTop: u(6) }}>{subject}</span>
          </span>
        </div>
        <div style={{ display: "grid", gridTemplateRows: `${clamp01(open).toFixed(4)}fr` }}>
          <div style={{ overflow: "hidden", minHeight: 0 }}>
            <div style={{ borderTop: `${u(2)}px solid ${palette.track}`, padding: `${u(34)}px ${u(40)}px ${u(38)}px` }}>
              <div style={{ ...body, color: palette.text, fontSize: u(34), lineHeight: 1.45, opacity: ease("ease_out", (seconds - start + 0.2) / 0.5) }}>{text}</div>
              {reply ? (
                <div style={{ display: "flex", alignItems: "center", gap: u(18), marginTop: u(34), padding: u(12), paddingLeft: u(28), borderRadius: u(50), background: alpha(palette.text, 0.07), opacity: ease("ease_out", (seconds - start - 0.7) / 0.4) }}>
                  <span style={{ ...body, color: palette.text, flex: 1, fontSize: u(32), lineHeight: 1.3 }}>{reply.slice(0, Math.round(reply.length * typed))}<span style={{ display: "inline-block", width: u(3), height: u(36), marginLeft: u(3), verticalAlign: "-0.18em", background: paint, opacity: typed > 0 && typed < 1 ? 1 : seconds % 1 < 0.55 ? 1 : 0 }} /></span>
                  <span style={{ ...heading, textTransform: "none", padding: `${u(14)}px ${u(32)}px`, borderRadius: u(40), background: paint, color: inkOn(palette, color), fontSize: u(30), lineHeight: 1.2, transform: `scale(${(1 - Math.sin(clamp01(sent) * Math.PI) * 0.1).toFixed(3)})` }}>{sent >= 1 ? "Sent" : "Send"}</span>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    );
  },
});

export const videoPlayer = define({
  name: "Video player",
  category: "Mockups",
  seconds: 6,
  layout: "free",
  fields: {
    title: field.text("Title", "How the web went cross-origin", { max: 90 }),
    channel: field.text("Channel", "HTTP 203", { max: 40 }),
    views: field.text("Under it", "184K views, 2 days ago", { max: 50 }),
    image: field.image("Picture"),
    minutes: field.number("Length", 24, 1, 240, 1, "min"),
    from: field.number("Starts at", 12, 0, 100, 1, "%"),
    to: field.number("Plays to", 64, 0, 100, 1, "%"),
    width: field.number("Width", 1240, 480, 1800, 10),
    color: field.color("Bar", "#FF2D2D"),
  },
  Component: ({ title, channel, views, image, minutes: long, from, to, width, color }) => {
    const { seconds, length, exit, u, palette, heading, body, portrait, textIn } = useGraphic();
    const paint = tone(palette, color);
    const born = ease("swift", seconds / 0.9);
    const press = clamp01((seconds - 0.85) / 0.25);
    const at = (from + (to - from) * ease("smooth", (seconds - 1.2) / Math.max(1, length - 2))) / 100;
    const total = long * 60;
    return (
      <div style={{ width: u(fit(width, portrait)), opacity: clamp01(born * 2) * (1 - exit), transform: `translateY(${u((1 - born) * 120)}px) perspective(${u(2000)}px) rotateX(${((1 - born) * 18).toFixed(2)}deg)` }}>
        <div style={{ position: "relative", aspectRatio: "16 / 9", borderRadius: u(28), overflow: "hidden", background: "#000", boxShadow: `0 ${u(50)}px ${u(130)}px rgba(0,0,0,0.6)` }}>
          <span style={{ position: "absolute", inset: 0, transform: `scale(${(1.02 + seconds * 0.006).toFixed(4)})` }}><Art src={image} colors={[tone(palette, "accent"), "#1D4ED8", "#F97316"]} seed={6} /></span>
          <span style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 58%, rgba(0,0,0,0.72))" }} />
          <span style={{ position: "absolute", left: "50%", top: "50%", width: u(140), height: u(140), margin: `${u(-70)}px 0 0 ${u(-70)}px`, borderRadius: "50%", background: "rgba(10,11,14,0.72)", display: "grid", placeItems: "center", opacity: 1 - press, transform: `scale(${(1 + press * 0.7 - Math.sin(clamp01((seconds - 0.7) / 0.18) * Math.PI) * 0.12).toFixed(3)})` }}><svg viewBox="0 0 24 24" style={{ width: u(66), marginLeft: u(8) }}><path d="M6 3.5L20 12L6 20.5Z" fill="#fff" stroke="#fff" strokeWidth={2} strokeLinejoin="round" /></svg></span>
          <span style={{ position: "absolute", left: u(34), right: u(34), bottom: u(28), display: "flex", alignItems: "center", gap: u(22), ...typeface("geist", 500), color: textIn("#fff"), fontSize: u(27) }}>
            <svg viewBox="0 0 24 24" style={{ width: u(34) }}>{press < 1 ? <path d="M6 4L20 12L6 20Z" fill="#fff" /> : <path d="M6 4H10V20H6ZM14 4H18V20H14Z" fill="#fff" />}</svg>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{minutes(total * at)} / {minutes(total)}</span>
            <span style={{ position: "relative", flex: 1, height: u(9), borderRadius: u(9), background: "rgba(255,255,255,0.3)" }}><span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${(at * 100).toFixed(2)}%`, borderRadius: u(9), background: paint }} /><span style={{ position: "absolute", left: `${(at * 100).toFixed(2)}%`, top: "50%", width: u(26), height: u(26), margin: `${u(-13)}px 0 0 ${u(-13)}px`, borderRadius: "50%", background: paint }} /></span>
          </span>
        </div>
        <div style={{ position: "relative", marginTop: u(28), padding: `0 ${u(8)}px`, textShadow: `0 ${u(2)}px ${u(18)}px rgba(0,0,0,0.6)`, opacity: ease("ease_out", (seconds - 0.4) / 0.5) }}>
          <div style={{ ...heading, color: textIn("#fff"), fontSize: u(48), lineHeight: 1.12, textTransform: "none", textWrap: "initial" }}>{title}</div>
          <div style={{ ...body, color: textIn("rgba(255,255,255,0.8)"), fontSize: u(29), marginTop: u(12) }}>{[channel, views].filter(Boolean).join("  ·  ")}</div>
        </div>
      </div>
    );
  },
});

export const incomingCall = define({
  name: "Incoming call",
  category: "Mockups",
  seconds: 5,
  layout: "free",
  fields: {
    name: field.text("Name", "Future you", { max: 30 }),
    detail: field.text("Detail", "Incoming call", { max: 40 }),
    image: field.image("Picture"),
    answer: field.choice("What happens", "accept", [["accept", "Answered"], ["decline", "Declined"], ["ring", "Keeps ringing"]]),
    at: field.number("Pressed at", 3, 0.6, 12, 0.1, "s"),
    tint: field.choice("Glass", "dark", [["dark", "Smoked"], ["clear", "Clear"], ["light", "Milk"]]),
    width: field.number("Width", 620, 380, 1000, 10),
  },
  Component: ({ name, detail, image, answer, at, tint, width }) => {
    const { seconds, exit, u, heading, body, palette, textIn } = useGraphic();
    const born = ease("spring", seconds / 0.9);
    const done = answer !== "ring" && seconds > at;
    const press = answer === "ring" ? 0 : Math.sin(clamp01((seconds - at + 0.12) / 0.3) * Math.PI);
    const ink = textIn(tint === "light" ? "#0D0F14" : "#fff");
    const buzz = done ? 0 : Math.sin(seconds * 58) * (seconds % 1.6 < 0.75 ? 1 : 0);
    const talk = Math.max(0, seconds - at);
    const button = (kind: "decline" | "accept") => {
      const on = answer === kind;
      // Once answered there is only one thing left to do, and that is to hang up.
      const hidden = done && (kind === "accept" || answer === "decline");
      return (
        <span style={{ display: "grid", justifyItems: "center", gap: u(14), opacity: hidden ? Math.max(0, 1 - talk * 5) : 1 }}>
          <span style={{ width: u(116), height: u(116), borderRadius: "50%", display: "grid", placeItems: "center", background: kind === "accept" ? "#30C759" : "#FF3B30", transform: `scale(${(1 - (on ? press * 0.16 : 0) + (kind === "accept" && !done ? Math.max(0, Math.sin(seconds * 7)) * 0.05 : 0)).toFixed(3)})` }}><svg viewBox="0 0 24 24" style={{ width: u(54), transform: kind === "decline" ? "rotate(135deg)" : undefined }}><path d="M6.6 3.2L9.4 3.6L10.6 8L8.5 9.7C9.5 11.9 12 14.4 14.3 15.5L16 13.4L20.4 14.6L20.8 17.4C20.9 19.3 19.4 20.8 17.5 20.7C10.2 20.2 3.8 13.8 3.3 6.5C3.2 4.6 4.7 3.1 6.6 3.2Z" fill="#fff" /></svg></span>
          <span style={{ ...body, color: ink, fontSize: u(26), opacity: 0.85 }}>{kind === "accept" ? "Accept" : done ? "End" : "Decline"}</span>
        </span>
      );
    };
    return (
      <div style={{ opacity: clamp01(born * 2) * (1 - exit), transform: `translate(${u(buzz * 3)}px, ${u((1 - born) * -160)}px) scale(${(0.8 + Math.min(1.05, born) * 0.2).toFixed(4)})` }}>
        <Pane tint={tint} radius={72} sweep={(seconds - 0.5) / 1.4} style={{ width: u(width), padding: `${u(60)}px ${u(50)}px ${u(48)}px`, textAlign: "center" }}>
          <div style={{ position: "relative", width: u(210), height: u(210), margin: "0 auto" }}>
            {done ? null : [0, 1, 2].map((i) => { const t = (seconds * 0.6 + i / 3) % 1; return <span key={i} style={{ position: "absolute", inset: u(-t * 90), borderRadius: "50%", border: `${u(3)}px solid ${ink}`, opacity: (1 - t) * 0.5 }} />; })}
            <span style={{ position: "absolute", inset: 0, borderRadius: "50%", overflow: "hidden", display: "grid", placeItems: "center" }}><Art src={image} colors={[tone(palette, "accent"), "#7C3AED", "#F59E0B"]} seed={3} style={{ position: "absolute", inset: 0 }} />{image ? null : <span style={{ ...heading, position: "relative", color: textIn("#fff"), fontSize: u(104), lineHeight: 1 }}>{name.trim().charAt(0).toUpperCase()}</span>}</span>
          </div>
          <div style={{ ...heading, color: ink, fontSize: u(60), lineHeight: 1.1, marginTop: u(38), textTransform: "none" }}>{name}</div>
          <div style={{ ...body, color: ink, opacity: 0.75, fontSize: u(32), marginTop: u(12), fontVariantNumeric: "tabular-nums" }}>{done ? (answer === "accept" ? minutes(talk) : "Call declined") : `${detail}${".".repeat(Math.floor(seconds * 2.4) % 4)}`}</div>
          <div style={{ display: "flex", justifyContent: "space-around", marginTop: u(52) }}><span style={{ transform: `translateX(${((done && answer === "accept" ? ease("glide", (talk - 0.1) / 0.5) : 0) * 100).toFixed(1)}%)` }}>{button("decline")}</span><span>{button("accept")}</span></div>
        </Pane>
      </div>
    );
  },
});

export const spreadsheet = define({
  name: "Spreadsheet",
  category: "Mockups",
  seconds: 6,
  layout: "free",
  fields: {
    title: field.text("File name", "Season budget", { max: 40 }),
    head: field.list("Column names", ["Item", "Cost", "Note"], 5, "Column"),
    rows: field.list("Rows, with | between the cells", ["Studio | 420 | two days", "Travel | 180 | by train", "Editing | 0 | done here", "Snacks | 65 | worth it"], 8, "Row"),
    sum: field.toggle("Add up the second column", true),
    pick: field.number("Highlight a row", 3, 0, 8, 1),
    width: field.number("Width", 1240, 500, 1700, 10),
    color: field.color("Colour", "#1F9D61"),
  },
  Component: ({ title, head, rows, sum, pick, width, color }) => {
    const { seconds, exit, u, palette, heading, portrait, textIn } = useGraphic();
    const paint = tone(palette, color);
    const names = head.filter(Boolean);
    const list = rows.filter(Boolean).map((row) => row.split("|").map((cell) => cell.trim()));
    const born = ease("swift", seconds / 0.8);
    const total = list.reduce((t, row) => t + (Number((row[1] ?? "").replace(/[^\d.-]/g, "")) || 0), 0);
    const each = 0.13;
    const ready = 0.5 + list.length * names.length * each * 0.5;
    const added = ease("ease_out", (seconds - ready - 0.35) / 0.7);
    const [line, ink, soft] = ["#D9DCE2", textIn("#15181E"), textIn("#6B7280", 0.62)];
    const cell = { ...typeface("geist", 500), fontSize: u(portrait ? 28 : 31), padding: `${u(16)}px ${u(20)}px`, borderRight: `${u(1.5)}px solid ${line}`, borderBottom: `${u(1.5)}px solid ${line}`, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } as const;
    const grid = { display: "grid", gridTemplateColumns: `${u(64)}px 1.3fr repeat(${Math.max(0, names.length - 1)}, 1fr)` } as const;
    const number = { ...cell, padding: 0, display: "grid", placeItems: "center", background: "#EEF0F3", color: soft, fontSize: u(24) } as const;
    return (
      <div style={{ width: u(fit(width, portrait)), borderRadius: u(22), overflow: "hidden", background: "#fff", color: ink, boxShadow: `0 ${u(50)}px ${u(130)}px rgba(0,0,0,0.5)`, opacity: clamp01(born * 2) * (1 - exit), transform: `translateY(${u((1 - born) * 110)}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: u(18), padding: `${u(20)}px ${u(26)}px`, background: paint, color: textIn("#fff") }}><svg viewBox="0 0 24 24" style={{ width: u(38) }}><path d="M4 3H20V21H4ZM4 9H20M4 15H20M10 3V21" fill="none" stroke="#fff" strokeWidth={2} strokeLinejoin="round" /></svg><span style={{ ...heading, color: textIn("#fff"), fontSize: u(34), lineHeight: 1.2, textTransform: "none" }}>{title}</span></div>
        <div style={{ display: "flex", alignItems: "center", gap: u(20), padding: `${u(13)}px ${u(22)}px`, borderBottom: `${u(1.5)}px solid ${line}`, ...typeface("geist", 500), fontSize: u(27), color: soft }}><span style={{ fontStyle: "italic" }}>fx</span><span style={{ color: ink }}>{sum && added > 0 ? `=SUM(B2:B${list.length + 1})` : ""}</span></div>
        <div style={grid}>
          <span style={number} />{names.map((name, c) => <span key={c} style={{ ...cell, background: "#EEF0F3", fontWeight: 650, textAlign: c === 1 ? "right" : "left" }}>{name}</span>)}
          {list.map((row, r) => {
            const on = pick === r + 1 ? ease("ease_out", (seconds - ready - 0.1) / 0.4) : 0;
            return [<span key={`n${r}`} style={number}>{r + 2}</span>, ...names.map((_, c) => {
              const from = 0.45 + (r * names.length + c) * each * 0.5;
              const word = row[c] ?? "";
              const shown = word.slice(0, Math.round(word.length * clamp01((seconds - from) / 0.26)));
              return <span key={`${r}-${c}`} style={{ ...cell, minHeight: u(portrait ? 66 : 72), textAlign: c === 1 ? "right" : "left", fontVariantNumeric: "tabular-nums", background: on > 0 ? mix("#ffffff", paint, 0.2 * on) : undefined, boxShadow: seconds > from && seconds < from + 0.26 ? `inset 0 0 0 ${u(3.5)}px ${paint}` : undefined }}>{shown}</span>;
            })];
          })}
          {sum ? <><span style={number}>{list.length + 2}</span>{names.map((_, c) => <span key={c} style={{ ...cell, minHeight: u(portrait ? 66 : 72), fontWeight: 700, textAlign: c === 1 ? "right" : "left", fontVariantNumeric: "tabular-nums", boxShadow: c === 1 && added > 0 ? `inset 0 0 0 ${u(4)}px ${paint}` : undefined, gridColumn: c === 0 ? "span 1" : undefined }}>{c === 0 ? "Total" : c === 1 && added > 0 ? written(Math.round(total * added)) : ""}</span>)}</> : null}
        </div>
      </div>
    );
  },
});

export const qrCode = define({
  name: "QR code",
  category: "Social",
  seconds: 6,
  layout: "free",
  fields: {
    link: field.text("Link or text", "https://example.com", { max: 200 }),
    label: field.text("Under it", "Point your camera here", { max: 50 }),
    shape: field.choice("Squares", "round", [["round", "Round"], ["square", "Square"]]),
    build: field.choice("Appears", "wave", [["wave", "From the middle"], ["rain", "At random"], ["whole", "At once"]]),
    size: field.number("Size", 460, 240, 900, 10),
    ink: field.color("Colour", "#0B0C0F"),
    ground: field.color("Ground", "white"),
  },
  Component: ({ link, label, shape, build, size, ink, ground }) => {
    const { seconds, exit, u, palette, heading, textIn } = useGraphic();
    const code = useMemo(() => qrMatrix(link), [link]);
    const born = ease("spring", seconds / 0.8);
    const [dark, light] = [tone(palette, ink), tone(palette, ground)];
    const n = code?.length ?? 21;
    let whole = "";
    const fresh: { d: string; t: number }[] = [];
    code?.forEach((row, r) => row.forEach((on, c) => {
      if (!on) return;
      const late = build === "whole" ? 0 : build === "wave" ? (Math.hypot(r - n / 2, c - n / 2) / n) * 0.9 : hash(r * 31 + c * 7) * 0.7;
      const t = clamp01((seconds - 0.3 - late) / 0.25);
      if (t <= 0) return;
      // The three big corners stay square: readers look for them first.
      const corner = (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
      const s = ease("back", t);
      const half = (corner || shape === "square" ? 0.503 : 0.46) * s;
      const d = corner || shape === "square" ? `M${(c + 0.5 - half).toFixed(3)} ${(r + 0.5 - half).toFixed(3)}h${(half * 2).toFixed(3)}v${(half * 2).toFixed(3)}h${(-half * 2).toFixed(3)}Z` : `M${(c + 0.5 - half).toFixed(3)} ${r + 0.5}a${half.toFixed(3)} ${half.toFixed(3)} 0 1 0 ${(half * 2).toFixed(3)} 0a${half.toFixed(3)} ${half.toFixed(3)} 0 1 0 ${(-half * 2).toFixed(3)} 0Z`;
      if (t >= 1) whole += d;
      else fresh.push({ d, t });
    }));
    const scan = (seconds - 1.6) % 2.6;
    return (
      <div style={{ display: "grid", justifyItems: "center", gap: u(26), opacity: clamp01(born * 2) * (1 - exit), transform: `scale(${(0.7 + born * 0.3).toFixed(4)})` }}>
        <div style={{ position: "relative", width: u(size), height: u(size), boxSizing: "border-box", padding: u(size * 0.09), borderRadius: u(size * 0.1), background: light, boxShadow: `0 ${u(30)}px ${u(90)}px rgba(0,0,0,0.5)`, overflow: "hidden" }}>
          {code ? <svg viewBox={`0 0 ${n} ${n}`} shapeRendering={shape === "square" ? "crispEdges" : undefined} style={{ display: "block", width: "100%", height: "100%" }}><path d={whole} fill={dark} />{fresh.map(({ d, t }, i) => <path key={i} d={d} fill={dark} opacity={t} />)}</svg> : <span style={{ ...heading, color: dark, fontSize: u(size * 0.09), textTransform: "none" }}>That is too long for a code</span>}
          {seconds > 1.6 && scan < 1.1 ? <span style={{ position: "absolute", left: 0, right: 0, top: `${(scan / 1.1) * 118 - 9}%`, height: "9%", background: `linear-gradient(180deg, transparent, ${alpha(tone(palette, "accent"), 0.5)}, transparent)` }} /> : null}
        </div>
        {label ? <div style={{ position: "relative", ...heading, color: textIn("#fff"), fontSize: u(size * 0.1), lineHeight: 1.15, textTransform: "none", textShadow: `0 ${u(3)}px ${u(22)}px rgba(0,0,0,0.65)`, opacity: ease("ease_out", (seconds - 0.8) / 0.5) }}>{label}</div> : null}
      </div>
    );
  },
});

export const ticket = define({
  name: "Ticket",
  category: "Mockups",
  seconds: 5,
  layout: "free",
  fields: {
    small: field.text("Small line", "Live recording", { max: 40 }),
    title: field.text("Title", "An evening of long answers", { max: 60 }),
    details: field.list("Details, as “name: value”", ["Date: 14 March", "Doors: 19:00", "Seat: B 12"], 4, "Detail"),
    stub: field.text("On the stub", "Admit one", { max: 20 }),
    tear: field.toggle("Tear it off at the end", true),
    width: field.number("Width", 1180, 480, 1600, 10),
    paper: field.color("Paper", "#FFF6E5"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ small, title, details, stub, tear, width, paper, color }) => {
    const { seconds, length, exit, u, palette, portrait, textIn } = useGraphic();
    const paint = tone(palette, color);
    const sheet = tone(palette, paper);
    const ink = textIn(inkOn(palette, sheet));
    const born = ease("back", seconds / 0.8);
    const wide = fit(width, portrait);
    const tall = wide * 0.41;
    const off = tear ? ease("ease_in", (seconds - (length - 1.1)) / 0.8) : 0;
    const notch = u(24);
    const hole = (x: string) => `radial-gradient(circle ${notch}px at ${x} 0, transparent 98%, #000), radial-gradient(circle ${notch}px at ${x} 100%, transparent 98%, #000)`;
    const card = { position: "relative", boxSizing: "border-box", height: u(tall), background: `linear-gradient(120deg, ${mix(sheet, "#ffffff", 0.5)}, ${sheet})`, color: ink, overflow: "hidden" } as const;
    return (
      <div style={{ display: "flex", filter: `drop-shadow(0 ${u(30)}px ${u(50)}px rgba(0,0,0,0.45))`, opacity: clamp01(born * 2) * (1 - exit), transform: `rotate(${(-3 + (1 - born) * -14 + Math.sin(seconds * 1.1) * 0.6).toFixed(2)}deg) translateY(${u((1 - born) * 200)}px)` }}>
        <div style={{ ...card, width: u(wide * 0.76), padding: `${u(tall * 0.115)}px ${u(tall * 0.17)}px`, borderRadius: `${u(20)}px 0 0 ${u(20)}px`, maskImage: hole("100%"), WebkitMaskImage: hole("100%"), maskComposite: "intersect", WebkitMaskComposite: "source-in", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <span style={{ position: "absolute", inset: 0, ...paperGrain, backgroundSize: u(240), opacity: 0.6 }} />
          <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: u(16), background: paint }} />
          <div style={{ position: "relative" }}><div style={{ ...typeface("geist", 600), color: mix(paint, ink, 0.15), fontSize: u(tall * 0.075) }}>{small}</div><div style={{ ...typeface("playfair", 900), fontSize: u(Math.min(tall * 0.2, ((wide * 1.05) / Math.max(10, title.length)) * 1.7)), lineHeight: 1.02, letterSpacing: "-0.03em", marginTop: u(tall * 0.04), textWrap: "balance" }}>{title}</div></div>
          <div style={{ position: "relative", display: "flex", gap: u(tall * 0.17) }}>{details.filter(Boolean).map((line, i) => { const [name, value] = pair(line); const s = ease("ease_out", (seconds - 0.5 - i * 0.12) / 0.4); return <div key={i} style={{ opacity: s }}><div style={{ ...typeface("geist", 500), fontSize: u(tall * 0.058), opacity: 0.6 }}>{name}</div><div style={{ ...typeface("geist", 700), fontSize: u(tall * 0.092), whiteSpace: "nowrap" }}>{value}</div></div>; })}</div>
        </div>
        <div style={{ ...card, width: u(wide * 0.24), borderRadius: `0 ${u(20)}px ${u(20)}px 0`, maskImage: hole("0%"), WebkitMaskImage: hole("0%"), maskComposite: "intersect", WebkitMaskComposite: "source-in", transformOrigin: "0% 100%", transform: `translate(${u(off * 60)}px, ${u(off * off * 90)}px) rotate(${(off * 16).toFixed(2)}deg)`, borderLeft: `${u(4)}px dashed ${alpha(ink, 0.35)}` }}>
          <span style={{ position: "absolute", inset: 0, background: paint }} /><span style={{ position: "absolute", inset: 0, ...paperGrain, backgroundSize: u(240), opacity: 0.6 }} />
          <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: u(tall * 0.07) }}>
            <span style={{ ...typeface("archivo-black", 400), writingMode: "vertical-rl", transform: "rotate(180deg)", color: inkOn(palette, color), fontSize: u(tall * 0.13), textTransform: "uppercase", whiteSpace: "nowrap" }}>{stub}</span>
            <span style={{ width: u(tall * 0.17), height: "72%", background: `repeating-linear-gradient(180deg, ${inkOn(palette, color)} 0 ${u(3)}px, transparent ${u(3)}px ${u(7)}px, ${inkOn(palette, color)} ${u(7)}px ${u(13)}px, transparent ${u(13)}px ${u(16)}px, ${inkOn(palette, color)} ${u(16)}px ${u(18)}px, transparent ${u(18)}px ${u(25)}px)` }} />
          </span>
        </div>
      </div>
    );
  },
});

export const receipt = define({
  name: "Receipt",
  category: "Mockups",
  seconds: 6,
  layout: "free",
  fields: {
    shop: field.text("At the top", "THE COST OF SAYING YES", { max: 40 }),
    items: field.list("Lines, as “what: price”", ["One coffee: 4", "Three hours: 210", "A quiet weekend: 480", "Sleep: 95"], 8, "Line"),
    prefix: field.text("Before each price", "$", { max: 3 }),
    total: field.text("Name of the total", "Total", { max: 20 }),
    end: field.text("At the bottom", "No refunds", { max: 40 }),
    width: field.number("Width", 520, 320, 800, 10),
    color: field.color("Total in", "#0B0C0F"),
  },
  Component: ({ shop, items, prefix, total, end, width, color }) => {
    const { seconds, length, exit, u, palette, textIn } = useGraphic();
    const list = items.filter(Boolean).map(pair);
    const sum = list.reduce((t, [, price]) => t + (Number(price.replace(/[^\d.-]/g, "")) || 0), 0);
    const mono = { fontFamily: '"Geist Mono", ui-monospace, Menlo, monospace', color: textIn("#16181d") } as const;
    const line = 62;
    const tall = 250 + list.length * line + 260;
    // The printer pushes the paper up line by line, with a stop after each, so the first line comes first.
    const steps = list.length + 3;
    const speed = Math.max(0.16, Math.min(0.42, (length - 1.6) / steps));
    const at = (seconds - 0.25) / speed;
    const out = clamp01((Math.floor(at) + ease("smooth", (at % 1) * 1.5)) / steps);
    const teeth = `linear-gradient(45deg, #000 50%, transparent 50%) 0 0 / ${u(26)}px ${u(13)}px repeat-x, linear-gradient(315deg, #000 50%, transparent 50%) 0 0 / ${u(26)}px ${u(13)}px repeat-x, linear-gradient(#000 0 0) 0 100% / 100% calc(100% - ${u(12)}px) no-repeat`;
    return (
      <div style={{ width: u(width + 60), opacity: clamp01(seconds * 5) * (1 - exit) }}>
        <div style={{ height: u(tall), margin: `0 ${u(30)}px ${u(-14)}px`, overflow: "hidden" }}>
          <div style={{ ...mono, position: "relative", boxSizing: "border-box", height: u(tall), padding: `${u(46)}px ${u(34)}px 0`, background: "linear-gradient(90deg, #e9e9e6, #ffffff 8%, #ffffff 92%, #e6e6e3)", mask: teeth, WebkitMask: teeth, transform: `translateY(${((1 - out) * 100).toFixed(3)}%)` }}>
            <div style={{ textAlign: "center", fontWeight: 700, fontSize: u(34), lineHeight: 1.2, height: u(100) }}>{shop}</div>
            <div style={{ borderTop: `${u(3)}px dashed #16181d`, height: u(28) }} />
            {list.map(([what, price], i) => <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: u(16), height: u(line), fontSize: u(30) }}><span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{what}</span><span>{prefix}{price}</span></div>)}
            <div style={{ borderTop: `${u(3)}px dashed #16181d`, height: u(24) }} />
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: u(46), color: tone(palette, color) }}><span>{total}</span><span>{prefix}{written(sum)}</span></div>
            <svg viewBox="0 0 150 30" preserveAspectRatio="none" style={{ display: "block", width: "100%", height: u(54), marginTop: u(24) }}>{Array.from({ length: 50 }, (_, i) => <rect key={i} x={i * 3} width={hash(i * 5) > 0.5 ? 2 : 1} height={30} fill="#16181d" />)}</svg>
            <div style={{ textAlign: "center", fontSize: u(25), marginTop: u(12) }}>{end}</div>
          </div>
        </div>
        <div style={{ position: "relative", zIndex: 2, height: u(34), borderRadius: u(17), background: "linear-gradient(180deg, #3a3e47, #15171c)", boxShadow: `0 ${u(14)}px ${u(30)}px rgba(0,0,0,0.5), inset 0 ${u(2)}px 0 rgba(255,255,255,0.2)` }}><span style={{ position: "absolute", left: u(24), right: u(24), top: u(15), height: u(8), borderRadius: u(4), background: "#000" }} /></div>
      </div>
    );
  },
});

export const routeMap = define({
  name: "Route",
  category: "Mockups",
  seconds: 6,
  layout: "free",
  fields: {
    from: field.text("From", "Home", { max: 24 }),
    to: field.text("To", "The studio", { max: 24 }),
    detail: field.text("Card", "18 min", { max: 24 }),
    under: field.text("Under it", "Fastest route, the usual traffic", { max: 50 }),
    city: field.number("Another city", 7, 1, 99, 1),
    mode: field.choice("Map", "dark", [["dark", "Dark"], ["light", "Light"]]),
    width: field.number("Width", 1200, 480, 1800, 10),
    color: field.color("Route", "accent"),
  },
  Component: ({ from, to, detail, under, city, mode, width, color }) => {
    const { seconds, length, exit, u, palette, heading, body, portrait, card, textIn } = useGraphic();
    const paint = tone(palette, color);
    const dark = mode === "dark";
    const [ground, block, street, park, water, letters] = dark ? ["#15181F", "#1E232C", "#2C323E", "#1C2B25", "#16263A", "#fff"] : ["#EDEFF2", "#E1E4E9", "#ffffff", "#CFE6CF", "#BFDDF3", "#14161B"];
    const ink = textIn(letters);
    const [W, H] = [1000, portrait ? 1000 : 620];
    const [columns, rows] = [9, portrait ? 9 : 6];
    const xs = Array.from({ length: columns + 1 }, (_, i) => (i / columns) * W * 1.2 - W * 0.1 + (hash(city * 13 + i) - 0.5) * 46);
    const ys = Array.from({ length: rows + 1 }, (_, i) => (i / rows) * H * 1.2 - H * 0.1 + (hash(city * 17 + i * 3) - 0.5) * 40);
    // The way through the streets: along one, up another, always towards the far corner.
    const path: [number, number][] = [[xs[2], ys[rows - 2]]];
    let [c, r] = [2, rows - 2];
    for (let k = 0; (c < columns - 2 || r > 2) && k < 30; k++) {
      const across = r <= 2 || (c < columns - 2 && hash(city * 7 + k * 5) > 0.45);
      if (across) c += 1; else r -= 1;
      path.push([xs[c], ys[r]]);
    }
    const lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
    const whole = lengths.reduce((a, b) => a + b, 0);
    const t = ease("smooth", (seconds - 0.7) / Math.max(1.4, Math.min(3, length - 2.4)));
    let left = t * whole;
    let k = 0;
    while (k < lengths.length - 1 && left > lengths[k]) { left -= lengths[k]; k += 1; }
    const part = clamp01(left / lengths[k]);
    const [hx, hy] = [path[k][0] + (path[k + 1][0] - path[k][0]) * part, path[k][1] + (path[k + 1][1] - path[k][1]) * part];
    const d = `M${path.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}`;
    const born = ease("swift", seconds / 0.8);
    /** A name close to the edge moves back in, as far as its letters need. */
    const inFrame = (x: number, name: string) => { const half = Math.min(W / 2 - 60, name.length * 9.4) + 60; return Math.min(W - half, Math.max(half, x)) - x; };
    const pin = (x: number, y: number, name: string, late: number, end: boolean) => { const s = ease("back", (seconds - late) / 0.5); return <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${Math.max(0, s).toFixed(3)})`}>{end ? <><path d="M0 0C-30 -34 -34 -48 -34 -60A34 34 0 1 1 34 -60C34 -48 30 -34 0 0Z" fill={paint} stroke="#fff" strokeWidth={5} /><circle cy={-60} r={12} fill="#fff" /></> : <><circle r={20} fill="#fff" /><circle r={12} fill={paint} /></>}<text x={inFrame(x, name)} y={end ? -112 : 52} textAnchor="middle" fill={ink} style={{ ...heading, color: undefined, fontSize: 32, textTransform: "none", paintOrder: "stroke", stroke: ground, strokeWidth: 9 }}>{name}</text></g>; };
    const river = smoothPath(Array.from({ length: 6 }, (_, i) => [-60 + i * 230, H * (0.2 + hash(city * 3 + i) * 0.5)] as [number, number]));
    return (
      <div style={{ position: "relative", width: u(fit(width, portrait)), aspectRatio: `${W} / ${H}`, borderRadius: u(Math.max(24, card.radius)), overflow: "hidden", background: ground, boxShadow: `0 ${u(50)}px ${u(130)}px rgba(0,0,0,0.5)`, opacity: clamp01(born * 2) * (1 - exit), transform: `translateY(${u((1 - born) * 100)}px)` }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", transform: `scale(${(1.14 - t * 0.08).toFixed(4)})`, transformOrigin: `${((hx / W) * 100).toFixed(1)}% ${((hy / H) * 100).toFixed(1)}%` }}>
          {xs.slice(0, -1).map((x, i) => ys.slice(0, -1).map((y, j) => { const green = hash(city * 5 + i * 11 + j * 7) > 0.86; return <rect key={`${i}-${j}`} x={x + 9} y={y + 9} width={Math.max(4, xs[i + 1] - x - 18)} height={Math.max(4, ys[j + 1] - y - 18)} rx={9} fill={green ? park : block} />; }))}
          <path d={river} fill="none" stroke={water} strokeWidth={62} strokeLinecap="round" />
          {xs.map((x, i) => <line key={`x${i}`} x1={x} x2={x} y1={-60} y2={H + 60} stroke={street} strokeWidth={i % 3 === 1 ? 17 : 8} />)}
          {ys.map((y, i) => <line key={`y${i}`} y1={y} y2={y} x1={-60} x2={W + 60} stroke={street} strokeWidth={i % 3 === 1 ? 17 : 8} />)}
          <path d={d} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth={26} strokeLinejoin="round" strokeLinecap="round" pathLength={1} strokeDasharray={`${t} 1`} opacity={t > 0 ? 1 : 0} />
          <path d={d} fill="none" stroke={paint} strokeWidth={16} strokeLinejoin="round" strokeLinecap="round" pathLength={1} strokeDasharray={`${t} 1`} opacity={t > 0 ? 1 : 0} />
          {pin(path[0][0], path[0][1], from, 0.4, false)}
          {pin(path[path.length - 1][0], path[path.length - 1][1], to, 0.6, true)}
          {t > 0 && t < 1 ? <g transform={`translate(${hx.toFixed(1)} ${hy.toFixed(1)})`}><circle r={34 + Math.sin(seconds * 6) * 5} fill={paint} opacity={0.28} /><circle r={18} fill="#fff" /><circle r={12} fill={paint} /></g> : null}
        </svg>
        {detail ? <div style={{ position: "absolute", left: u(30), top: u(30), padding: `${u(20)}px ${u(32)}px`, borderRadius: u(20), background: dark ? "rgba(10,12,16,0.88)" : "rgba(255,255,255,0.94)", boxShadow: `0 ${u(14)}px ${u(40)}px rgba(0,0,0,0.3)`, opacity: ease("ease_out", (seconds - 1) / 0.5) }}><div style={{ ...heading, color: paint, fontSize: u(54), lineHeight: 1.05, textTransform: "none" }}>{detail}</div><div style={{ ...body, color: ink, opacity: 0.75, fontSize: u(26), marginTop: u(6) }}>{under}</div></div> : null}
      </div>
    );
  },
});

const SKY = {
  sun: ["#4AA3F0", "#8FD0FF"], cloud: ["#6F86A3", "#A9BACB"], rain: ["#3B4C66", "#667C9A"], snow: ["#7D93B2", "#C4D3E4"], storm: ["#262B40", "#4B4F74"], night: ["#0E1433", "#36407C"],
} as const;
export const weather = define({
  name: "Weather",
  category: "Mockups",
  seconds: 5,
  layout: "free",
  fields: {
    place: field.text("Place", "Lisbon", { max: 30 }),
    degrees: field.number("Degrees", 24, -60, 60, 1, "°"),
    sky: field.choice("Sky", "sun", [["sun", "Sun"], ["cloud", "Clouds"], ["rain", "Rain"], ["snow", "Snow"], ["storm", "Storm"], ["night", "Clear night"]]),
    words: field.text("In words", "Clear all day", { max: 40 }),
    days: field.table("Next days", [{ label: "Tue", value: 25 }, { label: "Wed", value: 22 }, { label: "Thu", value: 19 }, { label: "Fri", value: 23 }], 5),
    width: field.number("Width", 760, 420, 1200, 10),
  },
  Component: ({ place, degrees, sky, words, days, width }) => {
    const { seconds, exit, u, heading, body, numeric, textIn } = useGraphic();
    const born = ease("spring", seconds / 0.9);
    const count = ease("ease_out", (seconds - 0.2) / 0.9);
    const [top, bottom] = SKY[sky];
    const falling = sky === "rain" || sky === "storm" || sky === "snow";
    const bolt = sky === "storm" && (seconds % 2.3 < 0.09 || (seconds % 2.3 > 0.16 && seconds % 2.3 < 0.22));
    const cloud = (x: number, y: number, size: number, share: number, i: number) => <g key={i} transform={`translate(${(x + Math.sin(seconds * 0.4 + i) * 10).toFixed(1)} ${y}) scale(${size})`} opacity={share}><path d="M-60 24a30 30 0 0 1 4 -60a40 40 0 0 1 74 -8a34 34 0 0 1 42 34a24 24 0 0 1 -6 34Z" fill="#fff" /></g>;
    return (
      <div style={{ position: "relative", width: u(width), boxSizing: "border-box", padding: `${u(44)}px ${u(50)}px ${u(40)}px`, borderRadius: u(56), overflow: "hidden", background: `linear-gradient(165deg, ${top}, ${bottom})`, color: textIn("#fff"), boxShadow: `0 ${u(40)}px ${u(110)}px rgba(0,0,0,0.45), inset 0 ${u(2)}px 0 rgba(255,255,255,0.3)`, opacity: clamp01(born * 2) * (1 - exit), transform: `scale(${(0.8 + born * 0.2).toFixed(4)})` }}>
        <svg viewBox="0 0 400 300" preserveAspectRatio="xMaxYMin slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {sky === "sun" ? <g transform="translate(318 74)"><circle r={78 + Math.sin(seconds * 2) * 4} fill="#fff" opacity={0.16} /><circle r={56} fill="#fff" opacity={0.2} /><g transform={`rotate(${(seconds * 14).toFixed(2)})`}>{Array.from({ length: 10 }, (_, i) => <rect key={i} x={-3} y={-66} width={6} height={15} rx={3} fill="#FFD34D" transform={`rotate(${i * 36})`} />)}</g><circle r={40} fill="#FFD34D" /></g> : null}
          {sky === "night" ? <><g>{Array.from({ length: 34 }, (_, i) => <circle key={i} cx={hash(i * 3) * 400} cy={hash(i * 7) * 190} r={0.8 + hash(i) * 1.4} fill="#fff" opacity={0.35 + 0.6 * Math.abs(Math.sin(seconds * (1 + hash(i)) + i))} />)}</g><path d="M330 34a46 46 0 1 0 34 74a38 38 0 0 1 -34 -74Z" fill="#FFF1C2" /></> : null}
          {sky !== "sun" && sky !== "night" ? [cloud(300, 74, 1.1, 0.9, 1), cloud(220, 110, 0.7, 0.55, 2), cloud(368, 120, 0.8, 0.6, 3)] : null}
          {falling ? Array.from({ length: 46 }, (_, i) => { const speed = sky === "snow" ? 0.28 : 1.5; const y = ((hash(i * 5) + seconds * speed * (0.7 + hash(i) * 0.6)) % 1) * 220 + 96; const x = 170 + hash(i * 3) * 240 + (sky === "snow" ? Math.sin(seconds * 2 + i) * 7 : (y - 96) * -0.16); return sky === "snow" ? <circle key={i} cx={x} cy={y} r={2 + hash(i * 2) * 1.8} fill="#fff" opacity={0.85} /> : <line key={i} x1={x} y1={y} x2={x - 2.4} y2={y + 15} stroke="#CFE4FF" strokeWidth={2} strokeLinecap="round" opacity={0.65} />; }) : null}
          {bolt ? <path d="M306 100L280 150H302L288 196L334 138H310L326 100Z" fill="#FFE873" /> : null}
        </svg>
        {bolt ? <span style={{ ...FRAME, background: "rgba(255,255,255,0.22)" }} /> : null}
        <div style={{ position: "relative" }}>
          <div style={{ ...heading, color: textIn("#fff"), fontSize: u(46), lineHeight: 1.1, textTransform: "none" }}>{place}</div>
          <div style={{ ...numeric, color: textIn("#fff"), fontSize: u(190), lineHeight: 1.02, marginTop: u(8) }}>{Math.round(degrees * count)}°</div>
          <div style={{ ...body, color: textIn("rgba(255,255,255,0.92)"), fontSize: u(34) }}>{words}</div>
          {days.length > 0 ? <div style={{ display: "flex", justifyContent: "space-between", marginTop: u(38), paddingTop: u(26), borderTop: `${u(2)}px solid rgba(255,255,255,0.28)` }}>{days.map((day, i) => <div key={i} style={{ textAlign: "center", opacity: ease("ease_out", (seconds - 0.6 - i * 0.1) / 0.4), transform: `translateY(${u((1 - ease("ease_out", (seconds - 0.6 - i * 0.1) / 0.4)) * 20)}px)` }}><div style={{ ...body, color: textIn("rgba(255,255,255,0.8)"), fontSize: u(28) }}>{day.label}</div><div style={{ ...numeric, color: textIn("#fff"), fontSize: u(44), marginTop: u(6) }}>{Math.round(day.value)}°</div></div>)}</div> : null}
        </div>
      </div>
    );
  },
});

export const vinyl = define({
  name: "Record player",
  category: "Sound",
  seconds: 6,
  layout: "free",
  fields: {
    title: field.text("Title", "Side A", { max: 40 }),
    artist: field.text("Under it", "The long conversation", { max: 50 }),
    image: field.image("Sleeve"),
    speed: field.number("Speed", 33, 0, 90, 1, "rpm"),
    sleeve: field.toggle("Slides out of its sleeve", true),
    size: field.number("Size", 640, 300, 1000, 10),
    color: field.color("Label", "accent"),
  },
  Component: ({ title, artist, image, speed, sleeve, size, color }) => {
    const { seconds, exit, u, palette, heading, body, textIn } = useGraphic();
    const paint = tone(palette, color);
    const born = ease("swift", seconds / 0.8);
    const out = sleeve ? ease("glide", (seconds - 0.5) / 1.1) : 1;
    const turn = Math.max(0, seconds - (sleeve ? 1.1 : 0.2)) * speed * 6;
    const s = size;
    return (
      <div style={{ display: "grid", justifyItems: "center", gap: u(34), opacity: clamp01(born * 2) * (1 - exit), transform: `translateY(${u((1 - born) * 90)}px)` }}>
        <div style={{ position: "relative", width: u(sleeve ? s * 1.56 : s), height: u(s) }}>
          <span style={{ position: "absolute", top: u(s * 0.02), left: u(sleeve ? s * 0.02 + out * s * 0.56 : s * 0.02), width: u(s * 0.96), height: u(s * 0.96), borderRadius: "50%", transform: `rotate(${turn.toFixed(2)}deg)`, background: `repeating-radial-gradient(circle, #17181c 0 ${u(2)}px, #0b0c0e ${u(2)}px ${u(5)}px)`, boxShadow: `0 ${u(24)}px ${u(70)}px rgba(0,0,0,0.55)` }}>
            <span style={{ position: "absolute", inset: "32%", borderRadius: "50%", background: `conic-gradient(from 20deg, ${paint}, ${mix(paint, "#ffffff", 0.25)}, ${paint} 40%, ${mix(paint, "#000000", 0.2)}, ${paint})`, display: "grid", placeItems: "center" }}><span style={{ position: "absolute", top: "18%", left: 0, right: 0, textAlign: "center", ...heading, color: inkOn(palette, color), fontSize: u(s * 0.036), lineHeight: 1.1, textTransform: "none" }}>{title}</span><span style={{ width: "9%", height: "9%", borderRadius: "50%", background: "#0b0c0e" }} /></span>
          </span>
          {/* The light on the grooves stays where it is while the record turns under it. */}
          <span style={{ position: "absolute", top: u(s * 0.02), left: u(sleeve ? s * 0.02 + out * s * 0.56 : s * 0.02), width: u(s * 0.96), height: u(s * 0.96), borderRadius: "50%", background: "conic-gradient(from 40deg, transparent, rgba(255,255,255,0.17) 9%, transparent 18%, transparent 50%, rgba(255,255,255,0.13) 59%, transparent 68%)" }} />
          {sleeve ? <span style={{ position: "absolute", left: 0, top: 0, width: u(s), height: u(s), borderRadius: u(8), overflow: "hidden", boxShadow: `${u(8)}px ${u(20)}px ${u(60)}px rgba(0,0,0,0.5)` }}><Art src={image} colors={[paint, hue(paint, 60), "#F59E0B"]} seed={8} /><span style={{ position: "absolute", inset: 0, background: "linear-gradient(100deg, rgba(255,255,255,0.2), transparent 20%, transparent 90%, rgba(0,0,0,0.3))" }} /></span> : null}
        </div>
        {title || artist ? <div style={{ position: "relative", textAlign: "center", textShadow: `0 ${u(3)}px ${u(22)}px rgba(0,0,0,0.65)`, opacity: ease("ease_out", (seconds - 0.8) / 0.5) }}><div style={{ ...heading, color: textIn("#fff"), fontSize: u(s * 0.085), lineHeight: 1.1, textTransform: "none" }}>{title}</div><div style={{ ...body, color: textIn("rgba(255,255,255,0.82)"), fontSize: u(s * 0.046), marginTop: u(8) }}>{artist}</div></div> : null}
      </div>
    );
  },
});
