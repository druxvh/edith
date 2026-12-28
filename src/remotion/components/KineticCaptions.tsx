import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { ease } from "../../lib/edl/animate";
import { splitEvenly } from "../../lib/edl/captions";
import type { CaptionBlock, CaptionMode, CaptionOverride, CaptionWord, PresetTheme, Speaker } from "../../types/timeline";
import { hash } from "../fx/noise";
import { clamp01, joinStyles } from "../motion";
import { LitEdge } from "../graphics/material";
import { useCanvas, useTheme } from "../theme";
import { typeface } from "../typefaces";

/** Heavy outline built from shadows. It sits behind the glyphs, unlike -webkit-text-stroke. */
function outline(px: number, color = "#000", shadow = 0.75): string {
  const steps = 16;
  const ring = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    return `${(Math.cos(angle) * px).toFixed(2)}px ${(Math.sin(angle) * px).toFixed(2)}px 0 ${color}`;
  });
  return [...ring, `0 ${px * 1.6}px ${px * 2}px rgba(0,0,0,${(shadow * 0.8).toFixed(2)})`].join(", ");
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
  blur_in: { fontSize: 62, heading: false, words: 6 },
  glass: { fontSize: 52, heading: false, words: 5 },
  serif_mix: { fontSize: 72, heading: false, words: 5 },
  spotlight: { fontSize: 64, heading: false, words: 6 },
  roll: { fontSize: 74, heading: true, words: 5 },
  chips: { fontSize: 54, heading: false, words: 5 },
  magnet: { fontSize: 78, heading: true, words: 4 },
  block: { fontSize: 74, heading: true, words: 4 },
};
/** Modes drawn straight on the picture at display size. */
const LOUD = new Set<CaptionMode>(["pop", "word", "stack", "bounce", "scatter", "outline", "magnet"]);
/** Modes that bring words in one at a time, so the phrase itself needs no entrance. */
const ONE_BY_ONE = new Set<CaptionMode>(["blur_in", "serif_mix", "roll", "chips", "block"]);
/** Modes that paint their letters, so shadows and outlines have to be filters. */
const PAINTED = new Set<CaptionMode>(["karaoke", "gradient", "outline"]);
/** Modes that bring a surface of their own. */
const SURFACED = new Set<CaptionMode>(["pill", "box", "typed", "glass", "block"]);

/** The look's caption style with the project's own changes on top. */
export function captionSettings(theme: PresetTheme, override: CaptionOverride | undefined) {
  const base = theme.captionStyle;
  const mode = override?.mode ?? base.mode;
  const switched = mode !== base.mode;
  const own = MODE_BASE[mode];
  const onLight = mode === "pill" || mode === "box";
  const font = override?.font ?? (own.heading ? "heading" : "body");
  const highlight = override?.highlight ?? base.highlight;
  return {
    mode,
    uppercase: override?.uppercase ?? base.uppercase,
    maxWords: mode === "word" ? 1 : (override?.maxWords ?? (switched && own.words ? own.words : base.maxWords)),
    fontSize: (switched ? own.fontSize : base.fontSize) * (override?.scale ?? 1),
    fontWeight: override?.weight ?? (override?.typeface ? (own.heading ? 800 : 600) : font === "heading" && (switched || override?.font) ? theme.fonts.headingWeight : font === "numeric" ? theme.fonts.numericWeight : base.fontWeight),
    font,
    typeface: override?.typeface,
    italic: override?.italic ?? false,
    tracking: override?.tracking ?? (LOUD.has(mode) ? -0.01 : mode === "blur_in" || mode === "serif_mix" || mode === "spotlight" ? -0.03 : -0.012),
    lineHeight: override?.lineHeight ?? (mode === "stack" ? 0.98 : mode === "block" || mode === "roll" || mode === "serif_mix" ? 1.14 : mode === "chips" ? 1.5 : 1.24),
    align: override?.align ?? ("center" as const),
    offset: override?.offset ?? 0,
    tilt: override?.tilt ?? (mode === "block" ? -3 : 0),
    // A dark ink made for a light pill would vanish straight on the picture.
    color: override?.color ?? (switched ? (onLight ? theme.palette.text : "#FFFFFF") : base.color),
    activeColor: override?.highlight ?? (switched ? (mode === "pill" ? theme.palette.onAccent : theme.palette.accent) : base.activeColor),
    highlight: mode === "glass" && !override?.highlight ? "#FFFFFF" : highlight,
    position: override?.position,
    /** True while the style's own surface is showing. */
    ownBackdrop: override?.backdrop === undefined && SURFACED.has(mode),
    backdrop: override?.backdrop,
    backdropColor: override?.backdropColor ?? (override?.backdrop === "glass" ? "#FFFFFF" : "#08090C"),
    backdropOpacity: override?.backdropOpacity ?? (override?.backdrop === "glass" ? 0.16 : 0.86),
    backdropRadius: override?.backdropRadius ?? (override?.backdrop === "glass" ? 34 : 14),
    backdropPadding: override?.backdropPadding ?? (override?.backdrop === "lines" ? 14 : 20),
    outline: override?.outline ?? (mode === "pop" || mode === "word" ? 7 : mode === "stack" || mode === "bounce" ? 6 : 0),
    outlineColor: override?.outlineColor ?? "#000000",
    shadow: override?.shadow ?? 0.75,
    glow: override?.glow ?? 0,
    upcoming: override?.upcoming,
    /** Whether the style itself shows words before they are said. */
    showsUpcoming: !ONE_BY_ONE.has(mode) && mode !== "stack" && mode !== "bounce" && mode !== "scatter" && mode !== "typed",
    activeScale: override?.activeScale ?? 1,
    enter: override?.enter ?? (ONE_BY_ONE.has(mode) ? ("none" as const) : LOUD.has(mode) ? ("pop" as const) : ("fade" as const)),
    leave: override?.leave ?? ("none" as const),
    speed: override?.speed ?? 1,
    emphasis: override?.emphasis ?? false,
  };
}

const SMALL_WORDS = new Set("i i'm i’m i've i’ve i'll i’ll i'd i’d the and but that this they there these then what when where which while with would your you we he she it if in on at as so or of to for from first second".split(" "));
/** Words that turn a sentence, whatever it is about. */
const TELLING = new Set("never always nobody nothing everything everyone only best worst biggest hardest fastest greatest secret truth trust mistake impossible wrong perfect problem reason huge love hate free crucial powerful simple massive insane guarantee".split(" "));
/** The word in a phrase that carries the most: a number, then a name, then a telling word. A phrase without one has none. */
function keyWord(words: CaptionWord[]): number {
  const score = words.map(({ text }, i) => {
    const bare = text.toLowerCase().replace(/[^\p{L}\p{N}'’]/gu, "");
    if (/\d/.test(bare)) return 100;
    if (SMALL_WORDS.has(bare)) return 0;
    // A capital at the start of a sentence is only a capital.
    const starts = i === 0 || /[.?!]$/.test(words[i - 1].text);
    if (!starts && /^[^\p{L}]*\p{Lu}/u.test(text)) return 60 + Math.min(20, bare.length);
    return TELLING.has(bare) ? 40 + bare.length : 0;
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

/** The free part of the frame next to a speaker's picture, as shares of its width. */
export interface BesidePicture {
  from: number;
  to: number;
  /** Colour for words that would not show on the ground there. */
  ink?: string;
}

export interface CaptionPlace {
  beside?: BesidePicture;
  /** The picture is still on its way before this frame, and words would stand half on it. */
  clearFrom?: number;
}

/** `placeAt` says where a line belongs, by the frame it begins at and the one in the middle of it. */
export function KineticCaptions({ captions, override: chosen, speakers, placeAt }: { captions: CaptionBlock[]; override?: CaptionOverride; speakers?: Speaker[]; placeAt?: (from: number, middle: number) => CaptionPlace }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { u, portrait, width, height } = useCanvas();
  const { fonts, card } = theme;
  const caption = captions.find((block) => frame >= block.startFrame && frame < block.startFrame + block.durationInFrames);
  if (!caption) return null;
  const plain = captionSettings(theme, chosen);
  const local = frame - caption.startFrame;
  const chunks = splitEvenly(caption.words, plain.maxWords);
  let chunkIndex = 0;
  while (chunkIndex + 1 < chunks.length && chunks[chunkIndex + 1][0].from <= local) chunkIndex += 1;
  const chunk = chunks[chunkIndex];
  // Settled once for each line, by where the picture is half way through it, so that nothing moves while it is read.
  const { beside, clearFrom } = placeAt?.(caption.startFrame + chunk[0].from, caption.startFrame + Math.floor((chunk[0].from + (chunks[chunkIndex + 1]?.[0].from ?? caption.durationInFrames)) / 2)) ?? {};
  const clear = clearFrom === undefined ? 1 : clamp01((frame - clearFrom + 4) / 5);
  // On a pale ground, white words with a shadow would be a smudge. A style with a surface of its own reads anywhere.
  const onGround = beside?.ink !== undefined && !plain.ownBackdrop && !plain.backdrop;
  const override: CaptionOverride | undefined = onGround ? { ...chosen, color: beside.ink, highlight: theme.palette.accent, shadow: 0, outline: 0, glow: 0 } : chosen;
  const style = onGround ? captionSettings(theme, override) : plain;
  const { mode } = style;
  const face = style.typeface ? typeface(style.typeface, style.fontWeight, style.italic) : null;
  const serif = mode === "serif_mix" ? typeface("instrument-serif", 400, true) : null;

  const voice = override?.bySpeaker ? speakers?.find((s) => s.id === caption.speaker)?.color : undefined;
  const highlight = voice ?? style.highlight;
  const activeColor = voice ? (mode === "pill" ? inkFor(voice) : voice) : style.activeColor;

  // The active word is the last one to have started, so the highlight never drops out between words.
  let active = 0;
  while (active + 1 < chunk.length && chunk[active + 1].from <= local) active += 1;

  /** Frames since a word began, at the chosen speed of movement. */
  const since = (word: CaptionWord) => (local - word.from) * style.speed;
  const chunkFrame = since(chunk[0]);
  const enter = spring({ frame: chunkFrame, fps, config: theme.spring });
  const loud = LOUD.has(mode);
  const key = style.emphasis || mode === "serif_mix" ? keyWord(chunk) : -1;

  /* What is behind the words */
  const veil = `color-mix(in srgb, ${style.backdropColor} ${(style.backdropOpacity * 100).toFixed(0)}%, transparent)`;
  const pane = (radius: number, pad: string, ground: string): CSSProperties => ({ position: "relative", background: ground, borderRadius: u(radius), padding: pad, backdropFilter: `blur(${u(22)}px) saturate(1.7)`, WebkitBackdropFilter: `blur(${u(22)}px) saturate(1.7)`, boxShadow: `0 ${u(18)}px ${u(50)}px rgba(3,6,16,0.34), inset 0 0 ${u(24)}px rgba(255,255,255,0.1)` });
  const pad = style.backdropPadding;
  const roomy = `${u(pad * 0.62)}px ${u(pad * 1.3)}px ${u(pad * 0.74)}px`;
  let surface: CSSProperties = {};
  let glassy = false;
  if (style.backdrop === "box") surface = { background: veil, borderRadius: u(style.backdropRadius), padding: roomy };
  else if (style.backdrop === "glass") [surface, glassy] = [pane(style.backdropRadius, roomy, veil), true];
  else if (style.ownBackdrop) {
    if (mode === "pill") surface = { background: theme.palette.surface, borderRadius: u(card.radius), boxShadow: card.shadow === "none" ? undefined : card.shadow, padding: `${u(16)}px ${u(22)}px` };
    else if (mode === "box") surface = { background: theme.card.style === "glass" || style.color === "#FFFFFF" ? "rgba(8,9,12,0.86)" : theme.palette.surface, padding: `${u(12)}px ${u(22)}px ${u(14)}px` };
    else if (mode === "typed") surface = { background: "rgba(8,9,12,0.72)", borderRadius: u(12), padding: `${u(14)}px ${u(24)}px ${u(16)}px` };
    else if (mode === "glass") [surface, glassy] = [pane(40, `${u(16)}px ${u(20)}px`, "linear-gradient(150deg, rgba(255,255,255,0.24), rgba(255,255,255,0.09) 50%, rgba(255,255,255,0.17))"), true];
    else if (mode === "block") {
      const open = ease("swift", chunkFrame / 11);
      surface = { background: highlight, padding: `${u(4)}px ${u(34)}px ${u(12)}px`, boxShadow: `0 ${u(14)}px ${u(40)}px rgba(0,0,0,0.34)`, clipPath: open < 1 ? `inset(-30% ${((1 - open) * 100).toFixed(2)}% -60% -10%)` : undefined };
    }
  }

  const arrival: Record<typeof style.enter, CSSProperties> = {
    none: {},
    fade: { opacity: clamp01(chunkFrame / 3 + 0.34) },
    pop: { transform: `scale(${0.82 + enter * 0.18})` },
    rise: { opacity: clamp01(chunkFrame / 4 + 0.2), transform: `translateY(${u((1 - enter) * 34)}px)` },
    blur: { opacity: clamp01(chunkFrame / 5 + 0.15), filter: chunkFrame < 9 ? `blur(${u(Math.max(0, 1 - enter) * 16)}px)` : undefined },
    slide: { opacity: clamp01(chunkFrame / 4 + 0.2), transform: `translateX(${u((1 - enter) * -70)}px)` },
    zoom: { opacity: clamp01(chunkFrame / 4 + 0.15), transform: `scale(${1 + (1 - ease("swift", chunkFrame / 12)) * 0.5})`, filter: chunkFrame < 7 ? `blur(${u((1 - ease("swift", chunkFrame / 12)) * 14)}px)` : undefined },
    tilt: { opacity: clamp01(chunkFrame / 4 + 0.15), transform: `perspective(${u(900)}px) rotateX(${((1 - enter) * -58).toFixed(2)}deg) translateY(${u((1 - enter) * 40)}px)` },
    wipe: { clipPath: chunkFrame < 14 ? `inset(-40% ${((1 - ease("glide", (chunkFrame + 2) / 14)) * 104 - 4).toFixed(2)}% -40% -6%)` : undefined },
  };
  // The last frames of a phrase. Only counted when an exit was asked for.
  const until = (chunks[chunkIndex + 1]?.[0].from ?? caption.durationInFrames) - local;
  const gone = style.leave === "none" ? 0 : ease("ease_in", 1 - (until * style.speed) / 7);
  const leaving: Record<typeof style.leave, CSSProperties> = {
    none: {},
    fade: { opacity: 1 - gone },
    sink: { opacity: 1 - gone, transform: `translateY(${u(gone * 40)}px)` },
    lift: { opacity: 1 - gone, transform: `translateY(${u(gone * -40)}px)` },
    blur: { opacity: 1 - gone, filter: gone > 0 ? `blur(${u(gone * 16)}px)` : undefined },
    shrink: { opacity: 1 - gone, transform: `scale(${1 - gone * 0.22})` },
  };

  const line: CSSProperties = {
    fontFamily: mode === "typed" && !override?.font ? '"Geist Mono", ui-monospace, monospace' : fonts[style.font],
    fontWeight: style.fontWeight,
    fontStyle: style.italic ? "italic" : undefined,
    ...face,
    fontSize: u(style.fontSize * (portrait ? (loud ? 1.05 : 1.15) : 1)),
    lineHeight: style.lineHeight,
    letterSpacing: `${style.tracking}em`,
    textTransform: style.uppercase ? "uppercase" : "none",
    textAlign: style.align,
    maxWidth: beside ? width * (beside.to - beside.from) * 0.94 : override?.width !== undefined ? width * override.width : u(portrait ? 920 : 1400),
    ...surface,
    // On the line itself, so glass behind the words keeps blurring the picture while it fades.
    ...joinStyles(leaving[style.leave], arrival[style.enter]),
  };
  const shade = style.shadow;
  const soft = shade > 0 ? `0 ${u(2)}px ${u(18 + shade * 6)}px rgba(0,0,0,${shade}), 0 0 ${u(3)}px rgba(0,0,0,${(shade * 0.66).toFixed(2)})` : "none";
  /** The edge round loud letters: as thick as was chosen, or just the soft shadow at none. */
  const edge = style.outline > 0 ? outline(u(style.outline), style.outlineColor, shade) : soft;

  const place: CSSProperties =
    style.position !== undefined
      ? { justifyContent: "flex-start", top: style.position * height, height: 0, overflow: "visible" }
      : portrait
        ? // Tall frames hang from a fixed line below the cards, so a second line grows away from them.
          { justifyContent: "flex-start", paddingTop: height * 0.8255 }
        : { justifyContent: "flex-end", paddingBottom: u(74) };

  /** How much of the light is on a word: it comes up as the word starts and fades from the one before. */
  const lit = (i: number) => (i === active ? ease("ease_out", (since(chunk[i]) + 1) / 5) : i === active - 1 ? 1 - ease("ease_out", (since(chunk[active]) + 1) / 6) : 0);

  const drawWord = (word: CaptionWord, i: number) => {
    const isActive = i === active;
    const spoken = i <= active;
    const strong = word.strong === true || i === key;
    const age = since(word);
    const pop = isActive ? spring({ frame: age, fps, config: theme.spring }) : 1;
    const seed = hash(i * 3.7 + chunkIndex * 11 + caption.startFrame * 0.13);
    const css: CSSProperties = { position: "relative", display: "inline-block", whiteSpace: "pre", color: style.color, margin: "0 0.13em" };
    let text: ReactNode = word.text;
    let extra: ReactNode = null;
    /** Words that slide up from behind a line need a clipped box of their own. */
    const masked = (t: number, turn = 0) => {
      css.clipPath = t < 1 ? "inset(-30% -30% -6% -30%)" : undefined;
      text = <span style={{ display: "inline-block", transformOrigin: "0 100%", transform: t < 1 ? `translateY(${((1 - t) * 118).toFixed(2)}%) rotate(${((1 - t) * turn).toFixed(2)}deg)` : undefined }}>{word.text}</span>;
      if (t <= 0) css.opacity = 0;
    };
    switch (mode) {
      case "pill":
        Object.assign(css, { margin: 0, padding: `${u(2)}px ${u(11)}px`, borderRadius: u(card.radius === 0 ? 0 : 14), color: isActive ? (override?.highlight && !voice ? theme.palette.onAccent : activeColor) : style.color, background: isActive ? highlight : "transparent" });
        break;
      case "pop":
      case "word":
        Object.assign(css, { margin: "0 0.23em", color: isActive ? activeColor : style.color, textShadow: edge, transform: isActive ? `scale(${0.86 + pop * 0.2})` : undefined, zIndex: isActive ? 1 : 0 });
        break;
      case "karaoke": {
        // The colour sweeps through each word while it is being said.
        const through = i < active ? 1 : isActive ? clamp01((local - word.from + 1) / Math.max(1, word.to - word.from)) : 0;
        Object.assign(css, { backgroundImage: `linear-gradient(90deg, ${activeColor} ${through * 100}%, ${style.color} ${through * 100}%)`, backgroundClip: "text", WebkitBackgroundClip: "text", color: "transparent", filter: `drop-shadow(0 ${u(2)}px ${u(6)}px rgba(0,0,0,${shade}))` });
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
        const sweep = spoken ? (isActive ? clamp01((age + 2) / 5) : 1) : 0;
        Object.assign(css, { margin: "0 0.12em", isolation: "isolate", color: sweep > 0.5 ? inkFor(highlight) : style.color, textShadow: sweep > 0.5 ? undefined : soft });
        extra = <span style={{ position: "absolute", zIndex: -1, inset: "0.06em -0.13em 0", right: i < active ? "-0.16em" : "-0.12em", background: highlight, borderRadius: "0.08em 0.22em 0.1em 0.2em", transform: `scaleX(${sweep})`, transformOrigin: "0 50%" }} />;
        break;
      }
      case "stack": {
        const t = spoken ? spring({ frame: age, fps, config: { damping: 14, stiffness: 190 } }) : 0;
        Object.assign(css, { display: "block", margin: 0, fontSize: isActive || strong ? "1.18em" : "0.86em", color: isActive ? activeColor : style.color, textShadow: edge, opacity: spoken ? 1 : 0, transform: `translateY(${(1 - t) * 0.5}em) scale(${0.7 + t * 0.3})` });
        break;
      }
      case "bounce": {
        const t = spoken ? spring({ frame: age, fps, config: { damping: 9, stiffness: 210 } }) : 0;
        Object.assign(css, { margin: "0 0.16em", color: isActive ? activeColor : style.color, textShadow: edge, opacity: clamp01(t * 3), transform: `translateY(${(1 - t) * -0.9}em) scale(${0.6 + t * 0.4})` });
        break;
      }
      case "scatter": {
        const t = spoken ? spring({ frame: age, fps, config: { damping: 12, stiffness: 200 } }) : 0;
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
            <span style={{ opacity: style.upcoming ?? 0 }}>{word.text.slice(count)}</span>
          </span>
        );
      }
      case "outline":
        Object.assign(css, { margin: "0 0.18em", color: isActive ? activeColor : "transparent", WebkitTextStroke: `${u(isActive ? 0 : 3.5)}px ${style.color}`, transform: isActive ? `scale(${0.92 + pop * 0.14})` : undefined, filter: `drop-shadow(0 ${u(3)}px ${u(10)}px rgba(0,0,0,${shade}))`, zIndex: isActive ? 1 : 0 });
        break;
      case "gradient":
        Object.assign(css, { padding: "0 0.02em 0.06em", backgroundImage: `linear-gradient(100deg, ${style.color}, ${highlight} 45%, ${style.color} 90%)`, backgroundSize: "260% 100%", backgroundPosition: `${(-(frame * 1.6 + i * 14)).toFixed(1)}% 0`, backgroundClip: "text", WebkitBackgroundClip: "text", color: "transparent", opacity: spoken ? 1 : 0.35, filter: `drop-shadow(0 ${u(3)}px ${u(10)}px rgba(0,0,0,${shade}))` });
        break;
      case "blur_in": {
        const t = spoken ? ease("swift", (age + 1) / 16) : 0;
        Object.assign(css, { textShadow: soft, opacity: clamp01(t * 1.3), filter: spoken && t < 1 ? `blur(${u((1 - t) * 18)}px)` : undefined, transform: t < 1 ? `translateY(${((1 - t) * 0.3).toFixed(3)}em) scale(${(1 + (1 - t) * 0.1).toFixed(4)})` : undefined });
        break;
      }
      case "glass": {
        const on = lit(i);
        Object.assign(css, { margin: 0, padding: "0.04em 0.3em 0.08em", color: on > 0.5 ? inkFor(highlight) : style.color, opacity: spoken || on > 0 ? 1 : 0.78, isolation: "isolate" });
        extra = on > 0 ? <span style={{ position: "absolute", zIndex: -1, inset: 0, borderRadius: "0.42em", background: highlight, opacity: on, transform: `scale(${(0.8 + on * 0.2).toFixed(3)})`, boxShadow: `0 ${u(4)}px ${u(16)}px rgba(0,0,0,0.22)` }} /> : null;
        break;
      }
      case "serif_mix":
        if (strong) Object.assign(css, serif, { fontSize: "1.26em", lineHeight: 0.9, letterSpacing: "-0.03em", color: highlight });
        css.textShadow = soft;
        masked(spoken ? ease("swift", (age + 1) / 15) : 0, 6);
        break;
      case "spotlight": {
        const on = lit(i);
        Object.assign(css, { opacity: 0.4 + on * 0.6, filter: on < 0.95 ? `blur(${u((1 - on) * 2.6)}px)` : undefined, color: on > 0.5 && override?.highlight ? highlight : style.color, textShadow: `${soft === "none" ? "" : `${soft}, `}0 0 ${u(40)}px rgba(255,255,255,${(on * 0.55).toFixed(2)})` });
        break;
      }
      case "roll":
        Object.assign(css, { margin: "0 0.12em", color: isActive ? activeColor : style.color, textShadow: style.outline > 0 ? edge : soft });
        masked(spoken ? ease("swift", (age + 1) / 13) : 0);
        break;
      case "chips": {
        const t = spoken ? spring({ frame: age, fps, config: { damping: 13, stiffness: 210 } }) : 0;
        const on = lit(i);
        Object.assign(css, { margin: "0 0.09em", padding: "0.1em 0.46em 0.16em", lineHeight: 1.12, borderRadius: "1.4em", color: on > 0.5 ? inkFor(highlight) : style.color, background: on > 0.02 ? `color-mix(in srgb, ${highlight} ${(on * 100).toFixed(0)}%, rgba(16,18,26,0.72))` : "rgba(16,18,26,0.72)", boxShadow: `inset 0 0 0 ${u(1.5)}px rgba(255,255,255,0.2), 0 ${u(8)}px ${u(22)}px rgba(0,0,0,0.3)`, opacity: clamp01(t * 4), transform: `translateY(${((1 - t) * 0.6).toFixed(3)}em) scale(${(0.6 + t * 0.4).toFixed(3)})` });
        break;
      }
      case "magnet": {
        // Words swell as the voice reaches them, and the ones beside them lean in a little.
        const at = active === 0 ? 0 : active - 1 + ease("smooth", (since(chunk[active]) + 1) / 7);
        const pull = Math.exp(-((i - at) ** 2) * 1.5);
        Object.assign(css, { margin: "0 0.31em", color: `color-mix(in srgb, ${activeColor} ${(clamp01(pull * 1.3 - 0.3) * 100).toFixed(0)}%, ${style.color})`, textShadow: edge, transform: `translateY(${(pull * -0.06).toFixed(3)}em) scale(${(0.84 + pull * 0.42).toFixed(3)})`, zIndex: Math.round(pull * 10) });
        break;
      }
      case "block":
        Object.assign(css, { margin: "0 0.11em", color: style.backdrop === "none" ? style.color : (override?.color ?? inkFor(highlight)) });
        masked(spoken ? ease("swift", (age + 1) / 12) : 0);
        break;
      default:
        Object.assign(css, { opacity: spoken ? 1 : 0.72, textShadow: soft });
        extra = isActive ? <span style={{ position: "absolute", left: 0, right: 0, bottom: u(-2), height: u(5), borderRadius: u(5), background: highlight, transform: `scaleX(${clamp01(pop)})`, transformOrigin: "left" }} /> : null;
    }
    // Emphasis changes size for every mode, and colour wherever the mode has not already used it.
    if (strong && mode !== "stack" && mode !== "serif_mix") {
      css.fontSize = "1.28em";
      css.lineHeight = 1;
      if (css.color === style.color && mode !== "pill") css.color = highlight;
    }
    // Choices made by hand go on top of whatever the mode did.
    if (PAINTED.has(mode)) {
      const w = u(style.outline);
      const ring = style.outline > 0 ? [`${w}px 0`, `${-w}px 0`, `0 ${w}px`, `0 ${-w}px`].map((at) => `drop-shadow(${at} 0 ${style.outlineColor})`).join(" ") : "";
      const shine = isActive && style.glow > 0 ? `drop-shadow(0 0 ${u(10 + style.glow * 26)}px ${highlight})` : "";
      css.filter = [ring, shine, css.filter].filter(Boolean).join(" ");
    } else {
      if (override?.outline !== undefined && css.textShadow !== edge) css.textShadow = style.outline > 0 ? edge : css.textShadow;
      if (isActive && style.glow > 0) css.textShadow = `0 0 ${u(8 + style.glow * 12)}px ${highlight}, 0 0 ${u(20 + style.glow * 46)}px ${highlight}${css.textShadow && css.textShadow !== "none" ? `, ${css.textShadow}` : ""}`;
    }
    if (style.upcoming !== undefined && !spoken) {
      Object.assign(css, { opacity: style.upcoming, transform: undefined, filter: PAINTED.has(mode) ? css.filter : undefined, clipPath: undefined });
      text = word.text;
    }
    if (style.activeScale !== 1 && isActive) css.scale = String(1 + (style.activeScale - 1) * clamp01(ease("back", (age + 1) / 8)));
    return <span key={`${caption.id}-${chunkIndex}-${i}`} style={css}>{text}{extra}</span>;
  };

  const words = chunk.map(drawWord);
  const across = beside ? undefined : override?.width !== undefined ? width * override.width : style.align === "center" ? undefined : u(portrait ? 920 : 1400);
  return (
    <AbsoluteFill style={{ alignItems: "center", ...place, ...(beside && { left: `${beside.from * 100}%`, width: `${(beside.to - beside.from) * 100}%` }), ...(clear < 1 && { opacity: clear }), pointerEvents: "none" }}>
      <div style={{ display: "flex", flexShrink: 0, width: across, justifyContent: { left: "flex-start", center: "center", right: "flex-end" }[style.align], transform: style.offset !== 0 && !beside ? `translateX(${style.offset * width}px)` : undefined }}>
        <div data-captions style={style.position === undefined ? undefined : { transform: "translateY(-50%)", flexShrink: 0 }}>
          <div style={style.tilt !== 0 ? { rotate: `${style.tilt}deg` } : undefined}>
            <div style={line}>
              {glassy ? <LitEdge size={Math.max(1, u(1.8))} paint="conic-gradient(from 310deg, rgba(255,255,255,0.8), rgba(255,255,255,0.14) 18%, rgba(255,255,255,0.1) 40%, rgba(255,255,255,0.55) 52%, rgba(255,255,255,0.12) 68%, rgba(255,255,255,0.1) 88%, rgba(255,255,255,0.8))" /> : null}
              {/* One box to a line, as wide as its words. */}
              {style.backdrop === "lines" ? <span style={{ background: veil, borderRadius: u(style.backdropRadius), padding: `${u(pad * 0.4)}px ${u(pad)}px ${u(pad * 0.55)}px`, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>{words}</span> : words}
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}
