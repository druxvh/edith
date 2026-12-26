import { hash, wander } from "../fx/noise";
import { field } from "../graphics/define";
import { effect, EVERYWHERE, PICTURES, type Rgb } from "./define";
import { blur, edges, fadeIn, flood, inside, matrix, n, solidShape } from "./filters";

/** Glows, leaks and flashes. */

const pct = (value: number) => `${(value * 100).toFixed(2)}%`;
const rgba = ([r, g, b]: Rgb, a: number) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a.toFixed(3)})`;
/** Keeps only what is brighter than a level, stretched back to full strength. */
const highlights = (level: number, result: string) => {
  const s = 1 / Math.max(0.05, 1 - level);
  const o = -level * s;
  return matrix([s, 0, 0, 0, o, 0, s, 0, 0, o, 0, 0, s, 0, o, 0, 0, 0, 1, 0], { in: "SourceGraphic", result });
};

export const bloom = effect({
  name: "Bloom",
  about: "Bright parts spill light over what is around them.",
  category: "Light",
  on: EVERYWHERE,
  fields: {
    level: field.number("From brightness", 0.55, 0, 0.95, 0.01),
    radius: field.number("Spread", 40, 4, 160, 1),
    strength: field.number("Glow", 1.1, 0.1, 3, 0.05),
    color: field.color("Tint", "#FFFFFF"),
  },
  draw: ({ level, radius, strength, color }, { k, unit, rgb }) => {
    const [r, g, b] = rgb(color).map((c) => c * strength * k);
    return { filter: [`${highlights(level, "hot")}${blur(radius * unit, radius * unit, { in: "hot" })}${matrix([r, 0, 0, 0, 0, 0, g, 0, 0, 0, 0, 0, b, 0, 0, 0, 0, 0, 1, 0], { result: "glow" })}<feBlend in="glow" in2="SourceGraphic" mode="screen"/>`] };
  },
});

export const halation = effect({
  name: "Halation",
  about: "The red glow that film leaves round lamps and windows.",
  category: "Light",
  on: PICTURES,
  fields: {
    level: field.number("From brightness", 0.6, 0.2, 0.95, 0.01),
    radius: field.number("Spread", 26, 4, 90, 1),
    strength: field.number("Glow", 1.9, 0.1, 4, 0.05),
    color: field.color("Colour", "#FF4A1C"),
  },
  draw: ({ level, radius, strength, color }, { k, unit, rgb }) => {
    const c = rgb(color).map((v) => v * strength * k);
    const row = (v: number) => [v * 0.3, v * 0.5, v * 0.2, 0, 0];
    return { filter: [`${highlights(level, "hot")}${blur(radius * unit, radius * unit, { in: "hot", result: "wide" })}${matrix([...row(c[0]), ...row(c[1]), ...row(c[2]), 0, 0, 0, 1, 0], { in: "wide", result: "red" })}<feBlend in="red" in2="SourceGraphic" mode="screen"/>`] };
  },
});

export const lightLeaks = effect({
  name: "Light leaks",
  about: "Warm light drifts in from the sides, as if the camera back were open.",
  category: "Light",
  on: PICTURES,
  fields: {
    first: field.color("First colour", "#FF7A2F"),
    second: field.color("Second colour", "#FF2E7E"),
    size: field.number("Size", 0.7, 0.2, 1.4, 0.02),
    speed: field.number("Speed", 0.6, 0, 3, 0.05),
  },
  draw: ({ first, second, size, speed }, { k, t, rgb }) => {
    const leak = (color: Rgb, seed: number, x: number) => {
      const drift = wander(t * speed * 0.9, seed);
      const lit = k * (0.6 + 0.4 * wander(t * speed * 1.3, seed + 5));
      return { mixBlendMode: "screen" as const, background: `radial-gradient(ellipse ${pct(size * 0.62)} ${pct(size * 1.1)} at ${pct(x + drift * 0.12)} ${pct(0.45 + wander(t * speed * 0.6, seed + 9) * 0.4)}, ${rgba(color, lit)}, ${rgba(color, lit * 0.35)} 45%, transparent 75%)` };
    };
    return { over: [leak(rgb(first), 1, -0.02), leak(rgb(second), 4, 1.03), leak(rgb(first), 8, 0.86)] };
  },
});

export const sunRays = effect({
  name: "Sun rays",
  about: "Beams fan out from a point you choose and turn slowly.",
  category: "Light",
  on: PICTURES,
  fields: {
    x: field.number("Across", 0.85, -0.3, 1.3, 0.01),
    y: field.number("Down", -0.05, -0.4, 1.3, 0.01),
    rays: field.number("Beams", 14, 4, 40, 1),
    speed: field.number("Turning", 0.25, 0, 2, 0.05),
    color: field.color("Colour", "#FFE3AE"),
  },
  draw: ({ x, y, rays, speed, color }, { k, t, unit, rgb }) => {
    const c = rgb(color);
    const stops = Array.from({ length: rays }, (_, i) => {
      const from = (i + hash(i * 3) * 0.4) / rays;
      const wide = (0.25 + hash(i * 7) * 0.5) / rays;
      const lit = k * (0.18 + hash(i * 11) * 0.42) * (0.7 + 0.3 * Math.sin(t * (0.6 + hash(i) * 0.8) + i));
      return `transparent ${pct(from)}, ${rgba(c, lit)} ${pct(from + wide / 2)}, transparent ${pct(from + wide)}`;
    });
    const fade = `radial-gradient(circle at ${pct(x)} ${pct(y)}, #000 0, rgba(0,0,0,0.75) 40%, transparent 105%)`;
    return { over: [
      { mixBlendMode: "screen", filter: `blur(${(7 * unit).toFixed(1)}px)`, background: `conic-gradient(from ${(t * speed * 9).toFixed(2)}deg at ${pct(x)} ${pct(y)}, ${stops.join(", ")})`, maskImage: fade, WebkitMaskImage: fade },
      { mixBlendMode: "screen", background: `radial-gradient(circle at ${pct(x)} ${pct(y)}, ${rgba(c, 0.75 * k)}, ${rgba(c, 0.18 * k)} 24%, transparent 55%)` },
    ] };
  },
});

export const spotlight = effect({
  name: "Spotlight",
  about: "Darkens everything outside one pool of light, which can wander.",
  category: "Light",
  on: PICTURES,
  fields: {
    x: field.number("Across", 0.5, 0, 1, 0.01),
    y: field.number("Down", 0.42, 0, 1, 0.01),
    size: field.number("Size", 0.6, 0.1, 1.6, 0.01),
    softness: field.number("Soft edge", 0.6, 0, 1, 0.01),
    dark: field.number("Darkness", 0.8, 0.05, 1, 0.01),
    wander: field.number("Wandering", 0, 0, 1, 0.05),
  },
  draw: ({ x, y, size, softness, dark, wander: roam }, { k, t, width, height, unit }) => {
    const r = (size * Math.min(width, height)) / 2;
    const cx = x + wander(t * 0.8, 2) * roam * 0.16;
    const cy = y + wander(t * 0.7, 6) * roam * 0.12;
    const edge = r * (1 + softness);
    return { over: [{ background: `radial-gradient(circle ${(edge || unit).toFixed(1)}px at ${pct(cx)} ${pct(cy)}, transparent ${pct(Math.max(0.01, 1 - softness) * 0.92)}, rgba(0,0,0,${n(dark * k)}) 100%)` }] };
  },
});

export const flash = effect({
  name: "Strobe",
  about: "Flashes over and over. Above three a second it can harm people with photosensitive epilepsy.",
  category: "Light",
  on: EVERYWHERE,
  flashes: ({ rate }) => rate,
  fields: {
    rate: field.number("Flashes a second", 2, 0.5, 12, 0.5),
    softness: field.number("Fade after each", 0.45, 0.05, 1, 0.05),
    color: field.color("Colour", "#FFFFFF"),
  },
  draw: ({ rate, softness, color }, { k, t, on, rgb }) => {
    const beat = (t * rate) % 1;
    const lit = k * Math.max(0, 1 - beat / softness) ** 2;
    return on === "graphic" ? { filter: [`brightness(${n(1 + lit * 3)})`] } : { over: [{ background: rgba(rgb(color), lit * 0.9) }] };
  },
});

export const neonEdges = effect({
  name: "Neon edges",
  about: "Finds the outlines in the picture and lights them.",
  category: "Light",
  on: EVERYWHERE,
  fields: {
    color: field.color("Light", "#38E1FF"),
    strength: field.number("Brightness of the lines", 1.4, 0.2, 5, 0.1),
    width: field.number("Line width", 5, 1, 24, 0.5),
    glow: field.number("Glow", 14, 0, 60, 1),
    keep: field.number("Picture behind", 0.35, 0, 1, 0.01),
  },
  draw: ({ color, strength, width, glow, keep }, { k, unit, on, rgb, css }) => {
    if (on === "graphic") {
      // A graphic has an outline already: its own edge becomes a glass tube.
      const half = Math.max(0.6, (width * unit) / 2);
      return { filter: [`${solidShape(true, "shape")}<feMorphology in="shape" operator="dilate" radius="${n(half, 2)}" result="big"/><feMorphology in="shape" operator="erode" radius="${n(half, 2)}" result="small"/><feComposite in="big" in2="small" operator="out" result="tube"/>${flood(css(color), 1, "ink")}${inside("ink", "tube", "line")}${blur(glow * unit, glow * unit, { in: "line" })}<feComponentTransfer result="halo"><feFuncA type="linear" slope="${n(strength * 1.6)}"/></feComponentTransfer><feComponentTransfer in="SourceGraphic" result="behind"><feFuncA type="linear" slope="${n(keep)}"/></feComponentTransfer><feMerge result="fx"><feMergeNode in="halo"/><feMergeNode in="behind"/><feMergeNode in="line"/></feMerge>${fadeIn(k, "fx")}`] };
    }
    const [r, g, b] = rgb(color);
    const tint = matrix([r, 0, 0, 0, 0, g, 0, 0, 0, 0, b, 0, 0, 0, 0, 0, 0, 0, 1, 0], { in: "lines", result: "lit" });
    const dark = matrix([keep, 0, 0, 0, 0, 0, keep, 0, 0, 0, 0, 0, keep, 0, 0, 0, 0, 0, 1, 0], { in: "SourceGraphic", result: "dark" });
    return { filter: [`${edges(strength, width * unit, { result: "lines" })}${tint}${blur(glow * unit, glow * unit, { in: "lit" })}${matrix([1.8, 0, 0, 0, 0, 0, 1.8, 0, 0, 0, 0, 0, 1.8, 0, 0, 0, 0, 0, 1, 0], { result: "halo" })}${dark}<feBlend in="halo" in2="dark" mode="screen" result="a"/><feBlend in="lit" in2="a" mode="screen" result="fx"/>${fadeIn(k, "fx")}`] };
  },
});

export const exposure = effect({
  name: "Brightness",
  about: "Lifts or lowers the light. With a pulse or the voice it breathes.",
  category: "Light",
  on: EVERYWHERE,
  fields: {
    light: field.number("Light", 0.35, -1, 2, 0.05),
    contrast: field.number("Contrast", 0, -0.8, 1, 0.05),
  },
  draw: ({ light, contrast }, { k }) => ({ filter: [`brightness(${n(Math.max(0, 1 + light * k))})`, `contrast(${n(Math.max(0, 1 + contrast * k))})`] }),
});
