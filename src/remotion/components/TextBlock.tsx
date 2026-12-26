import type { CSSProperties } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import type { OverlayProps } from "../../types/timeline";
import { clamp01, useEnter, useExit } from "../motion";
import { useCanvas, useTextIn, useTextStyles, useTheme } from "../theme";

/** Free text, styled by hand. */
export function TextBlock({ text: copy, size, align, font, background, shadow }: OverlayProps<"text">) {
  const { palette, card } = useTheme();
  const { u, portrait } = useCanvas();
  const styles = useTextStyles();
  const enter = useEnter();
  const exit = useExit();
  const boxed: CSSProperties =
    background === "none"
      ? {}
      : {
          padding: `${u(size * 0.22)}px ${u(size * 0.42)}px`,
          borderRadius: u(Math.min(card.radius, size * 0.4)),
          background: background === "solid" ? palette.surface : "rgba(12,12,14,0.42)",
          ...(background === "blur" && { backdropFilter: `blur(${u(24)}px)`, WebkitBackdropFilter: `blur(${u(24)}px)` }),
        };
  return (
    <div
      style={{
        ...styles[font],
        color: background === "solid" ? palette.text : palette.text === "#FFFFFF" ? palette.text : "#FFFFFF",
        fontSize: u(size),
        lineHeight: 1.08,
        textAlign: align,
        whiteSpace: "pre-wrap",
        maxWidth: u(portrait ? 940 : 1600),
        textShadow: shadow && background !== "solid" ? `0 ${u(3)}px ${u(24)}px rgba(0,0,0,0.6)` : undefined,
        opacity: clamp01(enter * 1.5) * (1 - exit),
        transform: `translateY(${u((1 - enter) * 40)}px)`,
        ...boxed,
      }}
    >
      {copy}
    </div>
  );
}

const CHARS_PER_SECOND = 22;

export function Typewriter({ text: copy }: OverlayProps<"typewriter">) {
  const { palette } = useTheme();
  const { u, portrait } = useCanvas();
  const text = useTextStyles();
  const textIn = useTextIn();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const exit = useExit();
  // Long lines type faster, so they always finish with time left to read them.
  const rate = Math.max(CHARS_PER_SECOND, copy.length / ((durationInFrames / fps) * 0.62));
  const typed = Math.min(copy.length, Math.floor((frame / fps) * rate));
  const caret = typed < copy.length || Math.floor((frame / fps) * 2) % 2 === 0;
  return (
    <div style={{ ...text.heading, textWrap: "wrap", color: textIn("#fff"), fontSize: u(82), lineHeight: 1.14, maxWidth: u(portrait ? 920 : 1450), opacity: 1 - exit, textShadow: `0 ${u(3)}px ${u(24)}px rgba(0,0,0,0.6)` }}>
      {copy.slice(0, typed)}
      <span style={{ display: "inline-block", width: u(8), height: "0.86em", marginLeft: u(6), verticalAlign: "-0.1em", background: palette.accent, opacity: caret ? 1 : 0 }} />
      {/* Untyped words keep their space, so lines never jump as they fill. */}
      <span style={{ opacity: 0 }}>{copy.slice(typed)}</span>
    </div>
  );
}

export function Countdown({ from, label }: OverlayProps<"countdown">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const enter = useEnter();
  const exit = useExit();
  // The count always fits the block, one step per second when there is room for it.
  const step = Math.min(fps, durationInFrames / from);
  const index = Math.min(from - 1, Math.floor(frame / step));
  const into = (frame - index * step) / step;
  const kick = 1 + Math.max(0, 1 - into * 4) * 0.35;
  const size = 420;
  const stroke = card.style === "solid" ? 26 : 14;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <div style={{ position: "relative", width: u(size), height: u(size), opacity: clamp01(enter * 1.5) * (1 - exit), transform: `scale(${0.8 + enter * 0.2})` }}>
      <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: palette.surface, opacity: 0.92 }} />
      <svg viewBox={`0 0 ${size} ${size}`} style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={palette.track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={palette.accent} strokeWidth={stroke} strokeDasharray={length} strokeDashoffset={length * clamp01(into)} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <div style={{ ...text.numeric, fontSize: u(210), lineHeight: 1, transform: `scale(${kick})` }}>{from - index}</div>
        {label ? <div style={{ ...text.body, fontSize: u(28), marginTop: u(4) }}>{label}</div> : null}
      </div>
    </div>
  );
}
