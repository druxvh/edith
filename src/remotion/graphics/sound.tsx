import { define, field } from "./define";
import { alpha, clamp01, hash, tone, useGraphic, useLevels } from "./kit";

/** Draws the recording's own loudness, so it moves with whoever is talking. */
export const visualizer = define({
  name: "Voice visualiser",
  category: "Sound",
  seconds: 6,
  layout: "free",
  fields: {
    style: field.choice("Style", "bars", [["bars", "Bars"], ["wave", "Scrolling wave"], ["line", "Line"], ["ring", "Ring"], ["blob", "Blob"], ["dots", "Dots"]]),
    width: field.number("Width", 900, 100, 1900, 10),
    height: field.number("Height", 220, 40, 900, 10),
    count: field.number("Detail", 44, 6, 120, 1),
    gain: field.number("Sensitivity", 1.1, 0.2, 3, 0.05),
    round: field.toggle("Round ends", true),
    color: field.color("Colour", "accent"),
    second: field.color("Second colour", "white"),
  },
  Component: ({ style, width, height, count, gain, round, color, second }) => {
    const { u, palette, exit, ramp, frame, seconds } = useGraphic();
    const level = useLevels();
    const [a, b] = [tone(palette, color), tone(palette, second)];
    const at = (offset: number) => clamp01(level(offset) * gain);
    // Rises with the voice at once and falls back gently, like a real meter.
    const now = Math.max(at(0), at(-1) * 0.85, at(-2) * 0.7, at(-3) * 0.5);
    const shown = ramp(0, 0.35) * (1 - exit);
    const band = (i: number) => {
      const centre = 1 - Math.abs(i / Math.max(1, count - 1) - 0.5) * 1.3;
      const shape = 0.35 + 0.65 * Math.max(0, centre);
      const wobble = 0.55 + 0.45 * Math.sin(frame * (0.25 + hash(i) * 0.4) + hash(i + 9) * 7);
      return clamp01(0.05 + now * shape * (0.45 + wobble * 0.75));
    };
    const box = { width: u(width), height: u(height), opacity: shown, overflow: "visible" } as const;

    if (style === "ring" || style === "blob") {
      const size = Math.min(width, 1000);
      const ring = (reach: number, turn: number) => Array.from({ length: style === "blob" ? 72 : count }, (_, i, ) => {
        const n = style === "blob" ? 72 : count;
        const angle = (i / n) * Math.PI * 2 + turn;
        const soft = style === "blob" ? Math.sin(angle * 3 + seconds * 2.1) * 0.5 + Math.sin(angle * 5 - seconds * 2.9) * 0.3 : band(i % Math.ceil(n / 2)) * 1.6;
        return { angle, r: 58 + reach * (style === "blob" ? now * 26 * (0.6 + soft * 0.6) : soft * 26) };
      });
      const points = ring(1, 0);
      const outline = (list: typeof points) => `${list.map(({ angle, r }, i) => `${i ? "L" : "M"}${(Math.cos(angle) * r).toFixed(2)} ${(Math.sin(angle) * r).toFixed(2)}`).join("")}Z`;
      return (
        <svg viewBox="-100 -100 200 200" style={{ ...box, width: u(size), height: u(size) }}>
          {style === "ring" ? points.map(({ angle, r }, i) => <line key={i} x1={Math.cos(angle) * 56} y1={Math.sin(angle) * 56} x2={Math.cos(angle) * r} y2={Math.sin(angle) * r} stroke={i % 2 ? b : a} strokeWidth={(2 * Math.PI * 56) / points.length * 0.55} strokeLinecap={round ? "round" : "butt"} />) : <><path d={outline(ring(1.5, 0.3))} fill={alpha(b, 0.22)} /><path d={outline(points)} fill={a} strokeLinejoin="round" stroke={a} strokeWidth={6} /></>}
        </svg>
      );
    }
    if (style === "line") {
      const points = Array.from({ length: count * 2 + 1 }, (_, i) => {
        const x = (i / (count * 2)) * width;
        const envelope = Math.sin((i / (count * 2)) * Math.PI);
        return `${i ? "L" : "M"}${x.toFixed(1)} ${(height / 2 + Math.sin(i * 0.7 + frame * 0.35) * Math.sin(i * 0.23 - frame * 0.12) * envelope * now * height * 0.55).toFixed(1)}`;
      }).join("");
      return <svg viewBox={`0 0 ${width} ${height}`} style={box}><path d={points} fill="none" stroke={alpha(b, 0.35)} strokeWidth={14} strokeLinejoin="round" /><path d={points} fill="none" stroke={a} strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" /></svg>;
    }
    const step = width / count;
    return (
      <svg viewBox={`0 0 ${width} ${height}`} style={box}>
        {Array.from({ length: count }, (_, i) => {
          // The wave shows what has been said, newest on the right. The others show this moment.
          const value = style === "wave" ? clamp01(0.04 + at(-(count - 1 - i))) : band(i);
          const x = i * step + step * 0.2;
          const w = step * 0.6;
          if (style === "dots") {
            const lit = Math.max(1, Math.round(value * 9));
            return Array.from({ length: 9 }, (_, k) => <circle key={`${i}-${k}`} cx={x + w / 2} cy={height - (k + 0.5) * (height / 9)} r={Math.min(w, height / 9) * 0.38} fill={k < lit ? (k > 6 ? b : a) : alpha(b, 0.12)} />);
          }
          const h = Math.max(w * 0.6, value * height);
          return <rect key={i} x={x} y={(height - h) / 2} width={w} height={h} rx={round ? w / 2 : 0} fill={style === "wave" && i > count * 0.92 ? b : a} />;
        })}
      </svg>
    );
  },
});
