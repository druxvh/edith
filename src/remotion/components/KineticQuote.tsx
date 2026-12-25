import { AbsoluteFill, interpolate } from "remotion";
import type { OverlayProps } from "../../types/timeline";
import { clamp01, useExit, useStaggeredSpring } from "../motion";
import { Hit } from "./Hit";
import { useCanvas, useTextStyles, useTheme } from "../theme";

const normalise = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Full-frame statement. Words arrive one by one over a dimmed picture. */
export function KineticQuote({ quote, accentWord }: OverlayProps<"kinetic_quote">) {
  const { palette, card, fonts } = useTheme();
  const { u, portrait } = useCanvas();
  const text = useTextStyles();
  const springAt = useStaggeredSpring();
  const exit = useExit();

  const words = quote.split(/\s+/).filter(Boolean);
  const accents = new Set((accentWord ?? "").split(/\s+/).map(normalise).filter(Boolean));
  const size = interpolate(quote.length, [20, 60, 120], portrait ? [128, 104, 78] : [156, 118, 84], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const boxed = card.style === "solid";

  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <AbsoluteFill style={{ background: palette.background, opacity: clamp01(springAt(0)) * (card.style === "shadow" ? 0.95 : 0.88) }} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: u(portrait ? 80 : 150) }}>
        <Hit
          style={{
            ...text.heading,
            fontSize: u(fonts.uppercaseHeadings ? size * 0.82 : size),
            lineHeight: 1.1,
            textAlign: "center",
            textWrap: "balance",
            maxWidth: u(portrait ? 920 : 1500),
          }}
        >
          {words.map((word, i) => {
            const arrive = springAt(5 + i * 3);
            const isAccent = accents.has(normalise(word));
            return (
              <span key={i}>
                <span
                  style={{
                    display: "inline-block",
                    opacity: clamp01(arrive * 1.4),
                    transform: `translateY(${(1 - arrive) * 0.5}em) scale(${boxed ? 0.8 + arrive * 0.2 : 1})`,
                    color: isAccent ? (boxed ? palette.onAccent : palette.accent) : undefined,
                    background: isAccent && boxed ? palette.accent : undefined,
                    padding: isAccent && boxed ? "0 0.16em" : undefined,
                    fontStyle: isAccent && card.style === "glass" ? "italic" : undefined,
                  }}
                >
                  {word}
                </span>{" "}
              </span>
            );
          })}
        </Hit>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
