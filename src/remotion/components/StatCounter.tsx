import { interpolate } from "remotion";
import type { OverlayProps } from "../../types/timeline";
import { formatCount, clamp01, useThemeSpring } from "../motion";
import { useCanvas, useTextStyles, useTheme } from "../theme";
import { Card } from "./Card";

/** Shrinks long readouts so "$1,240,000 ARR" still fits the card on one line. */
function numeralSize(characters: number) {
  return interpolate(characters, [4, 6, 9, 14], [200, 164, 112, 74], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

export function StatCounter({ value, prefix = "", suffix = "", label, sublabel }: OverlayProps<"stat_counter">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const count = useThemeSpring(5);
  const rule = useThemeSpring(12);
  const caption = useThemeSpring(16);

  // The spring may overshoot; the number may not, or it would briefly read a wrong figure.
  const shown = value * clamp01(count);
  const size = numeralSize(`${prefix}${formatCount(value, value)}${suffix}`.length);

  return (
    <Card width={560}>
      <div style={{ ...text.body, fontSize: u(32), lineHeight: 1.3 }}>{label}</div>
      <div
        style={{
          ...text.numeric,
          fontSize: u(size),
          lineHeight: 1,
          marginTop: u(14),
          whiteSpace: "nowrap",
          color: card.style === "solid" ? palette.accent : palette.text,
        }}
      >
        <span style={{ fontSize: "0.62em", verticalAlign: "0.32em", marginRight: "0.04em" }}>{prefix}</span>
        {formatCount(shown, value)}
        <span style={{ fontSize: "0.62em", color: palette.accent, marginLeft: "0.05em", whiteSpace: "pre" }}>
          {suffix}
        </span>
      </div>
      <div
        style={{
          height: u(card.style === "solid" ? 10 : 4),
          marginTop: u(26),
          borderRadius: u(card.style === "solid" ? 0 : 4),
          background: palette.accent,
          transform: `scaleX(${clamp01(rule)})`,
          transformOrigin: "left",
        }}
      />
      {sublabel ? (
        <div
          style={{
            ...text.body,
            fontSize: u(28),
            lineHeight: 1.35,
            marginTop: u(22),
            opacity: clamp01(caption),
            transform: `translateY(${u((1 - caption) * 14)}px)`,
          }}
        >
          {sublabel}
        </div>
      ) : null}
    </Card>
  );
}
