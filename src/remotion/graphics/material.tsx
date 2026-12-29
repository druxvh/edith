import type { CSSProperties, ReactNode } from "react";
import { Img, OffthreadVideo } from "remotion";
import { bright, hue, mix } from "../fx/colour";
import { useSheet } from "../motion";
import { hash, useGraphic } from "./kit";

/** Materials and small helpers the newer graphics share: glass, lit edges, hues that belong together. */

export const TINTS = [["clear", "Clear"], ["dark", "Smoked"], ["light", "Milk"]] as const;
export type Tint = (typeof TINTS)[number][0];
type U = (px: number) => number;

const GLASS: Record<Tint, { ground: string; ink: string; soft: string; filter: string }> = {
  clear: { ground: "linear-gradient(150deg, rgba(255,255,255,0.26), rgba(255,255,255,0.08) 45%, rgba(255,255,255,0.16))", ink: "#FFFFFF", soft: "rgba(255,255,255,0.8)", filter: "saturate(1.7) brightness(0.82)" },
  dark: { ground: "linear-gradient(150deg, rgba(38,42,54,0.62), rgba(12,14,20,0.6) 50%, rgba(28,31,42,0.62))", ink: "#FFFFFF", soft: "rgba(235,239,250,0.7)", filter: "saturate(1.6)" },
  light: { ground: "linear-gradient(150deg, rgba(255,255,255,0.86), rgba(255,255,255,0.64) 50%, rgba(255,255,255,0.78))", ink: "#0D0F14", soft: "rgba(20,24,34,0.66)", filter: "saturate(1.8) brightness(1.1)" },
};
export const glassInk = (tint: Tint, textIn: (auto: string) => string = (auto) => auto) => ({ ink: textIn(GLASS[tint].ink), soft: textIn(GLASS[tint].soft) });

const RING = "linear-gradient(#000,#000)";
/** Keeps only the border of a box, so any gradient can be painted as an edge. */
const onlyEdge: CSSProperties = { maskImage: `${RING}, ${RING}`, maskClip: "content-box, border-box", maskOrigin: "content-box, border-box", maskComposite: "exclude", WebkitMaskComposite: "xor", WebkitMaskClip: "content-box, border-box", WebkitMaskOrigin: "content-box, border-box" };

/** A line of light around a box. With `glow` it also spills outwards. */
export function LitEdge({ paint, size, glow = 0, inset = 0, opacity = 1 }: { paint: string; size: number; glow?: number; inset?: number; opacity?: number }) {
  return (
    <span aria-hidden="true" style={{ position: "absolute", inset, borderRadius: "inherit", opacity, filter: glow > 0 ? `blur(${glow}px)` : undefined, pointerEvents: "none" }}>
      <span style={{ position: "absolute", inset: 0, borderRadius: "inherit", padding: size, background: paint, ...onlyEdge }} />
    </span>
  );
}

/** Thick clear glass: it blurs what is behind, and light collects on its rim and slides across it. */
export function Pane({ tint = "clear", radius, sweep, style, children }: { tint?: Tint; radius: number; /** 0 to 1 moves a band of light across once. */ sweep?: number; style?: CSSProperties; children: ReactNode }) {
  const { u, seconds } = useGraphic();
  const { ground, filter } = GLASS[tint];
  const turn = 300 + Math.sin(seconds * 0.7) * 26;
  const rim = tint === "light" ? 0.95 : 0.8;
  const sheet = useSheet({
    position: "relative",
    boxSizing: "border-box",
    borderRadius: u(radius),
    background: ground,
    backdropFilter: `blur(${u(20)}px) ${filter}`,
    WebkitBackdropFilter: `blur(${u(20)}px) ${filter}`,
    boxShadow: `0 ${u(30)}px ${u(80)}px rgba(3,6,16,0.42), 0 ${u(4)}px ${u(14)}px rgba(3,6,16,0.22), inset 0 0 ${u(34)}px rgba(255,255,255,${tint === "dark" ? 0.05 : 0.12})`,
    ...style,
  });
  return (
    <div style={sheet}>
      {sweep !== undefined && sweep > 0 && sweep < 1 ? (
        <span aria-hidden="true" style={{ position: "absolute", inset: 0, borderRadius: "inherit", overflow: "hidden", pointerEvents: "none" }}>
          <span style={{ position: "absolute", top: "-60%", bottom: "-60%", width: "34%", left: `${-45 + sweep * 190}%`, transform: "rotate(18deg)", background: `linear-gradient(90deg, transparent, rgba(255,255,255,${tint === "light" ? 0.75 : 0.34}), transparent)` }} />
        </span>
      ) : null}
      <LitEdge size={Math.max(1, u(2))} paint={`conic-gradient(from ${turn.toFixed(1)}deg, rgba(255,255,255,${rim}), rgba(255,255,255,0.14) 16%, rgba(255,255,255,0.1) 38%, rgba(255,255,255,${rim * 0.7}) 52%, rgba(255,255,255,0.12) 66%, rgba(255,255,255,0.1) 86%, rgba(255,255,255,${rim}))`} />
      {children}
    </div>
  );
}

export { bright, hue, mix };

/** Holds a value for a few frames at a time, like artwork shot by hand. */
export const stepped = (seconds: number, perSecond: number) => Math.floor(seconds * perSecond + 0.001);

export const written = (value: number, decimals = 0) => value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
/** As many decimals as the number was typed with, so 4.7 does not count up as 5. */
export const decimalsOf = (value: number) => Math.min(2, (String(value).split(".")[1] ?? "").length);

/** Whether an address leads to something that moves. */
export const isClip = (src: string) => /\.(mp4|mov|webm)$/i.test(src);

/** A picture or a silent clip, or soft colour in its place until there is one. */
export function Art({ src, colors, seed = 1, style }: { src: string; colors: [string, string, string]; seed?: number; style?: CSSProperties }) {
  if (isClip(src)) return <OffthreadVideo src={src} muted pauseWhenBuffering style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", ...style }} />;
  if (src) return <Img alt="" src={src} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", ...style }} />;
  const at = (n: number) => `${(12 + hash(seed * 7.7 + n) * 76).toFixed(0)}% ${(12 + hash(seed * 3.1 + n * 5) * 76).toFixed(0)}%`;
  return (
    <span
      style={{
        display: "block", width: "100%", height: "100%",
        background: `radial-gradient(circle at ${at(1)}, ${mix(colors[1], "#ffffff", 0.35)}, transparent 46%), radial-gradient(circle at ${at(2)}, ${colors[2]}, transparent 58%), radial-gradient(circle at ${at(3)}, ${mix(colors[0], "#000000", 0.5)}, transparent 60%), ${colors[0]}`,
        ...style,
      }}
    />
  );
}

/** Points joined by a smooth line. */
export function smoothPath(points: [number, number][]): string {
  if (points.length === 0) return "";
  const f = (n: number) => n.toFixed(2);
  let d = `M${f(points[0][0])} ${f(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    // Handles stay inside their own step, so a sharp rise does not loop back on itself.
    const handle = (p2[0] - p1[0]) / 2.6;
    const slopeA = (p2[1] - p0[1]) / Math.max(0.001, p2[0] - p0[0]);
    const slopeB = (p3[1] - p1[1]) / Math.max(0.001, p3[0] - p1[0]);
    d += `C${f(p1[0] + handle)} ${f(p1[1] + slopeA * handle)} ${f(p2[0] - handle)} ${f(p2[1] - slopeB * handle)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

/** Keeps a width inside a tall frame, which is only 1080 design pixels across. */
export const fit = (width: number, portrait: boolean, room = 960) => (portrait ? Math.min(room, width) : width);
export type { U };
