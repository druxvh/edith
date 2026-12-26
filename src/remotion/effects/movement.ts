import { jitter, wander } from "../fx/noise";
import { field } from "../graphics/define";
import { effect, EVERYWHERE, PICTURES, type EffectFrame } from "./define";
import { displace, livingNoise, matrix, n, ribMap, smoothJags, waveMap } from "./filters";

/** Bends, shakes and beats. */

const px = (value: number) => `${value.toFixed(2)}px`;
/** Enlarges a picture just enough that a shifted edge never shows. */
const room = ({ on, width, height }: EffectFrame, x: number, y = x) => (on === "picture" ? `scale(${n(1 + Math.max((x * 2) / width, (y * 2) / height), 4)})` : undefined);

export const wave = effect({
  name: "Wave",
  about: "Rows or columns sway like cloth or water.",
  category: "Movement",
  on: EVERYWHERE,
  fields: {
    direction: field.choice("Waves run", "down", [["down", "Up and down"], ["across", "Across"]]),
    height: field.number("Height", 18, 1, 160, 1),
    length: field.number("Length", 320, 60, 1200, 10),
    speed: field.number("Speed", 0.8, -4, 4, 0.05),
  },
  draw: ({ direction, height, length, speed }, frame) => {
    const { k, t, unit, screen } = frame;
    const size = height * k * unit;
    const across = direction === "across";
    const extent = Math.max(frame.width, frame.height) * 1.2;
    return { filter: size > 0.3 ? [`${waveMap(length * unit, -t * speed * Math.PI * 2, across, extent, "map")}${displace("map", size * 2, {}, across ? "GR" : "RG")}${smoothJags(screen)}`] : [], transform: room(frame, across ? 0 : size, across ? size : 0) };
  },
});

export const heatHaze = effect({
  name: "Heat haze",
  about: "Air shimmering over a hot road.",
  category: "Movement",
  on: EVERYWHERE,
  fields: {
    strength: field.number("Strength", 8, 1, 120, 1),
    size: field.number("Ripple size", 90, 20, 600, 5),
    speed: field.number("Speed", 1.1, 0, 5, 0.05),
  },
  draw: ({ strength, size, speed }, frame) => {
    const { k, t, unit, screen } = frame;
    const force = strength * k * unit;
    return { filter: force > 0.3 ? [`${livingNoise([1 / (size * 1.4 * unit), 1 / (size * unit)], t * speed, "map")}${displace("map", force * 3.4)}${smoothJags(screen)}`] : [], transform: room(frame, force) };
  },
});

export const underwater = effect({
  name: "Underwater",
  about: "Slow swells, blue light and moving caustics.",
  category: "Movement",
  on: PICTURES,
  fields: {
    strength: field.number("Swell", 26, 0, 140, 1),
    size: field.number("Size", 260, 60, 900, 10),
    speed: field.number("Speed", 0.7, 0, 4, 0.05),
    color: field.color("Water", "#0E7FA6"),
    depth: field.number("Depth", 0.5, 0, 1, 0.05),
  },
  draw: ({ strength, size, speed, color, depth }, frame) => {
    const { k, t, unit, screen, rgb, css } = frame;
    const c = rgb(color);
    const force = strength * k * unit;
    const d = depth * k * 0.62;
    const tint = matrix([1 - d * (1 - c[0] * 0.8), 0, 0, 0, c[0] * d * 0.25, 0, 1 - d * (1 - c[1]) * 0.7, 0, 0, c[1] * d * 0.25, 0, 0, 1 - d * (1 - c[2]) * 0.4, 0, c[2] * d * 0.3, 0, 0, 0, 1, 0]);
    const glints = [0, 1, 2].map((i) => `radial-gradient(ellipse ${n(24 + i * 9)}% ${n(9 + i * 4)}% at ${n(50 + wander(t * speed * 0.8, i * 3) * 45)}% ${n(18 + i * 24 + wander(t * speed, i * 5 + 2) * 14)}%, rgba(255,255,255,${n(0.16 * k)}), transparent 70%)`);
    return {
      filter: [`${livingNoise([1 / (size * 1.5 * unit), 1 / (size * unit)], t * speed, "map", 6, 2)}${displace("map", Math.max(0.01, force * 3.2))}${smoothJags(screen)}${tint}`],
      transform: room(frame, force),
      over: [{ mixBlendMode: "screen", background: glints.join(", ") }, { background: `linear-gradient(transparent 30%, ${css(color)} 160%)`, opacity: depth * k * 0.8 }],
    };
  },
});

export const flutedGlass = effect({
  name: "Fluted glass",
  about: "Ribbed glass in front of the picture, each rib bending its own strip.",
  category: "Movement",
  on: PICTURES,
  fields: {
    rib: field.number("Rib width", 74, 12, 320, 2),
    bend: field.number("Bend", 1.3, 0.1, 3.5, 0.05),
    direction: field.choice("Ribs", "upright", [["upright", "Upright"], ["lying", "Lying"]]),
    shine: field.number("Shine", 0.7, 0, 1, 0.05),
  },
  draw: ({ rib, bend, direction, shine }, frame) => {
    const { k, unit, width, height } = frame;
    const size = rib * unit;
    const upright = direction === "upright";
    const line = px(size);
    return {
      filter: k > 0.01 ? [`${ribMap(size, upright, Math.max(width, height) * 1.1, "ribs")}${displace("ribs", size * bend * k)}`] : [],
      transform: room(frame, upright ? size * bend * 0.5 * k : 0, upright ? 0 : size * bend * 0.5 * k),
      over: shine > 0 ? [{ opacity: shine * k, background: `repeating-linear-gradient(${upright ? 90 : 180}deg, rgba(255,255,255,0.3) 0, rgba(255,255,255,0.05) calc(${line} * 0.14), transparent calc(${line} * 0.5), rgba(0,0,0,0.18) calc(${line} * 0.93), rgba(0,0,0,0.28) ${line})` }] : [],
    };
  },
});

export const frostedGlass = effect({
  name: "Frosted glass",
  about: "Rough glass that scatters what is behind it.",
  category: "Movement",
  on: EVERYWHERE,
  fields: {
    rough: field.number("Roughness", 42, 4, 200, 2),
    grain: field.number("Grain size", 9, 2, 60, 1),
    soft: field.number("Blur", 3, 0, 30, 0.5),
  },
  draw: ({ rough, grain, soft }, frame) => {
    const { k, unit } = frame;
    const force = rough * k * unit;
    return { filter: force > 0.3 ? [`<feTurbulence type="fractalNoise" baseFrequency="${n(1 / (grain * 2.4 * unit), 4)}" numOctaves="2" seed="8"/>${matrix([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1], { result: "map" })}${displace("map", force)}`, `blur(${px(soft * k * unit)})`] : [], transform: room(frame, force * 0.4) };
  },
});

export const shake = effect({
  name: "Shake",
  about: "Camera shake: rough like an impact, or smooth like a held camera.",
  category: "Movement",
  on: ["picture", "graphic"],
  fields: {
    strength: field.number("Strength", 14, 1, 120, 1),
    speed: field.number("Speed", 1, 0.1, 4, 0.05),
    turn: field.number("Turning", 0.6, 0, 8, 0.1, "°"),
    feel: field.choice("Feel", "smooth", [["smooth", "Smooth"], ["rough", "Rough"]]),
  },
  draw: ({ strength, speed, turn, feel }, frame) => {
    const { k, t, unit, width, height } = frame;
    const at = (seed: number) => (feel === "smooth" ? wander(t * speed * 5, seed) : jitter(Math.floor(t * speed * 15) + seed * 31));
    const force = strength * k * unit;
    const angle = turn * k;
    const spare = frame.on === "picture" ? 1 + Math.max((force * 2) / width, (force * 2) / height) + Math.abs(Math.sin((angle * Math.PI) / 180)) * Math.max(width / height, height / width) : 1;
    return { transform: `translate(${px(at(1) * force)}, ${px(at(5) * force)}) rotate(${n(at(9) * angle)}deg) scale(${n(spare, 4)})` };
  },
});

export const voiceZoom = effect({
  name: "Voice zoom",
  about: "Pushes in as the voice gets louder.",
  category: "Movement",
  on: ["picture", "graphic"],
  fields: {
    strength: field.number("Zoom", 0.1, 0.01, 0.6, 0.01),
    calm: field.number("Smoothing", 5, 0, 14, 1),
  },
  draw: ({ strength, calm }, { k, voice }) => {
    let sum = 0;
    let weight = 0;
    // Recent loudness counts most, so it rises at once and settles slowly.
    for (let i = 0; i <= calm; i++) {
      const w = 1 - i / (calm + 1);
      sum += voice(-i) * w;
      weight += w;
    }
    return { transform: `scale(${n(1 + strength * k * (sum / weight), 4)})` };
  },
});

export const beatZoom = effect({
  name: "Beat zoom",
  about: "Kicks in time with a tempo you set.",
  category: "Movement",
  on: ["picture", "graphic"],
  fields: {
    bpm: field.number("Beats a minute", 100, 30, 220, 1),
    strength: field.number("Kick", 0.08, 0.01, 0.5, 0.01),
    turn: field.number("Twist", 0, 0, 10, 0.5, "°"),
    offset: field.number("Shift the beat", 0, 0, 1, 0.01),
  },
  draw: ({ bpm, strength, turn, offset }, { k, t }) => {
    const beats = (t * bpm) / 60 + offset;
    const kick = Math.exp(-(beats % 1) * 5.5) * k;
    return { transform: `scale(${n(1 + strength * kick, 4)}) rotate(${n(turn * kick * (Math.floor(beats) % 2 ? 1 : -1))}deg)` };
  },
});

export const drift = effect({
  name: "Slow drift",
  about: "The picture floats and breathes, so nothing sits quite still.",
  category: "Movement",
  on: ["picture", "graphic"],
  fields: {
    zoom: field.number("Zoom", 0.05, 0, 0.4, 0.01),
    move: field.number("Wander", 14, 0, 120, 1),
    speed: field.number("Speed", 0.4, 0.05, 2, 0.05),
  },
  draw: ({ zoom, move, speed }, frame) => {
    const { k, t, unit, width, height } = frame;
    const force = move * k * unit;
    const spare = frame.on === "picture" ? Math.max((force * 2) / width, (force * 2) / height) : 0;
    return { transform: `translate(${px(wander(t * speed, 3) * force)}, ${px(wander(t * speed * 0.9, 7) * force)}) scale(${n(1 + spare + zoom * k * (0.5 + 0.5 * Math.sin(t * speed * 1.4)), 4)})` };
  },
});

export const tilt3d = effect({
  name: "3D tilt",
  about: "Turns the picture in space, still or swaying.",
  category: "Movement",
  on: ["picture", "graphic"],
  fields: {
    across: field.number("Turn left or right", 18, -70, 70, 1, "°"),
    down: field.number("Tip back or forward", 6, -70, 70, 1, "°"),
    roll: field.number("Roll", 0, -45, 45, 1, "°"),
    size: field.number("Size", 0.8, 0.3, 1.6, 0.01),
    sway: field.number("Sway", 0.25, 0, 1, 0.05),
    round: field.number("Round corners", 24, 0, 200, 2),
  },
  draw: ({ across, down, roll, size, sway, round }, { k, t, unit, on }) => {
    const live = (angle: number, seed: number) => (angle + wander(t * 1.1, seed) * sway * 14) * k;
    return { transform: `perspective(${px(1900 * unit)}) scale(${n(1 + (size - 1) * k, 4)}) rotateX(${n(live(down, 2))}deg) rotateY(${n(live(across, 6))}deg) rotateZ(${n(roll * k)}deg)`, clip: on === "picture" && round > 0 ? `inset(0 round ${px(round * unit * k)})` : undefined };
  },
});

export const mirror = effect({
  name: "Mirror",
  about: "One half of the picture meets its own reflection.",
  category: "Movement",
  on: ["picture"],
  fields: { side: field.choice("Keep the", "left", [["left", "Left"], ["right", "Right"], ["top", "Top"], ["bottom", "Bottom"]]) },
  draw: ({ side }, { k }) => {
    if (k < 0.5) return {};
    const flat = side === "left" || side === "right";
    const far = side === "right" || side === "bottom";
    // The box is half the frame and the browser reflects it. The picture inside keeps its full size.
    return {
      outer: { overflow: "hidden", ...(flat ? { width: "50%", left: far ? "50%" : 0, right: "auto" } : { height: "50%", top: far ? "50%" : 0, bottom: "auto" }), WebkitBoxReflect: `${{ left: "right", right: "left", top: "below", bottom: "above" }[side]} -1px` },
      inner: flat ? { width: "200%", left: far ? "-100%" : 0, right: "auto" } : { height: "200%", top: far ? "-100%" : 0, bottom: "auto" },
    };
  },
});
