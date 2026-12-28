import type { CameraMove, CaptionMode, CaptionOverride, Ease, Look, LoopKind, MotionKind } from "../../types/timeline";

export const MOTION_NAMES: Record<MotionKind, string> = {
  none: "None", fade: "Fade", rise: "Rise", drop: "Drop", from_left: "From left", from_right: "From right", zoom: "Zoom", pop: "Pop",
  shrink: "Shrink", blur: "Blur", wipe_right: "Wipe", wipe_up: "Wipe up", center_out: "Open", circle: "Circle", flip_x: "Flip up", flip_y: "Flip side",
  swing: "Swing", roll: "Roll", stamp: "Stamp", glitch: "Glitch", elastic_drop: "Bounce drop",
  unfold: "Unfold", slam: "Slam", spiral: "Spiral", skate: "Skate in", drift: "Drift in", jelly: "Jelly", scan: "Scan", flicker: "Flicker on",
  hinge: "Hinge", diamond: "Diamond", tilt_up: "Stand up", whip: "Whip in",
  blur_rise: "Blur rise", mask_up: "Behind a line", mask_side: "Side reveal", glide_in: "Glide in", float_3d: "3D float", zoom_blur: "Zoom blur", soft_wipe: "Soft wipe", soft_circle: "Soft circle",
  flash_in: "Flash in", squash: "Squash", page_open: "Page open", slant: "Slant", halftone: "Halftone",
  blinds: "Blinds", checker: "Checkers", line_open: "Screen on", stretch_in: "Stretch in", somersault: "Somersault", pendulum: "Pendulum", parachute: "Parachute", rocket: "Rocket", stop_motion: "Stop motion", ghosts: "Ghosts", corner_grow: "From the corner",
  barrel_roll: "Barrel roll", ta_da: "Ta-da", double_pop: "Double pop", land_and_grow: "Land and grow",
};
export const LOOP_NAMES: Record<LoopKind, string> = {
  none: "None", float: "Float", pulse: "Pulse", breathe: "Breathe", sway: "Sway", wiggle: "Wiggle", shake: "Shake", tilt: "3D tilt", spin: "Spin", blink: "Blink",
  bob: "Bob", orbit: "Orbit", heartbeat: "Heartbeat", swing: "Swing", glow: "Glow", flicker: "Flicker", drift: "Drift", stutter: "Stutter",
  levitate: "Levitate", sway_3d: "3D sway", shimmer: "Shimmer", push_in: "Slow push", nudge: "Nudge", boil: "Hand-drawn", hue: "Colour cycle",
  voice_grow: "Grows with the voice", voice_glow: "Glows with the voice", voice_shake: "Shakes with the voice", hop: "Hop", rubber: "Rubber", spin_3d: "3D spin", tick: "Tick", jello: "Jello", stomp: "Stomp", lean: "Lean", dance: "Dance", soft_focus: "Soft focus", slow_pan: "Slow pan", ghosts: "Ghosts",
};
export const EASE_NAMES: Record<Ease, string> = {
  smooth: "Smooth", linear: "Linear", ease_in: "Ease in", ease_out: "Ease out", snappy: "Snappy", back: "Overshoot", bounce: "Bounce", elastic: "Elastic",
  glide: "Glide", swift: "Swift", spring: "Soft spring", anticipate: "Wind up",
};
export const LOOK_NAMES: Record<Look, string> = {
  none: "Original", punch: "Punch", warm_film: "Warm film", cool_steel: "Cool steel", teal_orange: "Teal and orange", faded: "Faded",
  noir: "Noir", silver: "Silver", sunset: "Sunset", forest: "Forest", dream: "Dream", vhs: "VHS",
  golden_hour: "Golden hour", neon_night: "Neon night", clean: "Clean", matte: "Matte", bleach: "Bleach bypass", duotone: "Duotone",
};
export const MOVE_NAMES: Record<CameraMove, string> = {
  none: "Still", push_in: "Push in", pull_out: "Pull out", pan_left: "Pan left", pan_right: "Pan right", tilt_up: "Tilt up", tilt_down: "Tilt down",
  drift: "Drift", handheld: "Handheld", snap_zoom: "Snap zoom", beat_pulse: "Beat pulse", impact_shake: "Impact shake",
  zoom_steps: "Step zoom", dutch: "Dutch angle", swing_in: "Swing in", earthquake: "Earthquake", orbit: "Orbit",
};
export const CAPTION_MODE_NAMES: Record<CaptionMode, string> = {
  underline: "Underline", pill: "Pill", pop: "Pop", karaoke: "Karaoke", box: "Box", plain: "Plain", glow: "Glow", word: "One word",
  highlighter: "Highlighter", stack: "Stacked", bounce: "Bounce", scatter: "Tossed", typed: "Typed", outline: "Outline", gradient: "Gradient",
  blur_in: "Focus in", glass: "Liquid glass", serif_mix: "Serif accent", spotlight: "Spotlight", roll: "Roll up", chips: "Chips", magnet: "Magnet", block: "Slab",
};

export interface CaptionTemplate {
  id: string;
  name: string;
  /** Null goes back to whatever the look uses. */
  style: CaptionOverride | null;
}
const captions = (rows: [string, CaptionOverride][]): CaptionTemplate[] => rows.map(([name, style]) => ({ id: name.toLowerCase().replace(/\s+/g, "-"), name, style }));
export const CAPTION_TEMPLATES: CaptionTemplate[] = [
  { id: "look", name: "Match the look", style: null },
  ...captions([
    ["Focus in", { mode: "blur_in", typeface: "geist", weight: 600, color: "#FFFFFF" }],
    ["Liquid glass", { mode: "glass", typeface: "geist", weight: 600, color: "#FFFFFF" }],
    ["Serif accent", { mode: "serif_mix", typeface: "geist", weight: 600, color: "#FFFFFF", highlight: "#FFD9A8" }],
    ["Creator bold", { mode: "pop", typeface: "montserrat", weight: 900, uppercase: true, maxWords: 3, color: "#FFFFFF", highlight: "#FFE600", outline: 9, scale: 0.94 }],
    ["Spotlight", { mode: "spotlight", typeface: "inter-tight", weight: 700, color: "#FFFFFF" }],
    ["Slab", { mode: "block", typeface: "archivo-black", uppercase: true, maxWords: 4, highlight: "#FFE600" }],
    ["Magnet", { mode: "magnet", typeface: "poppins", weight: 800, color: "#FFFFFF", highlight: "#7CFF6B", maxWords: 4 }],
    ["Chips", { mode: "chips", typeface: "geist", weight: 600, color: "#FFFFFF", highlight: "#FFFFFF" }],
    ["Roll up", { mode: "roll", typeface: "bricolage", weight: 800, color: "#FFFFFF", highlight: "#FF7A5C" }],
    ["Line boxes", { mode: "plain", typeface: "inter-tight", weight: 700, color: "#0B0C0F", highlight: "#0B0C0F", backdrop: "lines", backdropColor: "#FFFFFF", backdropOpacity: 1, backdropRadius: 12, shadow: 0, maxWords: 7, lineHeight: 1.5, enter: "pop" }],
    ["Tall type", { mode: "word", typeface: "bebas", uppercase: true, position: 0.6, scale: 1.7, color: "#FFFFFF", highlight: "#FFFFFF", outline: 0, enter: "zoom" }],
    ["Side column", { mode: "blur_in", typeface: "instrument-serif", color: "#FFFFFF", align: "left", width: 0.36, offset: -0.26, position: 0.62, scale: 1.5, maxWords: 8, tracking: -0.02, lineHeight: 1.04 }],
    ["Handwritten", { mode: "roll", typeface: "caveat", weight: 700, color: "#FFFFFF", highlight: "#FFE27A", scale: 1.25, tilt: -2 }],
    ["Quiet", { mode: "plain", typeface: "geist", weight: 500, color: "#FFFFFF", highlight: "#FFFFFF", scale: 0.82, maxWords: 9, upcoming: 0.45, enter: "blur", leave: "fade" }],
    ["Neon magnet", { mode: "magnet", typeface: "unbounded", weight: 800, color: "#FFFFFF", highlight: "#7DF9FF", glow: 0.8, outline: 0, shadow: 0.5, scale: 0.72, maxWords: 3 }],
    ["Underline", { mode: "underline" }],
    ["Pill", { mode: "pill" }],
    ["Pop", { mode: "pop", uppercase: true, maxWords: 3 }],
    ["Karaoke", { mode: "karaoke", uppercase: true }],
    ["News box", { mode: "box", color: "#FFFFFF" }],
    ["Subtitle", { mode: "plain", color: "#FFFFFF", maxWords: 8 }],
    ["Neon", { mode: "glow", highlight: "#00E5FF", color: "#FFFFFF" }],
    ["One word", { mode: "word", uppercase: true, position: 0.62 }],
    ["Yellow pop", { mode: "pop", uppercase: true, maxWords: 3, highlight: "#FFE600", color: "#FFFFFF" }],
    ["Green karaoke", { mode: "karaoke", highlight: "#3DFF7C", color: "#FFFFFF" }],
    ["Centre stage", { mode: "pop", uppercase: true, maxWords: 2, scale: 1.35, position: 0.55 }],
    ["Highlighter", { mode: "highlighter", highlight: "#FFE600", color: "#FFFFFF" }],
    ["Stacked", { mode: "stack", uppercase: true, maxWords: 3, highlight: "#FFE600", color: "#FFFFFF", position: 0.66 }],
    ["Bouncy", { mode: "bounce", uppercase: true, maxWords: 4, highlight: "#7CFF6B", color: "#FFFFFF" }],
    ["Paper scraps", { mode: "scatter", uppercase: true, maxWords: 3, highlight: "#FFE600" }],
    ["Typed", { mode: "typed", uppercase: false, maxWords: 7, highlight: "#7CFF6B", color: "#FFFFFF" }],
    ["Outline", { mode: "outline", uppercase: true, maxWords: 3, color: "#FFFFFF" }],
    ["Gradient", { mode: "gradient", uppercase: false, maxWords: 4, highlight: "#FF5C8A", color: "#FFFFFF" }],
    ["Key words big", { mode: "plain", emphasis: true, highlight: "#FFE600", color: "#FFFFFF", maxWords: 5, enter: "rise", scale: 1.2 }],
    ["By speaker", { mode: "highlighter", bySpeaker: true, color: "#FFFFFF" }],
  ]),
];

export interface SoundTemplate {
  id: string;
  name: string;
  src: string;
  frames: number;
  volume: number;
}
/** Lengths match the files that scripts/sfx.mjs writes, at 30 frames a second. */
/** Music of our own, made to go round without a seam and to stay out of the way of a voice. */
export const MUSIC: SoundTemplate[] = [
  { id: "soft-light", name: "Soft light", src: "/music/soft-light.wav", frames: 720, volume: 0.5 },
  { id: "easy-walk", name: "Easy walk", src: "/music/easy-walk.wav", frames: 720, volume: 0.45 },
  { id: "forward", name: "Forward", src: "/music/forward.wav", frames: 576, volume: 0.45 },
  { id: "late-hour", name: "Late hour", src: "/music/late-hour.wav", frames: 768, volume: 0.5 },
  { id: "bright-side", name: "Bright side", src: "/music/bright-side.wav", frames: 512, volume: 0.42 },
];

export const SOUNDS: SoundTemplate[] = [
  { id: "whoosh", name: "Whoosh", src: "/sfx/whoosh.wav", frames: 21, volume: 0.7 },
  { id: "swoosh-soft", name: "Soft swoosh", src: "/sfx/swoosh-soft.wav", frames: 27, volume: 0.7 },
  { id: "whip", name: "Whip", src: "/sfx/whip.wav", frames: 10, volume: 0.7 },
  { id: "pop", name: "Pop", src: "/sfx/pop.wav", frames: 5, volume: 0.6 },
  { id: "click", name: "Click", src: "/sfx/click.wav", frames: 2, volume: 0.7 },
  { id: "ding", name: "Ding", src: "/sfx/ding.wav", frames: 45, volume: 0.45 },
  { id: "sparkle", name: "Sparkle", src: "/sfx/sparkle.wav", frames: 36, volume: 0.4 },
  { id: "impact", name: "Impact", src: "/sfx/impact.wav", frames: 39, volume: 0.8 },
  { id: "riser", name: "Riser", src: "/sfx/riser.wav", frames: 60, volume: 0.5 },
  { id: "glitch", name: "Glitch", src: "/sfx/glitch.wav", frames: 13, volume: 0.35 },
  { id: "shutter", name: "Camera shutter", src: "/sfx/shutter.wav", frames: 7, volume: 0.7 },
  { id: "typing", name: "Typing", src: "/sfx/typing.wav", frames: 31, volume: 0.6 },
];
