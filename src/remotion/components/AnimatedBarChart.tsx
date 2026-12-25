import type { OverlayProps } from "../../types/timeline";
import { clamp01, formatCount, useStaggeredSpring } from "../motion";
import { useCanvas, useTextStyles, useTheme } from "../theme";
import { Card } from "./Card";

const PLOT_HEIGHT = 280;

export function AnimatedBarChart(props: OverlayProps<"bar_chart">) {
  return props.layout === "rows" ? <RowChart {...props} /> : <ColumnChart {...props} />;
}

function RowChart({ title, suffix = "", items }: OverlayProps<"bar_chart">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const rise = useStaggeredSpring();
  const peak = Math.max(...items.map((item) => Math.abs(item.value)), 1e-9);
  const highlighted = items.reduce((best, item, i) => (item.value > items[best].value ? i : best), 0);
  const radius = card.style === "solid" ? 0 : Math.min(card.radius, 14);
  return (
    <Card width={620}>
      <div style={{ ...text.heading, fontSize: u(38), lineHeight: 1.15 }}>{title}</div>
      <div style={{ marginTop: u(28), display: "grid", gap: u(items.length > 4 ? 14 : 20) }}>
        {items.map((item, i) => {
          const grow = rise(6 + i * 4);
          return (
            <div key={i} style={{ opacity: clamp01(grow * 1.5) }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: u(16) }}>
                <span style={{ ...text.body, fontSize: u(27), color: i === highlighted ? palette.text : palette.mutedText }}>{item.label}</span>
                <span style={{ ...text.numeric, fontSize: u(34) }}>
                  {formatCount(item.value * clamp01(grow), item.value)}
                  {suffix}
                </span>
              </div>
              <div style={{ height: u(18), marginTop: u(8), background: palette.track, borderRadius: u(radius), overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${(Math.abs(item.value) / peak) * 100 * clamp01(grow)}%`, borderRadius: u(radius), background: i === highlighted ? palette.accent : palette.chartMuted }} />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function ColumnChart({ title, suffix = "", items }: OverlayProps<"bar_chart">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const rise = useStaggeredSpring();

  const peak = Math.max(...items.map((item) => Math.abs(item.value)), 1e-9);
  const highlighted = items.reduce((best, item, i) => (item.value > items[best].value ? i : best), 0);
  const axis = clamp01(rise(4));
  const dense = items.length > 4;
  const radius = card.style === "solid" ? 0 : card.style === "glass" ? 6 : 14;

  return (
    <Card width={600}>
      <div style={{ ...text.heading, fontSize: u(38), lineHeight: 1.15 }}>{title}</div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: u(dense ? 16 : 26), marginTop: u(30) }}>
        {items.map((item, i) => {
          const grow = rise(8 + i * 5);
          const isPeak = i === highlighted;
          return (
            <div key={i} style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  ...text.numeric,
                  fontSize: u(dense ? 32 : 46),
                  lineHeight: 1.1,
                  textAlign: "center",
                  marginBottom: u(10),
                  opacity: clamp01(grow),
                  color: isPeak ? (card.style === "shadow" ? palette.accent : palette.text) : palette.mutedText,
                }}
              >
                {formatCount(item.value * clamp01(grow), item.value)}
                {suffix}
              </div>
              <div
                style={{
                  height: u(Math.max(4, (Math.abs(item.value) / peak) * PLOT_HEIGHT)),
                  borderRadius: `${u(radius)}px ${u(radius)}px 0 0`,
                  background: isPeak ? palette.accent : palette.chartMuted,
                  transform: `scaleY(${Math.max(0, grow)})`,
                  transformOrigin: "bottom",
                }}
              />
            </div>
          );
        })}
      </div>
      <div
        style={{
          height: Math.max(1, u(card.style === "solid" ? 5 : 2)),
          background: card.style === "solid" ? palette.text : palette.track,
          transform: `scaleX(${axis})`,
          transformOrigin: "left",
        }}
      />
      <div style={{ display: "flex", gap: u(dense ? 16 : 26), marginTop: u(14) }}>
        {items.map((item, i) => (
          <div
            key={i}
            style={{
              ...text.body,
              flex: 1,
              minWidth: 0,
              fontSize: u(dense ? 22 : 28),
              lineHeight: 1.2,
              textAlign: "center",
              overflowWrap: "break-word",
              opacity: clamp01(rise(8 + i * 5)),
            }}
          >
            {item.label}
          </div>
        ))}
      </div>
    </Card>
  );
}
