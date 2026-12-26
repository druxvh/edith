import { ease } from "../../lib/edl/animate";
import { define, field } from "./define";
import { iconFor } from "./icons";
import { alpha, clamp01, hash, inkOn, tone, useGraphic } from "./kit";

export const burst = define({
  name: "Burst",
  category: "Accents",
  seconds: 1.2,
  layout: "free",
  fields: {
    rays: field.number("Rays", 14, 4, 40, 1),
    size: field.number("Size", 520, 80, 1600, 10),
    thickness: field.number("Thickness", 14, 2, 50, 1),
    style: field.choice("Shape", "lines", [["lines", "Lines"], ["dots", "Dots"], ["wedges", "Wedges"]]),
    repeat: field.toggle("Repeat", false),
    color: field.color("Colour", "accent"),
    second: field.color("Second colour", "white"),
  },
  Component: ({ rays, size, thickness, style, repeat, color, second }) => {
    const { seconds, u, palette, exit } = useGraphic();
    const cycle = repeat ? (seconds % 1.1) / 0.8 : seconds / 0.8;
    const out = ease("snappy", clamp01(cycle));
    const fade = 1 - ease("smooth", clamp01((cycle - 0.35) / 0.65));
    const r = 100;
    return (
      <svg viewBox="-100 -100 200 200" style={{ width: u(size), height: u(size), overflow: "visible", opacity: 1 - exit }}>
        {Array.from({ length: rays }, (_, i) => {
          const angle = (i / rays) * 360;
          const long = i % 2 === 0 ? 1 : 0.72;
          const from = (0.3 + out * 0.42) * r * long;
          const to = from + r * 0.34 * long * fade;
          const fill = tone(palette, i % 2 === 0 ? color : second);
          const w = (thickness / size) * 200 * (0.4 + fade * 0.6);
          return (
            <g key={i} transform={`rotate(${angle})`} opacity={fade > 0.01 ? 1 : 0}>
              {style === "lines" ? <line x1={0} x2={0} y1={-from} y2={-to} stroke={fill} strokeWidth={w} strokeLinecap="round" /> : null}
              {style === "dots" ? <circle cx={0} cy={-to} r={w * 0.9 * fade} fill={fill} /> : null}
              {style === "wedges" ? <path d={`M${-w * 0.2} ${-from}L${-w * 1.1} ${-to}L${w * 1.1} ${-to}L${w * 0.2} ${-from}Z`} fill={fill} /> : null}
            </g>
          );
        })}
      </svg>
    );
  },
});

export const confetti = define({
  name: "Confetti",
  category: "Accents",
  seconds: 3.5,
  layout: "fill",
  fields: {
    pieces: field.number("Pieces", 110, 10, 260, 5),
    from: field.choice("From", "sides", [["sides", "Both sides"], ["top", "Above"], ["middle", "The middle"]]),
    size: field.number("Size", 30, 6, 80, 1),
    gravity: field.number("Gravity", 1, 0.2, 2.5, 0.1),
    first: field.color("Colour 1", "accent"),
    second: field.color("Colour 2", "white"),
    third: field.color("Colour 3", "#FFC83D"),
    fourth: field.color("Colour 4", "#FF5C8A"),
  },
  Component: ({ pieces, from, size, gravity, first, second, third, fourth }) => {
    const { seconds, width, height, u, unit, palette } = useGraphic();
    const colors = [first, second, third, fourth].map((c) => tone(palette, c));
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        {Array.from({ length: pieces }, (_, i) => {
          const h = (n: number) => hash(i * 11.3 + n);
          const late = from === "top" ? h(9) * 1.4 : h(9) * 0.12;
          const t = Math.max(0, seconds - late);
          // Thrown hard, slowed by the air, then falling at a steady flutter.
          const drag = 1 - Math.exp(-t * 2.4);
          let x: number;
          let y: number;
          if (from === "top") {
            x = h(1) * width;
            y = -60 * unit;
          } else {
            const side = i % 2 === 0 ? -1 : 1;
            const angle = from === "sides" ? -Math.PI / 2 + side * -(0.25 + h(2) * 0.75) : h(2) * Math.PI * 2;
            const power = (700 + h(3) * 1250) * unit;
            x = (from === "sides" ? (side < 0 ? -0.02 : 1.02) * width : width / 2) + Math.cos(angle) * power * drag;
            y = (from === "sides" ? height * 0.92 : height * 0.5) + Math.sin(angle) * power * drag;
          }
          const fall = (from === "top" ? 330 : 270) * unit * gravity;
          y += fall * t + 60 * unit * gravity * t * t;
          x += Math.sin(t * (2 + h(4) * 3) + h(5) * 6) * 34 * unit;
          if (t <= 0 || y > height * 1.08) return null;
          const s = u(size * (0.6 + h(6) * 0.8));
          return <span key={i} style={{ position: "absolute", left: x, top: y, width: s, height: i % 3 === 0 ? s : s * 0.45, borderRadius: i % 5 === 0 ? "50%" : u(2), background: colors[i % 4], transform: `rotate(${h(7) * 360 + t * 200 * (h(8) - 0.5) * 2}deg) scaleY(${Math.cos(t * (5 + h(10) * 7)).toFixed(3)})` }} />;
        })}
      </div>
    );
  },
});

export const spotlight = define({
  name: "Spotlight",
  category: "Accents",
  seconds: 4,
  layout: "fill",
  fields: {
    shape: field.choice("Shape", "circle", [["circle", "Circle"], ["box", "Box"]]),
    x: field.number("Left to right", 50, 0, 100, 0.5, "%"),
    y: field.number("Top to bottom", 40, 0, 100, 0.5, "%"),
    size: field.number("Size", 300, 60, 900, 5),
    wide: field.number("Width", 1, 0.4, 3, 0.05, "×"),
    darkness: field.number("Darkness", 0.7, 0, 1, 0.02),
    softness: field.number("Soft edge", 0.15, 0, 1, 0.05),
    ring: field.toggle("Ring", true),
    color: field.color("Ring colour", "accent"),
  },
  Component: ({ shape, x, y, size, wide, darkness, softness, ring, color }) => {
    const { pop, exit, u, palette, seconds, width, height } = useGraphic();
    const open = pop(0, { damping: 16 });
    const h = u(size) * (2.4 - open * 1.4) + exit * u(200);
    const w = h * wide;
    const cx = (x / 100) * width;
    const cy = (y / 100) * height;
    const breath = 1 + Math.sin(seconds * 3) * 0.012;
    const radius = shape === "circle" ? "50%" : u(28);
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", opacity: clamp01(open * 1.4) * (1 - exit) }}>
        {/* One element whose own shadow darkens everything around it, so the hole is always exact. */}
        <div style={{ position: "absolute", left: cx - w / 2, top: cy - h / 2, width: w, height: h, borderRadius: radius, boxShadow: `0 0 ${u(softness * 160)}px ${u(softness * 40)}px rgba(0,0,0,${darkness}), 0 0 0 ${Math.max(width, height) * 1.6}px rgba(0,0,0,${darkness})` }} />
        {ring ? <div style={{ position: "absolute", left: cx - w / 2, top: cy - h / 2, width: w, height: h, boxSizing: "border-box", borderRadius: radius, border: `${u(6)}px solid ${tone(palette, color)}`, transform: `scale(${breath})`, boxShadow: `0 0 ${u(30)}px ${alpha(tone(palette, color), 0.5)}` }} /> : null}
      </div>
    );
  },
});

export const speedLines = define({
  name: "Speed lines",
  category: "Accents",
  seconds: 1.8,
  layout: "fill",
  fields: {
    lines: field.number("Lines", 90, 20, 220, 5),
    centre: field.number("Clear centre", 0.42, 0.1, 0.9, 0.01),
    x: field.number("Left to right", 50, 0, 100, 1, "%"),
    y: field.number("Top to bottom", 42, 0, 100, 1, "%"),
    speed: field.number("Changes a second", 12, 2, 24, 1),
    color: field.color("Colour", "white"),
    opacity: field.number("Strength", 0.85, 0.1, 1, 0.05),
  },
  Component: ({ lines, centre, x, y, speed, color, opacity }) => {
    const { seconds, width, height, palette, ramp, exit } = useGraphic();
    const step = Math.floor(seconds * speed);
    const reach = Math.hypot(width, height);
    const d = Array.from({ length: lines }, (_, i) => {
      const angle = ((i + hash(i + step * 3) * 0.8) / lines) * Math.PI * 2;
      const inner = reach * 0.5 * centre * (0.85 + hash(i * 3 + step) * 0.5);
      const half = 0.004 + hash(i * 7 + step * 5) * 0.016;
      const at = (r: number, a: number) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
      return `M${at(inner, angle)}L${at(reach, angle - half)}L${at(reach, angle + half)}Z`;
    }).join("");
    return (
      <svg viewBox={`${(-x / 100) * width} ${(-y / 100) * height} ${width} ${height}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: opacity * ramp(0, 0.12) * (1 - exit) }}>
        <path d={d} fill={tone(palette, color)} />
      </svg>
    );
  },
});

export const arrows = define({
  name: "Moving arrows",
  category: "Accents",
  seconds: 3,
  layout: "free",
  fields: {
    count: field.number("Arrows", 4, 1, 10, 1),
    size: field.number("Size", 120, 30, 400, 5),
    thickness: field.number("Thickness", 18, 4, 60, 1),
    angle: field.number("Direction", 0, 0, 360, 5, "°"),
    speed: field.number("Speed", 1, 0.2, 3, 0.1),
    color: field.color("Colour", "accent"),
  },
  Component: ({ count, size, thickness, angle, speed, color }) => {
    const { seconds, u, palette, exit, ramp } = useGraphic();
    return (
      <div style={{ display: "flex", transform: `rotate(${angle}deg)`, gap: u(size * 0.02), opacity: ramp(0, 0.25) * (1 - exit) }}>
        {Array.from({ length: count }, (_, i) => {
          const wave = clamp01(Math.sin((seconds * speed * 1.5 - i * 0.16) * Math.PI * 2) * 0.5 + 0.5);
          return (
            <svg key={i} viewBox="0 0 60 100" style={{ width: u(size * 0.6), height: u(size), overflow: "visible", opacity: 0.2 + wave * 0.8, transform: `translateX(${u(wave * size * 0.08)}px)` }}>
              <path d="M10 10L50 50L10 90" fill="none" stroke={tone(palette, color)} strokeWidth={(thickness / size) * 100} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          );
        })}
      </div>
    );
  },
});

export const rings = define({
  name: "Pulse rings",
  category: "Accents",
  seconds: 3,
  layout: "free",
  fields: {
    count: field.number("Rings", 3, 1, 8, 1),
    size: field.number("Size", 460, 60, 1400, 10),
    thickness: field.number("Thickness", 14, 1, 40, 1),
    speed: field.number("Speed", 0.6, 0.1, 2, 0.05),
    dot: field.toggle("Dot in the middle", true),
    color: field.color("Colour", "accent"),
  },
  Component: ({ count, size, thickness, speed, dot, color }) => {
    const { seconds, u, palette, exit, pop } = useGraphic();
    const ink = tone(palette, color);
    return (
      <div style={{ position: "relative", width: u(size), height: u(size), opacity: 1 - exit }}>
        {Array.from({ length: count }, (_, i) => {
          const raw = seconds * speed - i / count;
          if (raw < 0) return null;
          const t = raw % 1;
          return <div key={i} style={{ position: "absolute", inset: 0, borderRadius: "50%", border: `${u(thickness)}px solid ${ink}`, transform: `scale(${0.08 + ease("ease_out", t) * 0.92})`, opacity: (1 - t) ** 1.4 }} />;
        })}
        {dot ? <div style={{ position: "absolute", left: "50%", top: "50%", width: u(size * 0.09), height: u(size * 0.09), borderRadius: "50%", background: ink, transform: `translate(-50%, -50%) scale(${pop()})`, boxShadow: `0 0 ${u(30)}px ${alpha(ink, 0.7)}` }} /> : null}
      </div>
    );
  },
});

export const iconBadge = define({
  name: "Icon badge",
  category: "Accents",
  seconds: 3,
  layout: "free",
  fields: {
    icon: field.icon("Icon", "lightbulb"),
    label: field.text("Label", "", { max: 40 }),
    size: field.number("Size", 230, 60, 600, 5),
    shape: field.choice("Shape", "circle", [["circle", "Circle"], ["square", "Rounded"], ["none", "No shape"]]),
    ring: field.toggle("Burst", true),
    color: field.color("Colour", "accent"),
  },
  Component: ({ icon, label, size, shape, ring, color }) => {
    const { pop, ramp, exit, u, palette, body, textIn } = useGraphic();
    const Icon = iconFor(icon);
    const enter = pop(0, { damping: 11, stiffness: 180 });
    const ink = tone(palette, color);
    const wave = ramp(0.12, 0.75, "ease_out");
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: u(size * 0.12), opacity: 1 - exit }}>
        <div style={{ position: "relative", width: u(size), height: u(size) }}>
          {ring && wave < 1 ? <div style={{ position: "absolute", inset: 0, borderRadius: shape === "square" ? "28%" : "50%", border: `${u(size * 0.05 * (1 - wave))}px solid ${ink}`, transform: `scale(${1 + wave * 0.75})`, opacity: 1 - wave }} /> : null}
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: shape === "square" ? "28%" : "50%", background: shape === "none" ? undefined : ink, color: shape === "none" ? ink : inkOn(palette, color), transform: `scale(${Math.max(0, enter)}) rotate(${(1 - enter) * -30}deg)`, boxShadow: shape === "none" ? undefined : `0 ${u(18)}px ${u(50)}px rgba(0,0,0,0.35)`, filter: shape === "none" ? `drop-shadow(0 ${u(4)}px ${u(16)}px rgba(0,0,0,0.6))` : undefined }}>
            <Icon style={{ width: shape === "none" ? "100%" : "52%", height: shape === "none" ? "100%" : "52%" }} strokeWidth={2} />
          </div>
        </div>
        {label ? <div style={{ ...body, color: textIn("#fff"), fontSize: u(size * 0.17), fontWeight: 600, opacity: clamp01(enter * 2 - 1), textShadow: `0 ${u(2)}px ${u(16)}px rgba(0,0,0,0.7)` }}>{label}</div> : null}
      </div>
    );
  },
});

export const sparkles = define({
  name: "Twinkles",
  category: "Accents",
  seconds: 3,
  layout: "fill",
  fields: {
    count: field.number("Stars", 26, 4, 90, 1),
    size: field.number("Size", 60, 10, 200, 2),
    speed: field.number("Speed", 0.7, 0.1, 2, 0.05),
    spread: field.number("Clear middle", 0.35, 0, 0.9, 0.05),
    color: field.color("Colour", "white"),
    second: field.color("Second colour", "accent"),
  },
  Component: ({ count, size, speed, spread, color, second }) => {
    const { seconds, u, palette, exit, width, height } = useGraphic();
    return (
      <div style={{ position: "absolute", inset: 0, opacity: 1 - exit }}>
        {Array.from({ length: count }, (_, i) => {
          const phase = seconds * speed + hash(i + 1);
          const life = phase % 1;
          const turn = Math.floor(phase) * 31 + i;
          const angle = hash(turn + 2) * Math.PI * 2;
          const far = spread + (1 - spread) * Math.sqrt(hash(turn + 3));
          const s = u(size * (0.4 + hash(turn + 4) * 0.9)) * Math.sin(life * Math.PI);
          return (
            <svg key={i} viewBox="-10 -10 20 20" style={{ position: "absolute", left: width / 2 + Math.cos(angle) * far * width * 0.52 - s / 2, top: height / 2 + Math.sin(angle) * far * height * 0.52 - s / 2, width: s, height: s, transform: `rotate(${life * 60}deg)`, overflow: "visible" }}>
              <path d="M0 -10C0.8 -2 2 -0.8 10 0C2 0.8 0.8 2 0 10C-0.8 2 -2 0.8 -10 0C-2 -0.8 -0.8 -2 0 -10Z" fill={tone(palette, i % 3 === 0 ? second : color)} />
            </svg>
          );
        })}
      </div>
    );
  },
});
