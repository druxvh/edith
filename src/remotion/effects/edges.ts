import { field } from "../graphics/define";
import { effect, EVERYWHERE, PICTURES } from "./define";
import { blur, flood, inside, merge, n, solidShape, step } from "./filters";

/** Borders, corners and vignettes, then what a single graphic can wear. */

const px = (value: number) => `${value.toFixed(2)}px`;

export const vignette = effect({
  name: "Vignette",
  about: "Darker or tinted towards the edges, so the eye stays in the middle.",
  category: "Edges",
  on: PICTURES,
  fields: {
    strength: field.number("Strength", 0.75, 0.05, 1, 0.01),
    size: field.number("Clear middle", 0.42, 0, 1, 0.01),
    softness: field.number("Soft edge", 0.75, 0.05, 1.2, 0.01),
    color: field.color("Colour", "#000000"),
  },
  draw: ({ strength, size, softness, color }, { k, rgb }) => {
    const [r, g, b] = rgb(color).map((v) => Math.round(v * 255));
    return { over: [{ background: `radial-gradient(ellipse at 50% 50%, rgba(${r},${g},${b},0) ${n(size * 100)}%, rgba(${r},${g},${b},${n(strength * k)}) ${n((size + softness) * 100)}%)` }] };
  },
});

export const roundCorners = effect({
  name: "Rounded frame",
  about: "Pulls the picture in from the edges and rounds its corners.",
  category: "Edges",
  on: ["picture", "graphic"],
  fields: {
    round: field.number("Corners", 60, 0, 540, 2),
    margin: field.number("Margin", 40, 0, 300, 2),
  },
  draw: ({ round, margin }, { k, unit }) => ({ clip: `inset(${px(margin * k * unit)} round ${px(round * k * unit)})` }),
});

export const border = effect({
  name: "Border",
  about: "A line around the picture, at the edge or set in from it.",
  category: "Edges",
  on: PICTURES,
  fields: {
    width: field.number("Width", 14, 1, 120, 1),
    inset: field.number("Set in by", 36, 0, 300, 2),
    round: field.number("Corners", 0, 0, 400, 2),
    style: field.choice("Line", "solid", [["solid", "Solid"], ["double", "Double"], ["dashed", "Dashed"], ["corners", "Corners"]]),
    color: field.color("Colour", "white"),
  },
  draw: ({ width: thick, inset, round, style, color }, { k, unit, css }) => {
    const at = px(inset * unit);
    const line = thick * unit;
    const ink = css(color);
    if (style === "corners") {
      const long = px(line * 8);
      const w = px(line);
      const spots = [["left", "top"], ["right", "top"], ["left", "bottom"], ["right", "bottom"]];
      return { over: [{ inset: at, opacity: k, backgroundRepeat: "no-repeat", backgroundImage: Array(8).fill(`linear-gradient(${ink}, ${ink})`).join(", "), backgroundPosition: spots.flatMap(([x, y]) => [`${x} ${y}`, `${x} ${y}`]).join(", "), backgroundSize: spots.flatMap(() => [`${long} ${w}`, `${w} ${long}`]).join(", ") }] };
    }
    return { over: [{ inset: at, boxSizing: "border-box", border: `${px(line)} ${style} ${ink}`, borderRadius: px(round * unit), opacity: k }] };
  },
});

export const softEdges = effect({
  name: "Soft edges",
  about: "Lets the sides fade away.",
  category: "Edges",
  on: ["picture", "graphic"],
  fields: { feather: field.number("Fade", 120, 4, 600, 2) },
  draw: ({ feather }, { k, unit }) => {
    const f = px(feather * k * unit);
    const image = `linear-gradient(90deg, transparent, #000 ${f}, #000 calc(100% - ${f}), transparent), linear-gradient(transparent, #000 ${f}, #000 calc(100% - ${f}), transparent)`;
    return { mask: { maskImage: image, WebkitMaskImage: image, maskComposite: "intersect", WebkitMaskComposite: "source-in" } };
  },
});

export const crop = effect({
  name: "Crop",
  about: "Cuts away from any side.",
  category: "Edges",
  on: ["picture", "graphic"],
  fields: {
    left: field.number("Left", 0.18, 0, 0.95, 0.01),
    right: field.number("Right", 0.18, 0, 0.95, 0.01),
    top: field.number("Top", 0, 0, 0.95, 0.01),
    bottom: field.number("Bottom", 0, 0, 0.95, 0.01),
  },
  draw: ({ left, right, top, bottom }, { k }) => ({ clip: `inset(${[top, right, bottom, left].map((v) => `${n(v * k * 100)}%`).join(" ")})` }),
});

/* ------------------------------------------------------------------ */
/* For one graphic                                                     */
/* ------------------------------------------------------------------ */

export const dropShadow = effect({
  name: "Drop shadow",
  about: "Lifts a graphic off the picture.",
  category: "Graphics",
  on: ["graphic"],
  fields: {
    distance: field.number("Distance", 22, 0, 200, 1),
    angle: field.number("Direction", 90, -180, 180, 5, "°"),
    softness: field.number("Softness", 26, 0, 160, 1),
    opacity: field.number("Strength", 0.6, 0.05, 1, 0.01),
    color: field.color("Colour", "#000000"),
  },
  draw: ({ distance, angle, softness, opacity, color }, { k, unit, rgb }) => {
    const [r, g, b] = rgb(color).map((v) => Math.round(v * 255));
    const a = (angle * Math.PI) / 180;
    return { filter: [`drop-shadow(${px(Math.cos(a) * distance * unit)} ${px(Math.sin(a) * distance * unit)} ${px(softness * unit)} rgba(${r},${g},${b},${n(opacity * k)}))`] };
  },
});

export const outline = effect({
  name: "Outline",
  about: "A line round the shape of a graphic, like a sticker.",
  category: "Graphics",
  on: ["graphic"],
  fields: { width: field.number("Width", 8, 1, 60, 0.5), color: field.color("Colour", "black"), solid: field.toggle("Ignore soft shadows", true) },
  draw: ({ width, color, solid }, { k, unit, css }) => {
    const w = width * k * unit;
    // Grown, softened and cut again, because growing alone leaves square corners.
    return { filter: w > 0.2 ? [`${solidShape(solid, "shape")}<feMorphology in="shape" operator="dilate" radius="${n(w, 2)}"/>${blur(Math.max(0.4, w * 0.35))}${step(0.42, 0.3, { result: "grown" }, ["A"])}${flood(css(color), 1, "ink")}${inside("ink", "grown", "line")}${inside("SourceGraphic", "shape", "top")}${merge("SourceGraphic", "line", "top")}`] : [] };
  },
});

export const glow = effect({
  name: "Glow",
  about: "Light behind a graphic, in its own shape.",
  category: "Graphics",
  on: ["graphic"],
  fields: { size: field.number("Spread", 34, 2, 200, 1), strength: field.number("Strength", 1.2, 0.1, 3, 0.05), color: field.color("Colour", "accent") },
  draw: ({ size, strength, color }, { k, unit, css }) => ({
    filter: [`${blur(size * 0.35 * unit, size * 0.35 * unit, { in: "SourceAlpha", result: "near" })}${blur(size * unit, size * unit, { in: "SourceAlpha", result: "far" })}<feMerge result="halo"><feMergeNode in="far"/><feMergeNode in="near"/></feMerge><feComponentTransfer in="halo" result="lit"><feFuncA type="linear" slope="${n(strength * k)}"/></feComponentTransfer>${flood(css(color), 1, "ink")}${inside("ink", "lit", "light")}<feMerge><feMergeNode in="light"/><feMergeNode in="SourceGraphic"/></feMerge>`],
  }),
});

export const longShadow = effect({
  name: "Long shadow",
  about: "A solid shadow that runs off at an angle, for bold type.",
  category: "Graphics",
  on: ["graphic"],
  fields: { length: field.number("Length", 90, 4, 400, 2), angle: field.number("Direction", 45, -180, 180, 5, "°"), color: field.color("Colour", "accent"), opacity: field.number("Strength", 1, 0.1, 1, 0.05), solid: field.toggle("Ignore soft shadows", true) },
  draw: ({ length, angle, color, opacity, solid }, { k, unit, css }) => {
    const total = Math.max(1, length * k * unit);
    const a = (angle * Math.PI) / 180;
    // Doubling each time reaches any length in a handful of steps.
    let reach = 1;
    let body = solidShape(solid, "s0");
    let i = 0;
    while (reach < total && i < 10) {
      const move = Math.min(reach, total - reach);
      body += `<feOffset in="s${i}" dx="${n(Math.cos(a) * move, 2)}" dy="${n(Math.sin(a) * move, 2)}" result="o${i}"/><feMerge result="s${i + 1}"><feMergeNode in="s${i}"/><feMergeNode in="o${i}"/></feMerge>`;
      reach += move;
      i += 1;
    }
    return { filter: k > 0.01 ? [`${body}${flood(css(color), opacity, "ink")}${inside("ink", `s${i}`, "shade")}${inside("SourceGraphic", "s0", "top")}${merge("SourceGraphic", "shade", "top")}`] : [] };
  },
});

export const reflection = effect({
  name: "Reflection",
  about: "A fading mirror image under a graphic, as on polished glass.",
  category: "Graphics",
  on: ["graphic"],
  fields: { gap: field.number("Gap", 6, -60, 120, 1), length: field.number("Length", 0.55, 0.1, 1, 0.01), strength: field.number("Strength", 0.45, 0.05, 1, 0.01) },
  draw: ({ gap, length, strength }, { k, unit }) => ({ outer: { WebkitBoxReflect: `below ${px(gap * unit)} linear-gradient(transparent ${n((1 - length) * 100)}%, rgba(0,0,0,${n(strength * k)}))` } }),
});

export const fade = effect({
  name: "See-through",
  about: "Lets what is behind show. With a pulse or the voice it comes and goes.",
  category: "Graphics",
  on: EVERYWHERE.filter((s) => s !== "area"),
  fields: { opacity: field.number("Leaves", 0.35, 0, 0.95, 0.01) },
  draw: ({ opacity }, { k }) => ({ filter: [`opacity(${n(1 - (1 - opacity) * k)})`] }),
});
