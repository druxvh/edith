import { useId } from "react";
import { ease } from "../../lib/edl/animate";
import { jitter } from "../fx/noise";
import { typeface } from "../typefaces";
import { define, field } from "./define";
import { alpha, clamp01, hash, Pieces, tone, useGraphic } from "./kit";
import { hue, mix, stepped } from "./material";
import { paperGrain } from "./sketch";

/** Letters made of something: tiles, balloons, chalk, a rubber stamp, a broken signal. */

const count = (text: string) => [...text.replace(/\s/g, "")].length;

export const letterTiles = define({
  name: "Letter tiles",
  category: "Text effects",
  seconds: 4,
  layout: "free",
  fields: {
    text: field.text("Words", "WORD BY WORD", { max: 40 }),
    size: field.number("Tile size", 140, 50, 320, 2),
    points: field.toggle("Points in the corner", true),
    lean: field.number("Untidiness", 0.5, 0, 1, 0.05),
    stagger: field.number("Between letters", 0.05, 0, 0.3, 0.01, "s"),
    tile: field.color("Tiles", "#F3E3BF"),
    ink: field.color("Letters", "#2A2118"),
  },
  Component: ({ text, size, points, lean, stagger, tile, ink }) => {
    const { seconds, exit, u, palette, portrait } = useGraphic();
    const [wood, dark] = [tone(palette, tile), tone(palette, ink)];
    const longest = Math.max(1, ...text.split(/\s+/).map((word) => [...word].length));
    const em = Math.min(size, (portrait ? 940 : 1720) / (longest * 1.07));
    const worth = (letter: string) => ({ Q: 10, Z: 10, J: 8, X: 8, K: 5, F: 4, H: 4, V: 4, W: 4, Y: 4, B: 3, C: 3, M: 3, P: 3, D: 2, G: 2 })[letter] ?? 1;
    return (
      <div style={{ textAlign: "center", fontSize: u(em), lineHeight: 1, maxWidth: u(portrait ? 980 : 1780), opacity: 1 - exit }}>
        <Pieces text={text.toUpperCase()} by="letters">
          {(letter, i) => {
            const t = ease("bounce", (seconds - i * stagger) / 0.75);
            const tilt = jitter(i * 7 + 2) * lean * 9;
            return (
              <span style={{ position: "relative", display: "inline-grid", placeItems: "center", width: u(em), height: u(em * 1.05), margin: `${u(em * 0.05)}px ${u(em * 0.035)}px`, borderRadius: u(em * 0.11), color: dark, background: `linear-gradient(150deg, ${mix(wood, "#ffffff", 0.45)}, ${wood} 55%, ${mix(wood, "#7a5a28", 0.18)})`, boxShadow: `inset 0 ${u(em * 0.025)}px 0 rgba(255,255,255,0.75), 0 ${u(em * 0.055)}px 0 ${mix(wood, "#5d4117", 0.45)}, 0 ${u(em * 0.14)}px ${u(em * 0.22)}px rgba(0,0,0,0.45)`, opacity: clamp01((seconds - i * stagger) * 9), transform: `translateY(${u((1 - t) * -520)}px) rotate(${(tilt + (1 - t) * jitter(i * 3) * 60).toFixed(2)}deg)` }}>
                <span style={{ position: "absolute", inset: 0, borderRadius: "inherit", ...paperGrain, backgroundSize: u(200), opacity: 0.45 }} />
                <span style={{ position: "relative", ...typeface("archivo-black", 400), fontSize: u(em * 0.66) }}>{letter}</span>
                {points && /[A-Z]/.test(letter) ? <span style={{ position: "absolute", right: u(em * 0.1), bottom: u(em * 0.07), ...typeface("geist", 700), fontSize: u(em * 0.17) }}>{worth(letter)}</span> : null}
              </span>
            );
          }}
        </Pieces>
      </div>
    );
  },
});

export const balloons = define({
  name: "Balloon letters",
  category: "Text effects",
  seconds: 4.5,
  layout: "free",
  fields: {
    text: field.text("Words", "HOORAY", { max: 24 }),
    size: field.number("Size", 260, 80, 520, 5),
    float: field.number("Floating", 0.6, 0, 1.5, 0.05),
    shine: field.number("Shine", 0.9, 0, 1.6, 0.05),
    spread: field.number("Colour spread", 40, 0, 160, 5, "°"),
    strings: field.toggle("Strings", false),
    color: field.color("Colour", "accent"),
  },
  Component: ({ text, size, float, shine, spread, strings, color }) => {
    const { seconds, exit, u, palette, portrait } = useGraphic();
    const id = `foil${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
    const paint = tone(palette, color);
    const total = Math.max(1, count(text));
    const longest = Math.max(1, ...text.split(/\s+/).map((word) => [...word].length));
    const em = Math.min(size, (portrait ? 940 : 1720) / (longest * 0.8));
    const px = (value: number) => u(em * value).toFixed(3);
    return (
      <div style={{ textAlign: "center", lineHeight: 1.04, maxWidth: u(portrait ? 1000 : 1800), ...typeface("montserrat", 900), fontSize: u(em) }}>
        {/* The letter's own shape, blurred, is how high the skin stands; light from the upper left does the rest. */}
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
          <filter id={id} x="-25%" y="-25%" width="150%" height="150%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation={px(0.034)} result="skin" />
            <feDiffuseLighting in="skin" surfaceScale={px(0.13)} diffuseConstant="1.18" lightingColor="#ffffff" result="light"><feDistantLight azimuth="242" elevation="54" /></feDiffuseLighting>
            <feComposite in="light" in2="SourceGraphic" operator="arithmetic" k1="1.06" k2="0" k3="0.08" k4="0" result="lit" />
            <feComposite in="lit" in2="SourceAlpha" operator="in" result="body" />
            <feSpecularLighting in="skin" surfaceScale={px(0.11)} specularConstant={(shine * 1.35).toFixed(3)} specularExponent="24" lightingColor="#ffffff" result="glint"><feDistantLight azimuth="236" elevation="50" /></feSpecularLighting>
            <feComposite in="glint" in2="SourceAlpha" operator="in" result="glintin" />
            <feMerge><feMergeNode in="body" /><feMergeNode in="glintin" /></feMerge>
          </filter>
        </svg>
        <Pieces text={text} by="letters">
          {(letter, i) => {
            const t = ease("elastic", (seconds - i * 0.08) / 1.2);
            const up = ease("ease_in", exit * 1.1 - (i % 3) * 0.05);
            const c = hue(paint, (i / total) * spread);
            const [bob, lean] = [Math.sin(seconds * 1.5 + i * 0.9) * 13 * float, Math.sin(seconds * 1.1 + i * 1.4) * 4.5 * float];
            return (
              <span style={{ position: "relative", display: "inline-block", margin: `0 ${u(em * 0.018)}px`, opacity: clamp01((seconds - i * 0.08) * 7) * (1 - clamp01(up * 1.4)), transform: `translateY(${u(bob - up * 520)}px) rotate(${lean.toFixed(2)}deg) scale(${Math.max(0, t).toFixed(3)})`, transformOrigin: "50% 80%" }}>
                {strings ? <svg viewBox="0 0 20 200" preserveAspectRatio="none" style={{ position: "absolute", left: "50%", top: "86%", width: u(em * 0.1), height: u(em * 1.5), marginLeft: u(em * -0.05) }}><path d={`M10 0C${(10 + lean * 2).toFixed(1)} 60 ${(10 - lean * 3).toFixed(1)} 120 ${(10 + lean).toFixed(1)} 200`} fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth={2} /></svg> : null}
                <span style={{ position: "relative", display: "inline-block", color: c, WebkitTextStroke: `${u(em * 0.085)}px ${c}`, paintOrder: "stroke fill", strokeLinejoin: "round", filter: `url(#${id}) drop-shadow(0 ${u(em * 0.05)}px ${u(em * 0.08)}px rgba(0,0,0,0.42))` }}>{letter}</span>
              </span>
            );
          }}
        </Pieces>
      </div>
    );
  },
});

export const chalkboard = define({
  name: "Chalkboard",
  category: "Sketch",
  seconds: 5.5,
  layout: "fill",
  fields: {
    title: field.text("Title", "Today’s lesson", { max: 40 }),
    lines: field.list("Lines", ["Start before you are ready", "Finish before it is perfect", "Repeat"], 5, "Line"),
    size: field.number("Text size", 108, 40, 180, 1),
    writing: field.number("Writes in", 2.6, 0.5, 8, 0.1, "s"),
    board: field.color("Board", "#1F3A33"),
    chalk: field.color("Chalk", "#F5F3EA"),
    second: field.color("Title chalk", "#FFD98A"),
    cover: field.number("Cover the video", 0.97, 0.3, 1, 0.01),
  },
  Component: ({ title, lines, size, writing, board, chalk, second, cover }) => {
    const { seconds, exit, u, palette, portrait, ramp } = useGraphic();
    const list = lines.filter(Boolean);
    const letters = [title, ...list].map((line) => line.length);
    const whole = Math.max(1, letters.reduce((a, b) => a + b, 0));
    const ground = tone(palette, board);
    const written = clamp01((seconds - 0.4) / writing) * whole;
    const line = (text: string, i: number, big: boolean) => {
      const before = letters.slice(0, i).reduce((a, b) => a + b, 0);
      const share = clamp01((written - before) / Math.max(1, text.length));
      const paint = tone(palette, big ? second : chalk);
      return (
        <div key={i} style={{ position: "relative", width: "max-content", maxWidth: "100%", ...typeface("caveat", 700), fontSize: u(big ? size * 1.5 : size), lineHeight: 1.12, color: paint, transform: `rotate(${(jitter(i * 5 + 1) * 1.1).toFixed(2)}deg)`, clipPath: `inset(-20% ${((1 - share) * 100).toFixed(2)}% -20% -4%)`, textShadow: `0 0 ${u(2)}px ${alpha(paint, 0.55)}, ${u(1.5)}px ${u(1)}px ${u(6)}px ${alpha(paint, 0.2)}` }}>
          {text}{big ? <svg viewBox="0 0 400 18" preserveAspectRatio="none" style={{ display: "block", width: "100%", height: u(16) }}><path d="M4 10C90 2 180 16 260 8S370 6 396 11" fill="none" stroke={paint} strokeWidth={4} strokeLinecap="round" pathLength={1} strokeDasharray={`${ease("ease_out", (written - before - text.length) / 6)} 1`} opacity={written > before + text.length ? 1 : 0} /></svg> : null}
        </div>
      );
    };
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", opacity: ramp(0, 0.35) * (1 - exit) }}>
        <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at 40% 35%, ${mix(ground, "#ffffff", 0.1)}, ${ground} 60%, ${mix(ground, "#000000", 0.3)})`, opacity: cover }} />
        {/* Old chalk that never quite comes off. */}
        <div style={{ position: "absolute", inset: "-10%", opacity: 0.22, background: `radial-gradient(ellipse 40% 16% at 30% 40%, ${alpha("#ffffff", 0.35)}, transparent), radial-gradient(ellipse 46% 12% at 66% 66%, ${alpha("#ffffff", 0.3)}, transparent), radial-gradient(ellipse 30% 18% at 76% 22%, ${alpha("#ffffff", 0.24)}, transparent)`, transform: "rotate(-9deg)" }} />
        <div style={{ position: "absolute", inset: 0, ...paperGrain, backgroundSize: u(280), opacity: 0.7, mixBlendMode: "overlay" }} />
        <div style={{ position: "absolute", inset: 0, boxShadow: `inset 0 0 0 ${u(24)}px #7A5432, inset 0 0 0 ${u(28)}px #4b3018, inset 0 0 ${u(120)}px rgba(0,0,0,0.5)` }} />
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: u(size * 0.34), padding: `${u(80)}px ${u(portrait ? 90 : 210)}px` }}>{title ? line(title, 0, true) : null}{list.map((text, i) => line(text, i + 1, false))}</div>
      </div>
    );
  },
});

export const rubberStamp = define({
  name: "Rubber stamp",
  category: "Sketch",
  seconds: 3,
  layout: "free",
  fields: {
    text: field.text("Word", "APPROVED", { max: 20 }),
    small: field.text("Small line", "", { max: 40 }),
    size: field.number("Size", 190, 60, 400, 5),
    angle: field.number("Tilt", -9, -45, 45, 1, "°"),
    shape: field.choice("Shape", "box", [["box", "Box"], ["round", "Round"], ["none", "Only the word"]]),
    worn: field.number("Worn", 0.5, 0, 1, 0.05),
    lands: field.number("Lands at", 0.4, 0, 6, 0.1, "s"),
    color: field.color("Ink", "#D92C2C"),
  },
  Component: ({ text, small, size, angle, shape, worn, lands, color }) => {
    const { seconds, exit, u, palette, portrait } = useGraphic();
    const paint = tone(palette, color);
    const em = Math.min(size, (portrait ? 690 : 1500) / Math.max(3, text.length * 0.74));
    const t = clamp01((seconds - lands + 0.14) / 0.14);
    const after = Math.max(0, seconds - lands);
    const shake = Math.exp(-after * 16) * Math.sin(after * 90) * (t >= 1 ? 1 : 0);
    // Holes where the ink did not take. The same ones for as long as the mark is there.
    const holes = `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='420' height='420'><filter id='w'><feTurbulence type='fractalNoise' baseFrequency='0.035 0.06' numOctaves='4' seed='5'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${(7).toFixed(1)} 0 0 0 ${(-3.05 + (1 - worn) * 3.4).toFixed(2)}'/></filter><rect width='420' height='420' filter='url(#w)'/></svg>`)}")`;
    const wear = worn > 0 ? { maskImage: holes, WebkitMaskImage: holes, maskSize: u(420), WebkitMaskSize: u(420) } : {};
    const id = `stamp${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
    const around = small.trim().toUpperCase();
    // As large as fits between the two sides of the inner ring.
    const word = Math.min(38, 166 / Math.max(2.4, text.length * 0.78));
    return (
      <div style={{ opacity: clamp01(t * 2.5) * (1 - exit), transform: `rotate(${(angle + shake * 1.4).toFixed(2)}deg) scale(${(1 + (1 - ease("ease_in", t)) * 1.7).toFixed(4)}) translate(${u(shake * 7)}px, ${u(shake * 5)}px)`, mixBlendMode: "normal" }}>
        {shape === "round" ? (
          <svg viewBox="-104 -104 208 208" style={{ width: u(size * 3.4), height: u(size * 3.4), overflow: "visible", ...wear }} fill="none" stroke={paint}>
            <defs>
              <path id={`${id}a`} d="M-75 0A75 75 0 0 1 75 0" />
              <path id={`${id}b`} d="M-85 0A85 85 0 0 0 85 0" />
              <mask id={`${id}m`}><rect x={-104} y={-104} width={208} height={208} fill="#fff" /><rect x={-104} y={-word * 0.62} width={208} height={word * 1.24} fill="#000" /></mask>
            </defs>
            <g mask={`url(#${id}m)`}>
              <circle r={99} strokeWidth={6} /><circle r={91} strokeWidth={1.8} /><circle r={66} strokeWidth={2.4} />
              {around ? <g fill={paint} stroke="none" style={{ ...typeface("archivo-black", 400), fontSize: 15, letterSpacing: 2 }}>
                <text dy={0}><textPath href={`#${id}a`} startOffset="50%" textAnchor="middle">{around}</textPath></text>
                <text><textPath href={`#${id}b`} startOffset="50%" textAnchor="middle">{around}</textPath></text>
              </g> : null}
              {[-1, 1].map((side) => [-1, 0, 1].map((k) => <path key={`${side}${k}`} transform={`translate(${k * 17} ${side * (Math.abs(k) * -3 + 44)}) scale(${k === 0 ? 1 : 0.7})`} d="M0 -8L2.2 -2.6L7.8 -2.4L3.4 1.2L4.9 6.6L0 3.5L-4.9 6.6L-3.4 1.2L-7.8 -2.4L-2.2 -2.6Z" fill={paint} stroke="none" />))}
            </g>
            <path d={`M-102 ${-word * 0.62}H102M-102 ${word * 0.62}H102`} strokeWidth={3.6} />
            <text y={word * 0.36} textAnchor="middle" fill={paint} stroke="none" style={{ ...typeface("archivo-black", 400), fontSize: word, letterSpacing: 1, textTransform: "uppercase" }}>{text}</text>
          </svg>
        ) : (
          <div style={{ position: "relative", padding: `${u(em * 0.16)}px ${u(em * 0.34)}px ${u(em * 0.2)}px`, borderRadius: u(em * 0.14), color: paint, border: shape === "none" ? undefined : `${u(em * 0.085)}px solid ${paint}`, textAlign: "center", ...wear }}>
            <span style={{ display: "block", ...typeface("archivo-black", 400), fontSize: u(em), lineHeight: 1.02, textTransform: "uppercase", letterSpacing: "0.02em", whiteSpace: "nowrap" }}>{text}</span>
            {small ? <span style={{ display: "block", ...typeface("geist", 700), fontSize: u(em * 0.24), lineHeight: 1.3, marginTop: u(em * 0.06) }}>{small}</span> : null}
          </div>
        )}
      </div>
    );
  },
});

export const glitchTitle = define({
  name: "Glitch title",
  category: "Text effects",
  seconds: 4,
  layout: "free",
  fields: {
    text: field.text("Words", "SIGNAL LOST", { max: 40 }),
    size: field.number("Size", 220, 60, 480, 5),
    strength: field.number("Strength", 0.6, 0.05, 1.5, 0.05),
    often: field.number("How often", 0.5, 0, 1, 0.05),
    slices: field.number("Slices", 7, 2, 16, 1),
    boxed: field.toggle("Bar behind", false),
    color: field.color("Words", "white"),
    first: field.color("First ghost", "#00E5FF"),
    second: field.color("Second ghost", "#FF2E63"),
  },
  Component: ({ text, size, strength, often, slices, boxed, color, first, second }) => {
    const { seconds, exit, u, palette, portrait } = useGraphic();
    const ink = tone(palette, color);
    const step = stepped(seconds, 14);
    const lines = Math.max(1, Math.ceil(text.length / (portrait ? 9 : 18)));
    const em = Math.min(size, ((portrait ? 940 : 1720) * lines) / Math.max(4, text.length * 0.62));
    const arriving = seconds < 0.5;
    const wild = arriving || hash(Math.floor(step / 3) * 7 + 1) < often * 0.62 || exit > 0.2;
    const force = wild ? strength * (arriving ? 1.5 : 1) : strength * 0.12;
    const style = { ...typeface("archivo-black", 400), fontSize: u(em), lineHeight: 0.98, letterSpacing: "-0.02em", textAlign: "center", textWrap: "balance", whiteSpace: "pre-wrap" } as const;
    const off = (n: number, amount: number) => u(jitter(step * 5 + n) * em * amount * force);
    const layer = (paint: string, n: number, blend: "screen" | "normal") => (
      <span key={n} aria-hidden={n > 0} style={{ gridArea: "1 / 1", ...style, color: paint, mixBlendMode: blend, transform: n === 0 ? undefined : `translate(${off(n, 0.13)}px, ${off(n + 9, 0.03)}px)` }}>{text}</span>
    );
    return (
      <div style={{ position: "relative", maxWidth: u(portrait ? 980 : 1780), opacity: (arriving && hash(step + 2) < 0.35 ? 0.2 : 1) * (exit > 0.75 ? 0 : 1), ...(boxed && { background: "#000", padding: `${u(em * 0.16)}px ${u(em * 0.3)}px` }), filter: `drop-shadow(0 ${u(4)}px ${u(26)}px rgba(0,0,0,0.55))` }}>
        <div style={{ position: "relative", display: "grid", isolation: "isolate" }}>
          {layer(tone(palette, first), 1, "screen")}{layer(tone(palette, second), 2, "screen")}
          {wild ? Array.from({ length: slices }, (_, i) => {
            const [a, b] = [(i / slices) * 100, ((i + 1) / slices) * 100];
            const torn = hash(step * 11 + i * 3) > 0.52 ? jitter(step * 3 + i * 7) * em * 0.34 * force : 0;
            return <span key={i} aria-hidden={i > 0} style={{ gridArea: "1 / 1", ...style, color: ink, clipPath: `inset(${a.toFixed(2)}% -20% ${(100 - b - 0.3).toFixed(2)}% -20%)`, transform: `translateX(${u(torn)}px)` }}>{text}</span>;
          }) : layer(ink, 0, "normal")}
          {wild ? Array.from({ length: 4 }, (_, i) => <span key={`b${i}`} aria-hidden="true" style={{ position: "absolute", left: `${hash(step * 7 + i) * 90 - 10}%`, top: `${hash(step * 5 + i * 3) * 100}%`, width: `${10 + hash(step + i * 9) * 34}%`, height: u(em * (0.02 + hash(step * 3 + i) * 0.06)), background: [tone(palette, first), tone(palette, second), "#fff"][i % 3], opacity: hash(step * 13 + i) > 0.45 ? 0.85 : 0 }} />) : null}
        </div>
      </div>
    );
  },
});


