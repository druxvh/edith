import { ease } from "../../lib/edl/animate";
import { typeface } from "../typefaces";
import { define, field } from "./define";
import { iconFor } from "./icons";
import { alpha, clamp01, hash, inkOn, tone, useGraphic, useLevels } from "./kit";
import { Art, fit, glassInk, hue, LitEdge, mix, Pane, TINTS } from "./material";

/** Interface pieces in clear glass. They keep their own material in every look, and take its accent and type. */

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export const glassPanel = define({
  name: "Glass panel",
  category: "Glass",
  seconds: 5,
  layout: "free",
  sheet: true,
  fields: {
    title: field.text("Title", "The part nobody tells you", { max: 80 }),
    text: field.text("Text", "Most of the work happens before anyone presses record.", { long: true, max: 220 }),
    icon: field.icon("Icon", "sparkles"),
    showIcon: field.toggle("Icon", true),
    tint: field.choice("Glass", "clear", TINTS),
    width: field.number("Width", 860, 360, 1700, 10),
    radius: field.number("Corners", 56, 0, 140, 2),
    color: field.color("Icon colour", "accent"),
  },
  Component: ({ title, text, icon, showIcon, tint, width, radius, color }) => {
    const { pop, ramp, exit, u, palette, heading, body, portrait, textIn } = useGraphic();
    const { ink, soft } = glassInk(tint, textIn);
    const Icon = iconFor(icon);
    const enter = pop(0, { damping: 18, stiffness: 120 });
    const line = (delay: number) => {
      const t = ramp(delay, delay + 0.6, "swift");
      return { opacity: t, transform: `translateY(${u((1 - t) * 26)}px)`, filter: t < 1 ? `blur(${u((1 - t) * 10)}px)` : undefined };
    };
    return (
      <Pane tint={tint} radius={radius} sweep={ramp(0.35, 1.7, "smooth")} style={{ width: u(fit(width, portrait)), padding: `${u(46)}px ${u(52)}px ${u(50)}px`, opacity: clamp01(enter * 2) * (1 - exit), transform: `translateY(${u((1 - enter) * 70 + exit * 30)}px) scale(${0.92 + enter * 0.08 - exit * 0.04})` }}>
        {showIcon ? (
          <span style={{ display: "grid", placeItems: "center", width: u(84), height: u(84), borderRadius: u(26), marginBottom: u(30), color: inkOn(palette, color), background: `linear-gradient(160deg, ${mix(tone(palette, color), "#ffffff", 0.3)}, ${tone(palette, color)})`, boxShadow: `0 ${u(10)}px ${u(30)}px ${alpha(tone(palette, color), 0.45)}, inset 0 ${u(2)}px 0 rgba(255,255,255,0.5)`, transform: `scale(${pop(0.18, { damping: 12, stiffness: 180 })})` }}>
            <Icon size={u(44)} strokeWidth={2.2} />
          </span>
        ) : null}
        <div style={{ ...heading, color: ink, fontSize: u(66), lineHeight: 1.06, ...line(0.15) }}>{title}</div>
        {text ? <div style={{ ...body, color: soft, fontSize: u(34), lineHeight: 1.4, marginTop: u(20), ...line(0.28) }}>{text}</div> : null}
      </Pane>
    );
  },
});

export const liveIsland = define({
  name: "Live pill",
  category: "Glass",
  seconds: 4.5,
  layout: "free",
  fields: {
    title: field.text("Title", "New episode is out", { max: 40 }),
    text: field.text("Text", "Tap to listen", { max: 40 }),
    icon: field.icon("Icon", "mic"),
    meter: field.choice("At the end", "bars", [["bars", "Sound"], ["ring", "Progress"], ["none", "Nothing"]]),
    color: field.color("Colour", "accent"),
    ground: field.color("Pill", "black"),
  },
  Component: ({ title, text, icon, meter, color, ground }) => {
    const { seconds, length, u, palette, ramp, heading, body, portrait, textIn } = useGraphic();
    const level = useLevels();
    // A drop, then a pill, then the whole message, and the same way back.
    const closing = ease("glide", (seconds - (length - 0.75)) / 0.6);
    const open = Math.min(ease("spring", (seconds - 0.45) / 0.75), 1.06) * (1 - closing);
    const born = ease("spring", seconds / 0.5) * (1 - ease("ease_in", (seconds - (length - 0.2)) / 0.2));
    const inside = ramp(0.75, 1.15, "swift") * (1 - ease("ease_out", (seconds - (length - 0.85)) / 0.25));
    const wide = fit(780, portrait, 940);
    const paint = tone(palette, color);
    const Icon = iconFor(icon);
    const ink = textIn(ground === "black" ? "#FFFFFF" : inkOn(palette, ground));
    return (
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: u(26), boxSizing: "border-box", width: u(150 + (wide - 150) * open), height: u(74 + 78 * open), padding: `0 ${u(26 + 8 * open)}px`, borderRadius: u(80), background: tone(palette, ground), boxShadow: `0 ${u(26)}px ${u(70)}px rgba(0,0,0,0.5), inset 0 0 0 ${u(1.5)}px ${alpha(ink, 0.12)}`, overflow: "hidden", transform: `scale(${Math.max(0, born)})` }}>
        <span style={{ display: "grid", placeItems: "center", flexShrink: 0, width: u(98), height: u(98), borderRadius: "50%", background: `linear-gradient(150deg, ${mix(paint, "#ffffff", 0.25)}, ${hue(paint, 34)})`, color: inkOn(palette, color), transform: `scale(${0.4 + inside * 0.6}) rotate(${(1 - inside) * -50}deg)`, opacity: inside }}><Icon size={u(50)} strokeWidth={2.2} /></span>
        <span style={{ minWidth: 0, flex: 1, opacity: inside, transform: `translateX(${u((1 - inside) * 40)}px)`, filter: inside < 1 ? `blur(${u((1 - inside) * 12)}px)` : undefined }}>
          <span style={{ ...heading, display: "block", color: ink, fontSize: u(42), lineHeight: 1.1, whiteSpace: "nowrap", textTransform: "none", letterSpacing: "-0.02em" }}>{title}</span>
          {text ? <span style={{ ...body, display: "block", color: alpha(ink, 0.62), fontSize: u(28), lineHeight: 1.3, whiteSpace: "nowrap" }}>{text}</span> : null}
        </span>
        {meter === "bars" ? (
          <span style={{ display: "flex", alignItems: "center", gap: u(7), height: u(64), marginRight: u(14), opacity: inside }}>
            {[0.6, 1, 0.75, 0.9, 0.5].map((share, i) => <span key={i} style={{ width: u(8), height: `${(14 + clamp01(level(-i * 2) * share * 1.25) * 86).toFixed(1)}%`, borderRadius: u(8), background: paint }} />)}
          </span>
        ) : meter === "ring" ? (
          <svg viewBox="0 0 64 64" style={{ width: u(70), height: u(70), marginRight: u(10), flexShrink: 0, opacity: inside, transform: "rotate(-90deg)" }}>
            <circle cx={32} cy={32} r={26} fill="none" stroke={alpha(ink, 0.16)} strokeWidth={7} />
            <circle cx={32} cy={32} r={26} fill="none" stroke={paint} strokeWidth={7} strokeLinecap="round" pathLength={1} strokeDasharray={`${clamp01((seconds - 0.8) / Math.max(0.5, length - 1.9))} 2`} />
          </svg>
        ) : null}
      </div>
    );
  },
});

export const glassName = define({
  name: "Glass name tag",
  category: "Glass",
  seconds: 5,
  layout: "free",
  sheet: true,
  fields: {
    name: field.text("Name", "Maya Ellison", { max: 40 }),
    role: field.text("Role", "Host and founder", { max: 60 }),
    image: field.image("Portrait"),
    tint: field.choice("Glass", "clear", TINTS),
    color: field.color("Colour", "accent"),
  },
  Component: ({ name, role, image, tint, color }) => {
    const { pop, ramp, exit, u, palette, heading, body, textIn } = useGraphic();
    const { ink, soft } = glassInk(tint, textIn);
    const paint = tone(palette, color);
    const dot = pop(0, { damping: 13, stiffness: 190 });
    const open = ramp(0.28, 0.95, "glide") * (1 - ease("ease_in", exit));
    const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("");
    const words = (delay: number) => {
      const t = ramp(delay, delay + 0.55, "swift");
      return { display: "block", whiteSpace: "nowrap" as const, opacity: t, transform: `translateX(${u((1 - t) * -34)}px)`, filter: t < 1 ? `blur(${u((1 - t) * 8)}px)` : undefined };
    };
    return (
      <Pane tint={tint} radius={90} sweep={ramp(0.8, 2, "smooth")} style={{ display: "flex", alignItems: "center", padding: u(16), transform: `scale(${dot * (1 - exit * 0.3)})`, opacity: 1 - ease("ease_in", exit) }}>
        <span style={{ display: "grid", placeItems: "center", overflow: "hidden", flexShrink: 0, width: u(124), height: u(124), borderRadius: "50%", background: `linear-gradient(150deg, ${mix(paint, "#ffffff", 0.3)}, ${hue(paint, 38)})`, color: inkOn(palette, color), ...typeface("geist", 600), fontSize: u(46), boxShadow: `inset 0 ${u(2)}px 0 rgba(255,255,255,0.5)` }}>
          {image ? <Art src={image} colors={[paint, paint, paint]} /> : letters}
        </span>
        <span style={{ display: "grid", gridTemplateColumns: `${open.toFixed(4)}fr`, overflow: "hidden" }}>
          <span style={{ minWidth: 0, overflow: "hidden", padding: `${u(6)}px 0` }}>
            <span style={{ display: "block", padding: `0 ${u(46)}px 0 ${u(28)}px`, width: "max-content" }}>
              <span style={{ ...heading, color: ink, fontSize: u(54), lineHeight: 1.12, ...words(0.42) }}>{name}</span>
              {role ? <span style={{ ...body, color: soft, fontSize: u(30), lineHeight: 1.3, ...words(0.52) }}>{role}</span> : null}
            </span>
          </span>
        </span>
      </Pane>
    );
  },
});

export const voiceNote = define({
  name: "Voice note",
  category: "Glass",
  seconds: 6,
  layout: "free",
  sheet: true,
  fields: {
    name: field.text("From", "Voice note", { max: 40 }),
    duration: field.number("Shown length", 42, 1, 3599, 1, "s"),
    tint: field.choice("Glass", "clear", TINTS),
    color: field.color("Colour", "accent"),
  },
  Component: ({ name, duration, tint, color }) => {
    const { pop, exit, u, palette, body, progress, portrait, textIn } = useGraphic();
    const level = useLevels();
    const { ink, soft } = glassInk(tint, textIn);
    const paint = tone(palette, color);
    const enter = pop(0, { damping: 16, stiffness: 140 });
    const bars = portrait ? 38 : 46;
    const now = clamp01(level(0) * 1.2);
    return (
      <Pane tint={tint} radius={90} style={{ display: "flex", alignItems: "center", gap: u(30), width: u(fit(980, portrait)), padding: `${u(24)}px ${u(44)}px ${u(24)}px ${u(24)}px`, opacity: clamp01(enter * 2) * (1 - exit), transform: `translateY(${u((1 - enter) * 60)}px) scale(${0.86 + enter * 0.14 - exit * 0.06})` }}>
        <span style={{ position: "relative", display: "grid", placeItems: "center", flexShrink: 0, width: u(112), height: u(112), borderRadius: "50%", background: `linear-gradient(150deg, ${mix(paint, "#ffffff", 0.28)}, ${paint})`, color: inkOn(palette, color), boxShadow: `0 0 0 ${u(6 + now * 20)}px ${alpha(paint, 0.2)}, inset 0 ${u(2)}px 0 rgba(255,255,255,0.5)` }}>
          <span style={{ display: "flex", gap: u(11) }}>{[0, 1].map((i) => <span key={i} style={{ width: u(12), height: u(42), borderRadius: u(4), background: "currentColor" }} />)}</span>
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "flex", justifyContent: "space-between", ...body, fontSize: u(28), lineHeight: 1.2, color: soft }}>
            <span style={{ color: ink, fontWeight: 600 }}>{name}</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{clock(progress * duration)}</span>
          </span>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: u(84), marginTop: u(6) }}>
            {Array.from({ length: bars }, (_, i) => {
              const at = i / (bars - 1);
              const said = at <= progress;
              const near = Math.exp(-(((at - progress) * bars) ** 2) / 5);
              const tall = 0.16 + (0.35 + 0.65 * Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.21))) * (0.35 + hash(i * 3.3) * 0.65);
              const grow = ease("spring", clamp01((enter * 1.6 - at) * 2));
              return <span key={i} style={{ width: u(portrait ? 8 : 9), height: `${(clamp01(tall * 0.82 + near * now * 0.6) * grow * 100).toFixed(1)}%`, minHeight: u(8), borderRadius: u(8), background: said ? (near > 0.2 ? mix(paint, "#ffffff", near * 0.6) : paint) : alpha(ink, 0.34) }} />;
            })}
          </span>
        </span>
      </Pane>
    );
  },
});

export const nowPlaying = define({
  name: "Now playing",
  category: "Glass",
  seconds: 6,
  layout: "free",
  sheet: true,
  fields: {
    title: field.text("Title", "The long way round", { max: 60 }),
    artist: field.text("By", "Episode 48", { max: 60 }),
    image: field.image("Cover"),
    duration: field.number("Shown length", 214, 5, 35999, 1, "s"),
    from: field.number("Starts at", 48, 0, 35000, 1, "s"),
    tint: field.choice("Glass", "dark", TINTS),
    color: field.color("Colour", "accent"),
  },
  Component: ({ title, artist, image, duration, from, tint, color }) => {
    const { pop, exit, u, palette, seconds, heading, body, portrait, ramp, textIn } = useGraphic();
    const { ink, soft } = glassInk(tint, textIn);
    const paint = tone(palette, color);
    const enter = pop(0, { damping: 18, stiffness: 120 });
    const at = Math.min(duration, from + seconds);
    const share = clamp01(at / duration) * ramp(0.2, 1.1, "glide");
    const cover = pop(0.1, { damping: 14, stiffness: 140 });
    return (
      <Pane tint={tint} radius={60} sweep={ramp(0.5, 1.9, "smooth")} style={{ display: "flex", gap: u(40), alignItems: "center", width: u(fit(1000, portrait)), padding: u(34), opacity: clamp01(enter * 2) * (1 - exit), transform: `perspective(${u(1800)}px) rotateX(${(1 - enter) * 28}deg) translateY(${u((1 - enter) * 90 + exit * 30)}px)` }}>
        <span style={{ position: "relative", flexShrink: 0, width: u(236), height: u(236), borderRadius: u(34), overflow: "hidden", boxShadow: `0 ${u(18)}px ${u(50)}px ${alpha(paint, 0.4)}`, transform: `scale(${0.7 + cover * 0.3}) rotate(${(1 - cover) * -12}deg)` }}><Art src={image} colors={[paint, hue(paint, 60), hue(paint, 110)]} seed={4} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ ...heading, display: "block", color: ink, fontSize: u(50), lineHeight: 1.1 }}>{title}</span>
          <span style={{ ...body, display: "block", color: soft, fontSize: u(31), marginTop: u(8) }}>{artist}</span>
          <span style={{ position: "relative", display: "block", height: u(12), borderRadius: u(12), background: alpha(ink, 0.2), marginTop: u(34) }}>
            <span style={{ position: "absolute", inset: 0, width: `${share * 100}%`, borderRadius: u(12), background: ink }} />
            <span style={{ position: "absolute", left: `${share * 100}%`, top: "50%", width: u(28), height: u(28), margin: `${u(-14)}px 0 0 ${u(-14)}px`, borderRadius: "50%", background: ink, boxShadow: `0 ${u(4)}px ${u(12)}px rgba(0,0,0,0.3)` }} />
          </span>
          <span style={{ ...body, display: "flex", justifyContent: "space-between", color: soft, fontSize: u(25), marginTop: u(16), fontVariantNumeric: "tabular-nums" }}><span>{clock(at)}</span><span>-{clock(duration - at)}</span></span>
        </span>
      </Pane>
    );
  },
});

export const aiPrompt = define({
  name: "AI prompt",
  category: "Glass",
  seconds: 7,
  layout: "free",
  fields: {
    text: field.text("Question", "Why do people stop listening after a minute?", { long: true, max: 160 }),
    answer: field.text("Answer", "Because nothing has changed yet. Give them a new picture, a new question or a new voice.", { long: true, max: 260 }),
    pace: field.number("Letters a second", 26, 8, 80, 1),
    mode: field.choice("Mode", "dark", [["dark", "Dark"], ["light", "Light"]]),
    color: field.color("Glow", "accent"),
    width: field.number("Width", 1120, 500, 1700, 10),
  },
  Component: ({ text, answer, pace, mode, color, width }) => {
    const { pop, exit, ramp, u, palette, seconds, portrait, textIn } = useGraphic();
    const dark = mode === "dark";
    const [letters, faint, page] = dark ? ["#F4F5F8", "rgba(226,230,240,0.62)", "#101217"] : ["#111319", "rgba(24,28,38,0.6)", "#FFFFFF"];
    const [ink, soft] = [textIn(letters), textIn(faint)];
    const paint = tone(palette, color);
    const enter = pop(0, { damping: 18, stiffness: 130 });
    const start = 0.5;
    const count = Math.floor(clamp01((seconds - start) * pace / Math.max(1, text.length)) * text.length);
    const sent = start + text.length / pace + 0.25;
    const thinking = seconds > sent && seconds < sent + 0.7;
    const answering = ramp(sent + 0.7, sent + 0.75);
    const words = answer.split(/\s+/).filter(Boolean);
    const open = answer ? ramp(sent + 0.05, sent + 0.6, "glide") : 0;
    const press = Math.max(0, 1 - Math.abs(seconds - sent) / 0.12);
    const turn = (seconds * 130) % 360;
    const beam = `conic-gradient(from ${turn.toFixed(1)}deg, transparent, ${paint} 12%, ${hue(paint, 60)} 22%, ${hue(paint, 130)} 30%, transparent 44%, transparent 56%, ${hue(paint, -50)} 70%, ${paint} 80%, transparent 92%)`;
    const type = typeface("geist", 500);
    return (
      <div style={{ position: "relative", boxSizing: "border-box", width: u(fit(width, portrait)), borderRadius: u(50), background: page, padding: `${u(42)}px ${u(46)}px ${u(36)}px`, boxShadow: `0 ${u(40)}px ${u(110)}px rgba(0,0,0,0.5)`, opacity: clamp01(enter * 2) * (1 - exit), transform: `translateY(${u((1 - enter) * 80 + exit * 24)}px) scale(${0.94 + enter * 0.06})` }}>
        <LitEdge size={u(10)} glow={u(22)} inset={u(-6)} paint={beam} opacity={0.85} />
        <LitEdge size={u(3.5)} inset={u(-3)} paint={beam} />
        <div style={{ position: "relative", ...type, color: ink, fontSize: u(46), lineHeight: 1.28, letterSpacing: "-0.02em", minHeight: "1.28em" }}>
          {text.slice(0, count)}
          <span style={{ display: "inline-block", width: u(4), height: "1em", marginBottom: "-0.16em", marginLeft: u(3), borderRadius: u(4), background: paint, opacity: seconds < sent && (count < text.length || Math.floor(seconds * 2) % 2 === 0) ? 1 : 0 }} />
          <span style={{ opacity: 0 }}>{text.slice(count)}</span>
        </div>
        {answer ? (
          <div style={{ position: "relative", display: "grid", gridTemplateRows: `${open}fr` }}>
            <div style={{ overflow: "hidden", minHeight: 0 }}>
              <div style={{ position: "relative", borderTop: `${u(1.5)}px solid ${alpha(ink, 0.12)}`, marginTop: u(30), paddingTop: u(28), ...type, fontWeight: 400, color: ink, fontSize: u(36), lineHeight: 1.42 }}>
                {thinking ? <span style={{ position: "absolute", display: "flex", gap: u(12), marginTop: u(16) }}>{[0, 1, 2].map((i) => <span key={i} style={{ width: u(16), height: u(16), borderRadius: "50%", background: paint, opacity: 0.35 + 0.65 * Math.max(0, Math.sin(seconds * 11 - i * 0.9)) }} />)}</span> : null}
                {words.map((word, i) => {
                  const t = answering === 0 ? 0 : ramp(sent + 0.72 + i * 0.055, sent + 1.12 + i * 0.055);
                  return <span key={i} style={{ opacity: t, color: t < 1 ? mix(paint, ink, t) : ink, filter: t < 1 ? `blur(${u((1 - t) * 7)}px)` : undefined, display: "inline-block", whiteSpace: "pre" }}>{word}{" "}</span>;
                })}
              </div>
            </div>
          </div>
        ) : null}
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: u(16), marginTop: u(28) }}>
          {["plus", "globe", "mic"].map((name) => {
            const Icon = iconFor(name === "plus" ? "sparkles" : name);
            return <span key={name} style={{ display: "grid", placeItems: "center", width: u(62), height: u(62), borderRadius: "50%", boxShadow: `inset 0 0 0 ${u(1.5)}px ${alpha(ink, 0.16)}`, color: soft }}><Icon size={u(30)} strokeWidth={2} /></span>;
          })}
          <span style={{ flex: 1 }} />
          <span style={{ display: "grid", placeItems: "center", width: u(76), height: u(76), borderRadius: "50%", background: count > 0 ? ink : alpha(ink, 0.2), color: page, transform: `scale(${1 - press * 0.16})` }}>
            <svg viewBox="0 0 24 24" width={u(36)} height={u(36)} fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" /></svg>
          </span>
        </div>
      </div>
    );
  },
});
