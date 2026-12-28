import { useId, type CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import { typeface } from "../typefaces";
import { define, field } from "./define";
import { iconFor } from "./icons";
import { alpha, clamp01, hash, inkOn, marks, softShadow, tone, useGraphic } from "./kit";
import { fit, hue, mix } from "./material";

/** Type that does the talking: launch-film headlines, words cut out of colour, boards and slabs. */

const HEAVY = [["look", "From the look"], ["archivo-black", "Archivo Black"], ["anton", "Anton"], ["unbounded", "Unbounded"], ["syne", "Syne"], ["bricolage", "Bricolage"], ["funnel", "Funnel"], ["instrument-serif", "Instrument Serif"], ["marker", "Marker"]] as const;
type Heavy = (typeof HEAVY)[number][0];
/** How wide a letter is on average, as a share of its height, to size lines before they are drawn. */
const WIDE: Record<Heavy, number> = { "look": 0.56, "archivo-black": 0.68, "anton": 0.46, "unbounded": 0.82, "syne": 0.72, "bricolage": 0.55, "funnel": 0.56, "instrument-serif": 0.42, "marker": 0.62 };

function useHeavy(font: Heavy): CSSProperties {
  const { heading } = useGraphic();
  if (font === "look") return { fontFamily: heading.fontFamily, fontWeight: heading.fontWeight, letterSpacing: heading.letterSpacing };
  return { ...typeface(font, 800), letterSpacing: font === "anton" ? "0" : "-0.03em" };
}

/** Capitals in a wide face need about a third less size to say the same thing in the same room. */
const useRoom = () => (useGraphic().fonts.uppercaseHeadings ? 0.68 : 1);

export const headline = define({
  name: "Keynote headline",
  category: "Text effects",
  seconds: 4.5,
  layout: "free",
  fields: {
    text: field.text("Text", "The conversation, finally in focus.", { long: true, max: 160 }),
    sub: field.text("Small line", "", { max: 120 }),
    fill: field.choice("Colour", "fade", [["fade", "White to grey"], ["aurora", "Moving colours"], ["accent", "Accent"], ["plain", "White"]]),
    size: field.number("Size", 168, 40, 360, 2),
    stagger: field.number("Gap between", 0.11, 0.01, 0.5, 0.01, "s"),
    blur: field.number("Softness", 34, 0, 90, 1),
    align: field.choice("Align", "center", [["left", "Left"], ["center", "Centre"], ["right", "Right"]]),
    color: field.color("Colour", "accent"),
  },
  Component: ({ text, sub, fill, size, stagger, blur, align, color }) => {
    const { seconds, exit, u, palette, heading, body, portrait, progress, ramp, textIn } = useGraphic();
    const room = useRoom();
    const paint = tone(palette, color);
    const words = text.split(/\s+/).filter(Boolean);
    const out = ease("ease_in", exit);
    const paints: Record<typeof fill, string> = {
      plain: "#FFFFFF",
      fade: "linear-gradient(180deg, #FFFFFF 22%, rgba(255,255,255,0.5) 96%)",
      accent: `linear-gradient(180deg, ${mix(paint, "#ffffff", 0.45)}, ${paint} 78%)`,
      aurora: `linear-gradient(100deg, #FFFFFF, ${mix(paint, "#ffffff", 0.2)} 24%, ${hue(paint, 45)} 44%, ${hue(paint, 90)} 60%, ${mix(hue(paint, 130), "#ffffff", 0.25)} 78%, #FFFFFF)`,
    };
    return (
      <div style={{ maxWidth: u(portrait ? 960 : 1720), textAlign: align, transform: `scale(${1 + progress * 0.045})`, transformOrigin: `${align === "left" ? 0 : align === "right" ? 100 : 50}% 50%` }}>
        <div style={{ ...heading, fontSize: u((portrait ? size * 0.72 : size) * (0.3 + room * 0.7)), lineHeight: 1.02 }}>
          {words.map((word, i) => {
            const t = ease("swift", (seconds - i * stagger) / 1.05);
            const soft = (1 - t) * blur + out * blur;
            return (
              <span key={i}>
                <span
                  style={{
                    display: "inline-block", padding: "0.05em 0.03em 0.16em", margin: "-0.05em -0.03em -0.16em",
                    opacity: clamp01(t * 1.4) * (1 - out), transform: `translateY(${((1 - t) * 0.36).toFixed(4)}em) scale(${(1 + (1 - t) * 0.12).toFixed(4)})`, filter: soft > 0.2 ? `blur(${u(soft)}px)` : undefined,
                    color: "transparent", backgroundImage: fill === "plain" ? "linear-gradient(#fff, #fff)" : paints[fill], backgroundClip: "text", WebkitBackgroundClip: "text",
                    ...(fill === "aurora" && { backgroundSize: "340% 100%", backgroundPosition: `${(100 - i * 13 - seconds * 26).toFixed(1)}% 0` }),
                  }}
                >
                  {word}
                </span>
                {i < words.length - 1 ? " " : ""}
              </span>
            );
          })}
        </div>
        {sub ? <div style={{ ...body, color: textIn("rgba(255,255,255,0.74)"), fontSize: u(44), marginTop: u(30), opacity: ramp(words.length * stagger + 0.35, words.length * stagger + 1.1) * (1 - out) }}>{sub}</div> : null}
      </div>
    );
  },
});

export const editorialHeadline = define({
  name: "Editorial headline",
  category: "Text effects",
  seconds: 4.5,
  layout: "free",
  fields: {
    lines: field.list("Lines", ["Good stories", "need a little silence"], 4, "Line"),
    italic: field.text("Words in serif italic", "stories little silence", { max: 80 }),
    size: field.number("Size", 172, 40, 360, 2),
    stagger: field.number("Gap between", 0.13, 0.02, 0.6, 0.01, "s"),
    align: field.choice("Align", "center", [["left", "Left"], ["center", "Centre"], ["right", "Right"]]),
    color: field.color("Colour", "white"),
    accent: field.color("Italic colour", "accent"),
  },
  Component: ({ lines, italic, size, stagger, align, color, accent }) => {
    const { exit, u, palette, seconds, portrait } = useGraphic();
    const sans = typeface("geist", 600);
    const serif = typeface("instrument-serif", 400, true);
    const wanted = new Set(italic.toLowerCase().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean));
    const starts = lines.map((_, row) => lines.slice(0, row).reduce((sum, line) => sum + line.split(/\s+/).filter(Boolean).length, 0));
    return (
      <div style={{ textAlign: align, fontSize: u(portrait ? size * 0.62 : size), lineHeight: 1.02, color: tone(palette, color), textShadow: softShadow(u, 0.4, tone(palette, color)) }}>
        {lines.map((line, row) => (
          <div key={row}>
            {line.split(/\s+/).filter(Boolean).map((word, i) => {
              const t = ease("swift", (seconds - (starts[row] + i) * stagger) / 0.95);
              const gone = ease("glide", exit * 1.25 - (starts[row] + i) * 0.04);
              const isSerif = wanted.has(word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
              return (
                <span key={i} style={{ display: "inline-block", overflow: "hidden", verticalAlign: "bottom", padding: "0.08em 0.08em 0.2em", margin: "-0.08em 0.02em -0.2em" }}>
                  <span style={{ display: "inline-block", transformOrigin: "0 100%", transform: `translateY(${((1 - t) * 118 - gone * 118).toFixed(2)}%) rotate(${((1 - t) * 7).toFixed(2)}deg)`, ...(isSerif ? { ...serif, fontSize: "1.12em", letterSpacing: "-0.03em", color: tone(palette, accent) } : { ...sans, letterSpacing: "-0.05em" }) }}>{word}</span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    );
  },
});

export const videoText = define({
  name: "Video in type",
  category: "Text effects",
  seconds: 4,
  layout: "fill",
  fields: {
    lines: field.list("Lines", ["LISTEN", "CLOSER"], 4, "Line"),
    font: field.choice("Font", "anton", HEAVY),
    size: field.number("Size", 100, 30, 200, 1, "%"),
    ground: field.color("Colour around", "background"),
    opacity: field.number("Cover", 1, 0.3, 1, 0.01),
    fly: field.toggle("Fly through at the end", true),
  },
  Component: ({ lines, font, size, ground, opacity, fly }) => {
    const { width, height, seconds, length, palette, ramp, exit } = useGraphic();
    const id = useId().replace(/[^a-zA-Z0-9]/g, "");
    const type = useHeavy(font);
    const longest = Math.max(1, ...lines.map((line) => line.length));
    const em = Math.min((width * 0.9) / (longest * WIDE[font]), (height * 0.86) / (lines.length * 0.98)) * (size / 100);
    const through = fly ? ease("ease_in", (seconds - (length - 0.7)) / 0.7) : 0;
    const zoom = (1.14 - ramp(0, 1.1, "swift") * 0.14 + seconds * 0.012) * (1 + through ** 2 * 26);
    const cover = opacity * ramp(0, 0.35) * (fly ? 1 - clamp01((through - 0.55) / 0.45) : 1 - exit);
    return (
      <svg viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: cover }}>
        <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
          <rect width={width} height={height} fill="#fff" />
          <g transform={`translate(${width / 2} ${height / 2}) scale(${zoom.toFixed(4)})`} fill="#000" textAnchor="middle" style={{ fontFamily: type.fontFamily, fontWeight: type.fontWeight, letterSpacing: type.letterSpacing, fontSize: em }}>
            {lines.map((line, i) => {
              const t = ease("swift", (seconds - 0.12 - i * 0.12) / 0.8);
              return <text key={i} x={(1 - t) * width * (i % 2 ? 0.5 : -0.5)} y={(i - (lines.length - 1) / 2) * em * 1 + em * (font === "anton" ? 0.4 : 0.35)}>{line}</text>;
            })}
          </g>
        </mask>
        <rect width={width} height={height} fill={tone(palette, ground)} mask={`url(#${id})`} />
      </svg>
    );
  },
});

export const slabs = define({
  name: "Slab title",
  category: "Text effects",
  seconds: 3.5,
  layout: "free",
  fields: {
    lines: field.list("Lines", ["Nobody", "saw this", "coming"], 5, "Line"),
    font: field.choice("Font", "archivo-black", HEAVY),
    size: field.number("Size", 196, 40, 340, 2),
    slant: field.number("Tilt", -4, -15, 15, 0.5, "°"),
    stagger: field.number("Gap between", 0.14, 0.02, 0.8, 0.01, "s"),
    capitals: field.toggle("Capitals", true),
    first: field.color("First colour", "white"),
    second: field.color("Second colour", "accent"),
  },
  Component: ({ lines, font, size, slant, stagger, capitals, first, second }) => {
    const { seconds, exit, u, palette, portrait } = useGraphic();
    const type = useHeavy(font);
    const em = u(portrait ? size * 0.78 : size);
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", transform: `rotate(${slant}deg)` }}>
        {lines.map((line, i) => {
          const t = ease("swift", (seconds - i * stagger) / 0.7);
          const words = ease("swift", (seconds - i * stagger - 0.14) / 0.7);
          const gone = ease("glide", exit * 1.2 - i * 0.07);
          const name = i % 2 ? second : first;
          const side = i % 2 ? 1 : -1;
          return (
            <span key={i} style={{ position: "relative", zIndex: lines.length - i, display: "block", marginTop: i ? em * -0.08 : 0, marginLeft: em * 0.32 * side, padding: `${em * 0.06}px ${em * 0.24}px ${em * 0.1}px`, background: tone(palette, name), color: inkOn(palette, name), boxShadow: `0 ${u(16)}px ${u(40)}px rgba(0,0,0,0.36)`, clipPath: `inset(-20% ${side < 0 ? `${((1 - t) * 100).toFixed(2)}%` : `${(gone * 100).toFixed(2)}%`} -40% ${side < 0 ? `${(gone * 100).toFixed(2)}%` : `${((1 - t) * 100).toFixed(2)}%`})`, overflow: "hidden" }}>
              <span style={{ ...type, display: "block", fontSize: em, lineHeight: 1, whiteSpace: "nowrap", textTransform: capitals ? "uppercase" : "none", transform: `translateY(${((1 - words) * 110).toFixed(2)}%)` }}>{line}</span>
            </span>
          );
        })}
      </div>
    );
  },
});

const FLAPS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:!?&%$+-/'";
export const flapBoard = define({
  name: "Flap board",
  category: "Text effects",
  seconds: 5,
  layout: "free",
  fields: {
    lines: field.list("Lines", ["NOW BOARDING", "SEASON TWO"], 4, "Line"),
    size: field.number("Size", 128, 40, 260, 2),
    speed: field.number("Flips a second", 17, 6, 40, 1),
    ink: field.color("Letters", "#F7F3E8"),
    accent: field.color("Last line", "accent"),
    frame: field.toggle("Board behind", true),
  },
  Component: ({ lines, size, speed, ink, accent, frame }) => {
    const { seconds, exit, u, palette, pop, portrait } = useGraphic();
    const longest = Math.max(1, ...lines.map((line) => line.length));
    const em = u(Math.min(size, (portrait ? 900 : 1700) / (longest * 0.76)));
    const enter = pop(0, { damping: 22, stiffness: 130 });
    const type = typeface("geist-mono", 600);
    const half = (letter: string, top: boolean, color: string, style: CSSProperties = {}) => (
      <span style={{ position: "absolute", left: 0, right: 0, [top ? "top" : "bottom"]: 0, height: "50%", overflow: "hidden", background: top ? "linear-gradient(#26282d, #1c1e22)" : "linear-gradient(#17191c, #202227)", borderRadius: top ? "0.09em 0.09em 0 0" : "0 0 0.09em 0.09em", ...style }}>
        <span style={{ position: "absolute", left: 0, right: 0, [top ? "top" : "bottom"]: 0, height: "1.22em", lineHeight: "1.22em", textAlign: "center", color }}>{letter}</span>
      </span>
    );
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: em * 0.14, padding: frame ? em * 0.34 : 0, borderRadius: em * 0.24, background: frame ? "linear-gradient(#0f1012, #08090a)" : undefined, boxShadow: frame ? `0 ${u(40)}px ${u(100)}px rgba(0,0,0,0.55), inset 0 ${u(2)}px 0 rgba(255,255,255,0.09)` : undefined, opacity: clamp01(enter * 2) * (1 - exit), transform: `translateY(${u((1 - enter) * 60)}px)` }}>
        {lines.map((line, row) => (
          <div key={row} style={{ display: "flex", gap: em * 0.055 }}>
            {[...line.toUpperCase().padEnd(longest)].map((letter, i) => {
              const target = Math.max(0, FLAPS.indexOf(letter));
              const flips = 5 + Math.floor(hash(i * 3.1 + row * 17) * 7) + i;
              const at = Math.max(0, (seconds - 0.25) * speed - row * 2);
              const step = Math.min(flips, Math.floor(at));
              const part = step >= flips ? 1 : at - Math.floor(at);
              const show = (k: number) => (k >= flips ? FLAPS[target] || letter : k <= 0 ? " " : FLAPS[(target + (flips - k) * 7) % FLAPS.length]);
              const [now, next] = step >= flips ? [show(flips), show(flips)] : [show(step), show(step + 1)];
              const color = row === lines.length - 1 && lines.length > 1 ? tone(palette, accent) : tone(palette, ink);
              return (
                <span key={i} style={{ position: "relative", display: "block", width: "0.7em", height: "1.22em", fontSize: em, ...type, perspective: "3em", boxShadow: "0 0.03em 0.08em rgba(0,0,0,0.6)" }}>
                  {half(next, true, color)}
                  {half(now, false, color)}
                  {part < 0.5 ? half(now, true, color, { transformOrigin: "50% 100%", transform: `rotateX(${-part * 180}deg)`, filter: `brightness(${1 - part * 0.7})` }) : part < 1 ? half(next, false, color, { transformOrigin: "50% 0%", transform: `rotateX(${(1 - part) * 180}deg)`, filter: `brightness(${0.65 + part * 0.35})` }) : null}
                  <span style={{ position: "absolute", left: 0, right: 0, top: "50%", height: Math.max(1, em * 0.018), marginTop: em * -0.009, background: "#050506" }} />
                </span>
              );
            })}
          </div>
        ))}
      </div>
    );
  },
});

export const deepType = define({
  name: "Deep type",
  category: "Text effects",
  seconds: 4,
  layout: "free",
  fields: {
    text: field.text("Text", "BIG IDEA", { max: 40 }),
    font: field.choice("Font", "archivo-black", HEAVY),
    size: field.number("Size", 250, 60, 520, 5),
    depth: field.number("Depth", 46, 4, 120, 1),
    angle: field.number("Direction", 40, -180, 180, 5, "°"),
    face: field.color("Front", "white"),
    side: field.color("Sides", "accent"),
    sway: field.toggle("Sway", true),
  },
  Component: ({ text, font, size, depth, angle, face, side, sway }) => {
    const { seconds, exit, u, palette, portrait } = useGraphic();
    const type = useHeavy(font);
    const letters = [...text];
    const limit = (portrait ? 920 : 1720) / Math.max(1, letters.length * WIDE[font]);
    const em = u(Math.min(size, limit));
    const swing = sway ? Math.sin(seconds * 1.1) : 0;
    const paint = tone(palette, side);
    return (
      <div style={{ ...type, display: "flex", fontSize: em, lineHeight: 1, whiteSpace: "pre", transform: `perspective(${u(1700)}px) rotateY(${(swing * 9).toFixed(2)}deg) rotateX(${(sway ? Math.cos(seconds * 0.9) * 4 : 0).toFixed(2)}deg)`, opacity: 1 - exit }}>
        {letters.map((letter, i) => {
          const t = ease("back", (seconds - i * 0.05) / 0.55);
          const grow = ease("spring", (seconds - 0.22 - i * 0.05) / 0.8) * (1 - ease("ease_in", exit));
          const way = ((angle + swing * 16) * Math.PI) / 180;
          const reach = Math.max(0, grow) * depth;
          const layers = Math.max(1, Math.round(reach));
          const shadow = Array.from({ length: layers }, (_, k) => {
            const share = (k + 1) / layers;
            return `${u(Math.cos(way) * reach * share).toFixed(2)}px ${u(Math.sin(way) * reach * share).toFixed(2)}px 0 ${mix(paint, "#000000", 0.08 + share * 0.5)}`;
          });
          shadow.push(`${u(Math.cos(way) * reach * 1.4).toFixed(2)}px ${u(Math.sin(way) * reach * 1.4 + 20).toFixed(2)}px ${u(44)}px rgba(0,0,0,0.5)`);
          return <span key={i} style={{ position: "relative", zIndex: Math.cos(way) >= 0 ? i : letters.length - i, color: tone(palette, face), textShadow: shadow.join(", "), opacity: clamp01(t * 4), transform: `translateY(${((1 - t) * 0.6).toFixed(4)}em) rotate(${((1 - t) * (i % 2 ? 16 : -16)).toFixed(2)}deg)` }}>{letter}</span>;
        })}
      </div>
    );
  },
});

export const roundBadge = define({
  name: "Turning badge",
  category: "Text effects",
  seconds: 5,
  layout: "free",
  fields: {
    text: field.text("Text", "New episode · Out now · ", { max: 60 }),
    icon: field.icon("Icon", "mic"),
    size: field.number("Size", 380, 120, 900, 10),
    speed: field.number("Turns", 0.12, -1, 1, 0.01),
    capitals: field.toggle("Capitals", true),
    color: field.color("Colour", "accent"),
  },
  Component: ({ text, icon, size, speed, capitals, color }) => {
    const { pop, exit, u, palette, seconds, textIn } = useGraphic();
    const id = useId().replace(/[^a-zA-Z0-9]/g, "");
    const Icon = iconFor(icon);
    const enter = pop(0, { damping: 11, stiffness: 120 });
    const ink = textIn(inkOn(palette, color));
    // Scalloped edge, like a printed seal.
    const teeth = 28;
    const seal = `${Array.from({ length: teeth * 6 }, (_, i) => {
      const a = (i / (teeth * 6)) * Math.PI * 2;
      const r = 97 + Math.cos(a * teeth) * 3;
      return `${i ? "L" : "M"}${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
    }).join("")}Z`;
    const type = typeface("geist", 700);
    return (
      <div style={{ position: "relative", width: u(size), height: u(size), filter: `drop-shadow(0 ${u(20)}px ${u(34)}px rgba(0,0,0,0.42))`, transform: `scale(${enter * (1 - ease("ease_in", exit))}) rotate(${(1 - enter) * -140 + exit * 80}deg)` }}>
        <svg viewBox="-101 -101 202 202" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
          <path d={seal} fill={tone(palette, color)} />
          <circle r={86} fill="none" stroke={ink} strokeWidth={1.4} opacity={0.55} />
          <circle r={48} fill="none" stroke={ink} strokeWidth={1.4} opacity={0.55} />
          <g transform={`rotate(${(seconds * speed * 360).toFixed(2)})`}>
            <path id={id} d="M0 -61A61 61 0 1 1 -0.01 -61" fill="none" />
            <text fill={ink} style={{ ...type, fontSize: 19, textTransform: capitals ? "uppercase" : "none" }}><textPath href={`#${id}`} textLength={378} lengthAdjust="spacing">{text}</textPath></text>
          </g>
        </svg>
        <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: ink }}><Icon size={u(size * 0.24)} strokeWidth={2} /></span>
      </div>
    );
  },
});

export const selection = define({
  name: "Designer’s cursor",
  category: "Text effects",
  seconds: 4.5,
  layout: "free",
  fields: {
    text: field.text("Text", "make it feel alive", { max: 60 }),
    name: field.text("Cursor name", "Maya", { max: 20 }),
    size: field.number("Size", 170, 40, 360, 2),
    color: field.color("Text", "white"),
    line: field.color("Cursor colour", "accent"),
  },
  Component: ({ text, name, size, color, line }) => {
    const { seconds, exit, u, palette, heading, portrait, ramp } = useGraphic();
    const paint = tone(palette, line);
    const drag = ease("glide", (seconds - 0.35) / 0.85);
    const type = ramp(0.55, 1.35, "smooth");
    const leave = ease("glide", (seconds - 1.7) / 1);
    const letters = [...text];
    const room = useRoom();
    const em = Math.min(size, ((portrait ? 760 : 1600) * room) / Math.max(4, letters.length * 0.52));
    const knob = (x: string, y: string) => <span key={x + y} style={{ position: "absolute", left: x, top: y, width: u(18), height: u(18), margin: `${u(-9)}px 0 0 ${u(-9)}px`, background: "#FFFFFF", boxShadow: `0 0 0 ${u(3.5)}px ${paint}` }} />;
    return (
      <div style={{ position: "relative", opacity: (1 - exit) * ramp(0.1, 0.3) }}>
        <div style={{ ...heading, fontSize: u(em), lineHeight: 1.12, color: tone(palette, color), padding: `${u(14)}px ${u(34)}px ${u(24)}px`, whiteSpace: "nowrap" }}>
          {letters.map((letter, i) => {
            const t = ease("spring", (type * (letters.length + 6) - i) / 6);
            return <span key={i} style={{ display: "inline-block", whiteSpace: "pre", opacity: clamp01(t * 2), transform: `translateY(${((1 - t) * 0.35).toFixed(3)}em)` }}>{letter}</span>;
          })}
        </div>
        <span style={{ position: "absolute", left: 0, top: 0, width: `${drag * 100}%`, height: `${drag * 100}%`, boxShadow: `inset 0 0 0 ${u(3.5)}px ${paint}`, background: alpha(paint, 0.1 * (1 - ramp(1.2, 1.6))), opacity: drag > 0 ? 1 : 0 }}>
          {[["0%", "0%"], ["100%", "0%"], ["0%", "100%"], ["100%", "100%"]].map(([x, y]) => knob(x, y))}
        </span>
        <span style={{ position: "absolute", left: `calc(${drag * 100}% + ${u(leave * 90 + Math.sin(seconds * 2) * 6 * leave)}px)`, top: `calc(${drag * 100}% + ${u(leave * 66 + Math.cos(seconds * 1.7) * 6 * leave)}px)`, filter: `drop-shadow(0 ${u(6)}px ${u(10)}px rgba(0,0,0,0.35))` }}>
          <svg viewBox="0 0 24 24" style={{ width: u(74), height: u(74), display: "block" }}><path d="M3 2.5l6.6 18 2.9-7.8 7.9-2.8z" fill={paint} stroke="#fff" strokeWidth={1.6} strokeLinejoin="round" /></svg>
          {name ? <span style={{ position: "absolute", left: u(54), top: u(60), padding: `${u(8)}px ${u(20)}px ${u(10)}px`, borderRadius: `${u(6)}px ${u(28)}px ${u(28)}px ${u(28)}px`, background: paint, color: inkOn(palette, line), ...typeface("geist", 600), fontSize: u(38), whiteSpace: "nowrap" }}>{name}</span> : null}
        </span>
      </div>
    );
  },
});

export const lineByLine = define({
  name: "Fading lines",
  category: "Text effects",
  seconds: 6,
  layout: "free",
  fields: {
    text: field.text("Text", "Say it once with care. Then let the picture finish the sentence for you.", { long: true, max: 320 }),
    highlight: field.text("Keep bright", "finish the sentence", { max: 80 }),
    size: field.number("Size", 92, 30, 220, 2),
    width: field.number("Width", 1300, 400, 1760, 10),
    align: field.choice("Align", "left", [["left", "Left"], ["center", "Centre"]]),
    color: field.color("Colour", "white"),
    accent: field.color("Bright words", "accent"),
  },
  Component: ({ text, highlight, size, width, align, color, accent }) => {
    const { seconds, length, exit, u, palette, heading, portrait } = useGraphic();
    const words = text.split(/\s+/).filter(Boolean);
    const picked = marks(text, highlight);
    // The light reads along the words at the pace of the block, and leaves them lit.
    const pace = Math.max(0.05, Math.min(0.24, (length * 0.5) / words.length));
    const settle = ease("smooth", (seconds - words.length * pace - 0.3) / 0.7);
    return (
      <div style={{ ...heading, width: u(fit(width, portrait)), fontSize: u(portrait ? size * 0.86 : size), lineHeight: 1.16, textAlign: align, color: tone(palette, color), opacity: 1 - exit, textWrap: "pretty" }}>
        {words.map((word, i) => {
          const t = ease("ease_out", (seconds - 0.2 - i * pace) / 0.5);
          const rest = picked.has(i) || picked.size === 0 ? 1 : 1 - settle * 0.62;
          return <span key={i} style={{ opacity: (0.16 + t * 0.84) * rest, color: picked.has(i) ? mix(tone(palette, color), tone(palette, accent), settle) : undefined }}>{word}{i < words.length - 1 ? " " : ""}</span>;
        })}
      </div>
    );
  },
});
