import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { OverlayProps, TITLE_DESIGNS } from "../../types/timeline";
import { bright, mix } from "../fx/colour";
import { clamp01, useEnter, useExit } from "../motion";
import { useCanvas, useTextIn, useTextStyles, useTheme } from "../theme";
import { Hit } from "./Hit";

/** The newer title designs, one small component each. */

type Title = (props: OverlayProps<"title_card">) => ReactNode;

function useTitle(title: string) {
  const { palette, card, fonts } = useTheme();
  const canvas = useCanvas();
  const { u, portrait } = canvas;
  const text = useTextStyles();
  const [back, first, main, last] = [useEnter(0), useEnter(4), useEnter(8), useEnter(14)];
  const exit = useExit();
  const textIn = useTextIn();
  const base = interpolate(title.length, [10, 26, 60], portrait ? [170, 124, 88] : [210, 156, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const label: CSSProperties = { ...text.body, fontSize: u(34), letterSpacing: "0.01em" };
  const line = (t: number, far = 44): CSSProperties => ({ opacity: clamp01(t * 1.4), transform: `translateY(${u((1 - t) * far)}px)` });
  return { ...canvas, palette, card, text, textIn, back: clamp01(back), first, main, last, exit, label, line, size: u(fonts.uppercaseHeadings ? base * 0.84 : base), shade: { textShadow: `0 ${u(3)}px ${u(30)}px rgba(0,0,0,0.55)` } };
}
const Shade = ({ by }: { by: string }) => <AbsoluteFill style={{ background: by }} />;

const Half: Title = ({ eyebrow, title, subtitle }) => {
  const { u, portrait, palette, text, back, first, main, last, exit, label, line, size } = useTitle(title);
  const open = back * (1 - exit);
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", ...(portrait ? { left: 0, right: 0, top: 0, height: "50%" } : { left: 0, top: 0, bottom: 0, width: "50%" }), background: palette.background, transform: portrait ? `translateY(${((open - 1) * 101).toFixed(2)}%)` : `translateX(${((open - 1) * 101).toFixed(2)}%)` }}>
        <span style={{ position: "absolute", background: palette.accent, ...(portrait ? { left: 0, right: 0, bottom: 0, height: u(12), transform: `scaleX(${clamp01(main)})`, transformOrigin: "0 0" } : { right: 0, top: 0, bottom: 0, width: u(12), transform: `scaleY(${clamp01(main)})`, transformOrigin: "0 100%" }) }} />
        <AbsoluteFill style={{ justifyContent: "center", padding: `0 ${u(portrait ? 80 : 100)}px` }}>
          <Hit>
            {eyebrow ? <div style={{ ...label, color: palette.accent, fontWeight: 700, marginBottom: u(18), ...line(first) }}>{eyebrow}</div> : null}
            <div style={{ ...text.heading, fontSize: size * (portrait ? 0.86 : 0.66), lineHeight: 1.02, ...line(main) }}>{title}</div>
            {subtitle ? <div style={{ ...label, fontSize: u(38), marginTop: u(26), ...line(last) }}>{subtitle}</div> : null}
          </Hit>
        </AbsoluteFill>
      </div>
    </AbsoluteFill>
  );
};

const Framed: Title = ({ eyebrow, title, subtitle }) => {
  const { u, portrait, palette, text, back, first, main, last, exit, label, line, size, shade, textIn } = useTitle(title);
  const inset = u(portrait ? 60 : 76);
  const onEdge = (top: boolean): CSSProperties => ({ position: "absolute", left: "50%", [top ? "top" : "bottom"]: inset, transform: `translate(-50%, ${top ? "-50%" : "50%"})`, padding: `0 ${u(30)}px`, whiteSpace: "nowrap", ...label, color: textIn("#fff"), fontWeight: 600 });
  // The rule stops short of the words that stand in it.
  const gap = (copy: string | undefined) => (copy ? Math.min(0.42, (copy.length * 19 + 60) / (portrait ? 960 : 1768)) : 0);
  const [over, under] = [gap(eyebrow), gap(subtitle)];
  const rule = (top: boolean, side: -1 | 1, hole: number): CSSProperties => ({ position: "absolute", height: u(4), background: "#fff", [top ? "top" : "bottom"]: 0, [side < 0 ? "left" : "right"]: 0, width: `${(50 - hole * 50) * back}%` });
  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <Shade by={`rgba(0,0,0,${(0.38 * back).toFixed(3)})`} />
      <div style={{ position: "absolute", inset }}>
        {([[true, over], [false, under]] as const).map(([top, hole]) => ([-1, 1] as const).map((side) => <span key={`${top}${side}`} style={rule(top, side, hole)} />))}
        {([-1, 1] as const).map((side) => <span key={side} style={{ position: "absolute", top: 0, bottom: 0, width: u(4), [side < 0 ? "left" : "right"]: 0, background: "#fff", transform: `scaleY(${back})`, transformOrigin: side < 0 ? "0 0" : "0 100%" }} />)}
      </div>
      {eyebrow ? <div style={{ ...onEdge(true), opacity: clamp01(first) }}>{eyebrow}</div> : null}
      {subtitle ? <div style={{ ...onEdge(false), opacity: clamp01(last) }}>{subtitle}</div> : null}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: u(portrait ? 130 : 210) }}>
        <Hit style={{ textAlign: "center" }}><div style={{ ...text.heading, ...shade, color: textIn("#fff"), fontSize: size * 0.94, lineHeight: 1, ...line(main) }}>{title}</div><span style={{ display: "block", width: u(120 * clamp01(last)), height: u(8), margin: `${u(34)}px auto 0`, background: bright(palette.accent, 0.66) }} /></Hit>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Cinema: Title = ({ eyebrow, title, subtitle }) => {
  const { u, portrait, text, back, first, main, last, exit, label, height, textIn } = useTitle(title);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const bar = height * (portrait ? 0.1 : 0.125) * back * (1 - exit);
  // The letters keep drifting apart for as long as the title stands, as in a film.
  const apart = 0.2 + Math.min(1, frame / (fps * 6)) * 0.12;
  const size = Math.min(u(104), u((portrait ? 960 : 1640) / (Math.max(4, title.length) * (portrait ? 0.72 : 0.98))));
  return (
    <AbsoluteFill>
      <Shade by={`rgba(0,0,0,${(0.34 * back * (1 - exit)).toFixed(3)})`} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: bar, background: "#000" }} /><div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: bar, background: "#000" }} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: `0 ${u(60)}px`, opacity: 1 - exit }}>
        <Hit style={{ textAlign: "center", textShadow: `0 0 ${u(40)}px rgba(0,0,0,0.6)` }}>
          {eyebrow ? <div style={{ ...label, color: textIn("rgba(255,255,255,0.86)"), fontSize: u(30), marginBottom: u(26), opacity: clamp01(first) }}>{eyebrow}</div> : null}
          <div style={{ ...text.body, color: textIn("#fff"), fontWeight: 500, fontSize: size, lineHeight: 1.25, textTransform: "uppercase", textWrap: "balance", letterSpacing: `${apart.toFixed(4)}em`, marginRight: `-${apart.toFixed(4)}em`, opacity: clamp01(main), filter: main < 0.98 ? `blur(${u((1 - clamp01(main)) * 14)}px)` : undefined }}>{title}</div>
          {subtitle ? <div style={{ ...label, color: textIn("rgba(255,255,255,0.86)"), fontSize: u(30), marginTop: u(26), opacity: clamp01(last) }}>{subtitle}</div> : null}
        </Hit>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Poster: Title = ({ eyebrow, title, subtitle }) => {
  const { u, portrait, width, height, palette, text, back, first, main, last, exit, label, shade, textIn } = useTitle(title);
  // One or two lines that reach from side to side.
  const words = title.trim().split(/\s+/);
  const half = title.length > 13 && words.length > 1 ? words.reduce((best, _, i) => (i > 0 && Math.abs(words.slice(0, i).join(" ").length - title.length / 2) < Math.abs(words.slice(0, best).join(" ").length - title.length / 2) ? i : best), 1) : words.length;
  const lines = [words.slice(0, half).join(" "), words.slice(half).join(" ")].filter(Boolean);
  const room = width - u(portrait ? 120 : 160);
  const size = Math.min(room / (Math.max(...lines.map((l) => l.length)) * 0.56), height * (portrait ? 0.16 : 0.34));
  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <Shade by={`linear-gradient(180deg, rgba(0,0,0,${0.5 * back}), transparent 30%, transparent 45%, rgba(0,0,0,${0.78 * back}))`} />
      <div style={{ position: "absolute", left: u(portrait ? 60 : 80), right: u(portrait ? 60 : 80), top: u(portrait ? 130 : 70), display: "flex", justifyContent: "space-between", gap: u(40), borderTop: `${u(4)}px solid #fff`, paddingTop: u(18), clipPath: `inset(-10% ${((1 - back) * 100).toFixed(2)}% -10% 0)` }}>
        <span style={{ ...label, color: textIn("#fff"), fontWeight: 650, opacity: clamp01(first) }}>{eyebrow}</span><span style={{ ...label, color: textIn("#fff"), textAlign: "right", opacity: clamp01(last) }}>{subtitle}</span>
      </div>
      <AbsoluteFill style={{ justifyContent: "flex-end", padding: `0 ${u(portrait ? 60 : 80)}px ${portrait ? height * 0.2 : u(176)}px` }}>
        <Hit style={shade}>{lines.map((l, i) => <div key={i} style={{ overflow: "hidden", padding: `${size * 0.05}px 0 ${size * 0.12}px`, marginBottom: size * -0.2 }}><div style={{ ...text.heading, color: i === lines.length - 1 && lines.length > 1 ? bright(palette.accent) : textIn("#fff"), fontSize: size, lineHeight: 0.94, whiteSpace: "nowrap", transform: `translateY(${((1 - clamp01(main * 1.2 - i * 0.16)) * 112).toFixed(2)}%)` }}>{l}</div></div>)}</Hit>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Echo: Title = ({ eyebrow, title, subtitle }) => {
  const { u, portrait, palette, text, back, first, main, last, exit, label, line, size, shade, textIn } = useTitle(title);
  const em = size * (title.length > 20 ? 0.62 : 0.8);
  const copy = (row: number) => {
    const t = clamp01(main * 1.3 - Math.abs(row) * 0.22);
    const away = Math.abs(row);
    return <div key={row} aria-hidden={row !== 0} style={{ ...text.heading, fontSize: em, lineHeight: 1.0, whiteSpace: title.length > 24 ? "normal" : "nowrap", color: row === 0 ? textIn("#fff") : "transparent", WebkitTextStroke: row === 0 ? undefined : `${u(3)}px ${bright(palette.accent, 0.66)}`, opacity: row === 0 ? clamp01(main * 1.6) : t * (away === 1 ? 0.85 : 0.4), marginTop: row === -2 ? 0 : em * -0.06, transform: `translateY(${((1 - t) * -row * 100).toFixed(2)}%)` }}>{title}</div>;
  };
  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <Shade by={`rgba(0,0,0,${(0.42 * back).toFixed(3)})`} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: u(portrait ? 60 : 110) }}>
        <Hit style={{ textAlign: "center", ...shade }}>
          {eyebrow ? <div style={{ ...label, color: textIn("#fff"), fontWeight: 650, marginBottom: u(20), ...line(first) }}>{eyebrow}</div> : null}
          {[-2, -1, 0, 1, 2].map(copy)}
          {subtitle ? <div style={{ ...label, color: textIn("#fff"), fontSize: u(38), marginTop: u(26), ...line(last) }}>{subtitle}</div> : null}
        </Hit>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Band: Title = ({ eyebrow, title, subtitle }) => {
  const { u, portrait, palette, text, back, main, last, exit, label, size, textIn } = useTitle(title);
  const go = (t: number, from: number): CSSProperties => ({ transform: `translateX(${((1 - clamp01(t)) * from + exit * -from).toFixed(2)}%)` });
  const under = [eyebrow, subtitle].filter(Boolean).join("  ·  ");
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <Hit fill style={{ width: "100%" }}>
        <div style={{ transform: "rotate(-3deg) scale(1.06)" }}>
          <div style={{ ...go(back, -110), background: palette.accent, padding: `${u(26)}px ${u(80)}px ${u(34)}px`, textAlign: "center", boxShadow: `0 ${u(24)}px ${u(70)}px rgba(0,0,0,0.4)` }}>
            <div style={{ ...text.heading, color: textIn(palette.onAccent), fontSize: size * (portrait ? 0.84 : 0.8), lineHeight: 1, opacity: clamp01(main), transform: `translateX(${u((1 - main) * -120)}px)` }}>{title}</div>
          </div>
          {under ? <div style={{ ...go(last, 110), background: mix(palette.background, "#000000", 0.2), padding: `${u(16)}px ${u(80)}px ${u(18)}px`, textAlign: "center" }}><div style={{ ...label, color: palette.text, fontWeight: 600 }}>{under}</div></div> : null}
        </div>
      </Hit>
    </AbsoluteFill>
  );
};

const Rules: Title = ({ eyebrow, title, subtitle }) => {
  const { u, portrait, palette, text, back, first, main, last, exit, label, line, size, shade, textIn } = useTitle(title);
  const rule: CSSProperties = { height: u(3), background: "#fff", transform: `scaleX(${back})` };
  return (
    <AbsoluteFill style={{ opacity: 1 - exit }}>
      <Shade by={`rgba(0,0,0,${(0.4 * back).toFixed(3)})`} />
      <AbsoluteFill style={{ justifyContent: "center", padding: `0 ${u(portrait ? 70 : 170)}px` }}>
        <Hit style={shade}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: u(40), marginBottom: u(18) }}><span style={{ ...label, color: bright(palette.accent), fontWeight: 650, ...line(first, 20) }}>{eyebrow}</span><span style={{ ...label, color: textIn("#fff"), textAlign: "right", ...line(last, 20) }}>{subtitle}</span></div>
          <div style={{ ...rule, transformOrigin: "0 0" }} />
          <div style={{ overflow: "hidden", padding: `${u(26)}px 0 ${u(34)}px` }}><div style={{ ...text.heading, color: textIn("#fff"), fontSize: size * (portrait ? 0.92 : 0.98), lineHeight: 1, transform: `translateY(${((1 - clamp01(main)) * 115).toFixed(2)}%)` }}>{title}</div></div>
          <div style={{ ...rule, transformOrigin: "100% 0" }} />
        </Hit>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const TITLES: Partial<Record<(typeof TITLE_DESIGNS)[number], Title>> = { half: Half, framed: Framed, cinema: Cinema, poster: Poster, echo: Echo, band: Band, rules: Rules };
