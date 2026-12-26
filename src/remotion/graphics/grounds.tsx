import { useId } from "react";
import { ease } from "../../lib/edl/animate";
import { wander } from "../fx/noise";
import { contour, fbm, toPath } from "../fx/shapes";
import { define, field } from "./define";
import { alpha, clamp01, hash, tone, useGraphic, useLevels } from "./kit";
import { hue, mix } from "./material";

/** More moving grounds: waves, lava, contour lines, tiles and a tunnel. */

const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;

export const waves = define({
  name: "Waves",
  category: "Backdrops",
  seconds: 5,
  layout: "fill",
  fields: {
    layers: field.number("Layers", 5, 2, 10, 1),
    height: field.number("Wave height", 90, 10, 320, 5),
    speed: field.number("Speed", 0.5, -2, 2, 0.05),
    level: field.number("Starts at", 34, 0, 90, 1, "%"),
    spread: field.number("Colour spread", 50, 0, 180, 5, "°"),
    ground: field.color("Sky", "background"),
    color: field.color("Waves", "accent"),
  },
  Component: ({ layers, height: tall, speed, level, spread, ground, color }) => {
    const { seconds, palette, exit, ramp, width, height, u } = useGraphic();
    const [base, paint] = [tone(palette, ground), tone(palette, color)];
    const [W, H] = [1000 * (width / height), 1000];
    const t = seconds * speed;
    return (
      <div style={{ ...FRAME, background: `linear-gradient(180deg, ${mix(base, paint, 0.1)}, ${base})`, opacity: ramp(0, 0.3) * (1 - exit) }}>
        <svg viewBox={`0 0 ${W.toFixed(0)} ${H}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {Array.from({ length: layers }, (_, i) => {
            const share = layers === 1 ? 1 : i / (layers - 1);
            const y = H * (level / 100) + share * H * (0.92 - level / 100) + (1 - ease("swift", (seconds - i * 0.06) / 1.1)) * 260;
            const at = (x: number) => y + Math.sin((x / W) * Math.PI * (1.6 + i * 0.35) + t * (1.5 - i * 0.12) + i * 2.1) * tall * (0.5 + share * 0.5) + Math.sin((x / W) * Math.PI * 4.2 - t * 1.1 + i) * tall * 0.22;
            const line = Array.from({ length: 41 }, (_, k) => `${((k / 40) * W).toFixed(1)} ${at((k / 40) * W).toFixed(1)}`).join("L");
            return <path key={i} d={`M${line}L${W} ${H + 10}L0 ${H + 10}Z`} fill={mix(hue(paint, (1 - share) * spread), base, 0.72 * (1 - share))} opacity={0.94} style={{ filter: `drop-shadow(0 ${(-u(6)).toFixed(1)}px ${u(24)}px ${alpha("#000000", 0.22)})` }} />;
          })}
        </svg>
      </div>
    );
  },
});

export const lava = define({
  name: "Lava lamp",
  category: "Backdrops",
  seconds: 6,
  layout: "fill",
  fields: {
    count: field.number("Blobs", 11, 3, 24, 1),
    size: field.number("Size", 1, 0.3, 2, 0.05, "×"),
    speed: field.number("Speed", 0.5, 0, 2, 0.05),
    voice: field.toggle("Swells with the voice", false),
    ground: field.color("Ground", "background"),
    first: field.color("Bottom", "accent"),
    second: field.color("Top", "#FF5C8A"),
  },
  Component: ({ count, size, speed, voice, ground, first, second }) => {
    const { seconds, palette, exit, ramp, width, height } = useGraphic();
    const loud = useLevels();
    const id = `lava${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
    const [W, H] = [1000 * (width / height), 1000];
    const t = seconds * speed;
    const swell = voice ? 1 + loud() * 0.4 : 1;
    const balls = Array.from({ length: count }, (_, i) => {
      const pace = 0.05 + hash(i * 3) * 0.07;
      const rise = (hash(i * 7) + t * pace) % 1;
      return { x: W * (0.12 + hash(i * 5 + 1) * 0.76) + wander(t * 0.7, i * 1.7) * 90, y: H * (1.2 - rise * 1.4), r: (80 + hash(i * 11) * 95) * Math.min(1, 0.3 + W / 2500) * size * swell * (0.7 + Math.sin(rise * Math.PI) * 0.45) };
    });
    // Everything that is near enough to a ball belongs to the blob, so neighbours melt together.
    const [columns, rows] = [Math.round(46 * (width / height)), 46];
    const paths = contour((x, y) => {
      let sum = y > 0.9 ? (y - 0.9) * 13 : 0;
      for (const ball of balls) sum += ball.r ** 2 / ((x * W - ball.x) ** 2 + (y * H - ball.y) ** 2 + 1);
      return sum - 1;
    }, columns, rows);
    const [low, high] = [tone(palette, first), tone(palette, second)];
    return (
      <div style={{ ...FRAME, background: `radial-gradient(ellipse at 50% 110%, ${mix(tone(palette, ground), low, 0.42)}, ${tone(palette, ground)} 74%)`, opacity: ramp(0, 0.3) * (1 - exit) }}>
        <svg viewBox={`0 0 ${W.toFixed(0)} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          <defs><linearGradient id={id} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor={low} /><stop offset="1" stopColor={high} /></linearGradient></defs>
          <path d={toPath(paths, W, H, true)} fill={high} opacity={0.35} style={{ filter: "blur(38px)" }} />
          <path d={toPath(paths, W, H, true)} fill={`url(#${id})`} />
          <path d={toPath(paths, W, H, true)} fill="none" stroke="#fff" strokeOpacity={0.22} strokeWidth={5} style={{ filter: "blur(3px)" }} />
        </svg>
      </div>
    );
  },
});

export const contours = define({
  name: "Contour lines",
  category: "Backdrops",
  seconds: 6,
  layout: "fill",
  fields: {
    lines: field.number("Lines", 11, 3, 22, 1),
    scale: field.number("Hill size", 1, 0.4, 3, 0.05, "×"),
    speed: field.number("Speed", 0.25, 0, 1.5, 0.05),
    thick: field.number("Thickness", 2.4, 0.5, 10, 0.1),
    glow: field.toggle("Every fifth one brighter", true),
    ground: field.color("Ground", "background"),
    color: field.color("Lines", "accent"),
  },
  Component: ({ lines, scale, speed, thick, glow, ground, color }) => {
    const { seconds, palette, exit, ramp, width, height, u } = useGraphic();
    const paint = tone(palette, color);
    const aspect = width / height;
    const [columns, rows] = aspect >= 1 ? [58, Math.round(58 / aspect)] : [Math.round(58 * aspect), 58];
    const t = seconds * speed;
    const hill = (x: number, y: number) => fbm((x * aspect * 2.1) / scale + t * 0.5, (y * 2.1) / scale + t * 0.22, 4) + Math.sin((x * 2 + y) * 2.4 + t) * 0.07;
    // Worked out once for all lines: the same hills cut at different heights.
    const field0 = new Map<number, number>();
    const at = (x: number, y: number) => { const key = Math.round(x * 1000) * 10000 + Math.round(y * 1000); let value = field0.get(key); if (value === undefined) { value = hill(x, y); field0.set(key, value); } return value; };
    const shown = ramp(0, 1.4, "smooth");
    return (
      <div style={{ ...FRAME, background: `radial-gradient(ellipse at 40% 30%, ${mix(tone(palette, ground), paint, 0.12)}, ${tone(palette, ground)} 70%)`, opacity: ramp(0, 0.3) * (1 - exit) }}>
        {/* The lines close along the rim of the land they are cut from, so that land is a little larger than the frame. */}
        <svg viewBox={`0 0 ${(1000 * aspect).toFixed(0)} 1000`} preserveAspectRatio="none" style={{ position: "absolute", left: "-3%", top: "-3%", width: "106%", height: "106%" }}>
          {Array.from({ length: lines }, (_, i) => {
            const level = 0.18 + ((i + 0.5) / lines) * 0.66;
            const strong = glow && i % 5 === 2;
            const d = toPath(contour((x, y) => at(x, y) - level, columns, rows), 1000 * aspect, 1000, true);
            return <path key={i} d={d} fill="none" stroke={strong ? mix(paint, "#ffffff", 0.35) : paint} strokeWidth={strong ? thick * 1.7 : thick} opacity={clamp01(shown * 1.6 - (i / lines) * 0.6) * (strong ? 1 : 0.5)} style={strong ? { filter: `drop-shadow(0 0 ${u(8)}px ${paint})` } : undefined} />;
          })}
        </svg>
      </div>
    );
  },
});

export const tileWall = define({
  name: "Tile wall",
  category: "Backdrops",
  seconds: 5,
  layout: "fill",
  fields: {
    across: field.number("Tiles down", 7, 3, 16, 1),
    pattern: field.choice("Tiles", "quarter", [["quarter", "Quarter circles"], ["triangle", "Triangles"], ["dot", "Dots"], ["mixed", "Mixed"]]),
    speed: field.number("Turning", 0.6, 0, 2, 0.05),
    spread: field.number("Colour spread", 70, 0, 200, 5, "°"),
    ground: field.color("Ground", "background"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ across, pattern, speed, spread, ground, color }) => {
    const { seconds, palette, exit, ramp, width, height } = useGraphic();
    const paint = tone(palette, color);
    const base = tone(palette, ground);
    const cell = Math.min(width, height) / across;
    const columns = Math.ceil(width / cell) + 1;
    const rows = Math.ceil(height / cell) + 1;
    return (
      <div style={{ ...FRAME, background: base, opacity: ramp(0, 0.25) * (1 - exit) }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {Array.from({ length: columns * rows }, (_, i) => {
            const [c, r] = [i % columns, Math.floor(i / columns)];
            const seed = c * 13 + r * 29;
            const born = ease("back", (seconds - (c + r) * 0.035) / 0.5);
            // A quarter turn now and then, each tile in its own time.
            const beat = seconds * speed * 0.55 + hash(seed) * 4;
            const turn = (Math.floor(beat) + ease("glide", clamp01((beat % 1) * 2.6)) + Math.floor(hash(seed * 3) * 4)) * 90;
            const [a, b] = [hue(paint, hash(seed * 5) * spread), mix(base, paint, 0.1 + hash(seed * 7) * 0.16)];
            const kind = pattern === "mixed" ? (["quarter", "triangle", "dot"] as const)[Math.floor(hash(seed * 11) * 3)] : pattern;
            return (
              <g key={i} transform={`translate(${((c + 0.5) * cell).toFixed(1)} ${((r + 0.5) * cell).toFixed(1)}) scale(${(Math.max(0, born) * cell * 0.01).toFixed(4)}) rotate(${turn.toFixed(1)})`}>
                <rect x={-50.4} y={-50.4} width={100.8} height={100.8} fill={b} />
                {kind === "quarter" ? <><path d="M-50 -50H50A100 100 0 0 1 -50 50Z" fill={a} /><path d="M-50 -50H5A55 55 0 0 1 -50 5Z" fill={b} /></> : kind === "triangle" ? <><path d="M-50 -50H50L-50 50Z" fill={a} /><path d="M50 50V8L8 50Z" fill={mix(a, "#ffffff", 0.35)} /></> : <><circle r={34} fill={a} /><path d="M-34 0A34 34 0 0 1 34 0Z" fill={mix(a, "#ffffff", 0.35)} /></>}
              </g>
            );
          })}
        </svg>
      </div>
    );
  },
});

export const wireTunnel = define({
  name: "Wire tunnel",
  category: "Backdrops",
  seconds: 5,
  layout: "fill",
  fields: {
    rings: field.number("Rings", 18, 6, 40, 1),
    sides: field.number("Sides", 6, 3, 24, 1),
    speed: field.number("Speed", 0.5, -2, 2, 0.05),
    twist: field.number("Twist", 0.35, -1, 1, 0.05),
    glow: field.number("Glow", 0.6, 0, 1, 0.05),
    ground: field.color("Ground", "background"),
    color: field.color("Near", "accent"),
    second: field.color("Far", "#7C5CFF"),
  },
  Component: ({ rings, sides, speed, twist, glow, ground, color, second }) => {
    const { seconds, palette, exit, ramp, width, height } = useGraphic();
    const [near, far] = [tone(palette, color), tone(palette, second)];
    const base = tone(palette, ground);
    const [W, H] = [1000 * (width / height), 1000];
    const reach = Math.hypot(W, H) * 0.62;
    const t = seconds * speed;
    const ring = (k: number) => {
      // Evenly spaced along the tunnel, so they bunch up in the distance.
      const depth = ((k - ((t * 3) % 1) + rings) % rings) + 0.12;
      const r = reach / depth;
      const [cx, cy] = [W / 2 + Math.sin(t * 0.8 + depth * 0.22) * 130 * clamp01(depth / 6), H / 2 + Math.cos(t * 0.6 + depth * 0.19) * 90 * clamp01(depth / 6)];
      const a0 = depth * twist * 0.35 + t * 0.4;
      const points = Array.from({ length: sides }, (_, i): [number, number] => { const a = a0 + (i / sides) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
      return { depth, points, share: clamp01(1 - depth / rings) };
    };
    const all = Array.from({ length: rings }, (_, k) => ring(k)).sort((a, b) => b.depth - a.depth);
    return (
      <div style={{ ...FRAME, background: `radial-gradient(circle at 50% 50%, ${mix(base, far, 0.4 * glow)}, ${base} 46%)`, opacity: ramp(0, 0.35) * (1 - exit) }}>
        <svg viewBox={`0 0 ${W.toFixed(0)} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", filter: glow > 0.05 ? `drop-shadow(0 0 ${(glow * 14).toFixed(1)}px ${near})` : undefined }} fill="none">
          {all.map(({ points, share, depth }, i) => {
            const next = all[i + 1];
            const paint = mix(far, near, share);
            const seen = clamp01(share * 1.5) * clamp01((depth - 0.12) * 4);
            return (
              <g key={i} stroke={paint} opacity={seen}>
                <path d={`M${points.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`} strokeWidth={1.4 + share * 4} />
                {next ? points.map((p, s) => <line key={s} x1={p[0].toFixed(1)} y1={p[1].toFixed(1)} x2={next.points[s][0].toFixed(1)} y2={next.points[s][1].toFixed(1)} strokeWidth={0.8 + share * 2.4} opacity={0.6} />) : null}
              </g>
            );
          })}
        </svg>
      </div>
    );
  },
});
