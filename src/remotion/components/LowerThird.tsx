import type { CSSProperties } from "react";
import type { OverlayProps } from "../../types/timeline";
import { clamp01, useEnter, useExit } from "../motion";
import { useCanvas, useTextIn, useTextStyles, useTheme } from "../theme";
import { STRAPS } from "./straps";

/** Name straps. The design changes the construction; colour and type still come from the look. */
export function LowerThird(props: OverlayProps<"lower_third">) {
  const Strap = STRAPS[props.design ?? "bar"];
  return Strap ? <Strap heading={props.heading} subheading={props.subheading} /> : <Classic {...props} />;
}

function Classic({ heading, subheading, design = "bar" }: OverlayProps<"lower_third">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const textIn = useTextIn();
  const bar = useEnter(0);
  const panel = clamp01(useEnter(5));
  const title = useEnter(9);
  const subtitle = useEnter(14);
  const exit = useExit();

  const solid = card.style === "solid";
  const corner = u(solid ? 0 : Math.min(card.radius, 20));
  const reveal = (progress: number): CSSProperties => ({ transform: `translateY(${(1 - progress) * 105}%)` });
  const leave: CSSProperties = { opacity: 1 - exit, transform: `translateX(${u(exit * -40)}px)` };
  const surface: CSSProperties = {
    background: palette.surface,
    backdropFilter: card.blur ? `blur(${u(card.blur)}px) saturate(1.3)` : undefined,
    WebkitBackdropFilter: card.blur ? `blur(${u(card.blur)}px) saturate(1.3)` : undefined,
  };
  const name: CSSProperties = { ...text.heading, fontSize: u(54), lineHeight: 1.12, whiteSpace: "nowrap" };
  const role: CSSProperties = { ...text.body, fontSize: u(29), lineHeight: 1.35, whiteSpace: "nowrap" };
  const open = (amount: number, radius = corner) => `inset(0 ${(1 - amount) * 100}% 0 0 round ${radius}px)`;

  switch (design) {
    case "boxed":
      return (
        <div style={{ ...leave, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
          <div style={{ background: palette.accent, padding: `${u(14)}px ${u(30)}px ${u(16)}px`, borderRadius: corner, clipPath: open(clamp01(bar)) }}>
            <div style={{ overflow: "hidden" }}><div style={{ ...name, color: textIn(palette.onAccent), ...reveal(title) }}>{heading}</div></div>
          </div>
          {subheading ? (
            <div style={{ ...surface, padding: `${u(10)}px ${u(26)}px ${u(12)}px`, borderRadius: corner, marginLeft: u(26), marginTop: u(-4), clipPath: open(panel) }}>
              <div style={{ overflow: "hidden" }}><div style={{ ...role, color: palette.text, ...reveal(subtitle) }}>{subheading}</div></div>
            </div>
          ) : null}
        </div>
      );
    case "line":
      return (
        <div style={{ ...leave, textShadow: `0 ${u(2)}px ${u(22)}px rgba(0,0,0,0.6)` }}>
          <div style={{ overflow: "hidden", paddingBottom: u(8) }}><div style={{ ...name, color: textIn("#fff"), fontSize: u(62), ...reveal(title) }}>{heading}</div></div>
          <div style={{ height: u(5), background: palette.accent, transform: `scaleX(${clamp01(bar)})`, transformOrigin: "left" }} />
          <div style={{ overflow: "hidden", paddingTop: u(10) }}>
            <div style={{ ...role, color: textIn("rgba(255,255,255,0.88)"), transform: `translateY(${(1 - subtitle) * -105}%)` }}>{subheading}</div>
          </div>
        </div>
      );
    case "tag":
      return (
        <div style={{ ...leave, ...surface, display: "flex", alignItems: "center", gap: u(20), padding: `${u(16)}px ${u(34)}px ${u(16)}px ${u(18)}px`, borderRadius: u(solid ? 0 : 999), clipPath: open(panel, u(solid ? 0 : 999)) }}>
          <div style={{ ...text.heading, width: u(66), height: u(66), borderRadius: solid ? 0 : "50%", background: palette.accent, color: palette.onAccent, display: "flex", alignItems: "center", justifyContent: "center", fontSize: u(34), transform: `scale(${bar})` }}>
            {heading.trim().charAt(0)}
          </div>
          <div style={{ opacity: clamp01(title), transform: `translateX(${u((1 - title) * 24)}px)` }}>
            <div style={{ ...name, fontSize: u(38) }}>{heading}</div>
            <div style={{ ...role, fontSize: u(25) }}>{subheading}</div>
          </div>
        </div>
      );
    case "split":
      return (
        <div style={{ ...leave, ...surface, display: "flex", alignItems: "center", gap: u(28), padding: `${u(22)}px ${u(36)}px`, borderRadius: corner, clipPath: `inset(0 ${(1 - panel) * 50}% round ${corner}px)` }}>
          <div style={{ ...name, fontSize: u(46), opacity: clamp01(title), transform: `translateX(${u((1 - title) * 40)}px)` }}>{heading}</div>
          <div style={{ alignSelf: "stretch", width: u(4), background: palette.accent, transform: `scaleY(${clamp01(bar)})` }} />
          <div style={{ ...role, fontSize: u(28), opacity: clamp01(title), transform: `translateX(${u((1 - title) * -40)}px)` }}>{subheading}</div>
        </div>
      );
    default:
      return (
        <div style={{ ...leave, display: "flex", alignItems: "stretch" }}>
          <div
            style={{
              width: u(solid ? 20 : 8),
              marginRight: u(solid ? 0 : 12),
              borderRadius: u(solid ? 0 : 8),
              background: palette.accent,
              transform: `scaleY(${clamp01(bar)})`,
              transformOrigin: "bottom",
            }}
          />
          <div style={{ ...surface, padding: `${u(24)}px ${u(40)}px ${u(26)}px ${u(30)}px`, borderRadius: corner, clipPath: open(panel) }}>
            <div style={{ overflow: "hidden", paddingBottom: u(4) }}><div style={{ ...name, ...reveal(title) }}>{heading}</div></div>
            <div style={{ overflow: "hidden" }}>
              <div style={{ ...role, color: solid ? palette.accent : palette.mutedText, ...reveal(subtitle) }}>{subheading}</div>
            </div>
          </div>
        </div>
      );
  }
}
