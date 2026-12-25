import { useLayoutEffect, useRef } from "react";
import { bayer, fbm, noise2 } from "../fx/shapes";
import { define, field } from "./define";
import { alpha, clamp01, hash, tone, useGraphic } from "./kit";

/** Moving grounds. On a layer behind a framed video they fill the space around it; in front they are a scene of their own. */

const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;

export const aurora = define({
  name: "Aurora",
  category: "Backdrops",
  seconds: 5,
  layout: "fill",
  fields: {
    ground: field.color("Ground", "background"),
    first: field.color("Light 1", "accent"),
    second: field.color("Light 2", "#5B6CFF"),
    third: field.color("Light 3", "#FF5C8A"),
    speed: field.number("Speed", 0.5, 0, 2, 0.05),
    strength: field.number("Strength", 0.6, 0.1, 1, 0.05),
    grain: field.toggle("Grain", true),
  },
  Component: ({ ground, first, second, third, speed, strength, grain }) => {
    const { seconds, palette, u, exit, ramp } = useGraphic();
    const t = seconds * speed;
    const blob = (color: string, i: number) => {
      const x = 50 + Math.sin(t * (0.7 + i * 0.13) + i * 2.1) * 38;
      const y = 48 + Math.cos(t * (0.55 + i * 0.17) + i * 1.3) * 34;
      return `radial-gradient(ellipse 58% 62% at ${x.toFixed(2)}% ${y.toFixed(2)}%, ${alpha(tone(palette, color), strength)} 0%, transparent 68%)`;
    };
    return (
      <div style={{ ...FRAME, background: tone(palette, ground), opacity: ramp(0, 0.3) * (1 - exit) }}>
        <div style={{ position: "absolute", inset: "-10%", background: [first, second, third].map(blob).join(","), filter: `blur(${u(40)}px) saturate(1.25)` }} />
        {grain ? <div style={{ position: "absolute", inset: 0, opacity: 0.18, mixBlendMode: "overlay", backgroundImage: `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/></filter><rect width='200' height='200' filter='url(#n)'/></svg>`)}")` }} /> : null}
      </div>
    );
  },
});

export const gridFloor = define({
  name: "Grid floor",
  category: "Backdrops",
  seconds: 5,
  layout: "fill",
  fields: {
    ground: field.color("Ground", "background"),
    color: field.color("Lines", "accent"),
    speed: field.number("Speed", 0.6, -2, 2, 0.05),
    horizon: field.number("Horizon", 42, 10, 80, 1, "%"),
    glow: field.number("Glow", 0.5, 0, 1, 0.05),
  },
  Component: ({ ground, color, speed, horizon, glow }) => {
    const { seconds, palette, width, height, exit, ramp } = useGraphic();
    const ink = tone(palette, color);
    const top = (horizon / 100) * height;
    const depth = height - top;
    const travel = ((seconds * speed) % 1 + 1) % 1;
    const rows = Array.from({ length: 16 }, (_, i) => ((i + travel) / 16) ** 2.6 * depth);
    return (
      <div style={{ ...FRAME, background: tone(palette, ground), opacity: ramp(0, 0.3) * (1 - exit) }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: top, background: `radial-gradient(ellipse 60% 90% at 50% 100%, ${alpha(ink, glow * 0.75)}, transparent 72%)` }} />
        <svg viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {rows.map((y, i) => <line key={i} x1={0} x2={width} y1={top + y} y2={top + y} stroke={ink} strokeWidth={1 + (y / depth) * height * 0.004} opacity={clamp01(y / depth * 1.6)} />)}
          {Array.from({ length: 33 }, (_, i) => {
            const offset = i - 16;
            return <line key={i} x1={width / 2 + offset * width * 0.018} x2={width / 2 + offset * width * 0.2} y1={top} y2={height} stroke={ink} strokeWidth={height * 0.0018} opacity={0.6} />;
          })}
          <line x1={0} x2={width} y1={top} y2={top} stroke={ink} strokeWidth={height * 0.003} />
        </svg>
      </div>
    );
  },
});

export const dotWave = define({
  name: "Dot wave",
  category: "Backdrops",
  seconds: 5,
  layout: "fill",
  fields: {
    ground: field.color("Ground", "background"),
    color: field.color("Dots", "text"),
    accent: field.color("Crests", "accent"),
    density: field.number("Density", 34, 12, 60, 1),
    speed: field.number("Speed", 0.7, 0, 3, 0.05),
  },
  Component: ({ ground, color, accent, density, speed }) => {
    const { seconds, palette, width, height, exit, ramp } = useGraphic();
    const step = Math.max(width, height) / density;
    const columns = Math.ceil(width / step) + 1;
    const rows = Math.ceil(height / step) + 1;
    const ink = tone(palette, color);
    const lit = tone(palette, accent);
    return (
      <div style={{ ...FRAME, background: tone(palette, ground), opacity: ramp(0, 0.3) * (1 - exit) }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {Array.from({ length: columns * rows }, (_, i) => {
            const c = i % columns;
            const r = Math.floor(i / columns);
            const wave = Math.sin(c * 0.42 + r * 0.24 - seconds * speed * 3) * 0.5 + Math.sin(r * 0.5 - c * 0.17 + seconds * speed * 2.1) * 0.5;
            const rise = clamp01(wave * 0.5 + 0.5);
            return <circle key={i} cx={(c + 0.25) * step} cy={(r + 0.25) * step} r={step * (0.05 + rise ** 2 * 0.24)} fill={rise > 0.74 ? lit : ink} opacity={0.12 + rise * 0.8} />;
          })}
        </svg>
      </div>
    );
  },
});

/** A canvas painted for the current frame. Drawing in a layout effect keeps every export identical. */
function Painted({ columns, rows, paint }: { columns: number; rows: number; paint: (put: (x: number, y: number, color: [number, number, number]) => void) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const context = ref.current?.getContext("2d");
    if (!context) return;
    const image = context.createImageData(columns, rows);
    paint((x, y, [r, g, b]) => {
      const i = (y * columns + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = 255;
    });
    context.putImageData(image, 0, 0);
  });
  return <canvas ref={ref} width={columns} height={rows} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", imageRendering: "pixelated" }} />;
}
const rgb = (color: string): [number, number, number] => {
  const hex = /^#([0-9a-f]{6})/i.exec(color)?.[1];
  if (!hex) return [16, 18, 24];
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
};

export const ditherHills = define({
  name: "Dithered hills",
  category: "Backdrops",
  seconds: 6,
  layout: "fill",
  fields: {
    ground: field.color("Ground", "black"),
    color: field.color("Light", "white"),
    accent: field.color("Ridge light", "accent"),
    speed: field.number("Speed", 0.5, 0, 2, 0.05),
    pixel: field.number("Pixel size", 7, 3, 20, 1),
    height: field.number("Height", 0.55, 0.2, 1, 0.05),
  },
  Component: ({ ground, color, accent, speed, pixel, height: tall }) => {
    const { seconds, palette, width, height, unit, exit, ramp } = useGraphic();
    const columns = Math.round(width / (pixel * unit));
    const rows = Math.round(height / (pixel * unit));
    const [dark, light, warm] = [ground, color, accent].map((c) => rgb(tone(palette, c)));
    const t = seconds * speed;
    return (
      <div style={{ ...FRAME, background: tone(palette, ground), opacity: ramp(0, 0.4) * (1 - exit) }}>
        <Painted
          columns={columns}
          rows={rows}
          paint={(put) => {
            const aspect = columns / rows;
            for (let x = 0; x < columns; x++) {
              const u = (x / columns) * aspect;
              // Three ridges, near ones darker, each with light travelling along its crest.
              const ridges = [0, 1, 2].map((k) => ({
                top: 1 - tall * (0.95 - k * 0.26) * (0.45 + 0.75 * fbm(u * (1.5 + k * 0.7) + t * 0.04 * (k + 1) + k * 9, k * 3.1, 11)),
                light: 0.35 + 0.65 * noise2(u * 2.2 - t * 0.7, k * 5 + t * 0.1, 4),
              }));
              for (let y = 0; y < rows; y++) {
                const v = y / rows;
                // A night sky: a few steady stars instead of an even screen of dots.
                let tone_ = hash(x * 1.7 + y * 97.3) > 0.9975 ? 1 : 0;
                let ridge = false;
                for (const { top, light: glow } of ridges) {
                  if (v < top) continue;
                  const depth = (v - top) / tall;
                  tone_ = glow * Math.exp(-depth * 11) * 1.05 + 0.015;
                  ridge = depth < 0.03;
                }
                const lit = tone_ > bayer(x, y);
                put(x, y, lit ? (ridge ? warm : light) : dark);
              }
            }
          }}
        />
      </div>
    );
  },
});

export const floatingShapes = define({
  name: "Floating shapes",
  category: "Backdrops",
  seconds: 5,
  layout: "fill",
  fields: {
    ground: field.color("Ground", "background"),
    first: field.color("Shape 1", "accent"),
    second: field.color("Shape 2", "text"),
    count: field.number("Shapes", 16, 3, 50, 1),
    size: field.number("Size", 150, 30, 500, 5),
    speed: field.number("Speed", 0.5, 0, 2, 0.05),
    filled: field.toggle("Filled", false),
  },
  Component: ({ ground, first, second, count, size, speed, filled }) => {
    const { seconds, palette, u, exit, ramp } = useGraphic();
    return (
      <div style={{ ...FRAME, background: tone(palette, ground), opacity: ramp(0, 0.3) * (1 - exit) }}>
        {Array.from({ length: count }, (_, i) => {
          const h = (n: number) => hash(i * 9.7 + n);
          const ink = tone(palette, i % 3 === 0 ? first : second);
          const s = u(size * (0.35 + h(1) * 1.1));
          const y = ((h(2) * 130 - seconds * speed * (6 + h(3) * 14)) % 130 + 130) % 130 - 15;
          const kind = i % 4;
          return (
            <svg key={i} viewBox="-55 -55 110 110" style={{ position: "absolute", left: `${h(4) * 104 - 6}%`, top: `${y}%`, width: s, height: s, overflow: "visible", opacity: 0.25 + h(5) * 0.6, transform: `rotate(${h(6) * 360 + seconds * speed * (h(7) - 0.5) * 80}deg)` }}>
              <g fill={filled ? ink : "none"} stroke={filled ? "none" : ink} strokeWidth={5}>
                {kind === 0 ? <circle r={50} /> : kind === 1 ? <rect x={-45} y={-45} width={90} height={90} rx={10} /> : kind === 2 ? <path d="M0 -50L48 40L-48 40Z" strokeLinejoin="round" /> : <path d="M-45 0H45M0 -45V45" stroke={ink} strokeWidth={filled ? 16 : 7} strokeLinecap="round" />}
              </g>
            </svg>
          );
        })}
      </div>
    );
  },
});

export const sunburst = define({
  name: "Sunburst",
  category: "Backdrops",
  seconds: 4,
  layout: "fill",
  fields: {
    first: field.color("Colour 1", "accent"),
    second: field.color("Colour 2", "background"),
    rays: field.number("Rays", 16, 4, 48, 1),
    speed: field.number("Speed", 0.25, -2, 2, 0.05),
    fade: field.toggle("Fade at the edge", true),
  },
  Component: ({ first, second, rays, speed, fade }) => {
    const { seconds, palette, exit, pop } = useGraphic();
    const [a, b] = [first, second].map((c) => tone(palette, c));
    const slice = 360 / rays;
    const open = clamp01(pop());
    return (
      <div style={{ ...FRAME, background: b, opacity: 1 - exit, clipPath: `circle(${open * 75}% at 50% 50%)` }}>
        <div style={{ position: "absolute", inset: "-60%", background: `repeating-conic-gradient(from ${(seconds * speed * 60).toFixed(2)}deg, ${a} 0deg ${slice / 2}deg, ${b} ${slice / 2}deg ${slice}deg)` }} />
        {fade ? <div style={{ position: "absolute", inset: 0, background: `radial-gradient(circle at 50% 50%, transparent 30%, ${alpha(b, 0.85)} 100%)` }} /> : null}
      </div>
    );
  },
});
