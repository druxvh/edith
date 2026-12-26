import { ease } from "../../lib/edl/animate";
import { define, field } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useGraphic, useSurface } from "./kit";
import { Art, fit, hue, mix, written } from "./material";

/** The people watching: how many there are, and what they say. */

export const milestone = define({
  name: "Milestone",
  category: "Social",
  seconds: 5,
  layout: "free",
  fields: {
    before: field.text("Above", "Thank you", { max: 40 }),
    value: field.number("Number", 100000, 1, 1000000000, 1),
    from: field.number("Counts from", 98500, 0, 1000000000, 1),
    after: field.text("Below", "subscribers", { max: 40 }),
    faces: field.toggle("Faces", true),
    burst: field.toggle("Confetti", true),
    size: field.number("Size", 230, 80, 420, 5),
    color: field.color("Colour", "accent"),
  },
  Component: ({ before, value, from, after, faces, burst, size, color }) => {
    const { seconds, exit, u, palette, heading, body, numeric, portrait, textIn } = useGraphic();
    const paint = tone(palette, color);
    const t = ease("swift", (seconds - 0.25) / 1.7);
    const now = Math.round(from + (value - from) * t);
    const land = Math.max(0, seconds - 1.55);
    const kick = Math.exp(-land * 7) * (land > 0 ? 1 : 0);
    const text = written(now);
    const em = Math.min(size, (portrait ? 940 : 1700) / (text.length * 0.6));
    return (
      <div style={{ position: "relative", textAlign: "center", opacity: 1 - exit, textShadow: `0 ${u(4)}px ${u(34)}px rgba(0,0,0,0.6)` }}>
        {burst && land > 0 ? <svg viewBox="-500 -500 1000 1000" style={{ position: "absolute", left: "50%", top: "50%", width: u(1500), height: u(1500), margin: `${u(-750)}px 0 0 ${u(-750)}px`, overflow: "visible" }}>{Array.from({ length: 90 }, (_, i) => {
          const a = hash(i * 3) * Math.PI * 2;
          const far = (1 - Math.exp(-land * 2.6)) * (190 + hash(i * 7) * 420);
          const [x, y] = [Math.cos(a) * far * 1.25, Math.sin(a) * far * 0.72 + land * land * 95];
          const wide = Math.cos(land * (6 + hash(i) * 8) + i);
          return <rect key={i} x={-7} y={-11} width={14} height={22} rx={2} fill={[paint, hue(paint, 70), "#fff", "#FFD34D"][i % 4]} opacity={clamp01(2.6 - land)} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(hash(i * 5) * 360 + land * 200).toFixed(0)}) scale(${wide.toFixed(2)} 1)`} />;
        })}</svg> : null}
        {before ? <div style={{ ...body, position: "relative", color: textIn("#fff"), fontSize: u(em * 0.24), fontWeight: 600, opacity: ease("ease_out", seconds / 0.5) }}>{before}</div> : null}
        <div style={{ ...numeric, position: "relative", color: textIn("#fff"), fontSize: u(em), lineHeight: 1.02, transform: `scale(${(0.8 + ease("back", seconds / 0.6) * 0.2 + kick * 0.09).toFixed(4)})`, backgroundImage: `linear-gradient(180deg, #ffffff 30%, ${mix(paint, "#ffffff", 0.35)})`, WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent", filter: `drop-shadow(0 ${u(4)}px ${u(24)}px rgba(0,0,0,0.5))`, textShadow: "none" }}>{text}</div>
        {after ? <div style={{ ...heading, position: "relative", color: textIn("#fff"), fontSize: u(em * 0.32), lineHeight: 1.15, textTransform: "none", opacity: ease("ease_out", (seconds - 0.2) / 0.5) }}>{after}</div> : null}
        {faces ? <div style={{ position: "relative", display: "flex", justifyContent: "center", marginTop: u(em * 0.2) }}>{Array.from({ length: 9 }, (_, i) => { const s = ease("back", (seconds - 0.7 - i * 0.08) / 0.4); return <span key={i} style={{ width: u(em * 0.3), height: u(em * 0.3), marginLeft: i === 0 ? 0 : u(em * -0.08), borderRadius: "50%", overflow: "hidden", border: `${u(5)}px solid #fff`, boxSizing: "border-box", transform: `scale(${Math.max(0, s).toFixed(3)})`, boxShadow: `0 ${u(6)}px ${u(20)}px rgba(0,0,0,0.4)` }}><svg viewBox="0 0 40 40" style={{ display: "block", width: "100%", height: "100%", background: hue(paint, i * 37) }}><circle cx={20} cy={16} r={7.5} fill="#fff" opacity={0.92} /><path d="M4 42a16 16 0 0 1 32 0Z" fill="#fff" opacity={0.92} /></svg></span>; })}</div> : null}
      </div>
    );
  },
});

export const comment = define({
  name: "Comment",
  category: "Social",
  seconds: 5.5,
  layout: "free",
  fields: {
    name: field.text("Name", "@quietlistener", { max: 40 }),
    text: field.text("Comment", "I paused this three times just to think. Please never make it shorter.", { long: true, max: 320 }),
    marks: field.text("Highlight", "never make it shorter", { max: 120 }),
    likes: field.number("Likes", 2400, 0, 10000000, 1),
    image: field.image("Face"),
    heart: field.toggle("Liked by you", true),
    width: field.number("Width", 1080, 440, 1600, 10),
    color: field.color("Colour", "accent"),
  },
  Component: ({ name, text, marks: phrase, likes, image, heart, width, color }) => {
    const { seconds, exit, u, palette, heading, body, numeric, portrait } = useGraphic();
    const surface = useSurface();
    const paint = tone(palette, color);
    const born = ease("swift", seconds / 0.8);
    const at = text.toLowerCase().indexOf(phrase.trim().toLowerCase());
    const parts = phrase.trim() && at !== -1 ? [text.slice(0, at), text.slice(at, at + phrase.trim().length), text.slice(at + phrase.trim().length)] : [text, "", ""];
    const mark = ease("glide", (seconds - 1.1) / 0.8);
    const liked = heart ? ease("back", (seconds - 2.1) / 0.45) : 0;
    const count = Math.round(likes * ease("ease_out", (seconds - 0.4) / 1.1)) + (heart && seconds > 2.1 ? 1 : 0);
    return (
      <div style={{ ...surface, display: "flex", gap: u(30), width: u(fit(width, portrait)), boxSizing: "border-box", padding: `${u(40)}px ${u(44)}px`, opacity: clamp01(born * 2) * (1 - exit), transform: `translateY(${u((1 - born) * 100)}px) rotate(${((1 - born) * -3).toFixed(2)}deg)` }}>
        <span style={{ width: u(104), height: u(104), flexShrink: 0, borderRadius: "50%", overflow: "hidden", display: "grid", placeItems: "center", background: `linear-gradient(140deg, ${hue(paint, 40)}, ${paint})`, color: inkOn(palette, color) }}>{image ? <Art src={image} colors={[paint, paint, paint]} /> : <span style={{ ...heading, color: "inherit", fontSize: u(52), lineHeight: 1 }}>{name.replace("@", "").charAt(0).toUpperCase()}</span>}</span>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...heading, fontSize: u(34), lineHeight: 1.2, textTransform: "none" }}>{name}</div>
          <div style={{ ...body, color: palette.text, fontSize: u(42), lineHeight: 1.36, marginTop: u(14) }}>{parts[0]}{parts[1] ? <span style={{ backgroundImage: `linear-gradient(${alpha(paint, 0.42)}, ${alpha(paint, 0.42)})`, backgroundRepeat: "no-repeat", backgroundSize: `${(mark * 100).toFixed(1)}% 100%`, borderRadius: u(6), boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>{parts[1]}</span> : null}{parts[2]}</div>
          <div style={{ display: "flex", alignItems: "center", gap: u(14), marginTop: u(26) }}>
            <svg viewBox="0 0 24 24" style={{ width: u(44), overflow: "visible", transform: `scale(${(1 + Math.sin(clamp01((seconds - 2.1) / 0.4) * Math.PI) * 0.35 * (heart ? 1 : 0)).toFixed(3)})` }}>
              <path d="M12 20.5C5.5 16 2.8 12.6 2.8 8.9A4.9 4.9 0 0 1 12 6.5A4.9 4.9 0 0 1 21.2 8.9C21.2 12.6 18.5 16 12 20.5Z" fill={liked > 0 ? "#FF3B5C" : "none"} stroke={liked > 0 ? "#FF3B5C" : palette.mutedText} strokeWidth={1.9} />
              {heart && seconds > 2.1 && seconds < 2.8 ? Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; const s = ease("ease_out", (seconds - 2.1) / 0.6); return <circle key={i} cx={12 + Math.cos(a) * (8 + s * 13)} cy={13 + Math.sin(a) * (8 + s * 13)} r={1.7 * (1 - s)} fill="#FF3B5C" />; }) : null}
            </svg>
            <span style={{ ...numeric, color: palette.mutedText, fontSize: u(34) }}>{written(count)}</span>
          </div>
        </div>
      </div>
    );
  },
});
