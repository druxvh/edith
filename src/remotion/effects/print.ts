import { field } from "../graphics/define";
import { effect, EVERYWHERE } from "./define";
import { blur, displace, ditherScreen, dotCell, dots, dotScreen, edges, fadeIn, flatTones, flood, gradient, inside, legible, livingNoise, luminance, matrix, mosaic, n, ownShape, softened, step, sum, unsharp } from "./filters";

/** The picture as if it were printed, drawn or painted. */

export const halftone = effect({
  name: "Halftone",
  about: "Newspaper dots that grow with the shade.",
  category: "Print",
  on: EVERYWHERE,
  fields: {
    size: field.number("Dot size", 13, 5, 60, 1),
    keep: field.toggle("Keep the colours", false),
    ink: field.color("Ink", "#14120E"),
    paper: field.color("Paper", "#F4EEDF"),
    contrast: field.number("Contrast", 1.25, 0.6, 2.5, 0.05),
  },
  draw: ({ size, keep, ink, paper, contrast }, { k, unit, screen, on, rgb, css }) => {
    const cell = dotCell(size * unit, screen);
    const cut = `${dotScreen(cell, "screen")}${softened(cell * 0.2, "SourceGraphic", "calm")}${luminance({ in: "calm", result: "l" }, contrast)}${dots("l", "screen", cell, screen, 0.06, "dots")}`;
    const paint = keep
      ? `${matrix([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0, 1], { in: "dots", result: "mask" })}<feColorMatrix in="SourceGraphic" type="saturate" values="1.5" result="vivid"/>${inside("vivid", "mask", "inked")}${flood(css(paper), 1, "paper")}<feMerge result="fx"><feMergeNode in="paper"/><feMergeNode in="inked"/></feMerge>`
      : gradient([rgb(ink), rgb(paper)], { in: "dots", result: "fx" });
    return { filter: [`${cut}${paint}${ownShape(on === "graphic", "fx")}${fadeIn(k, "fx")}`] };
  },
});

export const dither = effect({
  name: "Dither",
  about: "Coarse pixels in two or four tones, like an early computer screen.",
  category: "Print",
  on: EVERYWHERE,
  fields: {
    pixel: field.number("Pixel size", 5, 2, 24, 1),
    tones: field.choice("Tones", "2", [["2", "Two"], ["4", "Four"]]),
    dark: field.color("Dark", "#07080C"),
    light: field.color("Light", "#E9F0FF"),
    contrast: field.number("Contrast", 1.3, 0.6, 2.5, 0.05),
  },
  draw: ({ pixel, tones, dark, light, contrast }, { k, unit, screen, on, rgb }) => {
    const size = legible(pixel * unit, screen, 2);
    const spread = tones === "2" ? 0.9 : 0.34;
    const cut = tones === "2" ? step(0.5, 0.012, { result: "cut" }) : `<feComponentTransfer result="cut">${["R", "G", "B"].map((c) => `<feFunc${c} type="discrete" tableValues="0 0.333 0.667 1"/>`).join("")}</feComponentTransfer>`;
    return { filter: [`${ditherScreen(size, "screen")}${size * screen >= 4 ? mosaic(size, screen, { result: "px", graphic: on === "graphic" }) : `<feMerge result="px"><feMergeNode in="SourceGraphic"/></feMerge>`}${luminance({ in: "px", result: "l" }, contrast)}<feComposite in="l" in2="screen" operator="arithmetic" k1="0" k2="1" k3="${n(spread)}" k4="${n(-spread / 2)}"/>${cut}${gradient([rgb(dark), rgb(light)], { in: "cut", result: "fx" })}${ownShape(on === "graphic", "fx")}${fadeIn(k, "fx")}`] };
  },
});

export const sketch = effect({
  name: "Pencil sketch",
  about: "Draws the picture in pencil on paper.",
  category: "Print",
  on: EVERYWHERE,
  fields: {
    line: field.number("Line width", 7, 1, 30, 0.5),
    press: field.number("Pressure", 0.55, 0, 1, 0.01),
    shade: field.number("Shading", 0.45, 0, 1, 0.01),
    ink: field.color("Pencil", "#1B1E26"),
    paper: field.color("Paper", "#FBF8F0"),
  },
  draw: ({ line, press, shade, ink, paper }, { k, unit, rgb }) => ({
    // The old darkroom trick: a picture over its own blurred negative leaves only the lines.
    filter: [`${luminance({ in: "SourceGraphic", result: "g" })}<feComponentTransfer in="g">${["R", "G", "B"].map((c) => `<feFunc${c} type="table" tableValues="1 0"/>`).join("")}</feComponentTransfer><feMerge result="turned"><feMergeNode/></feMerge>${softened(line * unit, "turned", "neg")}<feBlend in="neg" in2="g" mode="color-dodge"/><feComponentTransfer result="lines">${["R", "G", "B"].map((c) => `<feFunc${c} type="gamma" exponent="${n(1 + press * 7)}"/>`).join("")}</feComponentTransfer><feComponentTransfer in="g" result="tone">${["R", "G", "B"].map((c) => `<feFunc${c} type="table" tableValues="${n(1 - shade)} ${n(1 - shade * 0.55)} ${n(1 - shade * 0.12)} 1 1"/>`).join("")}</feComponentTransfer><feBlend in="lines" in2="tone" mode="multiply" result="drawn"/>${gradient([rgb(ink), rgb(paper)], { in: "drawn", result: "fx" })}${fadeIn(k, "fx")}`],
  }),
});

export const comic = effect({
  name: "Comic",
  about: "Flat colours, dark outlines and dots in the shadows.",
  category: "Print",
  on: EVERYWHERE,
  fields: {
    levels: field.number("Colour steps", 5, 2, 10, 1),
    line: field.number("Outlines", 1.2, 0, 4, 0.1),
    width: field.number("Outline width", 4, 1, 16, 0.5),
    shadows: field.toggle("Dots in the shadows", true),
    size: field.number("Dot size", 11, 5, 40, 1),
    vivid: field.number("Colour", 1.5, 0.5, 3, 0.05),
  },
  draw: ({ levels, line, width, shadows, size, vivid }, { k, unit, screen, on }) => {
    const cell = dotCell(size * unit, screen);
    const flat = flatTones(levels, vivid, 5 * unit, "flat");
    const shadow = shadows ? `${dotScreen(cell, "screen")}${luminance({ in: "SourceGraphic", result: "l" })}${dots("l", "screen", cell, screen, 0.3, "dots")}<feComponentTransfer in="dots" result="soft">${["R", "G", "B"].map((c) => `<feFunc${c} type="table" tableValues="0.42 1"/>`).join("")}</feComponentTransfer><feBlend in="soft" in2="flat" mode="multiply" result="shaded"/>` : `<feMerge result="shaded"><feMergeNode in="flat"/></feMerge>`;
    const outline = line > 0 ? `${edges(line, width * unit)}<feComponentTransfer result="ink">${["R", "G", "B"].map((c) => `<feFunc${c} type="table" tableValues="1 0.2 0 0"/>`).join("")}</feComponentTransfer><feBlend in="ink" in2="shaded" mode="multiply" result="fx"/>` : `<feMerge result="fx"><feMergeNode in="shaded"/></feMerge>`;
    return { filter: [`${flat}${shadow}${outline}${ownShape(on === "graphic", "fx")}${fadeIn(k, "fx")}`] };
  },
});

export const emboss = effect({
  name: "Emboss",
  about: "Presses the picture into metal or paper.",
  category: "Print",
  on: EVERYWHERE,
  fields: {
    depth: field.number("Depth", 1.8, 0.2, 6, 0.1),
    width: field.number("Relief width", 5, 1, 24, 0.5),
    grey: field.toggle("Bare metal", true),
  },
  draw: ({ depth, width, grey }, { k, unit, screen, on }) => {
    if (on === "graphic") {
      // The shape itself is raised and lit from the top left, like letters pressed out of a sheet.
      const lit = `${blur(width * 0.5 * unit, width * 0.5 * unit, { in: "SourceAlpha", result: "height" })}<feDiffuseLighting in="height" surfaceScale="${n(depth * width * 0.9 * unit)}" diffuseConstant="1.25" lighting-color="#fff" result="light"><feDistantLight azimuth="235" elevation="48"/></feDiffuseLighting>`;
      return { filter: [`${lit}${grey ? `<feMerge result="fx"><feMergeNode in="light"/></feMerge>` : `<feComposite in="light" in2="SourceGraphic" operator="arithmetic" k1="1.06" k2="0" k3="0" k4="0" result="fx"/>`}${ownShape(true, "fx")}${fadeIn(k, "fx")}`] };
    }
    // One screen pixel at least, as a picture cannot be shifted by less.
    const d = Math.max((width * unit) / 2, 1 / screen);
    // Light from the top left: the picture shifted one way, minus the picture shifted the other.
    const relief = `${luminance({ in: "SourceGraphic", result: "l" })}<feOffset in="l" dx="${n(d, 2)}" dy="${n(d, 2)}" result="a"/><feOffset in="l" dx="${n(-d, 2)}" dy="${n(-d, 2)}" result="b"/>${sum("b", depth, "a", -depth, 0.5, "relief")}`;
    return { filter: [`${relief}${grey ? `<feMerge result="fx"><feMergeNode in="relief"/></feMerge>` : `<feBlend in="relief" in2="SourceGraphic" mode="hard-light" result="fx"/>`}${fadeIn(k, "fx")}`] };
  },
});

export const painted = effect({
  name: "Painted",
  about: "Brush strokes in place of detail.",
  category: "Print",
  on: EVERYWHERE,
  fields: {
    brush: field.number("Brush size", 4, 1, 18, 0.5),
    wobble: field.number("Loose hand", 10, 0, 60, 1),
    vivid: field.number("Colour", 1.3, 0.5, 2.5, 0.05),
  },
  draw: ({ brush, wobble, vivid }, { k, unit }) => {
    const r = brush * unit;
    return { filter: [`${livingNoise([0.022 / unit, 0.03 / unit], 1.1, "map", 5, 2)}${displace("map", wobble * 2 * unit, { in: "SourceGraphic" })}<feMorphology operator="dilate" radius="${n(r, 2)}"/><feMorphology operator="erode" radius="${n(r * 1.7, 2)}"/><feMorphology operator="dilate" radius="${n(r * 0.7, 2)}"/>${blur(r * 0.45)}<feColorMatrix type="saturate" values="${n(vivid)}" result="brushed"/><feMerge result="p"><feMergeNode in="SourceGraphic"/><feMergeNode in="brushed"/></feMerge>${unsharp(1.1, r * 0.8, { in: "p", result: "fx" })}${fadeIn(k, "fx")}`] };
  },
});

export const blueprint = effect({
  name: "Blueprint",
  about: "White lines on drafting blue.",
  category: "Print",
  on: EVERYWHERE,
  fields: {
    line: field.number("Lines", 1.5, 0.2, 5, 0.1),
    width: field.number("Line width", 4, 1, 16, 0.5),
    color: field.color("Paper", "#0B3FA8"),
    ink: field.color("Lines", "#EAF2FF"),
    shade: field.number("Shading", 0.25, 0, 1, 0.01),
  },
  draw: ({ line, width, color, ink, shade }, { k, unit, rgb }) => ({
    filter: [`${blur(0.9 * unit, 0.9 * unit, { in: "SourceGraphic", result: "calm" })}${edges(line, width * unit, { result: "e" })}${luminance({ in: "calm", result: "l" })}${sum("e", 1, "l", shade, 0)}${gradient([rgb(color), rgb(ink)], { result: "fx" })}${fadeIn(k, "fx")}`],
  }),
});
