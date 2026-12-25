import type { OverlayProps } from "../../types/timeline";
import { clamp01, formatCount, useThemeSpring } from "../motion";
import { useCanvas, useTextStyles, useTheme } from "../theme";
import { Card } from "./Card";

const SIZE = 224;

export function AnimatedDonutChart({ title, percentage, label }: OverlayProps<"donut_chart">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const sweep = clamp01(useThemeSpring(6));
  const copy = useThemeSpring(12);

  const stroke = card.style === "solid" ? 40 : card.style === "glass" ? 18 : 30;
  const radius = (SIZE - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = (percentage / 100) * sweep;

  return (
    <Card width={600} padding={38}>
      <div style={{ display: "flex", alignItems: "center", gap: u(32) }}>
        <div style={{ position: "relative", width: u(SIZE), height: u(SIZE), flexShrink: 0 }}>
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width="100%" height="100%" style={{ transform: "rotate(-90deg)" }}>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={radius} fill="none" stroke={palette.track} strokeWidth={stroke} />
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={radius}
              fill="none"
              stroke={palette.accent}
              strokeWidth={stroke}
              strokeLinecap={card.style === "solid" ? "butt" : "round"}
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - progress)}
              // A round cap would leave a dot at zero.
              opacity={progress > 0.002 ? 1 : 0}
            />
          </svg>
          <div
            style={{
              ...text.numeric,
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: u(70),
            }}
          >
            {formatCount(percentage * sweep, percentage)}
            <span style={{ fontSize: "0.58em", color: palette.accent, marginLeft: "0.06em" }}>%</span>
          </div>
        </div>
        <div style={{ minWidth: 0, opacity: clamp01(copy), transform: `translateX(${u((1 - copy) * 24)}px)` }}>
          <div style={{ ...text.heading, fontSize: u(36), lineHeight: 1.14 }}>{title}</div>
          <div style={{ ...text.body, fontSize: u(27), lineHeight: 1.32, marginTop: u(12) }}>{label}</div>
        </div>
      </div>
    </Card>
  );
}
