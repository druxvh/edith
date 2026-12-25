import type { CSSProperties } from "react";
import { AbsoluteFill, Img, interpolate, OffthreadVideo, useCurrentFrame, useVideoConfig } from "remotion";
import type { OverlayProps } from "../../types/timeline";
import { clamp01, useEnter, useExit, useThemeSpring } from "../motion";
import { useCanvas, useTextStyles, useTheme } from "../theme";
import { Hit } from "./Hit";

/** Marks drawn on the picture, a little imperfect on purpose so they read as drawn. */
export function Annotation({ shape, width, height, thickness }: OverlayProps<"annotation">) {
  const { palette } = useTheme();
  const { u } = useCanvas();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exit = useExit();
  const draw = interpolate(frame, [0, fps * 0.55], [0, 1], { extrapolateRight: "clamp", easing: (t) => 1 - (1 - t) ** 3 });
  const w = width;
  const h = height;
  const paths: Record<typeof shape, string> = {
    circle: `M ${w * 0.56} ${h * 0.02} C ${w * 0.1} ${-h * 0.05}, ${-w * 0.05} ${h * 0.4}, ${w * 0.05} ${h * 0.66} C ${w * 0.17} ${h * 1.03}, ${w * 0.74} ${h * 1.08}, ${w * 0.95} ${h * 0.66} C ${w * 1.08} ${h * 0.28}, ${w * 0.78} ${-h * 0.03}, ${w * 0.4} ${h * 0.05}`,
    box: `M 0 ${h * 0.01} L ${w} 0 L ${w * 0.995} ${h} L ${w * 0.004} ${h * 0.995} Z`,
    underline: `M 0 ${h * 0.5} C ${w * 0.3} ${h * 0.2}, ${w * 0.7} ${h * 0.25}, ${w} ${h * 0.42} C ${w * 0.7} ${h * 0.45}, ${w * 0.4} ${h * 0.6}, ${w * 0.16} ${h * 0.86}`,
    arrow: `M 0 ${h} C ${w * 0.12} ${h * 0.35}, ${w * 0.5} ${h * 0.05}, ${w} ${h * 0.24} M ${w * 0.78} 0 L ${w} ${h * 0.24} L ${w * 0.8} ${h * 0.56}`,
    cross: `M 0 0 L ${w} ${h} M ${w} 0 L 0 ${h}`,
    bracket: `M ${w * 0.18} 0 L 0 0 L 0 ${h} L ${w * 0.18} ${h} M ${w * 0.82} 0 L ${w} 0 L ${w} ${h} L ${w * 0.82} ${h}`,
  };
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: u(w), height: u(h), overflow: "visible", display: "block", opacity: 1 - exit, filter: `drop-shadow(0 ${u(3)}px ${u(8)}px rgba(0,0,0,0.45))` }}>
      <path d={paths[shape]} fill="none" stroke={palette.accent} strokeWidth={thickness} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
    </svg>
  );
}

export function Callout({ text: copy, detail, arrow = "down" }: OverlayProps<"callout">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const enter = useEnter();
  const pointer = useThemeSpring(8);
  const exit = useExit();
  const nudge = Math.sin(useCurrentFrame() / 7) * 6;
  const direction: Record<typeof arrow, CSSProperties["flexDirection"]> = { none: "column", down: "column", up: "column-reverse", right: "row", left: "row-reverse" };
  const turn = { none: 0, down: 0, up: 180, right: -90, left: 90 }[arrow];
  return (
    <div style={{ display: "flex", flexDirection: direction[arrow], alignItems: "center", gap: u(14), opacity: clamp01(enter * 1.5) * (1 - exit) }}>
      <div style={{ background: palette.accent, color: palette.onAccent, padding: `${u(18)}px ${u(34)}px ${u(20)}px`, borderRadius: u(card.style === "solid" ? 0 : Math.min(card.radius, 26)), transform: `scale(${0.7 + enter * 0.3})`, textAlign: "center" }}>
        <div style={{ ...text.heading, color: palette.onAccent, fontSize: u(46), lineHeight: 1.1 }}>{copy}</div>
        {detail ? <div style={{ ...text.body, color: palette.onAccent, fontSize: u(26), marginTop: u(6) }}>{detail}</div> : null}
      </div>
      {arrow === "none" ? null : (
        <svg viewBox="0 0 40 60" style={{ width: u(48), height: u(72), flexShrink: 0, transform: `rotate(${turn}deg) translateY(${u(nudge * pointer)}px) scale(${pointer})` }}>
          <path d="M20 2 V54 M4 38 L20 56 L36 38" fill="none" stroke={palette.accent} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
}

/** Uploaded pictures and clips: over the whole frame, in a card, or loose like a logo. */
export function Media({ src, kind, fit, width, round = 0, volume = 0 }: OverlayProps<"media">) {
  const { palette, card } = useTheme();
  const { u, width: canvasWidth } = useCanvas();
  const text = useTextStyles();
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const enter = useEnter();
  const exit = useExit();
  const push = kind === "image" && fit !== "free" ? interpolate(frame, [0, durationInFrames], [1, 1.07]) : 1;
  const fill: CSSProperties = { width: "100%", height: fit === "free" ? "auto" : "100%", display: "block", objectFit: "cover", transform: `scale(${push})` };
  const content = src ? (
    kind === "video" ? <OffthreadVideo src={src} volume={volume} muted={volume === 0} style={fill} /> : <Img src={src} style={fill} />
  ) : (
    <div style={{ ...text.body, width: "100%", aspectRatio: fit === "full" ? undefined : "16 / 10", height: fit === "full" ? "100%" : undefined, display: "flex", alignItems: "center", justifyContent: "center", background: palette.surface, border: `${u(3)}px dashed ${palette.mutedText}`, boxSizing: "border-box", fontSize: u(30) }}>
      Add {kind === "video" ? "a video" : "an image"}
    </div>
  );
  if (fit === "full") {
    return (
      <AbsoluteFill style={{ opacity: clamp01(enter * 1.4) * (1 - exit) }}>
        <Hit fill style={{ position: "absolute", inset: 0 }}><AbsoluteFill style={{ overflow: "hidden" }}>{content}</AbsoluteFill></Hit>
      </AbsoluteFill>
    );
  }
  const framed = fit === "card";
  return (
    <div
      style={{
        width: canvasWidth * width,
        overflow: "hidden",
        borderRadius: framed ? u(card.radius) : `${round * 50}%`,
        boxShadow: framed && card.shadow !== "none" ? card.shadow : undefined,
        border: framed ? `${u(card.style === "solid" ? 6 : 1.5)}px solid ${palette.surfaceBorder}` : undefined,
        aspectRatio: framed ? "16 / 10" : undefined,
        opacity: clamp01(enter * 1.5) * (1 - exit),
        transform: `scale(${0.9 + enter * 0.1})`,
      }}
    >
      {content}
    </div>
  );
}
