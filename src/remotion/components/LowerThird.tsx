import type { CSSProperties } from "react";
import type { OverlayProps } from "../../types/timeline";
import { clamp01, useExit, useThemeSpring } from "../motion";
import { useCanvas, useTextStyles, useTheme } from "../theme";

export function LowerThird({ heading, subheading }: OverlayProps<"lower_third">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const bar = useThemeSpring(0);
  const panel = clamp01(useThemeSpring(5));
  const title = useThemeSpring(9);
  const subtitle = useThemeSpring(14);
  const exit = useExit();

  const reveal = (progress: number): CSSProperties => ({
    transform: `translateY(${(1 - progress) * 105}%)`,
  });
  const corner = u(card.style === "solid" ? 0 : Math.min(card.radius, 20));

  return (
    <div style={{ display: "flex", alignItems: "stretch", opacity: 1 - exit, transform: `translateX(${u(exit * -40)}px)` }}>
      <div
        style={{
          width: u(card.style === "solid" ? 20 : 8),
          marginRight: u(card.style === "solid" ? 0 : 12),
          borderRadius: u(card.style === "solid" ? 0 : 8),
          background: palette.accent,
          transform: `scaleY(${clamp01(bar)})`,
          transformOrigin: "bottom",
        }}
      />
      <div
        style={{
          padding: `${u(24)}px ${u(40)}px ${u(26)}px ${u(30)}px`,
          background: palette.surface,
          borderRadius: corner,
          backdropFilter: card.blur ? `blur(${u(card.blur)}px) saturate(1.3)` : undefined,
          WebkitBackdropFilter: card.blur ? `blur(${u(card.blur)}px) saturate(1.3)` : undefined,
          clipPath: `inset(0 ${(1 - panel) * 100}% 0 0 round ${corner}px)`,
        }}
      >
        <div style={{ overflow: "hidden", paddingBottom: u(4) }}>
          <div style={{ ...text.heading, fontSize: u(54), lineHeight: 1.12, whiteSpace: "nowrap", ...reveal(title) }}>
            {heading}
          </div>
        </div>
        <div style={{ overflow: "hidden" }}>
          <div
            style={{
              ...text.body,
              fontSize: u(29),
              lineHeight: 1.35,
              whiteSpace: "nowrap",
              color: card.style === "solid" ? palette.accent : palette.mutedText,
              ...reveal(subtitle),
            }}
          >
            {subheading}
          </div>
        </div>
      </div>
    </div>
  );
}
