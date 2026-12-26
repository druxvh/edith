import { field } from "../graphics/define";
import { effect, EVERYWHERE, PICTURES, type EffectFrame } from "./define";
import { blur, fadeIn, luminance, matrix, mosaic, n, softened, sum, unsharp } from "./filters";

/** What is sharp and what is not. */

const px = (value: number) => `${value.toFixed(2)}px`;
const pct = (value: number) => `${(value * 100).toFixed(2)}%`;
/** A blurred picture lets the background in at its edges, so it is enlarged by as much as that takes. */
const cover = ({ on, width, height }: EffectFrame, spread: number) => (on === "picture" && spread > 0.5 ? `scale(${(1 + (spread * 2.4) / Math.min(width, height)).toFixed(4)})` : undefined);
const veil = (filter: string, mask: string) => ({ backdropFilter: filter, WebkitBackdropFilter: filter, maskImage: mask, WebkitMaskImage: mask });

export const softBlur = effect({
  name: "Blur",
  about: "Softens everything evenly.",
  category: "Focus",
  on: EVERYWHERE,
  fields: { radius: field.number("Radius", 26, 1, 140, 1) },
  draw: ({ radius }, frame) => {
    const size = radius * frame.k * frame.unit;
    return { filter: [`blur(${px(size)})`], transform: cover(frame, size) };
  },
});

export const motionBlur = effect({
  name: "Motion blur",
  about: "Smears along one direction, as a slow shutter would.",
  category: "Focus",
  on: EVERYWHERE,
  fields: {
    direction: field.choice("Direction", "across", [["across", "Across"], ["down", "Up and down"]]),
    length: field.number("Length", 60, 2, 320, 2),
  },
  draw: ({ direction, length }, frame) => {
    const size = length * 0.5 * frame.k * frame.unit;
    return { filter: [direction === "across" ? blur(size, 0.01) : blur(0.01, size)], transform: cover(frame, size) };
  },
});

export const tiltShift = effect({
  name: "Tilt shift",
  about: "Keeps one band sharp and lets the rest fall out of focus, like a miniature.",
  category: "Focus",
  on: PICTURES,
  fields: {
    centre: field.number("Sharp at", 0.5, 0, 1, 0.01),
    band: field.number("Width of the band", 0.3, 0.04, 0.9, 0.01),
    radius: field.number("Blur", 18, 2, 80, 1),
    turned: field.toggle("Upright band", false),
    vivid: field.number("Colour boost", 0.25, 0, 1, 0.05),
  },
  draw: ({ centre, band, radius, turned, vivid }, { k, unit }) => {
    const side = turned ? "to right" : "to bottom";
    const at = (reach: number) => pct(Math.min(1.4, Math.max(-0.4, centre + reach)));
    const band2 = (inner: number, outer: number) => `linear-gradient(${side}, #000 ${at(-outer)}, transparent ${at(-inner)}, transparent ${at(inner)}, #000 ${at(outer)})`;
    const full = radius * k * unit;
    return {
      filter: vivid > 0 ? [`saturate(${n(1 + vivid * k)})`] : [],
      over: [veil(`blur(${px(full * 0.45)})`, band2(band * 0.5, band * 0.5 + 0.12)), veil(`blur(${px(full)})`, band2(band * 0.5 + 0.12, band * 0.5 + 0.34))],
    };
  },
});

export const focusSpot = effect({
  name: "Focus spot",
  about: "One soft circle stays sharp and bright. Good for pointing at something.",
  category: "Focus",
  on: PICTURES,
  fields: {
    x: field.number("Across", 0.5, 0, 1, 0.01),
    y: field.number("Down", 0.45, 0, 1, 0.01),
    size: field.number("Size", 0.42, 0.05, 1.2, 0.01),
    softness: field.number("Soft edge", 0.8, 0, 1, 0.01),
    radius: field.number("Blur outside", 16, 0, 80, 1),
    dim: field.number("Darker outside", 0.3, 0, 1, 0.01),
  },
  draw: ({ x, y, size, softness, radius, dim }, { k, unit, width, height }) => {
    const reach = (size * Math.min(width, height)) / 2;
    const place = `${px(reach * (1 + softness))} ${px(reach * (1 + softness))} at ${pct(x)} ${pct(y)}`;
    const open = pct(Math.max(0.02, 1 - softness * 0.75));
    return {
      over: [
        ...(radius > 0 ? [veil(`blur(${px(radius * k * unit)})`, `radial-gradient(ellipse ${place}, transparent ${open}, #000 100%)`)] : []),
        ...(dim > 0 ? [{ background: `radial-gradient(ellipse ${place}, rgba(0,0,0,0) ${open}, rgba(0,0,0,${n(dim * k)}) 100%)` }] : []),
      ],
    };
  },
});

export const sharpen = effect({
  name: "Sharpen",
  about: "Makes edges crisper. Helps soft webcam footage.",
  category: "Focus",
  on: EVERYWHERE,
  fields: { strength: field.number("Strength", 0.9, 0.05, 3, 0.05), radius: field.number("Radius", 2.2, 0.5, 12, 0.1) },
  draw: ({ strength, radius }, { k, unit }) => ({ filter: [unsharp(strength * k, radius * unit)] }),
});

export const pixelate = effect({
  name: "Pixelate",
  about: "Turns the picture into blocks. On an area it hides a face, a name or a number plate.",
  category: "Focus",
  on: EVERYWHERE,
  fields: { size: field.number("Block size", 28, 4, 200, 1) },
  draw: ({ size }, { k, unit, screen, on }) => ({ filter: k > 0.02 ? [mosaic(size * (0.25 + 0.75 * k) * unit, screen, { graphic: on === "graphic" })] : [] }),
});

export const dreamLens = effect({
  name: "Dream lens",
  about: "A veil of soft light over a sharp picture, like a stocking over the lens.",
  category: "Focus",
  on: EVERYWHERE,
  fields: {
    radius: field.number("Softness", 24, 4, 90, 1),
    glow: field.number("Glow", 0.55, 0, 1, 0.01),
    lift: field.number("Lift the shadows", 0.12, 0, 0.5, 0.01),
  },
  draw: ({ radius, glow, lift }, { k, unit }) => ({
    filter: [`${softened(radius * unit, "SourceGraphic", "soft")}<feBlend in="soft" in2="SourceGraphic" mode="screen" result="lit"/><feComposite in="lit" in2="soft" operator="arithmetic" k1="0" k2="${n(glow)}" k3="${n(1 - glow)}" k4="0" result="veil"/>${matrix([1 - lift, 0, 0, 0, lift, 0, 1 - lift, 0, 0, lift, 0, 0, 1 - lift, 0, lift, 0, 0, 0, 1, 0], { in: "veil", result: "fx" })}${fadeIn(k * 0.75, "fx")}`],
  }),
});

export const detail = effect({
  name: "Clarity",
  about: "Adds local contrast, so skin, cloth and rooms gain depth without looking harsh.",
  category: "Focus",
  on: EVERYWHERE,
  fields: {
    strength: field.number("Strength", 0.5, 0.05, 1.5, 0.05),
    radius: field.number("Radius", 26, 4, 90, 1),
  },
  draw: ({ strength, radius }, { k, unit }) => {
    const a = strength * k;
    // Brightness minus its own blur, added back on top.
    return { filter: [`${luminance({ in: "SourceGraphic", result: "l" })}${softened(radius * unit, "l", "b")}${sum("l", 0.5, "b", -0.5, 0.5, "d")}<feComposite in="SourceGraphic" in2="d" operator="arithmetic" k1="0" k2="1" k3="${n(a * 2)}" k4="${n(-a)}"/>`] };
  },
});
