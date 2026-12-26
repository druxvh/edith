import type { CSSProperties } from "react";
import { AbsoluteFill, interpolate } from "remotion";
import type { OverlayProps } from "../../types/timeline";
import { bright } from "../fx/colour";
import { clamp01, useEnter, useExit } from "../motion";
import { useCanvas, useTextIn, useTextStyles, useTheme } from "../theme";
import { Hit } from "./Hit";
import { TITLES } from "./titles";

export function TitleCard(props: OverlayProps<"title_card">) {
  const Design = TITLES[props.design ?? "center"];
  return Design ? <Design {...props} /> : <Classic {...props} />;
}

function Classic({ eyebrow, title, subtitle, design = "center" }: OverlayProps<"title_card">) {
  const { palette, card, fonts } = useTheme();
  const { u, portrait, height } = useCanvas();
  const text = useTextStyles();
  const textIn = useTextIn();
  const back = clamp01(useEnter(0));
  const first = useEnter(4);
  const main = useEnter(8);
  const last = useEnter(14);
  const exit = useExit();

  const wide = portrait ? 900 : 1500;
  const base = interpolate(title.length, [10, 26, 60], portrait ? [170, 124, 88] : [210, 156, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const size = u(fonts.uppercaseHeadings ? base * 0.84 : base);
  const line = (progress: number): CSSProperties => ({ opacity: clamp01(progress * 1.4), transform: `translateY(${u((1 - progress) * 44)}px)` });
  const label: CSSProperties = { ...text.body, fontSize: u(34), letterSpacing: "0.01em" };
  const onPicture = design === "outline" || design === "stack" || design === "minimal";
  const shade: CSSProperties = onPicture ? { textShadow: `0 ${u(3)}px ${u(30)}px rgba(0,0,0,0.55)` } : {};

  if (design === "stack" || design === "minimal") {
    const small = design === "minimal";
    return (
      <AbsoluteFill style={{ opacity: 1 - exit, justifyContent: small ? "flex-start" : "flex-end", alignItems: "flex-start", padding: `${u(small ? 84 : 96)}px ${u(96)}px ${portrait ? height * 0.215 : u(210)}px` }}>
        <Hit style={{ ...shade, maxWidth: u(portrait ? 900 : 1250), display: "flex", gap: u(30) }}>
          <div style={{ display: "flex", gap: u(30) }}>
            {small ? null : <div style={{ width: u(12), background: palette.accent, transform: `scaleY(${back})`, transformOrigin: "bottom" }} />}
            <div>
              {eyebrow ? <div style={{ ...label, color: bright(palette.accent), fontWeight: 700, ...line(first) }}>{eyebrow}</div> : null}
              <div style={{ ...text.heading, color: textIn("#fff"), fontSize: small ? u(60) : size * 0.74, lineHeight: 1.02, marginTop: u(8), ...line(main) }}>{title}</div>
              {subtitle ? <div style={{ ...label, color: textIn("rgba(255,255,255,0.9)"), marginTop: u(14), ...line(last) }}>{subtitle}</div> : null}
            </div>
          </div>
        </Hit>
      </AbsoluteFill>
    );
  }

  const block = design === "block";
  const ink = block ? textIn(palette.onAccent) : design === "outline" ? textIn("#fff") : palette.text;
  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      {block ? (
        <AbsoluteFill style={{ background: palette.accent, clipPath: `inset(${(1 - back) * 50}% 0)` }} />
      ) : design === "center" ? (
        <AbsoluteFill style={{ background: palette.background, opacity: back * (card.style === "shadow" ? 0.95 : 0.86) }} />
      ) : null}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: u(portrait ? 70 : 130) }}>
        <Hit style={{ textAlign: "center", maxWidth: u(wide), ...shade }}>
          {eyebrow ? <div style={{ ...label, color: block ? ink : palette.accent, fontWeight: 700, marginBottom: u(18), ...line(first) }}>{eyebrow}</div> : null}
          <div
            style={{
              ...text.heading,
              color: ink,
              fontSize: size,
              lineHeight: 1,
              ...(design === "outline" && {
                color: "transparent",
                WebkitTextStroke: `${u(5)}px ${textIn("#fff")}`,
                paintOrder: "stroke",
                textShadow: "none",
              }),
              ...line(main),
            }}
          >
            {title}
          </div>
          {subtitle ? <div style={{ ...label, fontSize: u(40), color: block ? ink : design === "outline" ? textIn("#fff") : palette.mutedText, marginTop: u(28), ...line(last) }}>{subtitle}</div> : null}
        </Hit>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
