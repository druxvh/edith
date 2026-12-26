import { ease } from "../../lib/edl/animate";
import { useSheet } from "../motion";
import { typeface } from "../typefaces";
import { define, field } from "./define";
import { iconFor } from "./icons";
import { alpha, clamp01, hash, inkOn, marks, tone, useGraphic, useSurface } from "./kit";
import { fit, hue, mix } from "./material";
import { paperGrain } from "./sketch";

/** Objects people know: keys, a page from an article, a calendar, a price tag, a review. */

export const keyboardKeys = define({
  name: "Keyboard keys",
  category: "Mockups",
  seconds: 3.5,
  layout: "free",
  fields: {
    keys: field.text("Keys, with spaces between", "⌘ shift K", { max: 30 }),
    label: field.text("Label", "Opens everything", { max: 50 }),
    size: field.number("Size", 220, 80, 420, 5),
    mode: field.choice("Keys", "dark", [["dark", "Dark"], ["light", "Light"]]),
    presses: field.number("Presses", 2, 1, 8, 1),
    color: field.color("Light under them", "accent"),
  },
  Component: ({ keys, label, size, mode, presses, color }) => {
    const { seconds, length, exit, u, palette, heading, portrait, ramp, textIn } = useGraphic();
    const list = keys.split(/\s+/).filter(Boolean).slice(0, 5);
    const paint = tone(palette, color);
    const dark = mode === "dark";
    const units = list.map((key) => ([...key].length > 2 ? 1.05 + [...key].length * 0.13 : 1));
    const em = Math.min(size, (portrait ? 900 : 1600) / (units.reduce((a, b) => a + b, 0) + (list.length - 1) * 0.12));
    const every = Math.max(0.5, (length - 1.4) / presses);
    const [top, wall, ink] = dark ? ["linear-gradient(170deg, #3b3e47, #24262c 60%, #2b2d34)", "#0f1013", "#F2F4F8"] : ["linear-gradient(170deg, #ffffff, #eceef2 60%, #f7f8fa)", "#b9bdc7", "#1A1C22"];
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: u(46), opacity: 1 - exit }}>
        <div style={{ display: "flex", gap: u(em * 0.12) }}>
          {list.map((key, i) => {
            const born = ease("spring", (seconds - i * 0.08) / 0.7);
            const at = (seconds - 0.85 - i * 0.07) % every;
            const down = seconds > 0.85 + i * 0.07 && seconds < 0.85 + presses * every ? clamp01(at / 0.07) * (1 - ease("back", (at - 0.26) / 0.26)) : 0;
            const word = [...key].length > 2;
            return (
              <span key={i} style={{ position: "relative", display: "block", width: u(em * units[i]), height: u(em * 1.08), opacity: clamp01(born * 3), transform: `translateY(${u((1 - born) * -120)}px)` }}>
                <span style={{ position: "absolute", inset: `${u(em * 0.1)}px ${u(em * -0.03)}px ${u(em * -0.05)}px`, borderRadius: u(em * 0.24), background: paint, filter: `blur(${u(em * 0.12)}px)`, opacity: 0.25 + down * 0.75 }} />
                <span style={{ position: "absolute", inset: `${u(em * 0.09)}px 0 0`, borderRadius: u(em * 0.2), background: wall, boxShadow: `0 ${u(em * 0.1)}px ${u(em * 0.2)}px rgba(0,0,0,0.5), inset 0 0 0 ${u(1.5)}px rgba(255,255,255,0.05)` }} />
                <span style={{ position: "absolute", left: 0, right: 0, top: 0, height: u(em * 0.94), borderRadius: u(em * 0.2), background: top, boxShadow: `inset 0 ${u(em * 0.014)}px 0 rgba(255,255,255,${dark ? 0.24 : 1}), inset 0 ${u(em * -0.02)}px ${u(em * 0.05)}px rgba(0,0,0,${dark ? 0.34 : 0.08})`, transform: `translateY(${u(down * em * 0.1)}px)`, display: "flex", alignItems: word ? "flex-end" : "center", justifyContent: word ? "flex-start" : "center", boxSizing: "border-box", padding: word ? u(em * 0.13) : 0, color: down > 0.4 ? mix(ink, paint, 0.6) : ink, ...typeface("geist", 500), fontSize: u(em * (word ? 0.2 : 0.42)), lineHeight: 1 }}>{word ? key : key.toUpperCase()}</span>
              </span>
            );
          })}
        </div>
        {label ? <div style={{ ...heading, color: textIn("#fff"), fontSize: u(58), textShadow: `0 ${u(3)}px ${u(22)}px rgba(0,0,0,0.6)`, opacity: ramp(0.7, 1.2), transform: `translateY(${u((1 - ramp(0.7, 1.3, "swift")) * 24)}px)` }}>{label}</div> : null}
      </div>
    );
  },
});

export const article = define({
  name: "Article highlight",
  category: "Mockups",
  seconds: 6,
  layout: "fill",
  fields: {
    source: field.text("Publication", "The Weekly Review", { max: 40 }),
    headline: field.text("Headline", "The quiet return of long conversations", { long: true, max: 120 }),
    text: field.text("Paragraph", "Listeners now finish episodes that run past two hours, and they come back for the next one. What keeps them is not polish, but the feeling of being in the room.", { long: true, max: 420 }),
    highlight: field.text("Marked words", "the feeling of being in the room", { max: 120 }),
    marker: field.color("Marker", "#FFE14D"),
    paper: field.color("Paper", "#F7F3EA"),
    ground: field.color("Table", "background"),
    lean: field.number("Tilt", 1, 0, 2, 0.05),
    cover: field.number("Cover the video", 0.86, 0, 1, 0.01),
  },
  Component: ({ source, headline, text, highlight, marker, paper, ground, lean, cover }) => {
    const { seconds, exit, u, palette, ramp, progress, portrait, textIn } = useGraphic();
    const t = ease("swift", seconds / 1.1);
    const sheet = tone(palette, paper);
    const words = text.split(/\s+/).filter(Boolean);
    const picked = marks(text, highlight);
    const order = [...picked];
    const push = ease("smooth", progress);
    const ink = textIn(inkOn(palette, sheet));
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.4) }} />
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", perspective: u(2000) }}>
          <div style={{ position: "relative", width: u(portrait ? 940 : 1220), boxSizing: "border-box", padding: portrait ? `${u(80)}px ${u(70)}px ${u(90)}px` : `${u(76)}px ${u(110)}px ${u(96)}px`, background: `linear-gradient(105deg, ${mix(sheet, "#ffffff", 0.4)}, ${sheet} 60%, ${mix(sheet, "#000000", 0.06)})`, boxShadow: `0 ${u(60)}px ${u(140)}px rgba(0,0,0,0.55)`, color: ink, opacity: clamp01(t * 3), transform: `translateY(${u((1 - t) * 420 - push * 46)}px) rotateX(${(lean * (12 - push * 7) + (1 - t) * 24).toFixed(2)}deg) rotateY(${(lean * (-9 + push * 12)).toFixed(2)}deg) rotateZ(${(lean * (2.4 - push * 2.4)).toFixed(2)}deg) scale(${(0.92 + push * 0.13).toFixed(4)})` }}>
            <span style={{ position: "absolute", inset: 0, ...paperGrain, backgroundSize: u(240), opacity: 0.7 }} />
            <div style={{ position: "relative", display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${u(3)}px solid ${ink}`, paddingBottom: u(16), ...typeface("playfair", 800), fontSize: u(38), letterSpacing: "-0.02em" }}><span>{source}</span><span style={{ width: u(190), height: u(10), background: alpha(ink, 0.18) }} /></div>
            <div style={{ position: "relative", ...typeface("playfair", 800), fontSize: u(portrait ? 78 : 92), lineHeight: 1.04, letterSpacing: "-0.03em", marginTop: u(34), textWrap: "balance" }}>{headline}</div>
            <div style={{ position: "relative", ...typeface("playfair", 400), fontSize: u(portrait ? 42 : 40), lineHeight: 1.62, marginTop: u(30) }}>
              {words.map((word, i) => {
                const nth = order.indexOf(i);
                const sweep = nth === -1 ? 0 : ease("smooth", (seconds - 1.25 - nth * 0.13) / 0.24);
                const joined = nth !== -1 && picked.has(i + 1);
                return (
                  <span key={i} style={{ position: "relative", isolation: "isolate", color: nth !== -1 && sweep > 0.5 ? "#17130A" : undefined }}>
                    {sweep > 0 ? <span style={{ position: "absolute", zIndex: -1, left: nth === 0 ? "-0.18em" : 0, right: joined ? "-0.27em" : "-0.14em", top: "-0.02em", bottom: "-0.06em", background: tone(palette, marker), opacity: 0.92, transform: `scaleX(${sweep}) skewX(-3deg)`, transformOrigin: "0 50%", borderRadius: `${nth === 0 ? "0.2em" : 0} ${joined ? 0 : "0.26em"} ${joined ? 0 : "0.1em"} ${nth === 0 ? "0.1em" : 0}` }} /> : null}
                    {word}{i < words.length - 1 ? " " : ""}
                  </span>
                );
              })}
            </div>
            <div style={{ position: "relative", marginTop: u(34), display: "grid", gap: u(20) }}>{[1, 0.96, 0.62].map((w, i) => <span key={i} style={{ height: u(13), width: `${w * 100}%`, background: alpha(ink, 0.13) }} />)}</div>
          </div>
        </div>
      </div>
    );
  },
});

export const calendarPage = define({
  name: "Calendar page",
  category: "Mockups",
  seconds: 4,
  layout: "free",
  fields: {
    month: field.text("Month", "October", { max: 16 }),
    day: field.number("Day", 24, 1, 31, 1),
    note: field.text("Under the day", "the day it changed", { max: 40 }),
    flips: field.number("Pages turned", 5, 0, 12, 1),
    size: field.number("Size", 520, 200, 900, 10),
    color: field.color("Colour", "accent"),
  },
  Component: ({ month, day, note, flips, size, color }) => {
    const { seconds, exit, u, palette, pop, textIn } = useGraphic();
    const paint = tone(palette, color);
    const t = pop(0, { damping: 16, stiffness: 130 });
    const at = Math.max(0, (seconds - 0.45) / 0.17);
    // Slows down as it gets close, so the last page is seen landing.
    const pages = flips === 0 ? 0 : flips * ease("ease_out", at / (flips * 1.5));
    const turned = Math.min(flips, Math.floor(pages + 0.0001));
    const part = turned >= flips ? 0 : pages - turned;
    const shown = (k: number) => ((day - 1 - (flips - k) + 310) % 31) + 1;
    const face = (n: number, last: boolean) => (
      <span style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "linear-gradient(#ffffff, #f1f2f5)", borderRadius: `0 0 ${u(size * 0.09)}px ${u(size * 0.09)}px`, color: textIn("#14161B") }}>
        <span style={{ ...typeface("geist", 700), fontSize: u(size * 0.52), lineHeight: 0.96, letterSpacing: "-0.06em", fontVariantNumeric: "tabular-nums" }}>{n}</span>
        <span style={{ ...typeface("geist", 500), fontSize: u(size * 0.062), lineHeight: 1.2, color: textIn("#6B7280", 0.62), opacity: last ? ease("ease_out", (at - flips * 1.5) / 3) : 0, height: "1.2em", marginTop: u(size * 0.03) }}>{note}</span>
      </span>
    );
    return (
      <div style={{ position: "relative", width: u(size), height: u(size * 1.02), opacity: clamp01(t * 2) * (1 - exit), transform: `translateY(${u((1 - t) * 90)}px) rotate(${((1 - t) * -9).toFixed(2)}deg) scale(${0.85 + t * 0.15 - exit * 0.08})`, filter: `drop-shadow(0 ${u(34)}px ${u(50)}px rgba(0,0,0,0.45))` }}>
        <div style={{ position: "absolute", inset: `0 0 auto`, height: "23%", borderRadius: `${u(size * 0.09)}px ${u(size * 0.09)}px 0 0`, background: `linear-gradient(${mix(paint, "#ffffff", 0.16)}, ${paint})`, color: inkOn(palette, color), display: "grid", placeItems: "center", ...typeface("geist", 700), fontSize: u(size * 0.1), letterSpacing: "-0.02em" }}>{month}</div>
        <div style={{ position: "absolute", inset: "23% 0 0", perspective: u(size * 2.6) }}>
          {face(shown(Math.min(flips, turned + 1)), turned + 1 >= flips)}
          {turned < flips ? <span style={{ position: "absolute", inset: 0, transformOrigin: "50% 0%", transform: `rotateX(${(-part * 118).toFixed(2)}deg) translateZ(${u(part * 40)}px)`, opacity: 1 - clamp01((part - 0.72) / 0.28), filter: `brightness(${1 - part * 0.3})` }}>{face(shown(turned), false)}</span> : null}
        </div>
        {[0.24, 0.76].map((x) => <span key={x} style={{ position: "absolute", left: `${x * 100}%`, top: u(size * -0.05), width: u(size * 0.045), height: u(size * 0.13), marginLeft: u(size * -0.022), borderRadius: u(size), background: "linear-gradient(90deg, #7d838f, #f1f3f6 45%, #8b919c)", boxShadow: `0 ${u(3)}px ${u(6)}px rgba(0,0,0,0.4)` }} />)}
      </div>
    );
  },
});

export const priceDrop = define({
  name: "Price drop",
  category: "Mockups",
  seconds: 4,
  layout: "free",
  sheet: true,
  fields: {
    label: field.text("What it is", "A full studio day", { max: 50 }),
    before: field.text("Before", "$1,200", { max: 14 }),
    now: field.text("Now", "$0", { max: 14 }),
    badge: field.text("Badge", "gone", { max: 14 }),
    color: field.color("Colour", "accent"),
  },
  Component: ({ label, before, now, badge, color }) => {
    const { seconds, u, palette, exit, heading, body, numeric, pop, portrait } = useGraphic();
    const surface = useSurface();
    const paint = tone(palette, color);
    const t = pop(0, { damping: 18, stiffness: 130 });
    const cut = ease("glide", (seconds - 0.75) / 0.35);
    const drop = ease("spring", (seconds - 1.1) / 0.8);
    const stamp = ease("ease_in", (seconds - 1.75) / 0.2);
    const sheet = useSheet({ ...surface, position: "relative", width: u(fit(980, portrait)), boxSizing: "border-box", padding: `${u(52)}px ${u(60)}px ${u(58)}px`, opacity: clamp01(t * 2) * (1 - exit), transform: `translate(${u(stamp >= 1 ? Math.sin((seconds - 1.95) * 60) * Math.exp(-(seconds - 1.95) * 9) * 9 : 0)}px, ${u((1 - t) * 80)}px)` });
    return (
      <div style={sheet}>
        <div style={{ ...body, fontSize: u(40), lineHeight: 1.2 }}>{label}</div>
        <div style={{ position: "relative", height: u(282), marginTop: u(18) }}>
          <span style={{ ...numeric, position: "absolute", left: 0, top: 0, whiteSpace: "nowrap", fontSize: u(190), lineHeight: 1.05, transformOrigin: "0 0", transform: `scale(${1 - Math.max(0, drop) * 0.62})`, color: drop > 0 ? palette.mutedText : palette.text }}>
            {before}
            <span style={{ position: "absolute", left: "-3%", right: "-3%", top: "52%", height: "0.075em", borderRadius: "1em", background: paint, transform: `scaleX(${cut}) rotate(-3deg)`, transformOrigin: "0 50%" }} />
          </span>
          <span style={{ position: "absolute", left: 0, bottom: u(-22), overflow: "hidden", padding: "0.05em 0.06em 0" }}><span style={{ ...numeric, display: "block", whiteSpace: "nowrap", fontSize: u(196), lineHeight: 0.92, color: paint, transform: `translateY(${((1 - drop) * 110).toFixed(2)}%)` }}>{now}</span></span>
        </div>
        {badge && stamp > 0 ? <span style={{ ...heading, position: "absolute", right: u(44), bottom: u(52), padding: `${u(12)}px ${u(34)}px ${u(16)}px`, borderRadius: u(80), background: paint, color: inkOn(palette, color), fontSize: u(58), lineHeight: 1, opacity: stamp, transform: `rotate(-8deg) scale(${2.4 - stamp * 1.4})` }}>{badge}</span> : null}
      </div>
    );
  },
});

export const review = define({
  name: "Review",
  category: "Social",
  seconds: 5.5,
  layout: "card",
  sheet: true,
  fields: {
    stars: field.number("Stars", 5, 0, 5, 0.5),
    text: field.text("What they said", "I meant to play one clip on the way home. I sat in the car until it ended.", { long: true, max: 240 }),
    name: field.text("Who", "A listener", { max: 40 }),
    where: field.text("Where", "Podcast review", { max: 40 }),
    color: field.color("Stars", "#FFB800"),
  },
  Component: ({ stars, text, name, where, color }) => {
    const { seconds, exit, u, palette, heading, body, pop, ramp } = useGraphic();
    const surface = useSurface();
    const paint = tone(palette, color);
    const t = pop(0, { damping: 18, stiffness: 120 });
    const words = text.split(/\s+/).filter(Boolean);
    const star = "M12 1.8l3.1 6.5 7.1.9-5.2 4.9 1.3 7.1L12 17.7l-6.3 3.5L7 14.1 1.8 9.2l7.1-.9z";
    const sheet = useSheet({ ...surface, position: "relative", width: u(820), boxSizing: "border-box", padding: `${u(52)}px ${u(56)}px`, opacity: clamp01(t * 2) * (1 - exit), transform: `translateY(${u((1 - t) * 80 + exit * 30)}px) scale(${0.94 + t * 0.06})` });
    return (
      <div style={sheet}>
        <div style={{ display: "flex", gap: u(10) }}>
          {[0, 1, 2, 3, 4].map((i) => {
            const pops = ease("back", (seconds - 0.3 - i * 0.1) / 0.4);
            const full = clamp01(stars - i);
            return (
              <svg key={i} viewBox="0 0 24 24" style={{ width: u(72), height: u(72), overflow: "visible", transform: `scale(${pops}) rotate(${(1 - pops) * -80}deg)` }}>
                <path d={star} fill={palette.track} />
                <path d={star} fill={paint} style={{ clipPath: `inset(-5% ${(1 - full) * 100}% -5% -5%)`, filter: `drop-shadow(0 0 ${u(10)}px ${alpha(paint, 0.55)})` }} />
              </svg>
            );
          })}
        </div>
        <div style={{ ...heading, fontSize: u(54), lineHeight: 1.22, marginTop: u(34), textWrap: "pretty" }}>
          {words.map((word, i) => { const w = ramp(0.75 + i * 0.045, 1.2 + i * 0.045); return <span key={i} style={{ opacity: w, filter: w < 1 ? `blur(${u((1 - w) * 6)}px)` : undefined }}>{word}{i < words.length - 1 ? " " : ""}</span>; })}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: u(20), marginTop: u(38), opacity: ramp(1.1, 1.6) }}>
          <span style={{ display: "grid", placeItems: "center", width: u(76), height: u(76), borderRadius: "50%", background: `linear-gradient(140deg, ${palette.accent}, ${hue(palette.accent, 60)})`, color: palette.onAccent, ...typeface("geist", 600), fontSize: u(32) }}>{name.replace(/^(a|an|the)\s+/i, "").charAt(0).toUpperCase()}</span>
          <span><span style={{ ...body, display: "block", color: palette.text, fontSize: u(32), lineHeight: 1.2, fontWeight: 600 }}>{name}</span><span style={{ ...body, display: "block", fontSize: u(27), lineHeight: 1.3 }}>{where}</span></span>
        </div>
      </div>
    );
  },
});

export const reactions = define({
  name: "Live reactions",
  category: "Social",
  seconds: 5,
  layout: "fill",
  fields: {
    a: field.icon("First", "heart"),
    b: field.icon("Second", "flame"),
    c: field.icon("Third", "thumbsUp"),
    side: field.choice("From", "right", [["left", "Left"], ["center", "Middle"], ["right", "Right"], ["all", "Everywhere"]]),
    amount: field.number("How many", 28, 4, 120, 1),
    size: field.number("Size", 92, 30, 240, 2),
    color: field.color("Colour", "accent"),
    spread: field.number("Other colours", 60, 0, 160, 5, "°"),
  },
  Component: ({ a, b, c, side, amount, size, color, spread }) => {
    const { seconds, length, exit, u, palette, width, height, unit } = useGraphic();
    const paint = tone(palette, color);
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", opacity: 1 - exit }}>
        {Array.from({ length: amount }, (_, i) => {
          const life = 2 + hash(i * 3) * 1.2;
          const t = (seconds - hash(i * 7 + 1) * Math.max(0.2, length - 1.8)) / life;
          if (t <= 0 || t >= 1) return null;
          const Icon = iconFor([a, b, c][i % 3]);
          const across = side === "all" ? 0.05 + hash(i * 11) * 0.9 : (side === "left" ? 0.09 : side === "right" ? 0.91 : 0.5) + (hash(i * 11) - 0.5) * 0.17;
          const x = across * width + Math.sin(seconds * (1.4 + hash(i) * 1.4) + i) * 44 * unit * (0.3 + t);
          const y = height * (1.04 - ease("ease_out", t) * (0.5 + hash(i * 5) * 0.42));
          const own = hue(paint, (i % 3) * spread);
          const grow = ease("back", t / 0.16) * (0.62 + hash(i * 13) * 0.6);
          return (
            <span key={i} style={{ position: "absolute", left: x, top: y, opacity: 1 - clamp01((t - 0.62) / 0.38), transform: `translate(-50%, -50%) rotate(${(Math.sin(seconds * 2.4 + i * 2) * 15).toFixed(1)}deg) scale(${grow.toFixed(3)})`, filter: `drop-shadow(0 ${u(8)}px ${u(16)}px ${alpha(own, 0.55)})` }}>
              <Icon size={u(size)} strokeWidth={1.4} color={mix(own, "#ffffff", 0.5)} fill={own} />
            </span>
          );
        })}
      </div>
    );
  },
});
