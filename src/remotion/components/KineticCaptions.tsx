import type { CSSProperties } from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { splitEvenly } from "../../lib/edl/captions";
import type { CaptionBlock, CaptionMode, CaptionOverride, PresetTheme } from "../../types/timeline";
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
const MODE_BASE: Record<CaptionMode, { fontSize: number; heading: boolean }> = {
  underline: { fontSize: 50, heading: false },
  pill: { fontSize: 48, heading: false },
  pop: { fontSize: 86, heading: true },
  karaoke: { fontSize: 58, heading: false },
  box: { fontSize: 48, heading: false },
  plain: { fontSize: 48, heading: false },
  glow: { fontSize: 60, heading: false },
  word: { fontSize: 130, heading: true },
};

/** The look's caption style with the project's own changes on top. */
export function captionSettings(theme: PresetTheme, override: CaptionOverride | undefined) {
  const base = theme.captionStyle;
  const mode = override?.mode ?? base.mode;
  const switched = mode !== base.mode;
  const onLight = mode === "pill" || mode === "box";
  return {
    mode,
    uppercase: override?.uppercase ?? base.uppercase,
    maxWords: mode === "word" ? 1 : (override?.maxWords ?? (switched && mode === "pop" ? 3 : base.maxWords)),
    fontSize: (switched ? MODE_BASE[mode].fontSize : base.fontSize) * (override?.scale ?? 1),
    fontWeight: switched && MODE_BASE[mode].heading ? theme.fonts.headingWeight : base.fontWeight,
    heading: MODE_BASE[mode].heading,
    // A dark ink made for a light pill would vanish straight on the picture.
    color: override?.color ?? (switched ? (onLight ? theme.palette.text : "#FFFFFF") : base.color),
    activeColor: override?.highlight ?? (switched ? (mode === "pill" ? theme.palette.onAccent : theme.palette.accent) : base.activeColor),
    highlight: override?.highlight ?? base.highlight,
    position: override?.position,
  };
}

export function KineticCaptions({ captions, override }: { captions: CaptionBlock[]; override?: CaptionOverride }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { u, portrait, height } = useCanvas();
  const { fonts, card } = theme;
  const style = captionSettings(theme, override);
  const { mode } = style;

  const caption = captions.find(
    (block) => frame >= block.startFrame && frame < block.startFrame + block.durationInFrames,
  );
  if (!caption) return null;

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
  const loud = mode === "pop" || mode === "word";
  const surface: CSSProperties =
    mode === "pill"
      ? { background: theme.palette.surface, borderRadius: u(card.radius), boxShadow: card.shadow === "none" ? undefined : card.shadow, padding: `${u(16)}px ${u(22)}px` }
      : mode === "box"
        ? { background: theme.card.style === "glass" || style.color === "#FFFFFF" ? "rgba(8,9,12,0.86)" : theme.palette.surface, padding: `${u(12)}px ${u(22)}px ${u(14)}px` }
        : {};

  const line: CSSProperties = {
    fontFamily: style.heading ? fonts.heading : fonts.body,
    fontWeight: style.fontWeight,
    fontSize: u(style.fontSize * (portrait ? (loud ? 1.05 : 1.15) : 1)),
    lineHeight: 1.24,
    letterSpacing: loud ? "-0.01em" : "-0.012em",
    textTransform: style.uppercase ? "uppercase" : "none",
    textAlign: "center",
    maxWidth: u(portrait ? 920 : 1400),
    ...surface,
    ...(loud ? { transform: `scale(${0.82 + enter * 0.18})` } : { opacity: clamp01(chunkFrame / 3 + 0.34) }),
  };
  const soft = `0 ${u(2)}px ${u(18)}px rgba(0,0,0,0.75), 0 0 ${u(3)}px rgba(0,0,0,0.5)`;

  const place: CSSProperties =
    style.position !== undefined
      ? { justifyContent: "flex-start", top: style.position * height, height: 0, overflow: "visible" }
      : portrait
        ? // Tall frames hang from a fixed line below the cards, so a second line grows away from them.
          { justifyContent: "flex-start", paddingTop: height * 0.8255 }
        : { justifyContent: "flex-end", paddingBottom: u(74) };

  return (
    <AbsoluteFill style={{ alignItems: "center", ...place, pointerEvents: "none" }}>
      <div data-captions style={style.position === undefined ? undefined : { transform: "translateY(-50%)", flexShrink: 0 }}>
        <div style={line}>
          {chunk.map((word, i) => {
            const isActive = i === active;
            const spoken = i <= active;
            const pop = isActive ? spring({ frame: local - word.from, fps, config: theme.spring }) : 1;
            const wordStyle: CSSProperties = { position: "relative", display: "inline-block", whiteSpace: "pre", color: style.color };
            switch (mode) {
              case "pill":
                Object.assign(wordStyle, {
                  padding: `${u(2)}px ${u(11)}px`,
                  borderRadius: u(card.radius === 0 ? 0 : 14),
                  color: isActive ? (override?.highlight ? theme.palette.onAccent : style.activeColor) : style.color,
                  background: isActive ? style.highlight : "transparent",
                });
                break;
              case "pop":
              case "word":
                Object.assign(wordStyle, {
                  margin: "0 0.2em",
                  color: isActive ? style.activeColor : style.color,
                  textShadow: outline(u(7)),
                  transform: isActive ? `scale(${0.86 + pop * 0.2})` : undefined,
                  zIndex: isActive ? 1 : 0,
                });
                break;
              case "karaoke": {
                // The colour sweeps through each word while it is being said.
                const through = i < active ? 1 : isActive ? clamp01((local - word.from + 1) / Math.max(1, word.to - word.from)) : 0;
                Object.assign(wordStyle, {
                  margin: "0 0.13em",
                  backgroundImage: `linear-gradient(90deg, ${style.activeColor} ${through * 100}%, ${style.color} ${through * 100}%)`,
                  backgroundClip: "text",
                  WebkitBackgroundClip: "text",
                  color: "transparent",
                  filter: `drop-shadow(0 ${u(2)}px ${u(6)}px rgba(0,0,0,0.75))`,
                });
                break;
              }
              case "box":
                Object.assign(wordStyle, { margin: "0 0.12em", color: isActive ? style.activeColor : style.color });
                break;
              case "glow":
                Object.assign(wordStyle, {
                  margin: "0 0.13em",
                  opacity: spoken ? 1 : 0.5,
                  textShadow: isActive ? `0 0 ${u(12)}px ${style.highlight}, 0 0 ${u(34)}px ${style.highlight}, 0 0 ${u(70)}px ${style.highlight}` : soft,
                });
                break;
              case "plain":
                Object.assign(wordStyle, { margin: "0 0.13em", textShadow: soft });
                break;
              default:
                Object.assign(wordStyle, { margin: "0 0.13em", opacity: spoken ? 1 : 0.55, textShadow: soft });
            }
            return (
              <span key={`${caption.id}-${chunkIndex}-${i}`} style={wordStyle}>
                {word.text}
                {mode === "underline" && isActive ? (
                  <span
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: u(-2),
                      height: u(5),
                      borderRadius: u(5),
                      background: style.highlight,
                      transform: `scaleX(${clamp01(pop)})`,
                      transformOrigin: "left",
                    }}
                  />
                ) : null}
              </span>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
}
