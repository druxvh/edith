import type { CSSProperties } from "react";
import type { LOWER_THIRD_DESIGNS } from "../../types/timeline";
import { clamp01, useEnter, useExit } from "../motion";
import { bright, mix } from "../fx/colour";
import { useCanvas, useTextIn, useTextStyles, useTheme } from "../theme";

/** The newer name straps, one small component each. Construction only: colour and type come from the look. */

type Design = (typeof LOWER_THIRD_DESIGNS)[number];
type Strap = (props: { heading: string; subheading: string }) => React.ReactNode;

const SHADE = (u: (px: number) => number) => `0 ${u(2)}px ${u(20)}px rgba(0,0,0,0.65)`;

/** What every strap needs: the look, the four steps of its entrance and how far it has left. */
function useStrap() {
  const { palette, card } = useTheme();
  const { u } = useCanvas();
  const text = useTextStyles();
  const [first, second, third, last] = [useEnter(0), useEnter(5), useEnter(9), useEnter(14)];
  const exit = useExit();
  const textIn = useTextIn();
  const name: CSSProperties = { ...text.heading, fontSize: u(54), lineHeight: 1.12, whiteSpace: "nowrap" };
  const role: CSSProperties = { ...text.body, fontSize: u(29), lineHeight: 1.35, whiteSpace: "nowrap" };
  const rise = (t: number): CSSProperties => ({ transform: `translateY(${((1 - t) * 105).toFixed(2)}%)` });
  const clip: CSSProperties = { overflow: "hidden", paddingBottom: u(4) };
  const leave: CSSProperties = { opacity: 1 - exit, transform: `translateX(${u(exit * -40)}px)` };
  return { palette, card, u, text, textIn, first, second, third, last, exit, name, role, rise, clip, leave, square: card.style === "solid" };
}

const Glass: Strap = ({ heading, subheading }) => {
  const { palette, u, first, third, last, leave, name, role, textIn } = useStrap();
  const t = clamp01(first);
  return (
    <div style={{ ...leave, position: "relative", display: "flex", alignItems: "center", gap: u(24), padding: `${u(20)}px ${u(46)}px ${u(22)}px ${u(28)}px`, borderRadius: u(34), overflow: "hidden", background: "linear-gradient(150deg, rgba(255,255,255,0.26), rgba(255,255,255,0.08) 45%, rgba(255,255,255,0.16))", backdropFilter: `blur(${u(22)}px) saturate(1.7) brightness(0.78)`, WebkitBackdropFilter: `blur(${u(22)}px) saturate(1.7) brightness(0.78)`, boxShadow: `inset 0 0 0 ${u(1.5)}px rgba(255,255,255,0.34), inset 0 ${u(2)}px 0 rgba(255,255,255,0.35), 0 ${u(18)}px ${u(60)}px rgba(0,0,0,0.3)`, clipPath: `inset(0 ${((1 - t) * 100).toFixed(2)}% 0 0 round ${u(34)}px)` }}>
      <span style={{ position: "absolute", top: 0, bottom: 0, left: `${(-40 + clamp01(last) * 190).toFixed(1)}%`, width: "26%", transform: "skewX(-20deg)", background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.32), transparent)" }} />
      <span style={{ width: u(8), alignSelf: "stretch", borderRadius: u(8), background: bright(palette.accent, 0.7), boxShadow: `0 0 ${u(18)}px ${palette.accent}`, transform: `scaleY(${clamp01(third).toFixed(3)})` }} />
      <span style={{ display: "block", position: "relative" }}>
        <span style={{ ...name, display: "block", color: textIn("#fff"), fontSize: u(48), opacity: clamp01(third) }}>{heading}</span>
        {subheading ? <span style={{ ...role, display: "block", color: textIn("rgba(255,255,255,0.84)"), opacity: clamp01(last) }}>{subheading}</span> : null}
      </span>
    </div>
  );
};

const Slanted: Strap = ({ heading, subheading }) => {
  const { palette, u, first, second, third, last, exit, name, role, clip, rise, textIn } = useStrap();
  const slab = (t: number): CSSProperties => ({ width: "max-content", clipPath: `inset(0 ${((1 - clamp01(t)) * 100).toFixed(2)}% 0 0)` });
  return (
    <div style={{ transform: `skewX(-12deg) translateX(${u(exit * -60)}px)`, opacity: 1 - exit }}>
      <div style={{ ...slab(first), background: `linear-gradient(90deg, ${palette.accent}, ${mix(palette.accent, "#000000", 0.16)})`, padding: `${u(14)}px ${u(52)}px ${u(14)}px ${u(38)}px` }}>
        <div style={clip}><div style={{ ...name, color: textIn(palette.onAccent), ...rise(third) }}><span style={{ display: "inline-block", transform: "skewX(12deg)" }}>{heading}</span></div></div>
      </div>
      {subheading ? (
        <div style={{ ...slab(second), background: palette.surface, marginLeft: u(34), padding: `${u(10)}px ${u(40)}px ${u(10)}px ${u(30)}px` }}>
          <div style={clip}><div style={{ ...role, color: palette.text, ...rise(last) }}><span style={{ display: "inline-block", transform: "skewX(12deg)" }}>{subheading}</span></div></div>
        </div>
      ) : null}
    </div>
  );
};

const Drawn: Strap = ({ heading, subheading }) => {
  const { palette, u, first, third, last, leave, name, role, clip, rise, square, textIn } = useStrap();
  const radius = square ? 0 : 18;
  return (
    <div style={{ ...leave, position: "relative", padding: `${u(24)}px ${u(42)}px ${u(26)}px`, background: "rgba(8,9,12,0.42)", borderRadius: u(radius), textShadow: SHADE(u) }}>
      <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
        <rect x={0} y={0} width="100%" height="100%" rx={u(radius)} fill="none" stroke="rgba(255,255,255,0.92)" strokeWidth={u(4)} pathLength={1} strokeDasharray={`${clamp01(first).toFixed(3)} 1`} />
        <rect x={0} y={0} width="100%" height="100%" rx={u(radius)} fill="none" stroke={bright(palette.accent, 0.66)} strokeWidth={u(10)} strokeLinecap="round" pathLength={1} strokeDasharray={`${(0.16 * clamp01(third)).toFixed(3)} 1`} />
      </svg>
      <div style={clip}><div style={{ ...name, color: textIn("#fff"), ...rise(third) }}>{heading}</div></div>
      {subheading ? <div style={clip}><div style={{ ...role, color: textIn("rgba(255,255,255,0.88)"), ...rise(last) }}>{subheading}</div></div> : null}
    </div>
  );
};

const Corners: Strap = ({ heading, subheading }) => {
  const { palette, u, first, third, last, leave, name, role, textIn } = useStrap();
  const t = clamp01(first);
  const corner = (end: boolean): CSSProperties => ({ position: "absolute", width: u(58), height: u(58), [end ? "right" : "left"]: 0, [end ? "bottom" : "top"]: 0, borderStyle: "solid", borderColor: bright(palette.accent, 0.66), borderWidth: end ? `0 ${u(7)}px ${u(7)}px 0` : `${u(7)}px 0 0 ${u(7)}px`, transform: `translate(${((1 - t) * (end ? -180 : 180)).toFixed(1)}%, ${((1 - t) * (end ? -60 : 60)).toFixed(1)}%)`, opacity: clamp01(t * 2) });
  return (
    <div style={{ ...leave, position: "relative", padding: `${u(26)}px ${u(44)}px ${u(28)}px`, textShadow: SHADE(u) }}>
      <span style={corner(false)} /><span style={corner(true)} />
      <div style={{ ...name, color: textIn("#fff"), fontSize: u(60), opacity: clamp01(third), transform: `scale(${(0.94 + clamp01(third) * 0.06).toFixed(4)})`, transformOrigin: "0 100%" }}>{heading}</div>
      {subheading ? <div style={{ ...role, color: textIn("rgba(255,255,255,0.9)"), opacity: clamp01(last) }}>{subheading}</div> : null}
    </div>
  );
};

const Chip: Strap = ({ heading, subheading }) => {
  const { palette, u, first, third, last, leave, name, role, clip, rise, square, textIn } = useStrap();
  return (
    <div style={{ ...leave, textShadow: SHADE(u) }}>
      {subheading ? <div style={{ ...role, width: "max-content", color: palette.onAccent, background: palette.accent, fontSize: u(27), fontWeight: 650, padding: `${u(7)}px ${u(22)}px ${u(8)}px`, borderRadius: u(square ? 0 : 99), marginBottom: u(10), textShadow: "none", transform: `scale(${Math.max(0, first).toFixed(3)})`, transformOrigin: "0% 100%" }}>{subheading}</div> : null}
      <div style={clip}><div style={{ ...name, color: textIn("#fff"), fontSize: u(74), ...rise(third) }}>{heading}</div></div>
      <span style={{ display: "block", height: 0, opacity: last }} />
    </div>
  );
};

const Marker: Strap = ({ heading, subheading }) => {
  const { palette, u, first, third, last, leave, name, role, textIn } = useStrap();
  const t = clamp01(first);
  return (
    <div style={leave}>
      <div style={{ position: "relative", width: "max-content", padding: `${u(8)}px ${u(34)}px ${u(12)}px ${u(26)}px` }}>
        {/* One stroke of a wide pen: a little bowed, with a dry end. */}
        <svg viewBox="0 0 400 100" preserveAspectRatio="none" style={{ position: "absolute", inset: `${u(-6)}px ${u(-10)}px`, width: `calc(100% + ${u(20)}px)`, height: `calc(100% + ${u(12)}px)`, overflow: "visible", clipPath: `inset(-20% ${((1 - t) * 104 - 4).toFixed(2)}% -20% -4%)` }}>
          <path d="M4 22C60 8 150 13 230 9C300 6 362 11 395 15L390 27L400 34L392 46L399 57L388 68L396 80C330 90 250 86 170 91C110 95 50 93 8 88C2 66 6 44 1 34Z" fill={palette.accent} />
          <path d="M10 80C110 88 250 78 392 72" fill="none" stroke={mix(palette.accent, "#000000", 0.24)} strokeWidth={3} opacity={0.5} />
        </svg>
        <div style={{ ...name, position: "relative", color: textIn(palette.onAccent), opacity: clamp01(third) }}>{heading}</div>
      </div>
      {subheading ? <div style={{ ...role, color: textIn("#fff"), fontSize: u(32), marginTop: u(16), marginLeft: u(26), textShadow: SHADE(u), opacity: clamp01(last), transform: `translateX(${u((1 - last) * -24)}px)` }}>{subheading}</div> : null}
    </div>
  );
};

const Offset: Strap = ({ heading, subheading }) => {
  const { palette, u, first, second, last, exit, name, role } = useStrap();
  const lift = clamp01(second) * 14;
  return (
    <div style={{ opacity: clamp01(first * 3) * (1 - exit), transform: `translate(${u(-lift / 2 - exit * 40)}px, ${u(-lift / 2)}px) scale(${(0.86 + first * 0.14).toFixed(4)})`, transformOrigin: "0% 100%", background: palette.surface.startsWith("rgba") ? palette.background : palette.surface, border: `${u(5)}px solid ${palette.text}`, boxShadow: `${u(lift)}px ${u(lift)}px 0 ${palette.accent}`, padding: `${u(16)}px ${u(34)}px ${u(20)}px` }}>
      <div style={name}>{heading}</div>
      {subheading ? <><div style={{ height: u(4), margin: `${u(10)}px 0 ${u(9)}px`, background: palette.text, transform: `scaleX(${clamp01(last).toFixed(3)})`, transformOrigin: "0 50%" }} /><div style={{ ...role, color: palette.text }}>{subheading}</div></> : null}
    </div>
  );
};

const Dot: Strap = ({ heading, subheading }) => {
  const { palette, u, first, third, last, leave, name, role, textIn } = useStrap();
  return (
    <div style={{ ...leave, display: "flex", alignItems: "center", gap: u(18), textShadow: SHADE(u) }}>
      <span style={{ width: u(20), height: u(20), borderRadius: "50%", background: bright(palette.accent, 0.66), transform: `scale(${Math.max(0, first).toFixed(3)})`, boxShadow: `0 0 0 ${u(7 * clamp01(first))}px color-mix(in srgb, ${palette.accent} 34%, transparent)` }} />
      <span style={{ ...name, color: textIn("#fff"), fontSize: u(40), marginLeft: u(6), opacity: clamp01(third), transform: `translateX(${u((1 - third) * -26)}px)` }}>{heading}</span>
      {subheading ? <span style={{ ...role, color: textIn("rgba(255,255,255,0.82)"), fontSize: u(32), opacity: clamp01(last), transform: `translateX(${u((1 - last) * -26)}px)` }}>{subheading}</span> : null}
    </div>
  );
};

const Grand: Strap = ({ heading, subheading }) => {
  const { palette, u, first, last, leave, name, role, clip, textIn } = useStrap();
  const words = heading.trim().split(/\s+/);
  return (
    <div style={{ ...leave, textShadow: SHADE(u) }}>
      {words.map((word, i) => <div key={i} style={{ ...clip, paddingBottom: u(6), marginBottom: u(-14) }}><div style={{ ...name, color: textIn("#fff"), fontSize: u(118), lineHeight: 1, transform: `translateY(${((1 - clamp01(first * 1.25 - i * 0.18)) * 108).toFixed(2)}%)` }}>{word}</div></div>)}
      {subheading ? <div style={{ ...role, color: bright(palette.accent), fontSize: u(36), fontWeight: 600, marginTop: u(26), opacity: clamp01(last), transform: `translateY(${u((1 - last) * 20)}px)` }}>{subheading}</div> : null}
    </div>
  );
};

export const STRAPS: Partial<Record<Design, Strap>> = { glass: Glass, slanted: Slanted, drawn: Drawn, corners: Corners, chip: Chip, marker: Marker, offset: Offset, dot: Dot, grand: Grand };
