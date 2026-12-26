import { useId } from "react";
import { ease } from "../../lib/edl/animate";
import { define, field } from "./define";
import { alpha, clamp01, hash, tone, useGraphic, useLevels } from "./kit";
import { hue, LitEdge, mix, smoothPath } from "./material";

/** Light: glows round the picture, flares over it, and moving grounds to put behind it. */

const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;
const NOISE = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.5 0"/></filter><rect width="200" height="200" filter="url(#n)"/></svg>')}")`;

export const glowFrame = define({
  name: "Glowing edges",
  category: "Accents",
  seconds: 4,
  layout: "fill",
  fields: {
    palette: field.choice("Colours", "spectrum", [["spectrum", "Many"], ["accent", "Accent"], ["white", "White"]]),
    size: field.number("Reach", 60, 10, 200, 2),
    speed: field.number("Speed", 0.6, 0, 3, 0.05),
    voice: field.toggle("Follows the voice", true),
    round: field.number("Corners", 0, 0, 160, 2),
    strength: field.number("Strength", 0.9, 0.1, 1, 0.05),
    color: field.color("Accent", "accent"),
  },
  Component: ({ palette: scheme, size, speed, voice, round, strength, color }) => {
    const { seconds, exit, u, palette, ramp } = useGraphic();
    const level = useLevels();
    const paint = tone(palette, color);
    const loud = voice ? 0.7 + clamp01((level(0) + level(-2) + level(-4)) / 3) * 0.75 : 1;
    const turn = (seconds * speed * 90 + ramp(0, 1.4, "swift") * 200) % 360;
    const stops = scheme === "spectrum" ? ["#FF8A3D", "#FF4D8D", "#B14CFF", "#4C7DFF", "#38D6FF", "#FF8A3D"] : scheme === "white" ? ["#fff", "rgba(255,255,255,0.35)", "#fff", "rgba(255,255,255,0.35)", "#fff"] : [paint, hue(paint, 40), mix(paint, "#ffffff", 0.4), hue(paint, 75), paint];
    const ring = `conic-gradient(from ${turn.toFixed(1)}deg, ${stops.join(", ")})`;
    const shown = ramp(0, 0.7) * (1 - exit) * strength;
    const reach = size * loud;
    return (
      <div style={{ ...FRAME, borderRadius: u(round), opacity: shown }}>
        <LitEdge paint={ring} size={u(reach * 0.9)} glow={u(reach * 0.8)} inset={u(-reach * 0.35)} opacity={0.75} />
        <LitEdge paint={ring} size={u(reach * 0.3)} glow={u(reach * 0.2)} inset={u(-reach * 0.08)} />
        <LitEdge paint={ring} size={u(5)} glow={u(1.5)} />
      </div>
    );
  },
});

export const lensFlare = define({
  name: "Lens flare",
  category: "Accents",
  seconds: 2.5,
  layout: "fill",
  fields: {
    height: field.number("Height", 0.36, 0, 1, 0.01),
    from: field.number("Starts at", -0.1, -0.3, 1.3, 0.01),
    to: field.number("Ends at", 1.1, -0.3, 1.3, 0.01),
    strength: field.number("Strength", 0.85, 0.1, 1, 0.05),
    streak: field.number("Streak", 1, 0, 1.6, 0.05),
    color: field.color("Tint", "#6FB6FF"),
  },
  Component: ({ height: y, from, to, strength, streak, color }) => {
    const { palette, width, height, progress, seconds, unit } = useGraphic();
    const paint = tone(palette, color);
    const t = ease("smooth", progress);
    const x = (from + (to - from) * t) * width;
    const cy = y * height;
    const lit = strength * Math.sin(Math.PI * clamp01(progress)) ** 0.6 * (0.93 + Math.sin(seconds * 23) * 0.07);
    const [mx, my] = [width / 2, height / 2];
    const orb = (along: number, size: number, tint: string, ring = false) => {
      const [ox, oy] = [x + (mx - x) * along, cy + (my - cy) * along];
      const s = size * unit;
      return <span key={along} style={{ position: "absolute", left: ox - s / 2, top: oy - s / 2, width: s, height: s, borderRadius: "50%", background: ring ? `radial-gradient(circle, transparent 58%, ${alpha(tint, 0.42)} 66%, transparent 71%)` : `radial-gradient(circle, ${alpha(tint, 0.34)}, ${alpha(tint, 0.14)} 62%, transparent 66%)` }} />;
    };
    const px = (n: number) => n * unit;
    return (
      <div style={{ ...FRAME, mixBlendMode: "screen", opacity: lit }}>
        <span style={{ position: "absolute", left: x - px(620), top: cy - px(620), width: px(1240), height: px(1240), background: `radial-gradient(circle, ${alpha(paint, 0.62)}, ${alpha(paint, 0.16)} 34%, transparent 66%)` }} />
        <span style={{ position: "absolute", left: x - width * streak, top: cy - px(26), width: width * 2 * streak, height: px(52), background: `radial-gradient(ellipse 50% 50%, ${mix(paint, "#ffffff", 0.45)}, ${alpha(paint, 0.4)} 40%, transparent 70%)`, filter: `blur(${px(5)}px)` }} />
        <span style={{ position: "absolute", left: x - width * streak * 0.7, top: cy - px(3), width: width * 1.4 * streak, height: px(6), background: "radial-gradient(ellipse 50% 50%, #fff, transparent)" }} />
        <span style={{ position: "absolute", left: x - px(120), top: cy - px(120), width: px(240), height: px(240), background: `radial-gradient(circle, #fff 12%, ${mix(paint, "#ffffff", 0.6)} 26%, transparent 66%)` }} />
        {orb(0.45, 120, "#ffd7a0")}{orb(0.8, 210, paint, true)}{orb(1.25, 90, hue(paint, 90))}{orb(1.55, 330, paint)}{orb(1.9, 520, "#ffb38a", true)}
      </div>
    );
  },
});

export const lightBeam = define({
  name: "Light sweep",
  category: "Accents",
  seconds: 1.6,
  layout: "fill",
  fields: {
    angle: field.number("Angle", 18, -60, 60, 1, "°"),
    width: field.number("Width", 0.34, 0.05, 1, 0.01),
    strength: field.number("Strength", 0.6, 0.05, 1, 0.05),
    color: field.color("Light", "white"),
  },
  Component: ({ angle, width: wide, strength, color }) => {
    const { palette, progress } = useGraphic();
    const paint = tone(palette, color);
    const at = -60 + ease("smooth", progress) * 220;
    return (
      <div style={{ ...FRAME, mixBlendMode: "screen" }}>
        <span style={{ position: "absolute", top: "-40%", bottom: "-40%", left: `${at - wide * 50}%`, width: `${wide * 100}%`, transform: `rotate(${angle}deg)`, background: `linear-gradient(90deg, transparent, ${alpha(paint, strength * 0.4)} 34%, ${alpha(paint, strength)} 50%, ${alpha(paint, strength * 0.4)} 66%, transparent)` }} />
      </div>
    );
  },
});

export const meshBackdrop = define({
  name: "Colour mesh",
  category: "Backdrops",
  seconds: 6,
  layout: "fill",
  fields: {
    ground: field.color("Ground", "background"),
    color: field.color("Colour", "accent"),
    spread: field.number("Colour spread", 60, 0, 180, 5, "°"),
    speed: field.number("Speed", 0.5, 0, 3, 0.05),
    strength: field.number("Strength", 0.8, 0.1, 1, 0.05),
    grain: field.number("Grain", 0.35, 0, 1, 0.05),
  },
  Component: ({ ground, color, spread, speed, strength, grain }) => {
    const { seconds, palette, exit, ramp, u } = useGraphic();
    const paint = tone(palette, color);
    const base = tone(palette, ground);
    const blobs = [0, 1, 2, 3, 4].map((i) => {
      const t = seconds * speed * (0.32 + hash(i) * 0.24) + i * 2.1;
      const [x, y] = [50 + Math.sin(t) * 44 * (i % 2 ? 1 : -1) + Math.sin(t * 0.6 + i) * 12, 50 + Math.cos(t * 0.83 + i) * 46];
      const own = hue(paint, [0, 0.5, 1, 1.6, 0.2][i] * spread);
      return `radial-gradient(ellipse ${46 + hash(i * 3) * 26}% ${54 + hash(i * 5) * 30}% at ${x.toFixed(2)}% ${y.toFixed(2)}%, ${alpha(i === 4 ? mix(own, "#ffffff", 0.4) : own, strength * (i === 4 ? 0.5 : 0.8))}, transparent)`;
    });
    return (
      <div style={{ ...FRAME, background: `${blobs.reverse().join(", ")}, ${base}`, opacity: ramp(0, 0.35) * (1 - exit) }}>
        <span style={{ position: "absolute", inset: 0, backgroundImage: NOISE, backgroundSize: u(200), opacity: grain * 0.5, mixBlendMode: "overlay" }} />
      </div>
    );
  },
});

export const beamsBackdrop = define({
  name: "Light beams",
  category: "Backdrops",
  seconds: 6,
  layout: "fill",
  fields: {
    ground: field.color("Ground", "background"),
    color: field.color("Light", "accent"),
    count: field.number("Beams", 7, 2, 14, 1),
    speed: field.number("Speed", 0.6, 0, 3, 0.05),
    strength: field.number("Strength", 0.75, 0.1, 1, 0.05),
  },
  Component: ({ ground, color, count, speed, strength }) => {
    const { seconds, palette, exit, ramp, u, width, height } = useGraphic();
    const paint = tone(palette, color);
    const reach = Math.hypot(width, height) * 1.15;
    return (
      <div style={{ ...FRAME, background: tone(palette, ground), opacity: ramp(0, 0.35) * (1 - exit) }}>
        {/* Blurred together from outside, or the cut-out edges would stay hard. */}
        <span style={{ position: "absolute", inset: 0, filter: `blur(${u(26)}px)` }}>{Array.from({ length: count }, (_, i) => {
          const lean = -58 + (i + 0.5) * (116 / count) + Math.sin(seconds * speed * (0.4 + hash(i) * 0.5) + i * 2) * 9;
          const wide = width * (0.06 + hash(i * 3) * 0.11);
          const lit = strength * (0.35 + 0.65 * Math.abs(Math.sin(seconds * speed * (0.3 + hash(i * 7) * 0.4) + i)));
          return <span key={i} style={{ position: "absolute", left: width / 2 - wide / 2, top: -height * 0.22, width: wide, height: reach, transformOrigin: "50% 0", transform: `rotate(${lean.toFixed(2)}deg)`, clipPath: "polygon(44% 0, 56% 0, 100% 100%, 0 100%)", background: `linear-gradient(${alpha(mix(paint, "#ffffff", 0.35), 0.9)}, ${alpha(hue(paint, (i % 3) * 24), 0.4)} 38%, transparent 88%)`, opacity: lit, mixBlendMode: "screen" }} />;
        })}</span>
        <span style={{ position: "absolute", left: "50%", top: 0, width: "90%", height: "60%", transform: "translate(-50%, -62%)", background: `radial-gradient(ellipse, ${alpha(mix(paint, "#ffffff", 0.5), 0.85 * strength)}, transparent 68%)` }} />
        <span style={{ position: "absolute", inset: 0, backgroundImage: NOISE, backgroundSize: u(200), opacity: 0.1, mixBlendMode: "overlay" }} />
      </div>
    );
  },
});

export const starfield = define({
  name: "Star flight",
  category: "Backdrops",
  seconds: 5,
  layout: "fill",
  fields: {
    ground: field.color("Ground", "#05060B"),
    color: field.color("Stars", "white"),
    tint: field.color("Near ones", "accent"),
    count: field.number("Stars", 220, 40, 500, 10),
    speed: field.number("Speed", 0.5, 0.05, 3, 0.05),
    streak: field.number("Streaks", 0.5, 0, 1, 0.05),
  },
  Component: ({ ground, color, tint, count, speed, streak }) => {
    const { seconds, palette, exit, ramp, width, height, unit } = useGraphic();
    const [far, near] = [tone(palette, color), tone(palette, tint)];
    const at = (x: number, y: number, z: number) => [width / 2 + (x / z) * width * 0.5, height / 2 + (y / z) * width * 0.5];
    return (
      <div style={{ ...FRAME, background: `radial-gradient(ellipse at 50% 50%, ${mix(tone(palette, ground), near, 0.16)}, ${tone(palette, ground)} 62%)`, opacity: ramp(0, 0.35) * (1 - exit) }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {Array.from({ length: count }, (_, i) => {
            const a = hash(i * 1.3) * Math.PI * 2;
            const r = 0.08 + hash(i * 2.9) * 1.1;
            const z = 1.02 - ((hash(i * 4.7) + seconds * speed * 0.42) % 1);
            const [x1, y1] = at(Math.cos(a) * r, Math.sin(a) * r, z);
            const [x2, y2] = at(Math.cos(a) * r, Math.sin(a) * r, z + 0.004 + streak * speed * 0.09);
            if (x1 < -60 || x1 > width + 60 || y1 < -60 || y1 > height + 60) return null;
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={hash(i * 9) > 0.72 ? near : far} strokeWidth={(0.8 + (1 - z) ** 2 * 5) * unit} strokeLinecap="round" opacity={clamp01((1 - z) * 1.8) * 0.9} />;
          })}
        </svg>
      </div>
    );
  },
});

export const silkBackdrop = define({
  name: "Silk lines",
  category: "Backdrops",
  seconds: 6,
  layout: "fill",
  fields: {
    ground: field.color("Ground", "background"),
    color: field.color("Lines", "accent"),
    count: field.number("Lines", 34, 6, 70, 1),
    spread: field.number("Colour spread", 50, 0, 180, 5, "°"),
    speed: field.number("Speed", 0.5, 0, 3, 0.05),
    wave: field.number("Wave", 1, 0.1, 2, 0.05),
  },
  Component: ({ ground, color, count, spread, speed, wave }) => {
    const { seconds, palette, exit, ramp, width, height, unit } = useGraphic();
    const id = useId().replace(/[^a-zA-Z0-9]/g, "");
    const paint = tone(palette, color);
    const t = seconds * speed;
    return (
      <div style={{ ...FRAME, background: tone(palette, ground), opacity: ramp(0, 0.35) * (1 - exit) }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2={width} y1="0" y2="0"><stop offset="0" stopColor={hue(paint, spread * 1.6)} stopOpacity={0} /><stop offset="0.25" stopColor={hue(paint, spread)} /><stop offset="0.6" stopColor={mix(paint, "#ffffff", 0.25)} /><stop offset="1" stopColor={paint} stopOpacity={0.1} /></linearGradient></defs>
          {Array.from({ length: count }, (_, i) => {
            const k = i / Math.max(1, count - 1);
            const line = Array.from({ length: 15 }, (_, j): [number, number] => {
              const x = j / 14;
              // Lines meet in places and open in others, like folded cloth.
              const pinch = 0.12 + 0.88 * Math.sin(x * 2.6 + t * 0.4 + 0.4) ** 2;
              const y = 0.5 + Math.sin(x * 3.4 + t + k * 0.9) * 0.2 * wave + Math.sin(x * 6.1 - t * 0.7 + k * 2.2) * 0.06 * wave + (k - 0.5) * 0.62 * pinch;
              return [x * width, y * height];
            });
            return <path key={i} d={smoothPath(line)} fill="none" stroke={`url(#${id})`} strokeWidth={(1.2 + Math.sin(k * Math.PI) * 1.8) * unit} opacity={0.25 + 0.65 * Math.sin(k * Math.PI)} />;
          })}
        </svg>
      </div>
    );
  },
});
