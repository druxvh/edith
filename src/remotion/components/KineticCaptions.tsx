import type { CSSProperties } from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { splitEvenly } from "../../lib/edl/captions";
import type { CaptionBlock } from "../../types/timeline";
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

export function KineticCaptions({ captions }: { captions: CaptionBlock[] }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { u, portrait } = useCanvas();
  const { captionStyle: style, fonts, card } = theme;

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
  const isPill = style.mode === "pill";
  const isPop = style.mode === "pop";

  const line: CSSProperties = {
    fontFamily: isPop ? fonts.heading : fonts.body,
    fontWeight: style.fontWeight,
    fontSize: u(style.fontSize * (portrait ? (isPop ? 1.05 : 1.15) : 1)),
    lineHeight: 1.24,
    letterSpacing: isPop ? "-0.01em" : "-0.012em",
    textTransform: style.uppercase ? "uppercase" : "none",
    textAlign: "center",
    maxWidth: u(portrait ? 920 : 1400),
    ...(isPill
      ? {
          background: theme.palette.surface,
          borderRadius: u(card.radius),
          boxShadow: card.shadow,
          padding: `${u(16)}px ${u(22)}px`,
        }
      : {}),
    ...(isPop ? { transform: `scale(${0.82 + enter * 0.18})` } : { opacity: clamp01(chunkFrame / 3 + 0.34) }),
  };

  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        // 9:16 hangs from a fixed line below the cards, so a second line grows away from them.
        ...(portrait
          ? { justifyContent: "flex-start", paddingTop: u(1585) }
          : { justifyContent: "flex-end", paddingBottom: u(74) }),
        pointerEvents: "none",
      }}
    >
      <div style={line}>
        {chunk.map((word, i) => {
          const isActive = i === active;
          const spoken = i <= active;
          const pop = isActive ? spring({ frame: local - word.from, fps, config: theme.spring }) : 1;
          const wordStyle: CSSProperties = {
            position: "relative",
            display: "inline-block",
            whiteSpace: "pre",
            color: style.color,
          };
          if (isPill) {
            Object.assign(wordStyle, {
              padding: `${u(2)}px ${u(11)}px`,
              borderRadius: u(14),
              color: isActive ? style.activeColor : style.color,
              background: isActive ? style.highlight : "transparent",
            });
          } else if (isPop) {
            Object.assign(wordStyle, {
              margin: "0 0.2em",
              color: isActive ? style.activeColor : style.color,
              textShadow: style.stroke ? outline(u(7)) : undefined,
              transform: isActive ? `scale(${0.86 + pop * 0.2})` : undefined,
              zIndex: isActive ? 1 : 0,
            });
          } else {
            Object.assign(wordStyle, {
              margin: "0 0.13em",
              opacity: spoken ? 1 : 0.55,
              textShadow: `0 ${u(2)}px ${u(18)}px rgba(0,0,0,0.75), 0 0 ${u(3)}px rgba(0,0,0,0.5)`,
            });
          }
          return (
            <span key={`${caption.id}-${chunkIndex}-${i}`} style={wordStyle}>
              {word.text}
              {style.mode === "underline" && isActive ? (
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
    </AbsoluteFill>
  );
}
