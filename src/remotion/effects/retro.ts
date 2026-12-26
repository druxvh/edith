import type { CSSProperties } from "react";
import { hash, jitter, wander } from "../fx/noise";
import { field } from "../graphics/define";
import { effect, EVERYWHERE, PICTURES } from "./define";
import { blur, channelSplit, displace, fadeIn, gradient, legible, luminance, matrix, n } from "./filters";

/** Tape, film, tubes and broken signals. */

const px = (value: number) => `${value.toFixed(2)}px`;
const NOISE = (contrast: number, colour: boolean) =>
  `url("data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.92' numOctaves='2' seed='11' stitchTiles='stitch'/><feColorMatrix values='${colour ? `${contrast} 0 0 0 ${0.5 - contrast / 2} 0 ${contrast} 0 0 ${0.5 - contrast / 2} 0 0 ${contrast} 0 ${0.5 - contrast / 2}` : Array(3).fill(`${contrast} 0 0 0 ${0.5 - contrast / 2}`).join(" ")} 0 0 0 0 1'/></filter><rect width='256' height='256' filter='url(#n)'/></svg>`,
  )}")`;
const GREY_GRAIN = NOISE(1.9, false);
const COLOUR_GRAIN = NOISE(1.9, true);
const STATIC = NOISE(5, false);

/** Texture that jumps to a new place a set number of times a second. */
const grain = (image: string, size: number, rate: number, t: number, seed = 0): CSSProperties => {
  const step = Math.floor(t * rate) + seed * 997;
  return { backgroundImage: image, backgroundSize: px(size), backgroundPosition: `${px(hash(step) * size)} ${px(hash(step + 71) * size)}` };
};
/** Grain averages out when a frame is shown small, so a preview shows as much of it as the eye would see in the export. */
const seen = (screen: number) => Math.min(1, Math.max(0.24, screen * 1.15));
/** Dark rows, never finer than the screen can show: in a small preview they are a little coarser than in the export. */
const lines = (gap: number, share: number, dark: number, screen: number, offset = 0): CSSProperties => {
  const pitch = legible(gap, screen, 3);
  const thick = Math.max(1, Math.round(pitch * share * screen)) / screen;
  return { backgroundImage: `repeating-linear-gradient(0deg, rgba(0,0,0,${n(dark)}) 0 ${px(thick)}, transparent ${px(thick)} ${px(pitch)})`, backgroundPosition: `0 ${px(Math.round(((offset / gap) % 1) * pitch * screen) / screen)}`, backgroundSize: `100% ${px(pitch)}` };
};

export const colourFringe = effect({
  name: "Colour fringe",
  about: "Red and blue drift apart, as through a cheap lens or a broken cable.",
  category: "Retro",
  on: EVERYWHERE,
  fields: {
    offset: field.number("Distance", 9, 1, 80, 1),
    angle: field.number("Angle", 0, -90, 90, 5, "°"),
    shiver: field.number("Shiver", 0, 0, 1, 0.05),
  },
  draw: ({ offset, angle, shiver }, { k, t, unit, on }) => {
    const step = Math.floor(t * 14);
    const size = offset * k * unit * (1 + jitter(step) * shiver);
    const a = ((angle + jitter(step + 40) * shiver * 40) * Math.PI) / 180;
    return { filter: [channelSplit(Math.cos(a) * size, Math.sin(a) * size, on !== "graphic")] };
  },
});

export const glitch = effect({
  name: "Glitch",
  about: "Bursts of torn rows and split colours, with calm between them.",
  category: "Retro",
  on: EVERYWHERE,
  flashes: ({ often }) => often * 3,
  fields: {
    often: field.number("How often", 0.4, 0.05, 1, 0.05),
    tear: field.number("Tearing", 110, 0, 500, 5),
    split: field.number("Colour split", 14, 0, 80, 1),
    rate: field.number("Speed", 12, 3, 30, 1),
  },
  draw: ({ often, tear, split, rate }, { k, t, unit, on }) => {
    const step = Math.floor(t * rate);
    // Bursts last a few steps and then leave the picture alone.
    const burst = hash(Math.floor(step / 4) * 7 + 3) < often && hash(step * 5 + 1) < 0.75;
    if (!burst) return {};
    const force = k * (0.4 + hash(step) * 0.6);
    const torn = tear > 0 ? `<feTurbulence type="fractalNoise" baseFrequency="0.00001 ${n((0.006 + hash(step + 9) * 0.02) / unit, 5)}" numOctaves="1" seed="${step % 97}"/><feComponentTransfer result="rows"><feFuncR type="discrete" tableValues="0.5 0.5 0.12 0.5 0.86 0.5 0.5 0.3 0.5"/><feFuncG type="linear" slope="0" intercept="0.5"/></feComponentTransfer>${displace("rows", tear * force * unit, { in: "SourceGraphic", result: "torn" })}${on === "graphic" ? "" : `<feMerge result="torn"><feMergeNode in="SourceGraphic"/><feMergeNode in="torn"/></feMerge>`}` : `<feMerge result="torn"><feMergeNode in="SourceGraphic"/></feMerge>`;
    return { filter: [`${torn}${split > 0 ? channelSplit(split * force * unit * (hash(step + 3) > 0.5 ? 1 : -1), 0, on !== "graphic", { in: "torn" }) : ""}`], over: hash(step + 21) > 0.82 ? [{ background: `linear-gradient(transparent ${n(hash(step + 4) * 80)}%, rgba(120,255,240,${n(0.22 * k)}) 0 ${n(hash(step + 4) * 80 + 3 + hash(step + 6) * 9)}%, transparent 0)` }] : [] };
  },
});

export const wornTape = effect({
  name: "Worn tape",
  about: "A video cassette played too often: rows shake, colours bleed, a band of noise climbs by.",
  category: "Retro",
  on: PICTURES,
  fields: {
    wear: field.number("Wear", 0.5, 0, 1, 0.01),
    bleed: field.number("Colour bleed", 9, 0, 40, 1),
    tracking: field.number("Tracking band", 0.6, 0, 1, 0.05),
    scan: field.number("Scan lines", 0.35, 0, 1, 0.05),
    noise: field.number("Noise", 0.4, 0, 1, 0.05),
  },
  draw: ({ wear, bleed, tracking, scan, noise }, { k, t, unit, screen, height }) => {
    const step = Math.floor(t * 24);
    const shake = wear * 13 * k * unit * (0.6 + hash(step) * 0.7);
    const rows = `<feTurbulence type="fractalNoise" baseFrequency="0.00001 ${n(0.09 / unit, 4)}" numOctaves="2" seed="${(step % 60) + 2}"/>${matrix([1, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 1], { result: "rows" })}${displace("rows", shake, { in: "SourceGraphic" })}<feMerge result="shaky"><feMergeNode in="SourceGraphic"/><feMergeNode/></feMerge>`;
    const colour = bleed > 0 ? `${blur(bleed * unit, 0.5 * unit, { in: "shaky" })}<feOffset dx="${n(bleed * 0.4 * unit, 2)}" result="chroma"/><feBlend in="shaky" in2="chroma" mode="luminosity" result="tape"/>` : `<feMerge result="tape"><feMergeNode in="shaky"/></feMerge>`;
    const band = ((t * 0.16) % 1.25) - 0.15;
    return {
      filter: [`${rows}${colour}<feColorMatrix in="tape" type="saturate" values="1.35" result="fx"/>${fadeIn(k, "fx")}`],
      over: [
        ...(scan > 0 ? [lines(4 * unit, 0.4, scan * 0.6 * k, screen)] : []),
        ...(noise > 0 ? [{ ...grain(GREY_GRAIN, 300 * unit, 24, t), mixBlendMode: "overlay" as const, opacity: noise * k * 0.8 * seen(screen) }] : []),
        ...(tracking > 0 ? [{ ...grain(STATIC, 190 * unit, 30, t, 3), backgroundSize: `${px(420 * unit)} ${px(34 * unit)}`, mixBlendMode: "screen" as const, opacity: tracking * k * 0.62, top: `${(1 - band) * 100}%`, bottom: "auto", height: height * 0.075, maskImage: "linear-gradient(transparent, #000 30%, #000 60%, transparent)", WebkitMaskImage: "linear-gradient(transparent, #000 30%, #000 60%, transparent)" }] : []),
      ],
    };
  },
});

export const oldMonitor = effect({
  name: "Old monitor",
  about: "Scan lines, coloured phosphor stripes and a curved glass front.",
  category: "Retro",
  on: PICTURES,
  fields: {
    scan: field.number("Scan lines", 0.5, 0, 1, 0.05),
    stripes: field.number("Phosphor stripes", 0.4, 0, 1, 0.05),
    curve: field.number("Curved glass", 0.55, 0, 1, 0.05),
    flicker: field.number("Flicker", 0.25, 0, 1, 0.05),
    glow: field.number("Glow", 0.4, 0, 1, 0.05),
  },
  draw: ({ scan, stripes, curve, flicker, glow }, { k, t, unit, screen, width, height }) => {
    const small = Math.min(width, height);
    const triad = legible(4.2 * unit, screen, 3);
    const beat = 1 - flicker * k * 0.16 * hash(Math.floor(t * 30));
    return {
      filter: [...(glow > 0 ? [`${blur(9 * unit, 9 * unit, { in: "SourceGraphic", result: "b" })}${matrix([glow * k * 0.7, 0, 0, 0, 0, 0, glow * k * 0.7, 0, 0, 0, 0, 0, glow * k * 0.7, 0, 0, 0, 0, 0, 1, 0], { in: "b", result: "g" })}<feBlend in="g" in2="SourceGraphic" mode="screen"/>`] : []), `brightness(${n(beat * (1 + 0.1 * k * scan))})`],
      over: [
        // Left out where the screen is too coarse to show three colours side by side.
        ...(stripes > 0 && 4.2 * unit * screen >= 2.6 ? [{ backgroundImage: `repeating-linear-gradient(90deg, rgba(255,40,40,0.9) 0 ${px(triad / 3)}, rgba(40,255,70,0.9) ${px(triad / 3)} ${px((triad * 2) / 3)}, rgba(50,80,255,0.9) ${px((triad * 2) / 3)} ${px(triad)})`, mixBlendMode: "soft-light" as const, opacity: stripes * k * 0.75 }] : []),
        ...(scan > 0 ? [lines(5 * unit, 0.44, scan * 0.62 * k, screen, (t * 12 * unit) % (5 * unit))] : []),
        ...(curve > 0 ? [{ borderRadius: `${px(small * 0.09 * curve * k)} / ${px(small * 0.11 * curve * k)}`, boxShadow: `inset 0 0 ${px(small * 0.24 * curve * k)} rgba(0,0,0,${n(0.85 * k)}), 0 0 0 ${px(small)} #050506`, background: `radial-gradient(ellipse 60% 34% at 30% 8%, rgba(255,255,255,${n(0.1 * curve * k)}), transparent)` }] : []),
      ],
      transform: curve > 0 ? `scale(${n(1 + 0.012 * curve * k, 4)})` : undefined,
    };
  },
});

export const filmGrain = effect({
  name: "Film grain",
  about: "Fine moving texture that makes clean footage feel shot on film.",
  category: "Retro",
  on: PICTURES,
  fields: {
    strength: field.number("Grain", 0.5, 0.05, 1, 0.05),
    size: field.number("Grain size", 300, 120, 900, 10),
    rate: field.number("Frames a second", 18, 4, 30, 1),
    colour: field.toggle("Coloured grain", false),
  },
  draw: ({ strength, size, rate, colour }, { k, t, unit, screen }) => ({ over: [{ ...grain(colour ? COLOUR_GRAIN : GREY_GRAIN, size * unit, rate, t), mixBlendMode: "overlay", opacity: strength * k * seen(screen) }] }),
});

export const oldFilm = effect({
  name: "Old film",
  about: "Scratches, dust, a trembling gate and a warm fade.",
  category: "Retro",
  on: PICTURES,
  fields: {
    age: field.number("Age", 0.6, 0.1, 1, 0.05),
    tone: field.number("Warm tone", 0.7, 0, 1, 0.05),
    scratches: field.number("Scratches", 0.5, 0, 1, 0.05),
    dust: field.number("Dust", 0.5, 0, 1, 0.05),
    tremble: field.number("Trembling", 0.4, 0, 1, 0.05),
  },
  draw: ({ age, tone, scratches, dust, tremble }, { k, t, unit, screen, width, height }) => {
    const step = Math.floor(t * 16);
    const specks = Array.from({ length: Math.round(dust * 9) }, (_, i) => {
      const s = step * 13 + i * 7;
      if (hash(s) > 0.55) return null;
      const size = (1.5 + hash(s + 1) * 7) * unit;
      return `radial-gradient(ellipse ${px(size)} ${px(size * (0.4 + hash(s + 2)))} at ${n(hash(s + 3) * 100)}% ${n(hash(s + 4) * 100)}%, ${hash(s + 5) > 0.4 ? "rgba(20,12,4,0.85)" : "rgba(255,250,235,0.8)"} 60%, transparent)`;
    }).filter(Boolean);
    const marks = Array.from({ length: Math.round(scratches * 4) }, (_, i) => {
      const s = Math.floor(t * 2.2 + i * 0.4) * 11 + i;
      if (hash(s) > 0.6) return null;
      const x = hash(s + 1) * 100 + wander(t * 2, i) * 0.6;
      return `linear-gradient(90deg, transparent ${n(x)}%, rgba(255,250,235,${n(0.25 + hash(s + 3) * 0.35)}) ${n(x)}% ${n(x + (0.5 + hash(s + 2) * 1.5) * (100 / width) * unit)}%, transparent 0)`;
    }).filter(Boolean);
    const weave = tremble * k;
    return {
      filter: [`sepia(${n(tone * k * 0.8)})`, `saturate(${n(1 - 0.35 * age * k)})`, `contrast(${n(1 + 0.14 * age * k)})`, `brightness(${n(1 - age * k * 0.14 * hash(step + 5))})`],
      transform: weave > 0 ? `translate(${px(jitter(step) * 4 * weave * unit)}, ${px(jitter(step + 50) * 6 * weave * unit)}) scale(${n(1 + 0.014 * weave, 4)})` : undefined,
      over: [
        ...(specks.length > 0 ? [{ background: specks.join(", "), opacity: k }] : []),
        ...(marks.length > 0 ? [{ background: marks.join(", "), opacity: k }] : []),
        { ...grain(GREY_GRAIN, 340 * unit, 16, t), mixBlendMode: "overlay", opacity: age * k * 0.6 * seen(screen) },
        { background: `radial-gradient(ellipse at 50% 50%, transparent 46%, rgba(18,9,0,${n(0.75 * age * k)}) 112%)`, height },
      ],
    };
  },
});

export const projector = effect({
  name: "Projector frame",
  about: "A soft black border with round corners, like home movies on a wall.",
  category: "Retro",
  on: PICTURES,
  fields: {
    margin: field.number("Border", 60, 0, 260, 2),
    round: field.number("Round corners", 90, 0, 400, 5),
    softness: field.number("Soft edge", 10, 0, 80, 1),
    sway: field.number("Sway", 0.4, 0, 1, 0.05),
    color: field.color("Border colour", "#060504"),
  },
  draw: ({ margin, round, softness, sway, color }, { k, t, unit, width, height, css }) => {
    const step = Math.floor(t * 18);
    const inset = margin * unit * k;
    const x = jitter(step) * 3 * sway * k * unit;
    const y = jitter(step + 31) * 5 * sway * k * unit;
    return { over: [{ inset: "auto", left: inset + x, top: inset + y, width: Math.max(1, width - inset * 2), height: Math.max(1, height - inset * 2), borderRadius: round * unit * k, boxShadow: `inset 0 0 ${px(softness * 2 * unit * k)} ${css(color)}, 0 0 ${px(softness * unit * k)} 0 ${css(color)}, 0 0 0 ${px(Math.max(width, height))} ${css(color)}`, opacity: Math.min(1, k * 3) }] };
  },
});

export const scanLines = effect({
  name: "Scan lines",
  about: "Thin dark rows across the picture, still or drifting.",
  category: "Retro",
  on: PICTURES,
  fields: {
    gap: field.number("Spacing", 6, 2, 60, 1),
    thick: field.number("Thickness", 0.45, 0.1, 0.9, 0.05),
    dark: field.number("Darkness", 0.45, 0.05, 1, 0.05),
    drift: field.number("Drift", 0, -4, 4, 0.1),
  },
  draw: ({ gap, thick, dark, drift }, { k, t, unit, screen }) => ({ over: [lines(gap * unit, thick, dark * k, screen, (t * drift * 20 * unit) % (gap * unit))] }),
});

export const tvStatic = effect({
  name: "Static",
  about: "Snow between the channels.",
  category: "Retro",
  on: PICTURES,
  fields: {
    size: field.number("Grain size", 420, 160, 1200, 10),
    rate: field.number("Frames a second", 24, 4, 30, 1),
    solid: field.number("Covers the picture", 0.55, 0.05, 1, 0.05),
  },
  draw: ({ size, rate, solid }, { k, t, unit }) => ({ over: [{ ...grain(STATIC, size * unit, rate, t), opacity: solid * k }] }),
});

export const nightVision = effect({
  name: "Night vision",
  about: "Green, grainy and round at the edges.",
  category: "Retro",
  on: PICTURES,
  fields: {
    color: field.color("Phosphor", "#4DFF6E"),
    gain: field.number("Gain", 1.5, 0.6, 3, 0.05),
    noise: field.number("Noise", 0.6, 0, 1, 0.05),
    tube: field.toggle("Look through a tube", true),
  },
  draw: ({ color, gain, noise, tube }, { k, t, unit, screen, rgb }) => {
    const c = rgb(color);
    return {
      filter: [`${luminance({ in: "SourceGraphic" }, 1.1)}${matrix([gain, 0, 0, 0, 0, 0, gain, 0, 0, 0, 0, 0, gain, 0, 0, 0, 0, 0, 1, 0])}${gradient([[c[0] * 0.03, c[1] * 0.07, c[2] * 0.03], [c[0] * 0.75, c[1] * 0.85, c[2] * 0.75], [0.5 + c[0] / 2, 0.5 + c[1] / 2, 0.5 + c[2] / 2]], { result: "fx" })}${fadeIn(k, "fx")}`],
      over: [
        ...(noise > 0 ? [{ ...grain(STATIC, 280 * unit, 24, t), mixBlendMode: "overlay" as const, opacity: noise * k * 0.6 }] : []),
        lines(4 * unit, 0.38, 0.24 * k, screen),
        ...(tube ? [{ background: `radial-gradient(circle at 50% 50%, transparent 38%, rgba(0,8,2,${n(0.94 * k)}) 64%)` }] : []),
      ],
    };
  },
});
