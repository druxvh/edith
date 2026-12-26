import { ease } from "../../lib/edl/animate";
import { wander } from "../fx/noise";
import { typeface } from "../typefaces";
import { define, field } from "./define";
import { alpha, clamp01, hash, tone, useGraphic, useLevels } from "./kit";
import { bright, hue, mix } from "./material";

/** What is in the air: snow, embers, fireworks. And marks laid over the picture itself. */

const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;
const MONO = '"Geist Mono", ui-monospace, Menlo, monospace';

const FALLING = [["snow", "Snow"], ["rain", "Rain"], ["petals", "Petals"], ["leaves", "Leaves"], ["embers", "Embers"], ["bubbles", "Bubbles"], ["dust", "Dust in the light"], ["coins", "Coins"], ["feathers", "Feathers"]] as const;
type Falling = (typeof FALLING)[number][0];
/** How each one moves: falling speed in frames of height a second, sideways sway, tumble, and size. */
const MOVES: Record<Falling, { fall: number; sway: number; tumble: number; size: number }> = {
  snow: { fall: 0.13, sway: 34, tumble: 30, size: 16 }, rain: { fall: 1.9, sway: 0, tumble: 0, size: 3 }, petals: { fall: 0.17, sway: 80, tumble: 150, size: 46 }, leaves: { fall: 0.2, sway: 110, tumble: 130, size: 70 }, embers: { fall: -0.24, sway: 40, tumble: 0, size: 7 },
  bubbles: { fall: -0.15, sway: 36, tumble: 0, size: 74 }, dust: { fall: 0.018, sway: 60, tumble: 0, size: 13 }, coins: { fall: 0.62, sway: 14, tumble: 420, size: 60 }, feathers: { fall: 0.1, sway: 150, tumble: 60, size: 104 },
};

export const falling = define({
  name: "Snow",
  category: "Accents",
  seconds: 6,
  layout: "fill",
  fields: {
    what: field.choice("What", "snow", FALLING),
    count: field.number("How many", 120, 5, 320, 5),
    size: field.number("Size", 1, 0.2, 4, 0.05, "×"),
    speed: field.number("Speed", 1, 0.1, 4, 0.05, "×"),
    wind: field.number("Wind", 0.15, -2, 2, 0.05),
    depth: field.number("Depth", 0.6, 0, 1, 0.05),
    color: field.color("Colour", "white"),
  },
  Component: ({ what, count, size, speed, wind, depth, color }) => {
    const { seconds, exit, u, palette, width, height, ramp } = useGraphic();
    const paint = tone(palette, color);
    const move = MOVES[what];
    const [W, H] = [1000 * (width / height), 1000];
    // As if it had been falling for a while already, so the first frame is not empty.
    const t = seconds * speed + 40;
    const shapes = Array.from({ length: count }, (_, i) => {
      const near = hash(i * 7 + 1);
      const scale = (1 - depth) + depth * (0.35 + near * 1.3);
      const pace = Math.abs(move.fall) * (0.65 + near * 0.7);
      const y = ((hash(i * 3 + 2) + t * pace) % 1) * (H + 160) - 80;
      const down = move.fall > 0 ? y : H - y;
      const x = ((((hash(i * 5 + 3) * (W + 200) + t * wind * 260 * (0.5 + near * 0.8) + Math.sin(t * (0.6 + hash(i) * 0.9) + i) * move.sway) % (W + 200)) + W + 200) % (W + 200)) - 100;
      const s = move.size * size * scale;
      const turn = hash(i * 11) * 360 + t * move.tumble * (hash(i * 13) > 0.5 ? 1 : -1) * (0.5 + hash(i * 17));
      const flip = Math.cos(t * (move.tumble / 70) * (0.6 + hash(i * 19)) + i);
      const soft = depth > 0.3 && near > 0.93 ? 3 : 0;
      const place = `translate(${x.toFixed(1)} ${down.toFixed(1)})`;
      const shown = 0.35 + near * 0.65;
      switch (what) {
        case "snow":
          return <circle key={i} cx={x} cy={down} r={s * 0.5} fill={paint} opacity={shown} style={soft ? { filter: `blur(${soft}px)` } : undefined} />;
        case "rain":
          return <line key={i} x1={x} y1={down} x2={x - wind * 34} y2={down - 52 * scale * size} stroke={paint} strokeWidth={s * 0.8} strokeLinecap="round" opacity={shown * 0.55} />;
        case "petals":
          return <path key={i} transform={`${place} rotate(${turn.toFixed(1)}) scale(${(s / 30).toFixed(3)} ${((s / 30) * flip).toFixed(3)})`} d="M0 -15C13 -9 13 8 0 15C-13 8 -13 -9 0 -15Z" fill={mix(paint, "#ff8fab", hash(i * 23) * 0.5)} opacity={shown} />;
        case "leaves":
          return <g key={i} transform={`${place} rotate(${turn.toFixed(1)}) scale(${(s / 44).toFixed(3)} ${((s / 44) * flip).toFixed(3)})`} opacity={shown}><path d="M0 -22C17 -12 16 10 0 22C-16 10 -17 -12 0 -22Z" fill={hue(paint, (hash(i * 23) - 0.5) * 60)} /><path d="M0 -20V26" stroke="rgba(0,0,0,0.3)" strokeWidth={1.6} /></g>;
        case "embers": {
          const blink = 0.4 + 0.6 * Math.abs(Math.sin(t * (4 + hash(i) * 6) + i));
          const life = down / H;
          return <g key={i} opacity={clamp01(life * 1.5) * blink}><circle cx={x} cy={down} r={s * 1.9} fill={paint} opacity={0.22} /><circle cx={x} cy={down} r={s * 0.5} fill={mix(paint, "#ffffff", 0.45)} /></g>;
        }
        case "bubbles":
          return <g key={i} transform={place} opacity={shown * 0.9}><circle r={s * 0.5} fill={alpha(paint, 0.09)} stroke={paint} strokeOpacity={0.6} strokeWidth={1.8} /><path d={`M${(-s * 0.32).toFixed(1)} ${(-s * 0.12).toFixed(1)}A${(s * 0.35).toFixed(1)} ${(s * 0.35).toFixed(1)} 0 0 1 ${(-s * 0.06).toFixed(1)} ${(-s * 0.34).toFixed(1)}`} fill="none" stroke="#fff" strokeWidth={s * 0.07} strokeLinecap="round" opacity={0.9} /></g>;
        case "dust":
          return <circle key={i} cx={x} cy={down + Math.sin(t * 0.7 + i * 2) * 22} r={s * 0.5} fill={paint} opacity={(0.12 + 0.6 * Math.abs(Math.sin(t * 0.8 + i * 1.7))) * shown} style={near > 0.75 ? { filter: "blur(1.4px)" } : undefined} />;
        case "coins":
          return <g key={i} transform={`${place} rotate(${(turn * 0.12).toFixed(1)}) scale(${(s / 46).toFixed(3)} ${((s / 46) * Math.max(0.12, Math.abs(flip))).toFixed(3)})`}><circle r={23} fill={mix(paint, "#000000", 0.28)} cy={3} /><circle r={23} fill={paint} /><circle r={17} fill="none" stroke={mix(paint, "#ffffff", 0.55)} strokeWidth={2.4} /><path d="M-9 -12A15 15 0 0 1 4 -14" stroke="#fff" strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.8} /></g>;
        case "feathers":
          return <g key={i} transform={`${place} rotate(${(Math.sin(t * 0.9 + i) * 50 + hash(i) * 90).toFixed(1)}) scale(${(s / 62).toFixed(3)})`} opacity={shown}><path d="M0 -31C13 -20 13 8 2 26L0 31L-2 26C-13 8 -13 -20 0 -31Z" fill={paint} /><path d="M0 -26V33" stroke="rgba(0,0,0,0.22)" strokeWidth={1.4} /></g>;
      }
    });
    return (
      <div style={{ ...FRAME, opacity: ramp(0, 0.5) * (1 - exit) }}>
        {what === "dust" ? <div style={{ position: "absolute", inset: 0, background: `linear-gradient(118deg, ${alpha(paint, 0.16)}, transparent 46%)`, mixBlendMode: "screen" }} /> : null}
        <svg viewBox={`0 0 ${W.toFixed(0)} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", ...(what === "embers" && { filter: `drop-shadow(0 0 ${u(10)}px ${paint})` }) }}>{shapes}</svg>
      </div>
    );
  },
});

export const fireworks = define({
  name: "Fireworks",
  category: "Accents",
  seconds: 5,
  layout: "fill",
  fields: {
    count: field.number("Rockets", 7, 1, 24, 1),
    sparks: field.number("Sparks each", 46, 10, 110, 2),
    size: field.number("Size", 1, 0.3, 2.5, 0.05, "×"),
    height: field.number("How high", 34, 5, 80, 1, "%"),
    spread: field.number("Colour spread", 150, 0, 360, 5, "°"),
    trails: field.toggle("Trails", true),
    color: field.color("Colour", "accent"),
  },
  Component: ({ count, sparks, size, height: high, spread, trails, color }) => {
    const { seconds, length, palette, width, height } = useGraphic();
    const paint = tone(palette, color);
    const [W, H] = [1000 * (width / height), 1000];
    return (
      <div style={{ ...FRAME, mixBlendMode: "screen" }}>
        <svg viewBox={`0 0 ${W.toFixed(0)} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {Array.from({ length: count }, (_, i) => {
            // The last one opens early enough to burn out before the end.
            const start = (i / count) * Math.max(0.2, length - 2.6) + hash(i * 3) * 0.2;
            const rise = 0.6;
            const at = seconds - start;
            if (at < 0 || at > 2.6) return null;
            const x = W * (0.12 + hash(i * 7 + 1) * 0.76);
            const y = H * (high / 100) * (0.45 + hash(i * 5 + 2) * 1.1);
            const glow = `hsl(from ${paint} calc(h + ${((hash(i * 11) - 0.5) * spread).toFixed(0)}) s l)`;
            const up = ease("ease_out", at / rise);
            const burst = at - rise;
            if (burst < 0) { const yy = H - (H - y) * up; return <g key={i}><line x1={x} x2={x} y1={yy} y2={yy + 70 * (1 - up) + 16} stroke="#FFE9B8" strokeWidth={5} strokeLinecap="round" opacity={0.9} /></g>; }
            const open = 1 - Math.exp(-burst * 3.2);
            const fade = clamp01(1.9 - burst) ** 1.4;
            const reach = (190 + hash(i * 13) * 110) * size;
            const point = (k: number, back: number): [number, number] => {
              const t = Math.max(0, burst - back);
              const far = (1 - Math.exp(-t * 3.2)) * reach * (0.55 + hash(i * 31 + k * 3) * 0.5);
              const a = (k / sparks) * Math.PI * 2 + hash(i * 17 + k) * 0.2;
              return [x + Math.cos(a) * far, y + Math.sin(a) * far + t * t * 62];
            };
            return (
              <g key={i} opacity={fade}>
                <circle cx={x} cy={y} r={reach * (0.3 + open * 0.8)} fill={glow} opacity={0.2 * Math.exp(-burst * 4)} />
                {Array.from({ length: sparks }, (_, k) => {
                  const [ax, ay] = point(k, 0);
                  const [bx, by] = point(k, trails ? 0.17 : 0.03);
                  const twinkle = burst > 0.9 ? (hash(Math.floor(burst * 26) + k * 7) > 0.4 ? 1 : 0.15) : 1;
                  return <line key={k} x1={ax.toFixed(1)} y1={ay.toFixed(1)} x2={bx.toFixed(1)} y2={by.toFixed(1)} stroke={k % 3 === 0 ? mix(glow, "#ffffff", 0.65) : glow} strokeWidth={(4.6 - burst * 1.4) * Math.sqrt(size)} strokeLinecap="round" opacity={twinkle} />;
                })}
              </g>
            );
          })}
        </svg>
      </div>
    );
  },
});

export const hud = define({
  name: "Targeting display",
  category: "Camera",
  seconds: 5,
  layout: "free",
  fields: {
    title: field.text("Label", "SUBJECT 01", { max: 30 }),
    lines: field.list("Readings", ["Match: 98.2%", "Voice: steady", "Signal: strong"], 5, "Reading"),
    size: field.number("Size", 620, 240, 1200, 10),
    voice: field.toggle("Ring moves with the voice", true),
    side: field.choice("Readings on the", "right", [["right", "Right"], ["left", "Left"]]),
    color: field.color("Colour", "#5CF2E3"),
  },
  Component: ({ title, lines, size, voice, side, color }) => {
    const { seconds, exit, u, palette, portrait, textIn } = useGraphic();
    const loud = useLevels();
    const paint = tone(palette, color);
    const open = ease("glide", seconds / 0.9);
    const lock = ease("back", (seconds - 0.7) / 0.5);
    const arc = (r: number, from: number, sweep: number) => { const p = (a: number) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`; return `M${p(from)}A${r} ${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${p(from + sweep)}`; };
    const list = lines.filter(Boolean);
    const right = side === "right";
    return (
      <div style={{ position: "relative", width: u(size), height: u(size), opacity: (hash(Math.floor(seconds * 30)) > 0.2 || seconds > 0.4 ? 1 : 0.3) * (1 - exit), color: paint, filter: `drop-shadow(0 0 ${u(8)}px ${alpha(paint, 0.6)})` }}>
        <svg viewBox="-200 -200 400 400" style={{ width: "100%", height: "100%", overflow: "visible" }} fill="none" stroke={paint}>
          <g transform={`rotate(${(seconds * 22).toFixed(1)}) scale(${(0.6 + open * 0.4).toFixed(3)})`}>{[0, 1, 2].map((i) => <path key={i} d={arc(188, (i * Math.PI * 2) / 3, 1.4 * open)} strokeWidth={5} />)}</g>
          <g transform={`rotate(${(-seconds * 40).toFixed(1)})`}><circle r={168} strokeWidth={9} strokeDasharray="2 9" opacity={0.65 * open} /></g>
          <circle r={146 + (voice ? loud() * 14 : 0)} strokeWidth={1.8} opacity={0.6} pathLength={1} strokeDasharray={`${open} 1`} />
          {voice ? Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * Math.PI * 2; const long = 4 + loud(-Math.floor(i / 6)) * 24 * (0.4 + hash(i) * 0.6); return <line key={i} x1={Math.cos(a) * 118} y1={Math.sin(a) * 118} x2={Math.cos(a) * (118 + long)} y2={Math.sin(a) * (118 + long)} strokeWidth={2.4} opacity={0.75 * open} />; }) : null}
          {[0, 1, 2, 3].map((i) => <g key={i} transform={`rotate(${i * 90 + 45}) translate(${(150 - lock * 66).toFixed(1)} 0) rotate(-45)`}><path d="M-24 0H0V24" transform="rotate(90)" strokeWidth={6} /></g>)}
          <path d={`M-14 0H-4M4 0H14M0 -14V-4M0 4V14`} strokeWidth={2.6} opacity={clamp01(lock)} />
        </svg>
        <div style={{ position: "absolute", width: u(size * 0.7), ...(portrait ? { top: "104%", [right ? "left" : "right"]: "15%" } : { top: "50%", [right ? "left" : "right"]: "104%", transform: "translateY(-50%)" }), textAlign: right ? "left" : "right", fontFamily: MONO, fontSize: u(size * 0.044), lineHeight: 1.6 }}>
          <div style={{ width: `${ease("glide", (seconds - 0.8) / 0.5) * 100}%`, height: u(2.5), background: paint, marginLeft: right ? 0 : "auto", marginBottom: u(14) }} />
          <div style={{ fontWeight: 700, fontSize: u(size * 0.058), whiteSpace: "nowrap" }}>{title.slice(0, Math.floor(Math.max(0, seconds - 0.9) * 26))}</div>
          {list.map((line, i) => <div key={i} style={{ whiteSpace: "nowrap", minHeight: "1.6em", color: textIn("#fff"), opacity: 0.92 }}>{line.slice(0, Math.floor(Math.max(0, seconds - 1.2 - i * 0.25) * 34))}</div>)}
        </div>
      </div>
    );
  },
});

export const pointerLabel = define({
  name: "Pointer label",
  category: "Accents",
  seconds: 4.5,
  layout: "free",
  fields: {
    text: field.text("Label", "This is the original", { max: 50 }),
    detail: field.text("Detail", "Recorded in one take", { max: 80 }),
    angle: field.number("Line goes to", -38, -180, 180, 1, "°"),
    reach: field.number("Line length", 190, 40, 700, 5),
    flat: field.number("Flat part", 130, 0, 600, 5),
    size: field.number("Text size", 54, 24, 120, 1),
    boxed: field.toggle("Box behind the words", true),
    dot: field.choice("Point", "pulse", [["pulse", "Pulsing dot"], ["ring", "Ring"], ["cross", "Cross"]]),
    color: field.color("Colour", "accent"),
  },
  Component: ({ text, detail, angle, reach: long, flat: level, size: large, boxed, dot, color }) => {
    const { seconds, exit, u, palette, heading, body, portrait, textIn } = useGraphic();
    const paint = bright(tone(palette, color), 0.66);
    // A tall frame has little room beside the point, so everything next to it is closer and smaller.
    const [reach, flat, size] = portrait ? [long * 0.62, level * 0.5, large * 0.74] : [long, level, large];
    const a = (angle * Math.PI) / 180;
    const right = Math.cos(a) >= -0.001;
    const [ex, ey] = [Math.cos(a) * reach, Math.sin(a) * reach];
    const fx = ex + (right ? flat : -flat);
    const land = ease("back", seconds / 0.45);
    const line = ease("glide", (seconds - 0.25) / 0.6) * (1 - ease("ease_in", exit));
    const words = ease("swift", (seconds - 0.65) / 0.6);
    const beat = (seconds * 0.9) % 1;
    return (
      // The point itself is what sits where the graphic is placed.
      <div style={{ position: "relative", width: u(30), height: u(30) }}>
        <svg viewBox="-15 -15 30 30" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
          <path d={`M0 0L${ex.toFixed(1)} ${ey.toFixed(1)}H${fx.toFixed(1)}`} fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth={9} strokeLinejoin="round" pathLength={1} strokeDasharray={`${line} 1`} opacity={line > 0 ? 1 : 0} />
          <path d={`M0 0L${ex.toFixed(1)} ${ey.toFixed(1)}H${fx.toFixed(1)}`} fill="none" stroke={paint} strokeWidth={4.5} strokeLinejoin="round" pathLength={1} strokeDasharray={`${line} 1`} opacity={line > 0 ? 1 : 0} />
          <g transform={`scale(${(Math.max(0, land) * (1 - exit)).toFixed(3)})`}>
            {dot === "pulse" ? <><circle r={12 + beat * 34} fill="none" stroke={paint} strokeWidth={3} opacity={1 - beat} /><circle r={15} fill="#fff" /><circle r={9.5} fill={paint} /></> : dot === "ring" ? <><circle r={34 + Math.sin(seconds * 4) * 2} fill="none" stroke={paint} strokeWidth={6} /><circle r={5} fill={paint} /></> : <path d="M-22 0H22M0 -22V22" stroke={paint} strokeWidth={7} strokeLinecap="round" transform={`rotate(${((1 - land) * 90).toFixed(1)})`} />}
          </g>
        </svg>
        <div style={{ position: "absolute", top: u(15 + ey), [right ? "left" : "right"]: u(15 + Math.abs(fx) * (right === fx >= 0 ? 1 : -1) + 16), transform: `translateY(-50%) translateX(${u((1 - words) * (right ? -36 : 36))}px)`, opacity: clamp01(words * 1.6) * (1 - exit), textAlign: right ? "left" : "right", width: "max-content", maxWidth: u(portrait ? 400 : 860), ...(boxed ? { background: "rgba(9,10,13,0.86)", padding: `${u(size * 0.3)}px ${u(size * 0.5)}px ${u(size * 0.34)}px`, borderRadius: u(size * 0.26), boxShadow: `0 ${u(14)}px ${u(44)}px rgba(0,0,0,0.4)`, [right ? "borderLeft" : "borderRight"]: `${u(6)}px solid ${paint}` } : { textShadow: `0 ${u(2)}px ${u(18)}px rgba(0,0,0,0.8)` }) }}>
          <div style={{ ...heading, color: textIn("#fff"), fontSize: u(size), lineHeight: 1.1, textTransform: "none", textWrap: "balance" }}>{text}</div>
          {detail ? <div style={{ ...body, color: textIn("rgba(255,255,255,0.78)"), fontSize: u(size * 0.54), marginTop: u(size * 0.12) }}>{detail}</div> : null}
        </div>
      </div>
    );
  },
});

export const filmLeader = define({
  name: "Film countdown",
  category: "Camera",
  seconds: 5,
  layout: "fill",
  fields: {
    from: field.number("Counts from", 5, 1, 9, 1),
    word: field.text("Instead of zero", "", { max: 10 }),
    ground: field.color("Film", "#C9C2B4"),
    ink: field.color("Lines", "#17140F"),
    age: field.number("Wear", 0.6, 0, 1, 0.05),
    cover: field.number("Cover the video", 1, 0.2, 1, 0.01),
  },
  Component: ({ from, word, ground, ink, age, cover }) => {
    const { seconds, length, u, palette, width, height } = useGraphic();
    const dark = tone(palette, ink);
    const every = length / (from + (word ? 1 : 0));
    const at = Math.min(from + (word ? 0 : -1), Math.floor(seconds / every));
    const left = from - at;
    const part = clamp01(seconds / every - at);
    const step = Math.floor(seconds * 14);
    const [jx, jy] = [(hash(step) - 0.5) * age * 9, (hash(step + 3) - 0.5) * age * 13];
    const [W, H] = [1000 * (width / height), 1000];
    const sweep = part * Math.PI * 2 - Math.PI / 2;
    const far = 1300;
    const [cx, cy] = [W / 2, H / 2];
    const near = Math.min(1, W / 860);
    const flicker = 1 - age * 0.12 * hash(step + 9);
    return (
      <div style={{ ...FRAME, opacity: cover }}>
        <div style={{ position: "absolute", inset: u(-20), transform: `translate(${u(jx)}px, ${u(jy)}px)`, filter: `brightness(${flicker.toFixed(3)})` }}>
          <svg viewBox={`0 0 ${W.toFixed(0)} ${H}`} preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: "100%", display: "block" }}>
            <rect width={W} height={H} fill={tone(palette, ground)} />
            {left > 0 ? <path d={`M${cx} ${cy}V${cy - far}A${far} ${far} 0 ${part > 0.5 ? 1 : 0} 1 ${(cx + Math.cos(sweep) * far).toFixed(1)} ${(cy + Math.sin(sweep) * far).toFixed(1)}Z`} fill={dark} opacity={0.2} /> : null}
            <path d={`M0 ${cy}H${W}M${cx} 0V${H}`} stroke={dark} strokeWidth={5} opacity={0.75} />
            {left > 0 ? <line x1={cx} y1={cy} x2={cx + Math.cos(sweep) * far} y2={cy + Math.sin(sweep) * far} stroke={dark} strokeWidth={5} /> : null}
            <circle cx={cx} cy={cy} r={390 * near} fill="none" stroke={dark} strokeWidth={9 * near} /><circle cx={cx} cy={cy} r={340 * near} fill="none" stroke={dark} strokeWidth={9} />
            <text x={cx} y={cy + (left > 0 ? 182 : 82) * near} textAnchor="middle" fill={dark} style={{ ...typeface("archivo-black", 400), fontSize: (left > 0 ? 520 : Math.min(300, 1100 / Math.max(2, word.length))) * near }}>{left > 0 ? left : word}</text>
            {Array.from({ length: Math.round(age * 9) }, (_, i) => { const s = step * 13 + i * 7; return hash(s) > 0.5 ? <circle key={i} cx={hash(s + 1) * W} cy={hash(s + 2) * H} r={2 + hash(s + 3) * 7} fill={dark} opacity={0.75} /> : null; })}
            {Array.from({ length: Math.round(age * 4) }, (_, i) => { const s = Math.floor(seconds * 3) * 5 + i; return hash(s) > 0.35 ? <line key={i} x1={hash(s + 1) * W + wander(seconds * 3, i) * 6} x2={hash(s + 1) * W + 4} y1={0} y2={H} stroke={hash(s + 2) > 0.5 ? "#fff" : dark} strokeWidth={1.8} opacity={0.5} /> : null; })}
          </svg>
        </div>
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 50%, transparent 50%, rgba(30,20,8,0.55) 120%)" }} />
      </div>
    );
  },
});
