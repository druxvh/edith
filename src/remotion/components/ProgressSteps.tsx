import { interpolateColors, useVideoConfig } from "remotion";
import type { OverlayProps } from "../../types/timeline";
import { clamp01, useStaggeredSpring } from "../motion";
import { useCanvas, useTextStyles, useTheme } from "../theme";
import { Card } from "./Card";

/** The last step lights up by this point, leaving time to read the finished list. */
const LIT_BY = 0.62;

export function ProgressSteps({ title, steps, activeIndex }: OverlayProps<"progress_steps">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const { durationInFrames } = useVideoConfig();
  const text = useTextStyles();
  const springAt = useStaggeredSpring();

  const last = Math.min(activeIndex, steps.length - 1);
  const firstLight = 12;
  const interval = last > 0 ? Math.max(6, (durationInFrames * LIT_BY - firstLight) / last) : 0;
  const lit = (i: number) => (i <= last ? clamp01(springAt(firstLight + i * interval)) : 0);

  const pill = 60;
  const pillRadius = card.style === "solid" ? 8 : pill / 2;

  return (
    <Card width={600}>
      <div style={{ ...text.heading, fontSize: u(38), lineHeight: 1.15 }}>{title}</div>
      <div style={{ marginTop: u(32) }}>
        {steps.map((step, i) => {
          const appear = springAt(6 + i * 4);
          const glow = lit(i);
          const next = i + 1 < steps.length ? lit(i + 1) : 0;
          return (
            <div
              key={i}
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                gap: u(24),
                paddingBottom: i + 1 < steps.length ? u(30) : 0,
                opacity: clamp01(appear),
                transform: `translateX(${u((1 - appear) * 26)}px)`,
              }}
            >
              {i + 1 < steps.length ? (
                <div
                  style={{
                    position: "absolute",
                    left: u(pill / 2 - 2),
                    top: u(pill),
                    bottom: 0,
                    width: u(4),
                    background: palette.track,
                  }}
                >
                  <div style={{ width: "100%", height: `${next * 100}%`, background: palette.accent }} />
                </div>
              ) : null}
              <div
                style={{
                  ...text.numeric,
                  letterSpacing: 0,
                  width: u(pill),
                  height: u(pill),
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: u(30),
                  borderRadius: u(pillRadius),
                  background: interpolateColors(glow, [0, 1], [palette.track, palette.accent]),
                  color: interpolateColors(glow, [0, 1], [palette.mutedText, palette.onAccent]),
                  transform: `scale(${1 + Math.sin(glow * Math.PI) * 0.14})`,
                }}
              >
                {i + 1}
              </div>
              <div
                style={{
                  ...text.body,
                  fontSize: u(32),
                  lineHeight: 1.25,
                  color: interpolateColors(glow, [0, 1], [palette.mutedText, palette.text]),
                }}
              >
                {step}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
