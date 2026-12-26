import { field } from "../graphics/define";
import { effect, EVERYWHERE, type Rgb } from "./define";
import { fadeIn, flatTones, flood, gradient, inside, LUMA, luminance, matrix, n, softened, step } from "./filters";

/** Everything that changes colours and leaves shapes alone. */

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [1, 1, 1];
const between = (a: Rgb, b: Rgb, t = 0.5) => a.map((v, i) => v + (b[i] - v) * t) as Rgb;
const lumaOf = (c: Rgb) => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];

export const gradientMap = effect({
  name: "Duotone",
  about: "Paints shadows in one colour and lights in another, with a third between if you like.",
  category: "Colour",
  on: EVERYWHERE,
  fields: {
    dark: field.color("Shadows", "#1B1464"),
    light: field.color("Lights", "#FF9E7A"),
    three: field.toggle("A colour in the middle", false),
    middle: field.color("Middle", "#D0297A"),
    contrast: field.number("Contrast", 1.15, 0.5, 2.5, 0.05),
  },
  draw: ({ dark, light, three, middle, contrast }, { k, rgb }) => ({
    filter: [`${luminance({ in: "SourceGraphic" }, contrast)}${gradient(three ? [rgb(dark), rgb(middle), rgb(light)] : [rgb(dark), rgb(light)], { result: "fx" })}${fadeIn(k, "fx")}`],
  }),
});

const HEAT: Record<string, Rgb[]> = {
  thermal: [[0.02, 0, 0.14], [0.35, 0, 0.55], [0.82, 0.1, 0.35], [1, 0.45, 0.05], [1, 0.86, 0.2], [1, 1, 0.92]],
  infrared: [[0.05, 0, 0.1], [0.42, 0.02, 0.32], [0.95, 0.15, 0.42], [1, 0.55, 0.62], [1, 0.94, 0.9]],
  toxic: [[0.02, 0.04, 0.02], [0.03, 0.25, 0.12], [0.25, 0.75, 0.1], [0.78, 1, 0.2], [1, 1, 0.8]],
  ocean: [[0, 0.02, 0.1], [0, 0.16, 0.38], [0.02, 0.48, 0.62], [0.4, 0.85, 0.82], [0.95, 1, 0.98]],
  aurora: [[0.03, 0.01, 0.12], [0.12, 0.1, 0.48], [0.1, 0.55, 0.62], [0.35, 0.95, 0.6], [0.95, 1, 0.85]],
  gold: [[0.05, 0.02, 0], [0.32, 0.15, 0.02], [0.75, 0.48, 0.12], [1, 0.83, 0.42], [1, 0.98, 0.88]],
};
export const heatMap = effect({
  name: "Heat map",
  about: "Turns brightness into a scale of colours, like a thermal camera.",
  category: "Colour",
  on: EVERYWHERE,
  fields: {
    palette: field.choice("Colours", "thermal", [["thermal", "Thermal"], ["infrared", "Infrared"], ["toxic", "Toxic"], ["ocean", "Ocean"], ["aurora", "Aurora"], ["gold", "Gold"]]),
    contrast: field.number("Contrast", 1.2, 0.5, 2.5, 0.05),
    smooth: field.number("Smoothing", 3, 0, 24, 1),
  },
  draw: ({ palette, contrast, smooth }, { k, unit }) => ({
    filter: [`${softened(smooth * unit, "SourceGraphic", "calm")}${luminance({ in: "calm" }, contrast)}${gradient(HEAT[palette], { result: "fx" })}${fadeIn(k, "fx")}`],
  }),
});

export const posterize = effect({
  name: "Posterise",
  about: "Cuts light, or every colour, down to a few flat steps.",
  category: "Colour",
  on: EVERYWHERE,
  fields: {
    how: field.choice("Steps in", "light", [["light", "Light"], ["colour", "Colour"]]),
    levels: field.number("Steps", 5, 2, 12, 1),
    smooth: field.number("Smoothing", 5, 0, 24, 1),
    vivid: field.number("Colour", 1.35, 0, 2.5, 0.05),
  },
  draw: ({ how, levels, smooth, vivid }, { k, unit }) => {
    const values = Array.from({ length: levels }, (_, i) => n(i / (levels - 1))).join(" ");
    const cut = how === "light" ? flatTones(levels, vivid, smooth * unit, "fx") : `${softened(smooth * unit, "SourceGraphic", "calm")}<feColorMatrix type="saturate" values="${n(vivid)}"/><feComponentTransfer result="fx">${["R", "G", "B"].map((c) => `<feFunc${c} type="discrete" tableValues="${values}"/>`).join("")}</feComponentTransfer>`;
    return { filter: [`${cut}${fadeIn(k, "fx")}`] };
  },
});

export const ink = effect({
  name: "Ink",
  about: "Only two tones: ink and paper.",
  category: "Print",
  on: EVERYWHERE,
  fields: {
    level: field.number("Cut at", 0.42, 0.05, 0.95, 0.01),
    softness: field.number("Soft edge", 0.12, 0, 0.6, 0.01),
    ink: field.color("Ink", "#111111"),
    paper: field.color("Paper", "#F6F1E6"),
  },
  draw: ({ level, softness, ink: dark, paper }, { k, unit, rgb }) => ({
    filter: [`${softened(0.8 * unit, "SourceGraphic", "calm")}${luminance({ in: "calm" })}${step(level, softness)}${gradient([rgb(dark), rgb(paper)], { result: "fx" })}${fadeIn(k, "fx")}`],
  }),
});

export const negative = effect({
  name: "Negative",
  about: "Every colour becomes its opposite.",
  category: "Colour",
  on: EVERYWHERE,
  fields: { keepHue: field.toggle("Keep the hues", false) },
  // Turning the hues half way round again leaves only light and dark swapped.
  draw: ({ keepHue }, { k }) => ({ filter: [`invert(${n(k)})`, ...(keepHue ? [`hue-rotate(${n(180 * k)}deg)`] : [])] }),
});

export const colourSpin = effect({
  name: "Colour spin",
  about: "Moves every hue round the wheel, at once or without stopping.",
  category: "Colour",
  on: EVERYWHERE,
  fields: {
    turn: field.number("Turn", 60, -180, 180, 1, "°"),
    speed: field.number("Keeps turning", 0, 0, 4, 0.05),
  },
  draw: ({ turn, speed }, { k, t }) => ({ filter: [`hue-rotate(${n((turn + t * speed * 90) * k, 2)}deg)`] }),
});

export const tint = effect({
  name: "Tint",
  about: "Washes the picture in one colour.",
  category: "Colour",
  on: EVERYWHERE,
  fields: {
    color: field.color("Colour", "accent"),
    how: field.choice("How", "wash", [["wash", "Wash"], ["multiply", "Darken"], ["screen", "Lighten"]]),
  },
  draw: ({ color, how }, { k, rgb, on }) => {
    const c = rgb(color);
    // White words should take the colour too. In a picture, white is light and stays white.
    const shades: Rgb[] = on === "graphic" ? [c.map((v) => v * 0.3) as Rgb, c] : [BLACK, c, WHITE];
    const body = how === "wash" ? `${luminance({ in: "SourceGraphic" })}${gradient(shades, { result: "fx" })}` : how === "multiply" ? matrix([c[0], 0, 0, 0, 0, 0, c[1], 0, 0, 0, 0, 0, c[2], 0, 0, 0, 0, 0, 1, 0], { in: "SourceGraphic", result: "fx" }) : matrix([1 - c[0], 0, 0, 0, c[0], 0, 1 - c[1], 0, 0, c[1], 0, 0, 1 - c[2], 0, c[2], 0, 0, 0, 1, 0], { in: "SourceGraphic", result: "fx" });
    return { filter: [`${body}${fadeIn(k, "fx")}`] };
  },
});

export const splitTone = effect({
  name: "Split tone",
  about: "Leans the shadows towards one colour and the lights towards another. The film-look classic.",
  category: "Colour",
  on: EVERYWHERE,
  fields: {
    shadows: field.color("Shadows", "#0F5A7A"),
    lights: field.color("Lights", "#FFB36B"),
    strength: field.number("Depth", 0.45, 0.05, 1, 0.01),
  },
  draw: ({ shadows, lights, strength }, { k, rgb }) => {
    const [s, h] = [rgb(shadows), rgb(lights)];
    const a = strength * 0.55 * k;
    // Three points per channel: shadows lifted towards their colour, lights held down towards theirs.
    const low = s.map((v) => v * a) as Rgb;
    const high = h.map((v) => 1 - (1 - v) * a) as Rgb;
    const mid = s.map((v, i) => 0.5 + (v - lumaOf(s)) * a * 0.5 + (h[i] - lumaOf(h)) * a * 0.5) as Rgb;
    return { filter: [gradient([low, mid, high], { in: "SourceGraphic" })] };
  },
});

export const oneColour = effect({
  name: "One colour",
  about: "Keeps a single colour and turns the rest black and white.",
  category: "Colour",
  on: EVERYWHERE,
  fields: {
    color: field.color("Keep", "#D8262C"),
    range: field.number("How strict", 0.16, 0.02, 0.6, 0.01),
    softness: field.number("Soft edge", 0.12, 0.02, 0.5, 0.01),
    vivid: field.number("Boost it", 1.2, 0.5, 2.5, 0.05),
  },
  draw: ({ color, range, softness, vivid }, { k, rgb }) => {
    const c = rgb(color);
    const l = lumaOf(c);
    const d = c.map((v) => v - l) as Rgb;
    const long = Math.hypot(...d) || 1;
    const u = d.map((v) => v / long) as Rgb;
    const total = u[0] + u[1] + u[2];
    const gain = 1 / softness;
    // How far each pixel leans in the chosen colour's direction, away from grey.
    const w = u.map((v, i) => (v - LUMA[i] * total) * gain);
    return { filter: [`${matrix([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, w[0], w[1], w[2], 0, -range * gain + 0.5], { in: "SourceGraphic", result: "mask" })}<feColorMatrix in="SourceGraphic" type="saturate" values="${n(vivid)}" result="vivid"/>${inside("vivid", "mask", "kept")}<feColorMatrix in="SourceGraphic" type="saturate" values="0" result="grey"/><feMerge result="fx"><feMergeNode in="grey"/><feMergeNode in="kept"/></feMerge>${fadeIn(k, "fx")}`] };
  },
});

export const greenScreen = effect({
  name: "Green screen",
  about: "Makes one colour see-through, so what is behind shows.",
  category: "Colour",
  on: EVERYWHERE,
  fields: {
    color: field.color("Remove", "#00B140"),
    range: field.number("How much of it", 0.2, 0.02, 0.8, 0.01),
    softness: field.number("Soft edge", 0.12, 0.01, 0.6, 0.01),
    spill: field.number("Clean the fringe", 0.6, 0, 1, 0.05),
  },
  draw: ({ color, range, softness, spill }, { k, rgb }) => {
    const c = rgb(color);
    const l = lumaOf(c);
    const d = c.map((v) => v - l) as Rgb;
    const long = Math.hypot(...d) || 1;
    const u = d.map((v) => v / long) as Rgb;
    const total = u[0] + u[1] + u[2];
    const lean = u.map((v, i) => v - LUMA[i] * total);
    const gain = k / softness;
    const clean = [0, 1, 2].flatMap((row) => [...[0, 1, 2].map((col) => (row === col ? 1 : 0) - spill * k * 0.8 * u[row] * lean[col]), 0, 0]);
    return { filter: [`${matrix([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, -lean[0] * gain, -lean[1] * gain, -lean[2] * gain, 0, 1 + range * gain], { in: "SourceGraphic", result: "mask" })}${matrix([...clean, 0, 0, 0, 1, 0], { in: "SourceGraphic", result: "clean" })}<feComposite in="clean" in2="mask" operator="in"/>`] };
  },
});

export const dropBlack = effect({
  name: "Drop the black",
  about: "Makes dark or bright parts see-through. Made for smoke, sparks and logos on black.",
  category: "Colour",
  on: EVERYWHERE,
  fields: {
    side: field.choice("Remove", "dark", [["dark", "Dark"], ["bright", "Bright"]]),
    level: field.number("Up to", 0.18, 0, 1, 0.01),
    softness: field.number("Soft edge", 0.3, 0.02, 1, 0.01),
  },
  draw: ({ side, level, softness }, { k }) => {
    const gain = (side === "dark" ? 1 : -1) / softness;
    const at = side === "dark" ? level : 1 - level;
    const rows = LUMA.map((w) => w * gain * k);
    return { filter: [`${matrix([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, ...rows, 0, 1 - k - at * gain * k], { in: "SourceGraphic", result: "mask" })}<feComposite in="SourceGraphic" in2="mask" operator="in"/>`] };
  },
});

const FILTERS: Record<string, Rgb> = { none: LUMA, red: [0.85, 0.15, 0], orange: [0.6, 0.4, 0], yellow: [0.45, 0.5, 0.05], green: [0.1, 0.85, 0.05], blue: [0.05, 0.25, 0.7] };
export const blackWhite = effect({
  name: "Black and white",
  about: "As shot through a coloured filter: red darkens skies, green is kind to skin.",
  category: "Colour",
  on: EVERYWHERE,
  fields: {
    lens: field.choice("Lens filter", "none", [["none", "None"], ["red", "Red"], ["orange", "Orange"], ["yellow", "Yellow"], ["green", "Green"], ["blue", "Blue"]]),
    contrast: field.number("Contrast", 1.12, 0.5, 2.5, 0.02),
    warmth: field.number("Warm tone", 0, 0, 1, 0.05),
  },
  draw: ({ lens, contrast, warmth }, { k }) => ({
    filter: [`${luminance({ in: "SourceGraphic" }, contrast, FILTERS[lens])}${gradient([between(BLACK, [0.13, 0.07, 0.03], warmth), between([0.5, 0.5, 0.5], [0.58, 0.48, 0.38], warmth), between(WHITE, [1, 0.96, 0.87], warmth)], { result: "fx" })}${fadeIn(k, "fx")}`],
  }),
});

export const cover = effect({
  name: "Fill with colour",
  about: "Covers with a flat colour. On an area it is a censor bar.",
  category: "Colour",
  on: EVERYWHERE,
  fields: { color: field.color("Colour", "#000000"), opacity: field.number("Cover", 1, 0.05, 1, 0.01) },
  draw: ({ color, opacity }, { k, css }) => ({ filter: [`${flood(css(color), opacity * k, "c")}${inside("c", "SourceGraphic", "in")}<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="in"/></feMerge>`] }),
});
