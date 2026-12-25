import type { CSSProperties } from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { splitEvenly } from "../../lib/edl/captions";
import type { CaptionBlock, CaptionMode, CaptionOverride, CaptionWord, PresetTheme, Speaker } from "../../types/timeline";
import { hash } from "../fx/noise";
import { clamp01 } from "../motion";
import { useCanvas, useTheme } from "../theme";

/** Heavy outline built from shadows. It sits behind the glyphs, unlike -webkit-text-stroke. */
function outline(px: number): string {
  const steps = 16;
  const ring = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    return `${(Math.cos(angle) * px).toFixed(2)}px ${(Math.sin(angle) * px).toFixed(2)}px 0 #000`;
  });
  return [...ring, `0 ${px * 1.6}px ${px * 2}px rgba(0,0,0,0.6)`].join(", ");
}

/** Sizes and weights that suit a mode when it is used outside the look it came from. */
const MODE_BASE: Record<CaptionMode, { fontSize: number; heading: boolean; words?: number }> = {
  underline: { fontSize: 50, heading: false },
  pill: { fontSize: 48, heading: false },
  pop: { fontSize: 86, heading: true, words: 3 },
  karaoke: { fontSize: 58, heading: false },
  box: { fontSize: 48, heading: false },
  plain: { fontSize: 48, heading: false },
  glow: { fontSize: 60, heading: false },
  word: { fontSize: 130, heading: true, words: 1 },
  highlighter: { fontSize: 58, heading: false, words: 6 },
  stack: { fontSize: 104, heading: true, words: 3 },
  bounce: { fontSize: 82, heading: true, words: 4 },
  scatter: { fontSize: 92, heading: true, words: 3 },
  typed: { fontSize: 50, heading: false, words: 8 },
  outline: { fontSize: 88, heading: true, words: 3 },
  gradient: { fontSize: 76, heading: true, words: 4 },
};
/** Modes drawn straight on the picture at display size. */
const LOUD = new Set<CaptionMode>(["pop", "word", "stack", "bounce", "scatter", "outline"]);

/** The look's caption style with the project's own changes on top. */
export function captionSettings(theme: PresetTheme, override: CaptionOverride | undefined) {
  const base = theme.captionStyle;
  const mode = override?.mode ?? base.mode;
  const switched = mode !== base.mode;
  const own = MODE_BASE[mode];
  const onLight = mode === "pill" || mode === "box";
  const font = override?.font ?? (own.heading ? "heading" : "body");
  return {
    mode,
    uppercase: override?.uppercase ?? base.uppercase,
    maxWords: mode === "word" ? 1 : (override?.maxWords ?? (switched && own.words ? own.words : base.maxWords)),
    fontSize: (switched ? own.fontSize : base.fontSize) * (override?.scale ?? 1),
    fontWeight: font === "heading" && (switched || override?.font) ? theme.fonts.headingWeight : font === "numeric" ? theme.fonts.numericWeight : base.fontWeight,
    font,
    // A dark ink made for a light pill would vanish straight on the picture.
    color: override?.color ?? (switched ? (onLight ? theme.palette.text : "#FFFFFF") : base.color),
    activeColor: override?.highlight ?? (switched ? (mode === "pill" ? theme.palette.onAccent : theme.palette.accent) : base.activeColor),
    highlight: override?.highlight ?? base.highlight,
    position: override?.position,
    enter: override?.enter ?? (LOUD.has(mode) ? ("pop" as const) : ("fade" as const)),
    emphasis: override?.emphasis ?? false,
  };
}

const SMALL_WORDS = new Set("about after again because before being could doing every from going have into just like more much only other over really right said some something than that their them then there these they thing things this those through very want were what when where which while with would your".split(" "));
/** The word in a phrase that carries the most: a number first, then the longest that is not filler. */
function keyWord(words: CaptionWord[]): number {
  const score = words.map(({ text }) => {
    const bare = text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    return /\d/.test(bare) ? 100 : SMALL_WORDS.has(bare) || bare.length < 5 ? 0 : bare.length;
  });
  const best = Math.max(...score);
  return best > 0 ? score.indexOf(best) : -1;
}

/** Black or white, whichever reads on a speaker's own colour. */
const inkFor = (hex: string) => {
  const m = /^#([0-9a-f]{6})/i.exec(hex)?.[1];
  if (!m) return "#0B0C0F";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 145 ? "#0B0C0F" : "#FFFFFF";
};

export function KineticCaptions({ captions, override, speakers }: { captions: CaptionBlock[]; override?: CaptionOverride; speakers?: Speaker[] }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { u, portrait, height } = useCanvas();
  const { fonts, card } = theme;
  const style = captionSettings(theme, override);
  const { mode } = style;

  const caption = captions.find((block) => frame >= block.startFrame && frame < block.startFrame + block.durationInFrames);
  if (!caption) return null;
  const voice = override?.bySpeaker ? speakers?.find((s) => s.id === caption.speaker)?.color : undefined;
  const highlight = voice ?? style.highlight;
  const activeColor = voice ? (mode === "pill" ? inkFor(voice) : voice) : style.activeColor;

  const local = frame - caption.startFrame;
  const chunks = splitEvenly(caption.words, style.maxWords);
  let chunkIndex = 0;
  while (chunkIndex + 1 < chunks.length && chunks[chunkIndex + 1][0].from <= local) chunkIndex += 1;
  const chunk = chunks[chunkIndex];
  // The active word is the last one to have started, so the highlight never drops out between words.
  let active = 0;
  while (active + 1 < chunk.length && chunk[active + 1].from <= local) active += 1;

  const chunkFrame = local - chunk[0].from;
  const enter = spring({ frame: chunkFrame, fps, config: theme.spring });
  const loud = LOUD.has(mode);
  const key = style.emphasis ? keyWord(chunk) : -1;
  const surface: CSSProperties =
    mode === "pill"
      ? { background: theme.palette.surface, borderRadius: u(card.radius), boxShadow: card.shadow === "none" ? undefined : card.shadow, padding: `${u(16)}px ${u(22)}px` }
      : mode === "box"
        ? { background: theme.card.style === "glass" || style.color === "#FFFFFF" ? "rgba(8,9,12,0.86)" : theme.palette.surface, padding: `${u(12)}px ${u(22)}px ${u(14)}px` }
        : mode === "typed"
          ? { background: "rgba(8,9,12,0.72)", borderRadius: u(12), padding: `${u(14)}px ${u(24)}px ${u(16)}px` }
          : {};
  const arrival: Record<typeof style.enter, CSSProperties> = {
    none: {},
    fade: { opacity: clamp01(chunkFrame / 3 + 0.34) },
    pop: { transform: `scale(${0.82 + enter * 0.18})` },
    rise: { opacity: clamp01(chunkFrame / 4 + 0.2), transform: `translateY(${u((1 - enter) * 34)}px)` },
    blur: { opacity: clamp01(chunkFrame / 5 + 0.15), filter: chunkFrame < 9 ? `blur(${u(Math.max(0, 1 - enter) * 16)}px)` : undefined },
    slide: { opacity: clamp01(chunkFrame / 4 + 0.2), transform: `translateX(${u((1 - enter) * -70)}px)` },
  };

  const line: CSSProperties = {
    fontFamily: mode === "typed" && !override?.font ? '"Geist Mono", ui-monospace, monospace' : fonts[style.font],
    fontWeight: style.fontWeight,
    fontSize: u(style.fontSize * (portrait ? (loud ? 1.05 : 1.15) : 1)),
    lineHeight: mode === "stack" ? 0.98 : 1.24,
    letterSpacing: loud ? "-0.01em" : "-0.012em",
    textTransform: style.uppercase ? "uppercase" : "none",
    textAlign: "center",
    maxWidth: u(portrait ? 920 : 1400),
    ...surface,
    ...arrival[style.enter],
  };
  const soft = `0 ${u(2)}px ${u(18)}px rgba(0,0,0,0.75), 0 0 ${u(3)}px rgba(0,0,0,0.5)`;

  const place: CSSProperties =
    style.position !== undefined
      ? { justifyContent: "flex-start", top: style.position * height, height: 0, overflow: "visible" }
      : portrait
        ? // Tall frames hang from a fixed line below the cards, so a second line grows away from them.
          { justifyContent: "flex-start", paddingTop: height * 0.8255 }
        : { justifyContent: "flex-end", paddingBottom: u(74) };

  const drawWord = (word: CaptionWord, i: number) => {
    const isActive = i === active;
    const spoken = i <= active;
    const strong = word.strong === true || i === key;
    const pop = isActive ? spring({ frame: local - word.from, fps, config: theme.spring }) : 1;
    const seed = hash(i * 3.7 + chunkIndex * 11 + caption.startFrame * 0.13);
    const css: CSSProperties = { position: "relative", display: "inline-block", whiteSpace: "pre", color: style.color, margin: "0 0.13em" };
    let extra: React.ReactNode = null;
    switch (mode) {
      case "pill":
        Object.assign(css, { margin: 0, padding: `${u(2)}px ${u(11)}px`, borderRadius: u(card.radius === 0 ? 0 : 14), color: isActive ? (override?.highlight && !voice ? theme.palette.onAccent : activeColor) : style.color, background: isActive ? highlight : "transparent" });
        break;
      case "pop":
      case "word":
        Object.assign(css, { margin: "0 0.2em", color: isActive ? activeColor : style.color, textShadow: outline(u(7)), transform: isActive ? `scale(${0.86 + pop * 0.2})` : undefined, zIndex: isActive ? 1 : 0 });
        break;
      case "karaoke": {
        // The colour sweeps through each word while it is being said.
        const through = i < active ? 1 : isActive ? clamp01((local - word.from + 1) / Math.max(1, word.to - word.from)) : 0;
        Object.assign(css, { backgroundImage: `linear-gradient(90deg, ${activeColor} ${through * 100}%, ${style.color} ${through * 100}%)`, backgroundClip: "text", WebkitBackgroundClip: "text", color: "transparent", filter: `drop-shadow(0 ${u(2)}px ${u(6)}px rgba(0,0,0,0.75))` });
        break;
      }
      case "box":
        Object.assign(css, { margin: "0 0.12em", color: isActive ? activeColor : style.color });
        break;
      case "glow":
        Object.assign(css, { opacity: spoken ? 1 : 0.5, textShadow: isActive ? `0 0 ${u(12)}px ${highlight}, 0 0 ${u(34)}px ${highlight}, 0 0 ${u(70)}px ${highlight}` : soft });
        break;
      case "plain":
        Object.assign(css, { textShadow: soft });
        break;
      case "highlighter": {
        const sweep = spoken ? (isActive ? clamp01((local - word.from + 2) / 5) : 1) : 0;
        Object.assign(css, { margin: "0 0.12em", isolation: "isolate", color: sweep > 0.5 ? inkFor(highlight) : style.color, textShadow: sweep > 0.5 ? undefined : soft });
        extra = <span style={{ position: "absolute", zIndex: -1, inset: "0.06em -0.13em 0", right: i < active ? "-0.16em" : "-0.12em", background: highlight, borderRadius: "0.08em 0.22em 0.1em 0.2em", transform: `scaleX(${sweep})`, transformOrigin: "0 50%" }} />;
        break;
      }
      case "stack": {
        const t = spoken ? spring({ frame: local - word.from, fps, config: { damping: 14, stiffness: 190 } }) : 0;
        Object.assign(css, { display: "block", margin: 0, fontSize: isActive || strong ? "1.18em" : "0.86em", color: isActive ? activeColor : style.color, textShadow: outline(u(6)), opacity: spoken ? 1 : 0, transform: `translateY(${(1 - t) * 0.5}em) scale(${0.7 + t * 0.3})` });
        break;
      }
      case "bounce": {
        const t = spoken ? spring({ frame: local - word.from, fps, config: { damping: 9, stiffness: 210 } }) : 0;
        Object.assign(css, { margin: "0 0.16em", color: isActive ? activeColor : style.color, textShadow: outline(u(6)), opacity: clamp01(t * 3), transform: `translateY(${(1 - t) * -0.9}em) scale(${0.6 + t * 0.4})` });
        break;
      }
      case "scatter": {
        const t = spoken ? spring({ frame: local - word.from, fps, config: { damping: 12, stiffness: 200 } }) : 0;
        Object.assign(css, { margin: "0 0.2em", padding: "0 0.18em", borderRadius: "0.1em", background: i % 2 === chunkIndex % 2 ? highlight : "#FFFFFF", color: i % 2 === chunkIndex % 2 ? inkFor(highlight) : "#0B0C0F", opacity: clamp01(t * 4), transform: `translateY(${((seed - 0.5) * 0.3).toFixed(3)}em) rotate(${((seed - 0.5) * 13 + (1 - t) * 24).toFixed(2)}deg) scale(${(1.7 - t * 0.7).toFixed(3)})`, boxShadow: `0 ${u(8)}px ${u(20)}px rgba(0,0,0,0.35)` });
        break;
      }
      case "typed": {
        const count = spoken ? (isActive ? Math.ceil(clamp01((local - word.from + 1) / Math.max(1, (word.to - word.from) * 0.8)) * word.text.length) : word.text.length) : 0;
        Object.assign(css, { margin: "0 0.28em" });
        return (
          <span key={i} style={css}>
            <span style={{ color: strong ? highlight : undefined }}>{word.text.slice(0, count)}</span>
            {isActive ? <span style={{ position: "absolute", width: "0.1em", height: "1.05em", marginTop: "0.1em", background: highlight, opacity: count < word.text.length || Math.floor(frame / 12) % 2 === 0 ? 1 : 0 }} /> : null}
            <span style={{ opacity: 0 }}>{word.text.slice(count)}</span>
          </span>
        );
      }
      case "outline":
        Object.assign(css, { margin: "0 0.18em", color: isActive ? activeColor : "transparent", WebkitTextStroke: `${u(isActive ? 0 : 3.5)}px ${style.color}`, transform: isActive ? `scale(${0.92 + pop * 0.14})` : undefined, filter: `drop-shadow(0 ${u(3)}px ${u(10)}px rgba(0,0,0,0.7))`, zIndex: isActive ? 1 : 0 });
        break;
      case "gradient":
        Object.assign(css, { padding: "0 0.02em 0.06em", backgroundImage: `linear-gradient(100deg, ${style.color}, ${highlight} 45%, ${style.color} 90%)`, backgroundSize: "260% 100%", backgroundPosition: `${(-(frame * 1.6 + i * 14)).toFixed(1)}% 0`, backgroundClip: "text", WebkitBackgroundClip: "text", color: "transparent", opacity: spoken ? 1 : 0.35, filter: `drop-shadow(0 ${u(3)}px ${u(10)}px rgba(0,0,0,0.65))` });
        break;
      default:
        Object.assign(css, { opacity: spoken ? 1 : 0.72, textShadow: soft });
        extra = isActive ? <span style={{ position: "absolute", left: 0, right: 0, bottom: u(-2), height: u(5), borderRadius: u(5), background: highlight, transform: `scaleX(${clamp01(pop)})`, transformOrigin: "left" }} /> : null;
    }
    // Emphasis changes size for every mode, and colour wherever the mode has not already used it.
    if (strong && mode !== "stack") {
      css.fontSize = "1.28em";
      css.lineHeight = 1;
      if (css.color === style.color && mode !== "pill") css.color = highlight;
    }
    return <span key={`${caption.id}-${chunkIndex}-${i}`} style={css}>{word.text}{extra}</span>;
  };

  return (
    <AbsoluteFill style={{ alignItems: "center", ...place, pointerEvents: "none" }}>
      <div data-captions style={style.position === undefined ? undefined : { transform: "translateY(-50%)", flexShrink: 0 }}>
        <div style={line}>{chunk.map(drawWord)}</div>
      </div>
    </AbsoluteFill>
  );
}
