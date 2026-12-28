import type { CSSProperties } from "react";
import { ease } from "../../lib/edl/animate";
import { define, field } from "./define";
import { alpha, clamp01, hash, inkOn, marks, Pieces, softShadow, tone, useGraphic } from "./kit";

const ALIGN = [["left", "Left"], ["center", "Centre"], ["right", "Right"]] as const;
const FONT = [["heading", "Heading"], ["body", "Text"], ["numeric", "Numbers"]] as const;

/** Shared look of free text: the chosen font over a picture. */
function useType(size: number, font: "heading" | "body" | "numeric", color: string, align: CSSProperties["textAlign"] = "center"): CSSProperties {
  const { u, palette, portrait, ...rest } = useGraphic();
  return { ...rest[font], color: tone(palette, color), fontSize: u(size), lineHeight: 1.08, textAlign: align, maxWidth: u(portrait ? 960 : 1640), textWrap: "balance" };
}

export const wordReveal = define({
  name: "Word reveal",
  category: "Text effects",
  seconds: 4,
  layout: "free",
  fields: {
    text: field.text("Text", "Every word arrives on its own beat", { long: true, max: 200 }),
    highlight: field.text("Highlight words", "own beat"),
    style: field.choice("Style", "rise", [["rise", "Rise"], ["drop", "Drop"], ["blur", "Blur"], ["flip", "Flip"], ["skew", "Skew"], ["scale", "Scale"], ["fade", "Fade"]]),
    by: field.choice("Animate", "words", [["words", "By word"], ["letters", "By letter"]]),
    stagger: field.number("Gap between", 0.07, 0.01, 0.4, 0.01, "s"),
    size: field.number("Size", 104, 30, 320, 2),
    align: field.choice("Align", "center", ALIGN),
    font: field.choice("Font", "heading", FONT),
    color: field.color("Colour", "white"),
    accent: field.color("Highlight colour", "accent"),
    shadow: field.toggle("Shadow", true),
  },
  Component: ({ text, highlight, style, by, stagger, size, align, font, color, accent, shadow }) => {
    const { ramp, exit, u, palette } = useGraphic();
    const type = useType(size, font, color, align);
    const picked = marks(text, highlight);
    const words = text.split(/\s+/).filter(Boolean);
    // Letters look up the word they belong to, so a highlight still covers whole words.
    const owner = words.flatMap((word, i) => (by === "letters" ? [...word].map(() => i) : [i]));
    return (
      <div style={{ ...type, opacity: 1 - exit, textShadow: shadow ? softShadow(u) : undefined }}>
        <Pieces text={text} by={by}>
          {(piece, i) => {
            const t = ramp(i * stagger, i * stagger + 0.55, "snappy");
            const q = 1 - t;
            const masked = style === "rise" || style === "drop" || style === "skew";
            const look: Record<typeof style, CSSProperties> = {
              rise: { transform: `translateY(${q * 112}%)` },
              drop: { transform: `translateY(${q * -112}%)` },
              skew: { transform: `translateY(${q * 112}%) skewY(${q * 14}deg)`, transformOrigin: "0 100%" },
              blur: { opacity: t, filter: `blur(${u(q * 22)}px)`, transform: `translateY(${u(q * 26)}px)` },
              flip: { opacity: clamp01(t * 2), transform: `perspective(${u(700)}px) rotateX(${q * -95}deg)`, transformOrigin: "50% 100%" },
              scale: { opacity: clamp01(t * 2), transform: `scale(${0.3 + t * 0.7})` },
              fade: { opacity: t },
            };
            return (
              <span style={{ display: "inline-block", verticalAlign: "top", ...(masked && { overflow: "hidden", padding: "0.06em 0.04em 0.16em", margin: "-0.06em -0.04em -0.16em" }) }}>
                <span style={{ display: "inline-block", color: picked.has(owner[i]) ? tone(palette, accent) : undefined, ...look[style] }}>{piece}</span>
              </span>
            );
          }}
        </Pieces>
      </div>
    );
  },
});

export const highlighter = define({
  name: "Highlighter",
  category: "Text effects",
  seconds: 4,
  layout: "free",
  fields: {
    text: field.text("Text", "This is the part that matters most", { long: true, max: 200 }),
    highlight: field.text("Mark these words", "matters most"),
    style: field.choice("Mark", "marker", [["marker", "Marker"], ["block", "Block"], ["underline", "Underline"], ["strike", "Strike out"], ["box", "Box"]]),
    delay: field.number("Starts after", 0.5, 0, 4, 0.1, "s"),
    size: field.number("Size", 92, 30, 260, 2),
    align: field.choice("Align", "center", ALIGN),
    font: field.choice("Font", "heading", FONT),
    color: field.color("Colour", "white"),
    marker: field.color("Marker colour", "accent"),
  },
  Component: ({ text, highlight, style, delay, size, align, font, color, marker }) => {
    const { ramp, exit, u, palette, pop } = useGraphic();
    const type = useType(size, font, color, align);
    const picked = [...marks(text, highlight)];
    const first = picked[0] ?? 0;
    const ink = tone(palette, marker);
    const enter = pop();
    return (
      <div style={{ ...type, lineHeight: 1.24, opacity: clamp01(enter * 1.5) * (1 - exit), transform: `translateY(${u((1 - enter) * 30)}px)` }}>
        <Pieces text={text} by="words">
          {(word, i) => {
            const on = picked.includes(i);
            const start = delay + (i - first) * 0.16;
            const t = on ? ramp(start, start + 0.32, "smooth") : 0;
            const filled = style === "block" || style === "marker";
            const bar: CSSProperties = {
              position: "absolute",
              // Reaches over the space to the next marked word, so a phrase reads as one stroke.
              left: "-0.1em",
              right: picked.includes(i + 1) ? "-0.32em" : "-0.1em",
              background: ink,
              transform: `scaleX(${t})`,
              transformOrigin: "0 50%",
              ...{
                marker: { top: "0.3em", bottom: "0.06em", borderRadius: "0.1em 0.3em 0.14em 0.24em", rotate: "-0.8deg" },
                block: { top: "0.02em", bottom: "-0.04em" },
                underline: { bottom: "-0.02em", height: "0.1em", borderRadius: "0.1em" },
                strike: { top: "0.6em", height: "0.09em", borderRadius: "0.1em", zIndex: 2 },
                // Neighbouring words share one box: only its two ends are closed.
                box: { top: "-0.02em", bottom: "-0.08em", left: picked.includes(i - 1) ? 0 : "-0.16em", right: picked.includes(i + 1) ? "-0.3em" : "-0.16em", background: "none", border: `0.07em solid ${ink}`, ...(picked.includes(i - 1) && { borderLeft: 0 }), ...(picked.includes(i + 1) && { borderRight: 0 }), borderRadius: `${picked.includes(i - 1) ? 0 : 0.14}em ${picked.includes(i + 1) ? "0 0" : "0.14em 0.14em"} ${picked.includes(i - 1) ? 0 : 0.14}em`, clipPath: `inset(0 ${(1 - t) * 100}% 0 0)`, transform: "none" },
              }[style],
            };
            return (
              <span style={{ position: "relative", display: "inline-block", isolation: "isolate" }}>
                {on ? <span style={{ zIndex: -1, ...bar }} /> : null}
                <span style={{ color: on && filled && t > 0.5 ? inkOn(palette, marker) : undefined, textShadow: on && filled ? undefined : softShadow(u, 0.5, String(type.color)) }}>{word}</span>
              </span>
            );
          }}
        </Pieces>
      </div>
    );
  },
});

const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&@$+=/<>";
export const scramble = define({
  name: "Scramble",
  category: "Text effects",
  seconds: 3.5,
  layout: "free",
  fields: {
    text: field.text("Text", "Decoding the web", { max: 80 }),
    seconds: field.number("Time to settle", 1.2, 0.3, 4, 0.1, "s"),
    size: field.number("Size", 118, 30, 300, 2),
    font: field.choice("Font", "heading", FONT),
    color: field.color("Colour", "white"),
    accent: field.color("Moving letters", "accent"),
  },
  Component: ({ text, seconds: settle, size, font, color, accent }) => {
    const { seconds, frame, exit, u, palette } = useGraphic();
    const type = useType(size, font, color);
    const letters = [...text];
    // Leaves the way it came, so the same graphic can hide the words again.
    const shown = exit > 0 ? 1 - exit : seconds / settle;
    return (
      <div style={{ ...type, whiteSpace: "pre-wrap", textShadow: softShadow(u, 0.6, String(type.color)) }}>
        {letters.map((letter, i) => {
          const at = (i / letters.length) * 0.7 + hash(i + 2) * 0.3;
          if (letter === " ") return " ";
          if (shown >= at) return <span key={i}>{letter}</span>;
          const glyph = GLYPHS[Math.floor(hash(Math.floor(frame / 2) * 13 + i * 7) * GLYPHS.length)];
          const near = shown > at - 0.35;
          return (
            <span key={i} style={{ position: "relative", display: "inline-block" }}>
              <span style={{ opacity: 0 }}>{letter}</span>
              <span style={{ position: "absolute", inset: 0, textAlign: "center", color: tone(palette, accent), opacity: near ? 1 : 0 }}>{glyph}</span>
            </span>
          );
        })}
      </div>
    );
  },
});

export const slicedTitle = define({
  name: "Sliced title",
  category: "Text effects",
  seconds: 3,
  layout: "free",
  fields: {
    text: field.text("Text", "CUT THROUGH", { max: 60 }),
    slices: field.number("Slices", 3, 2, 8, 1),
    distance: field.number("Slide distance", 420, 40, 1200, 10),
    size: field.number("Size", 230, 60, 480, 2),
    color: field.color("Colour", "white"),
    line: field.toggle("Cutting line", true),
    accent: field.color("Line colour", "accent"),
  },
  Component: ({ text, slices, distance, size, color, line, accent }) => {
    const { ramp, exit, u, palette } = useGraphic();
    const type = useType(size, "heading", color);
    const join = ramp(0.12, 0.72, "snappy");
    const cut = ramp(0, 0.4, "smooth");
    return (
      <div style={{ ...type, position: "relative", lineHeight: 1, whiteSpace: "nowrap", maxWidth: undefined }}>
        <span style={{ opacity: 0 }}>{text}</span>
        {Array.from({ length: slices }, (_, i) => {
          const side = i % 2 === 0 ? -1 : 1;
          const gone = ease("ease_in", exit);
          return (
            <span key={i} style={{ position: "absolute", inset: 0, clipPath: `inset(${(i / slices) * 116 - 8}% -20% ${108 - ((i + 1) / slices) * 116}% -20%)`, transform: `translateX(${u(side * distance * (1 - join) - side * distance * gone)}px)`, opacity: clamp01(join * 3) * (1 - gone), textShadow: softShadow(u, 0.4, String(type.color)) }}>
              {text}
            </span>
          );
        })}
        {line ? <span style={{ position: "absolute", left: "-12%", right: "-12%", top: "50%", height: u(5), background: tone(palette, accent), transform: `rotate(-2deg) scaleX(${cut})`, transformOrigin: "0 50%", opacity: 1 - ramp(0.35, 0.75) }} /> : null}
      </div>
    );
  },
});

export const ticker = define({
  name: "Text rows",
  category: "Text effects",
  seconds: 4,
  layout: "fill",
  fields: {
    text: field.text("Text", "NEW EPISODE", { max: 60 }),
    separator: field.text("Between", "✦", { max: 6 }),
    rows: field.number("Rows", 5, 1, 12, 1),
    speed: field.number("Speed", 0.5, 0, 2, 0.05),
    angle: field.number("Tilt", -8, -45, 45, 1, "°"),
    size: field.number("Size", 190, 40, 420, 2),
    outline: field.toggle("Outline every other row", true),
    color: field.color("Colour", "accent"),
    ground: field.color("Background", "background"),
    cover: field.toggle("Fill the frame", true),
  },
  Component: ({ text, separator, rows, speed, angle, size, outline, color, ground, cover }) => {
    const { seconds, exit, u, palette, heading, ramp, pop } = useGraphic();
    const ink = tone(palette, color);
    const open = pop();
    const line = `${text} ${separator} `.repeat(Math.ceil(26 / Math.max(3, text.length)) + 3);
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: cover ? tone(palette, ground) : undefined, clipPath: cover ? `inset(${50 - clamp01(open) * 50}% 0)` : undefined, opacity: 1 - exit }}>
        <div style={{ position: "absolute", left: "-30%", right: "-30%", top: "50%", transform: `translateY(-50%) rotate(${angle}deg)` }}>
          {Array.from({ length: rows }, (_, i) => {
            const way = i % 2 === 0 ? -1 : 1;
            const hollow = outline && i % 2 === 1;
            const t = ramp(i * 0.05, i * 0.05 + 0.6, "snappy");
            return (
              <div key={i} style={{ ...heading, textWrap: "nowrap", whiteSpace: "nowrap", fontSize: u(size), lineHeight: 1.06, color: hollow ? "transparent" : ink, WebkitTextStroke: hollow ? `${u(3)}px ${ink}` : undefined, transform: `translateX(calc(-22% + ${u(way * (seconds * speed * 420) + way * (1 - t) * -500)}px))`, opacity: t }}>
                {line}
              </div>
            );
          })}
        </div>
      </div>
    );
  },
});

export const waveText = define({
  name: "Wave text",
  category: "Text effects",
  seconds: 4,
  layout: "free",
  fields: {
    text: field.text("Text", "Feel the rhythm", { max: 80 }),
    height: field.number("Height", 26, 2, 120, 1),
    speed: field.number("Speed", 0.7, 0.1, 3, 0.05),
    size: field.number("Size", 130, 30, 320, 2),
    font: field.choice("Font", "heading", FONT),
    color: field.color("Colour", "white"),
    accent: field.color("Crest colour", "accent"),
  },
  Component: ({ text, height, speed, size, font, color, accent }) => {
    const { seconds, exit, u, palette, ramp } = useGraphic();
    const type = useType(size, font, color);
    return (
      <div style={{ ...type, opacity: 1 - exit, textShadow: softShadow(u, 0.6, String(type.color)) }}>
        <Pieces text={text} by="letters">
          {(letter, i) => {
            const wave = Math.sin(seconds * speed * Math.PI * 2 - i * 0.45);
            const t = ramp(i * 0.025, i * 0.025 + 0.4, "back");
            return <span style={{ display: "inline-block", opacity: clamp01(t * 2), transform: `translateY(${u(-wave * height + (1 - t) * 60)}px) rotate(${wave * 3}deg)`, color: `color-mix(in srgb, ${tone(palette, accent)} ${(clamp01(wave) * 100).toFixed(0)}%, ${tone(palette, color)})` }}>{letter}</span>;
          }}
        </Pieces>
      </div>
    );
  },
});

export const shineText = define({
  name: "Shine text",
  category: "Text effects",
  seconds: 4,
  layout: "free",
  fields: {
    text: field.text("Text", "Brand new", { max: 100 }),
    from: field.color("From", "#FFFFFF"),
    middle: field.color("Through", "accent"),
    to: field.color("To", "#8E9BFF"),
    speed: field.number("Speed", 0.35, 0, 2, 0.05),
    size: field.number("Size", 170, 30, 420, 2),
    font: field.choice("Font", "heading", FONT),
    glow: field.number("Glow", 0.4, 0, 1, 0.05),
  },
  Component: ({ text, from, middle, to, speed, size, font, glow }) => {
    const { seconds, exit, u, palette, pop } = useGraphic();
    const type = useType(size, font, "white");
    const enter = pop();
    const [a, b, c] = [from, middle, to].map((value) => tone(palette, value));
    return (
      <div style={{ opacity: clamp01(enter * 1.4) * (1 - exit), transform: `translateY(${u((1 - enter) * 44)}px) scale(${0.94 + enter * 0.06})`, filter: `blur(${u((1 - clamp01(enter)) * 12)}px) drop-shadow(0 0 ${u(glow * 60)}px ${alpha(b, glow)})` }}>
        <div style={{ ...type, padding: "0.05em 0.06em 0.12em", backgroundImage: `linear-gradient(100deg, ${a}, ${b} 25%, ${c} 50%, ${b} 75%, ${a})`, backgroundSize: "200% 100%", backgroundPosition: `${(-seconds * speed * 100).toFixed(2)}% 0`, backgroundClip: "text", WebkitBackgroundClip: "text", color: "transparent" }}>{text}</div>
      </div>
    );
  },
});

export const outlineFill = define({
  name: "Outline and fill",
  category: "Text effects",
  seconds: 3.5,
  layout: "free",
  fields: {
    text: field.text("Text", "FILL IT UP", { max: 60 }),
    seconds: field.number("Fill time", 1.4, 0.2, 5, 0.1, "s"),
    waves: field.toggle("Liquid edge", true),
    size: field.number("Size", 230, 60, 460, 2),
    outline: field.color("Outline", "white"),
    fill: field.color("Fill", "accent"),
  },
  Component: ({ text, seconds: time, waves, size, outline, fill }) => {
    const { seconds, ramp, exit, u, palette, pop } = useGraphic();
    const type = useType(size, "heading", "white");
    const level = ramp(0.25, 0.25 + time, "smooth");
    const enter = pop();
    const surface = Array.from({ length: 25 }, (_, i) => {
      const x = (i / 24) * 100;
      const y = 104 - level * 112 + (waves ? Math.sin(i * 0.7 + seconds * 6) * 3.4 * (1 - level * 0.6) : 0);
      return `${x.toFixed(1)}% ${y.toFixed(2)}%`;
    });
    return (
      <div style={{ ...type, position: "relative", lineHeight: 1.02, opacity: clamp01(enter * 1.5) * (1 - exit), transform: `scale(${0.9 + enter * 0.1})` }}>
        <span style={{ color: "transparent", WebkitTextStroke: `${u(Math.max(2, size * 0.013))}px ${tone(palette, outline)}` }}>{text}</span>
        <span style={{ position: "absolute", inset: 0, color: tone(palette, fill), clipPath: `polygon(${surface.join(",")}, 100% 130%, 0% 130%)` }}>{text}</span>
      </div>
    );
  },
});

export const echoText = define({
  name: "Echo text",
  category: "Text effects",
  seconds: 3,
  layout: "free",
  fields: {
    text: field.text("Text", "LOUDER", { max: 40 }),
    copies: field.number("Copies", 6, 1, 14, 1),
    spread: field.number("Spread", 34, 0, 140, 1),
    angle: field.number("Direction", 90, 0, 360, 5, "°"),
    size: field.number("Size", 250, 60, 480, 2),
    color: field.color("Colour", "white"),
    trail: field.color("Trail", "accent"),
    drift: field.toggle("Keep moving", true),
  },
  Component: ({ text, copies, spread, angle, size, color, trail, drift }) => {
    const { seconds, exit, u, palette, pop } = useGraphic();
    const type = useType(size, "heading", color);
    const open = pop(0.05, { damping: 11 });
    const enter = pop();
    const reach = spread * open * (drift ? 1 + Math.sin(seconds * 2.4) * 0.22 : 1) * (1 - exit);
    const rad = (angle * Math.PI) / 180;
    return (
      <div style={{ ...type, position: "relative", lineHeight: 1, whiteSpace: "nowrap", maxWidth: undefined, opacity: clamp01(enter * 1.6) * (1 - exit) }}>
        {Array.from({ length: copies }, (_, i) => {
          const n = copies - i;
          return <span key={i} style={{ position: "absolute", inset: 0, color: "transparent", WebkitTextStroke: `${u(3)}px ${tone(palette, trail)}`, opacity: 1 - n / (copies + 1), transform: `translate(${u(Math.cos(rad) * reach * n)}px, ${u(Math.sin(rad) * reach * n)}px)` }}>{text}</span>;
        })}
        <span style={{ position: "relative", textShadow: softShadow(u, 0.45, String(type.color)) }}>{text}</span>
      </div>
    );
  },
});

export const wordSwap = define({
  name: "Word swap",
  category: "Text effects",
  seconds: 5,
  layout: "free",
  fields: {
    before: field.text("Before", "We make it", { max: 60 }),
    words: field.list("Words that change", ["faster", "simpler", "better"], 8, "Word"),
    after: field.text("After", "", { max: 60 }),
    size: field.number("Size", 116, 30, 280, 2),
    font: field.choice("Font", "heading", FONT),
    color: field.color("Colour", "white"),
    accent: field.color("Changing words", "accent"),
    boxed: field.toggle("Put them in a box", false),
  },
  Component: ({ before, words, after, size, font, color, accent, boxed }) => {
    const { seconds, length, exit, u, palette, pop } = useGraphic();
    const type = useType(size, font, color);
    const list = words.filter(Boolean);
    const each = Math.max(0.5, (length - 0.5) / Math.max(1, list.length));
    const position = Math.min(list.length - 1, seconds / each);
    const index = Math.max(0, Math.floor(position));
    const roll = index < list.length - 1 ? ease("snappy", clamp01((position - index - (1 - 0.34 / each)) / (0.34 / each))) : 0;
    const enter = pop();
    const longest = list.reduce((a, b) => (b.length > a.length ? b : a), "");
    const ink = tone(palette, accent);
    return (
      <div style={{ ...type, lineHeight: 1.2, opacity: clamp01(enter * 1.5) * (1 - exit), transform: `translateY(${u((1 - enter) * 36)}px)`, textShadow: boxed ? undefined : softShadow(u, 0.6, String(type.color)) }}>
        {before}{" "}
        <span style={{ position: "relative", display: "inline-block", verticalAlign: "bottom", overflow: "hidden", padding: "0 0.14em", color: boxed ? inkOn(palette, accent) : ink, background: boxed ? ink : undefined, borderRadius: boxed ? "0.14em" : undefined }}>
          <span style={{ opacity: 0 }}>{longest}</span>
          {[list[index], list[index + 1]].map((word, i) => word ? (
            <span key={i} style={{ position: "absolute", inset: "0 0.14em", textAlign: "left", transform: `translateY(${(i - roll) * 100}%)`, opacity: i === 0 ? 1 - roll : roll }}>{word}</span>
          ) : null)}
        </span>{" "}
        {after}
      </div>
    );
  },
});

export const bigType = define({
  name: "Stacked type",
  category: "Text effects",
  seconds: 3.5,
  layout: "fill",
  fields: {
    lines: field.list("Lines", ["STOP", "GUESSING", "START", "TESTING"], 6, "Line"),
    beat: field.number("Beat", 0.28, 0.05, 1.5, 0.01, "s"),
    accentEvery: field.number("Accent every", 2, 0, 4, 1),
    color: field.color("Colour", "white"),
    accent: field.color("Accent colour", "accent"),
    ground: field.color("Background", "background"),
    cover: field.toggle("Fill the frame", true),
  },
  Component: ({ lines, beat, accentEvery, color, accent, ground, cover }) => {
    const { ramp, exit, palette, heading, width, height, unit, seconds } = useGraphic();
    const shown = lines.filter(Boolean);
    const roomW = width * 0.88;
    // Short words are set larger, so every line fills the same width without being stretched.
    const natural = shown.map((line) => roomW / (Math.max(2, line.length) * 0.66));
    const fit = Math.min(1, (height * 0.86) / natural.reduce((sum, size) => sum + size * 0.88, 0.001));
    const landed = Math.min(shown.length, Math.floor(seconds / beat) + 1);
    const kick = 1 + 0.03 * Math.exp(-((seconds % beat) / beat) * 5) * (seconds < shown.length * beat ? 1 : 0);
    return (
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: cover ? tone(palette, ground) : undefined, opacity: 1 - exit, transform: `scale(${kick + ramp(0, 6, "linear") * 0.05})` }}>
        {shown.map((line, i) => {
          const t = ramp(i * beat, i * beat + 0.22, "ease_out");
          const size = natural[i] * fit;
          return (
            <svg key={i} width={roomW * fit} height={size * 0.88} viewBox={`0 0 ${roomW * fit} ${size * 0.88}`} style={{ overflow: "visible", opacity: i < landed ? 1 : 0, transform: `scale(${1 + (1 - t) * 0.6})`, filter: t < 1 ? `blur(${(1 - t) * 10 * unit}px)` : undefined }}>
              <text x={(roomW * fit) / 2} y={size * 0.77} textAnchor="middle" textLength={line.length > 2 ? roomW * fit : undefined} lengthAdjust="spacingAndGlyphs" fill={tone(palette, accentEvery > 0 && (i + 1) % accentEvery === 0 ? accent : color)} style={{ fontFamily: heading.fontFamily, fontWeight: heading.fontWeight, fontSize: size, textTransform: heading.textTransform }}>{line}</text>
            </svg>
          );
        })}
      </div>
    );
  },
});

export const neonSign = define({
  name: "Neon sign",
  category: "Text effects",
  seconds: 4,
  layout: "free",
  fields: {
    text: field.text("Text", "On air", { max: 40 }),
    size: field.number("Size", 190, 40, 400, 2),
    color: field.color("Glow", "#FF3D81"),
    frame: field.toggle("Tube frame", true),
    flicker: field.toggle("Flicker on", true),
  },
  Component: ({ text, size, color, frame: tube, flicker }) => {
    const { frame, seconds, exit, u, palette } = useGraphic();
    const type = useType(size, "heading", "white");
    const glow = tone(palette, color);
    const warm = clamp01(seconds / 0.9);
    const on = !flicker || warm >= 1 ? (hash(Math.floor(frame / 3) + 5) > 0.985 ? 0.75 : 1) : hash(Math.floor(frame / 2) + 3) < warm * 1.1 ? 1 : 0.12;
    const halo = [4, 14, 36, 90].map((r) => `0 0 ${u(r)}px ${glow}`).join(", ");
    return (
      <div style={{ ...type, lineHeight: 1.1, padding: tube ? `${u(size * 0.22)}px ${u(size * 0.42)}px ${u(size * 0.3)}px` : undefined, opacity: (0.28 + on * 0.72) * (1 - exit), color: on > 0.5 ? "#FFF6FA" : alpha(glow, 0.5), textShadow: on > 0.5 ? halo : undefined, border: tube ? `${u(7)}px solid ${on > 0.5 ? "#FFF6FA" : alpha(glow, 0.4)}` : undefined, borderRadius: u(size * 0.26), boxShadow: tube && on > 0.5 ? `${halo}, inset 0 0 ${u(40)}px ${alpha(glow, 0.55)}` : undefined }}>
        {text}
      </div>
    );
  },
});

export const stickerText = define({
  name: "Sticker text",
  category: "Text effects",
  seconds: 3,
  layout: "free",
  fields: {
    text: field.text("Text", "No way!", { max: 40 }),
    size: field.number("Size", 170, 40, 380, 2),
    angle: field.number("Tilt", -7, -30, 30, 1, "°"),
    color: field.color("Fill", "accent"),
    edge: field.color("Edge", "white"),
    wobble: field.toggle("Wobble", true),
  },
  Component: ({ text, size, angle, color, edge, wobble }) => {
    const { seconds, exit, u, palette, pop } = useGraphic();
    const type = useType(size, "heading", color);
    const enter = pop(0, { damping: 9, stiffness: 190 });
    const outer = tone(palette, edge);
    // Eight steps a second, like paper being nudged by hand.
    const nudge = wobble ? (hash(Math.floor(seconds * 8)) - 0.5) * 3 : 0;
    const ring = Array.from({ length: 20 }, (_, i) => `${u(Math.cos((i / 20) * Math.PI * 2) * size * 0.075).toFixed(1)}px ${u(Math.sin((i / 20) * Math.PI * 2) * size * 0.075).toFixed(1)}px 0 ${outer}`).join(", ");
    return (
      <div style={{ transform: `rotate(${angle + nudge + (1 - enter) * 24}deg) scale(${Math.max(0, enter) * (1 - exit)})`, filter: `drop-shadow(0 ${u(10)}px ${u(16)}px rgba(0,0,0,0.45))` }}>
        <div style={{ ...type, lineHeight: 1.05, padding: "0.1em 0.12em", textShadow: ring }}>{text}</div>
      </div>
    );
  },
});
