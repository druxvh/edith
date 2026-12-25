import type { OverlayProps } from "../../types/timeline";
import { clamp01, formatCount, useStaggeredSpring, useThemeSpring } from "../motion";
import { useCanvas, useTextStyles, useTheme } from "../theme";
import { Card } from "./Card";

const WIDTH = 512;
const HEIGHT = 250;
const INSET = 16;

export function LineChart({ title, suffix = "", points }: OverlayProps<"line_chart">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const draw = clamp01(useThemeSpring(6) * 0.98);
  const springAt = useStaggeredSpring();
  const values = points.map((point) => point.value);
  const low = Math.min(0, ...values);
  const span = Math.max(...values) - low || 1;
  const at = points.map((point, i) => ({
    x: INSET + (i / (points.length - 1)) * (WIDTH - INSET * 2),
    y: HEIGHT - INSET - ((point.value - low) / span) * (HEIGHT - INSET * 2),
  }));
  const line = at.map(({ x, y }, i) => {
    if (i === 0) return `M${x},${y}`;
    if (card.style === "solid") return `L${x},${y}`;
    const before = at[i - 1];
    const bend = (x - before.x) * 0.42;
    return `C${before.x + bend},${before.y} ${x - bend},${y} ${x},${y}`;
  });
  const path = line.join(" ");
  const last = points.at(-1)!;
  const arrive = springAt(16);
  return (
    <Card width={600}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: u(20) }}>
        <div style={{ ...text.heading, fontSize: u(38), lineHeight: 1.15 }}>{title}</div>
        <div style={{ ...text.numeric, fontSize: u(56), lineHeight: 1, color: palette.accent, opacity: clamp01(arrive), whiteSpace: "nowrap" }}>
          {formatCount(last.value * clamp01(arrive), last.value)}
          {suffix}
        </div>
      </div>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} style={{ width: "100%", marginTop: u(22), display: "block", overflow: "visible" }}>
        {[0, 0.5, 1].map((share) => (
          <line key={share} x1={0} x2={WIDTH} y1={INSET + share * (HEIGHT - INSET * 2)} y2={INSET + share * (HEIGHT - INSET * 2)} stroke={palette.track} strokeWidth={2} />
        ))}
        <path d={`${path} L${at.at(-1)!.x},${HEIGHT - INSET} L${at[0].x},${HEIGHT - INSET} Z`} fill={palette.accent} opacity={0.14 * draw} style={{ clipPath: `inset(0 ${(1 - draw) * 100}% 0 0)` }} />
        <path d={path} fill="none" stroke={palette.accent} strokeWidth={card.style === "solid" ? 11 : 7} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
        {at.map(({ x, y }, i) => {
          const pop = clamp01(springAt(8 + (i / points.length) * 14));
          return <circle key={i} cx={x} cy={y} r={(i === at.length - 1 ? 13 : 8) * pop} fill={i === at.length - 1 ? palette.accent : palette.surface} stroke={palette.accent} strokeWidth={5 * pop} />;
        })}
      </svg>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: u(12) }}>
        {points.map((point, i) => (
          <span key={i} style={{ ...text.body, fontSize: u(points.length > 5 ? 21 : 25) }}>{point.label}</span>
        ))}
      </div>
    </Card>
  );
}

export function Comparison({ title, prefix = "", suffix = "", before, after }: OverlayProps<"comparison">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const springAt = useStaggeredSpring();
  const first = springAt(5);
  const arrow = clamp01(springAt(14));
  const second = springAt(20);
  const side = (item: typeof before, progress: number, strong: boolean) => (
    <div style={{ flex: 1, minWidth: 0, opacity: clamp01(progress), transform: `translateY(${u((1 - progress) * 24)}px)` }}>
      <div style={{ ...text.numeric, fontSize: u(strong ? 104 : 78), lineHeight: 1, whiteSpace: "nowrap", color: strong ? palette.accent : palette.mutedText }}>
        {prefix}
        {formatCount(item.value * clamp01(progress), item.value)}
        <span style={{ fontSize: "0.55em" }}>{suffix}</span>
      </div>
      <div style={{ ...text.body, fontSize: u(27), marginTop: u(12), color: strong ? palette.text : palette.mutedText }}>{item.label}</div>
    </div>
  );
  return (
    <Card width={620}>
      <div style={{ ...text.heading, fontSize: u(38), lineHeight: 1.15 }}>{title}</div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: u(22), marginTop: u(34) }}>
        {side(before, first, false)}
        <svg viewBox="0 0 70 40" style={{ width: u(70), flexShrink: 0, marginBottom: u(56) }}>
          <path d="M2 20 H64 M46 4 L64 20 L46 36" fill="none" stroke={palette.accent} strokeWidth={card.style === "solid" ? 9 : 6} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - arrow} />
        </svg>
        {side(after, second, true)}
      </div>
    </Card>
  );
}
