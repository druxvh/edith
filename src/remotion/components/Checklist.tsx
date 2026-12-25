import { useVideoConfig } from "remotion";
import type { OverlayProps } from "../../types/timeline";
import { clamp01, useEnter, useExit, useStaggeredSpring } from "../motion";
import { useCanvas, useTextStyles, useTheme } from "../theme";
import { Card } from "./Card";

const MARKS = { check: "M5 13 L10 18 L20 7", cross: "M6 6 L19 19 M19 6 L6 19", dot: "M12.5 12.5 L12.6 12.6" } as const;

export function Checklist({ title, items, mark = "check" }: OverlayProps<"checklist">) {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const { durationInFrames } = useVideoConfig();
  const springAt = useStaggeredSpring();
  const gap = Math.min(16, (durationInFrames * 0.5) / items.length);
  return (
    <Card width={600}>
      <div style={{ ...text.heading, fontSize: u(38), lineHeight: 1.15 }}>{title}</div>
      <div style={{ marginTop: u(28), display: "grid", gap: u(20) }}>
        {items.map((item, i) => {
          const arrive = springAt(6 + i * gap);
          const tick = clamp01(springAt(11 + i * gap));
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: u(20), opacity: clamp01(arrive), transform: `translateX(${u((1 - arrive) * -28)}px)` }}>
              <div style={{ width: u(50), height: u(50), flexShrink: 0, borderRadius: card.style === "solid" || card.radius === 0 ? 0 : "50%", background: mark === "cross" ? palette.track : palette.accent, transform: `scale(${0.6 + tick * 0.4})` }}>
                <svg viewBox="0 0 25 25" width="100%" height="100%">
                  <path d={MARKS[mark]} fill="none" stroke={mark === "cross" ? palette.text : palette.onAccent} strokeWidth={mark === "dot" ? 9 : 3} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - tick} />
                </svg>
              </div>
              <div style={{ ...text.body, fontSize: u(33), lineHeight: 1.22, color: palette.text }}>{item}</div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function Message({ name, text: copy, side = "left" }: OverlayProps<"message">) {
  const { palette, card } = useTheme();
  const { u, portrait, width } = useCanvas();
  const text = useTextStyles();
  const enter = useEnter();
  const exit = useExit();
  const right = side === "right";
  const round = u(Math.max(card.radius, card.style === "solid" ? 0 : 26));
  return (
    <div style={{ display: "flex", flexDirection: right ? "row-reverse" : "row", alignItems: "flex-end", gap: u(18), width: portrait ? width * 0.86 : u(620), opacity: clamp01(enter * 1.5) * (1 - exit), transform: `translateY(${u((1 - enter) * 60)}px) scale(${0.9 + enter * 0.1})`, transformOrigin: right ? "bottom right" : "bottom left" }}>
      <div style={{ ...text.heading, width: u(72), height: u(72), flexShrink: 0, borderRadius: card.style === "solid" ? 0 : "50%", background: palette.accent, color: palette.onAccent, display: "flex", alignItems: "center", justifyContent: "center", fontSize: u(34) }}>
        {name.trim().charAt(0) || "?"}
      </div>
      <div style={{ background: right ? palette.accent : palette.surface, border: `${Math.max(1, u(1.5))}px solid ${right ? palette.accent : palette.surfaceBorder}`, borderRadius: right ? `${round}px ${round}px 0 ${round}px` : `${round}px ${round}px ${round}px 0`, padding: `${u(24)}px ${u(32)}px ${u(28)}px`, boxShadow: card.shadow === "none" ? undefined : card.shadow, backdropFilter: card.blur ? `blur(${u(card.blur)}px)` : undefined, WebkitBackdropFilter: card.blur ? `blur(${u(card.blur)}px)` : undefined }}>
        <div style={{ ...text.body, fontSize: u(25), fontWeight: 700, color: right ? palette.onAccent : palette.accent }}>{name}</div>
        <div style={{ ...text.body, fontSize: u(36), lineHeight: 1.28, marginTop: u(6), color: right ? palette.onAccent : palette.text }}>{copy}</div>
      </div>
    </div>
  );
}

/** "Subscribe" becomes "Subscribed" once tapped. */
const doneLabel = (action: string) =>
  /^follow$/i.test(action) ? `${action}ing` : action.endsWith("e") ? `${action}d` : `${action}ed`;

export function Social({ platform, handle, action }: OverlayProps<"social">) {
  const { palette, card, fonts } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const springAt = useStaggeredSpring();
  const enter = useEnter();
  const exit = useExit();
  const button = springAt(12);
  // A tap halfway in: the button dips, then flips to its done state.
  const press = springAt(34);
  const dip = 1 - Math.sin(clamp01(press) * Math.PI) * 0.12;
  const done = press > 0.5;
  const round = u(card.style === "solid" || card.radius === 0 ? 0 : 999);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: u(30), background: palette.surface, border: `${Math.max(1, u(1.5))}px solid ${palette.surfaceBorder}`, borderRadius: round, padding: `${u(18)}px ${u(20)}px ${u(18)}px ${u(38)}px`, boxShadow: card.shadow === "none" ? undefined : card.shadow, backdropFilter: card.blur ? `blur(${u(card.blur)}px)` : undefined, WebkitBackdropFilter: card.blur ? `blur(${u(card.blur)}px)` : undefined, opacity: clamp01(enter * 1.5) * (1 - exit), transform: `translateY(${u((1 - enter) * 70)}px)` }}>
      <div>
        <div style={{ ...text.body, fontSize: u(23) }}>{platform}</div>
        <div style={{ ...text.heading, textTransform: "none", fontSize: u(40), lineHeight: 1.1, whiteSpace: "nowrap" }}>{handle}</div>
      </div>
      <div style={{ fontFamily: fonts.body, fontWeight: 700, fontSize: u(30), padding: `${u(20)}px ${u(36)}px`, borderRadius: round, background: done ? palette.track : palette.accent, color: done ? palette.text : palette.onAccent, transform: `scale(${(0.7 + button * 0.3) * dip})`, whiteSpace: "nowrap" }}>
        {done ? doneLabel(action) : action}
      </div>
    </div>
  );
}
