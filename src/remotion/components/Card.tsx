import type { CSSProperties, ReactNode } from "react";
import { clamp01, useEnter, useExit } from "../motion";
import { useCanvas, useTheme } from "../theme";

/**
 * The surface every data beat sits on. The three card styles are the only place where
 * a preset's material (glass, soft shadow, hard outline) and its entrance are defined.
 */
export function Card({
  width,
  padding = 44,
  style,
  children,
}: {
  width: number;
  padding?: number;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const { card, palette } = useTheme();
  const { u, width: canvasWidth, portrait } = useCanvas();
  const enter = useEnter();
  const exit = useExit();

  const material: Record<typeof card.style, CSSProperties> = {
    glass: {
      backdropFilter: `blur(${u(card.blur)}px) saturate(1.3)`,
      WebkitBackdropFilter: `blur(${u(card.blur)}px) saturate(1.3)`,
      border: `${Math.max(1, u(1.5))}px solid ${palette.surfaceBorder}`,
      transform: `translateY(${u((1 - enter) * 56 + exit * 24)}px)`,
    },
    shadow: {
      border: `${Math.max(1, u(1.5))}px solid ${palette.surfaceBorder}`,
      transform: `translateY(${u((1 - enter) * 70 + exit * 30)}px) scale(${0.95 + enter * 0.05})`,
    },
    solid: {
      border: `${u(6)}px solid ${palette.surfaceBorder}`,
      transform: `scale(${(0.7 + enter * 0.3) * (1 - exit * 0.12)}) rotate(${(1 - enter) * -5}deg)`,
    },
  };

  return (
    <div
      style={{
        // 9:16 cards all span the frame; in 16:9 each keeps the width it was designed for.
        width: portrait ? Math.min(canvasWidth * 0.86, u(width) * 1.5) : u(width),
        maxWidth: "100%",
        boxSizing: "border-box",
        padding: u(padding),
        borderRadius: u(card.radius),
        background: palette.surface,
        boxShadow: card.shadow,
        opacity: clamp01(enter * 1.6) * (1 - exit),
        ...material[card.style],
        ...style,
      }}
    >
      {children}
    </div>
  );
}
