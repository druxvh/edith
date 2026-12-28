import { CARD_NAMES, CARD_ROWS } from "../../remotion/fx/card-transitions";
import type { Direction, Ease, TransitionKind } from "../../types/timeline";

export interface TransitionTemplate {
  id: string;
  name: string;
  category: TransitionCategory;
  kind: TransitionKind;
  direction?: Direction;
  ease?: Ease;
  intensity?: number;
  color?: string;
  color2?: string;
  pieces?: number;
  blur?: number;
  x?: number;
  y?: number;
  image?: string;
  frames: number;
}
export const TRANSITION_CATEGORIES = ["Shows and explainers", "Modern", "In pieces", "Playful", "Camera", "Digital", "Organic", "Shapes", "Film and light", "3D", "Zoom", "Stylised", "Slide", "Wipe", "Dissolve"] as const;
export type TransitionCategory = (typeof TRANSITION_CATEGORIES)[number];

type Row = [name: string, kind: TransitionKind, frames: number, extra?: Partial<TransitionTemplate>];
const group = (category: TransitionCategory, rows: Row[]): TransitionTemplate[] =>
  rows.map(([name, kind, frames, extra]) => ({ id: `${kind}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, name, category, kind, frames, ...extra }));

export const TRANSITIONS: TransitionTemplate[] = [
  ...group("Shows and explainers", CARD_ROWS.map(([name, kind, frames, extra]) => [name, kind, frames, extra])),
  ...group("Modern", [
    ["Fluted glass", "fluted", 26, { intensity: 0.5 }],
    ["Depth push", "depth_push", 24, { direction: "left" }],
    ["Depth push up", "depth_push", 24, { direction: "up" }],
    ["Card swap", "card_swap", 34, { direction: "left" }],
    ["Feed swipe", "feed_swipe", 20, { direction: "up" }],
    ["Glass orb", "glass_orb", 34],
    ["Edge of light", "light_edge", 26, { direction: "right" }],
    ["Glide", "glide_blur", 18, { direction: "left" }],
    ["Glide up", "glide_blur", 18, { direction: "up" }],
    ["Parallax", "parallax", 24, { direction: "left" }],
    ["Parallax up", "parallax", 24, { direction: "up" }],
    ["Curved sheets", "curve", 28, { direction: "up" }],
    ["Curved sheets left", "curve", 28, { direction: "left" }],
    ["Staircase", "stairs", 30, { direction: "up" }],
    ["Colour wash", "gradient_wash", 30, { direction: "right" }],
    ["Focus pull", "focus_pull", 26],
    ["Warp", "warp", 26],
    ["Shockwave", "shockwave", 22],
    ["Aperture", "aperture", 26],
    ["Snapshot", "snapshot", 40, { direction: "right" }],
    ["Torn page", "paper_tear", 24, { direction: "right" }],
  ]),
  ...group("In pieces", [
    ["Reels", "reels", 30, { direction: "up", blur: 0.5 }],
    ["Side reels", "reels", 30, { direction: "left", pieces: 4, blur: 0.5 }],
    ["Razor", "ribbons", 26, { direction: "left", pieces: 2, intensity: 0 }],
    ["Ribbons", "ribbons", 28, { direction: "left", blur: 0.3 }],
    ["Interlace", "ribbons", 24, { direction: "right", pieces: 40, intensity: 0.2 }],
    ["Falling tiles", "tiles_fall", 34],
    ["Shatter", "shatter", 34],
    ["Dust", "dust", 40, { direction: "right" }],
    ["Melt", "melt", 36],
    ["Video wall", "video_wall", 44],
    ["Big video wall", "video_wall", 48, { pieces: 5 }],
    ["Jigsaw", "puzzle", 40],
    ["Spiral", "spiral", 36, { direction: "left" }],
    ["Echo slide", "echo_slide", 24, { direction: "left" }],
    ["Colour echo", "colour_echo", 26, { direction: "left" }],
  ]),
  ...group("Playful", [
    ["Shuffle", "shuffle", 34, { direction: "right" }],
    ["Jelly", "jelly_push", 30, { direction: "left" }],
    ["Drop in", "drop_in", 32, { direction: "down" }],
    ["Newspaper", "newspaper", 34],
    ["Zip", "zipper", 40],
    ["Speed lines", "speed_lines", 18],
    ["Tunnel", "tunnel", 30],
    ["Heart", "heart", 28],
    ["Bubbles", "bubbles", 34],
    ["Arrows", "chevrons", 26, { direction: "right" }],
    ["Letter rain", "digital_rain", 44],
    ["Equaliser", "equalizer", 34],
    ["Voice wave", "soundwave", 28],
    ["Inside a room", "room", 26, { direction: "left" }],
  ]),
  ...group("Camera", [
    ["Crash zoom", "crash_zoom", 16, { intensity: 0.6 }],
    ["Mirror whip", "mirror", 16, { direction: "left", intensity: 0.6 }],
    ["Mirror whip up", "mirror", 16, { direction: "up", intensity: 0.6 }],
    ["Tilt roll", "roll_through", 18, { direction: "left", intensity: 0.5 }],
    ["Stretch", "stretch", 16, { direction: "left", intensity: 0.5 }],
    ["Look through", "dolly", 24],
    ["Lens", "lens", 28],
  ]),
  ...group("Digital", [
    ["Dither", "dither", 24, { direction: "right" }],
    ["Coarse dither", "dither", 24, { direction: "up", intensity: 1 }],
    ["Pixelate", "pixelate", 20, { intensity: 0.6 }],
    ["Data mosh", "datamosh", 18, { intensity: 0.6 }],
    ["Scan lines", "scanlines", 24],
    ["Tiles", "tiles", 24, { direction: "right" }],
    ["Slices", "slices", 22, { direction: "right" }],
    ["Colour blocks", "blocks", 26, { direction: "right" }],
  ]),
  ...group("Organic", [
    ["Burn", "burn", 34, { direction: "right" }],
    ["Ink", "ink", 32],
    ["Liquid", "liquid", 28, { direction: "left" }],
    ["Smoke", "smoke", 32, { direction: "right" }],
    ["Ripple", "ripple", 28],
    ["Brush strokes", "brush", 34, { direction: "right" }],
  ]),
  ...group("Shapes", [
    ["Halftone", "circles", 24, { direction: "right" }],
    ["Hexagons", "hexagons", 28],
    ["Star", "star", 24],
  ]),
  ...group("Film and light", [
    ["Film roll", "film_roll", 20],
    ["TV off", "tv_off", 24],
    ["Spotlight", "spotlight", 40],
    ["Flicker cut", "strobe", 16],
  ]),
  ...group("Dissolve", [
    ["Cross dissolve", "fade", 18],
    ["Dip to black", "dip", 20, { color: "#000000" }],
    ["Dip to white", "dip", 20, { color: "#FFFFFF" }],
    ["Blur dissolve", "blur_fade", 20],
    ["Glow", "glow", 20],
    ["Luma bloom", "luma", 24],
  ]),
  ...group("Slide", [
    ["Slide left", "slide", 16, { direction: "left" }],
    ["Slide up", "slide", 16, { direction: "up" }],
    ["Push left", "push", 16, { direction: "left" }],
    ["Push right", "push", 16, { direction: "right" }],
    ["Push up", "push", 16, { direction: "up" }],
    ["Cover", "cover", 18, { direction: "left" }],
    ["Split open", "split", 18, { direction: "left" }],
    ["Split vertical", "split", 18, { direction: "up" }],
    ["Falling strips", "strips", 24, { direction: "right" }],
    ["Cross strips", "strips", 24, { direction: "down" }],
  ]),
  ...group("Wipe", [
    ["Wipe", "wipe", 16, { direction: "right" }],
    ["Wipe up", "wipe", 16, { direction: "up" }],
    ["Soft wipe", "soft_wipe", 20, { direction: "right" }],
    ["Clock", "clock", 24],
    ["Iris", "iris", 20],
    ["Diamond", "diamond", 20],
    ["Blinds", "blinds", 20, { direction: "right" }],
    ["Checkerboard", "checker", 26, { direction: "right" }],
    ["Zigzag", "zigzag", 20, { direction: "right" }],
  ]),
  ...group("Zoom", [
    ["Punch cut", "push_cut", 14],
    ["Zoom through", "zoom_in", 18, { intensity: 0.6 }],
    ["Pull back", "zoom_out", 18],
    ["Spin", "spin", 18, { direction: "right" }],
    ["Whip pan", "whip", 14, { direction: "left", intensity: 0.6 }],
    ["Whip tilt", "whip", 14, { direction: "up", intensity: 0.6 }],
  ]),
  ...group("Stylised", [
    ["Glitch", "glitch", 14, { intensity: 0.6 }],
    ["RGB split", "rgb_split", 14],
    ["Shake", "shake", 12, { intensity: 0.6 }],
    ["Camera flash", "flash", 12, { color: "#FFFFFF" }],
    ["Light leak", "light_leak", 26],
    ["Colour panels", "color_panels", 28, { direction: "left" }],
    ["Colour rise", "color_panels", 28, { direction: "up" }],
    ["Shutter", "shutter", 18, { direction: "up", color: "#000000" }],
    ["Side shutter", "shutter", 18, { direction: "left", color: "#000000" }],
  ]),
  ...group("3D", [
    ["Page turn", "fold", 30, { direction: "left" }],
    ["Tumble away", "tumble", 28, { direction: "right" }],
    ["Carousel", "carousel", 26, { direction: "left" }],
    ["Cube left", "cube", 22, { direction: "left" }],
    ["Cube up", "cube", 22, { direction: "up" }],
    ["Flip", "flip", 20, { direction: "left" }],
    ["Open door", "doors", 24, { direction: "left" }],
    ["Swing in", "swing", 22, { direction: "down" }],
  ]),
];

export const TRANSITION_NAMES: Record<TransitionKind, string> = {
  ...CARD_NAMES,
  fade: "Cross dissolve", dip: "Dip to colour", blur_fade: "Blur dissolve", glow: "Glow", luma: "Luma bloom",
  slide: "Slide", push: "Push", cover: "Cover", split: "Split", strips: "Strips",
  wipe: "Wipe", soft_wipe: "Soft wipe", clock: "Clock", iris: "Iris", diamond: "Diamond", blinds: "Blinds", checker: "Checkerboard", zigzag: "Zigzag",
  push_cut: "Punch cut", zoom_in: "Zoom through", zoom_out: "Pull back", spin: "Spin", whip: "Whip pan",
  glitch: "Glitch", rgb_split: "RGB split", shake: "Shake", flash: "Flash", light_leak: "Light leak", color_panels: "Colour panels", shutter: "Shutter",
  cube: "Cube", flip: "Flip", doors: "Open door", swing: "Swing in", fold: "Page turn", tumble: "Tumble away", carousel: "Carousel",
  dither: "Dither", pixelate: "Pixelate", scanlines: "Scan lines", tiles: "Tiles", slices: "Slices", datamosh: "Data mosh",
  ink: "Ink", liquid: "Liquid", burn: "Burn", ripple: "Ripple", smoke: "Smoke",
  circles: "Halftone", hexagons: "Hexagons", star: "Star", brush: "Brush strokes", blocks: "Colour blocks",
  crash_zoom: "Crash zoom", dolly: "Look through", roll_through: "Tilt roll", lens: "Lens", stretch: "Stretch",
  film_roll: "Film roll", tv_off: "TV off", strobe: "Flicker cut", spotlight: "Spotlight", mirror: "Mirror whip",
  depth_push: "Depth push", card_swap: "Card swap", feed_swipe: "Feed swipe", parallax: "Parallax", glide_blur: "Glide", fluted: "Fluted glass", glass_orb: "Glass orb", light_edge: "Edge of light", curve: "Curved sheets",
  stairs: "Staircase", gradient_wash: "Colour wash", shockwave: "Shockwave", focus_pull: "Focus pull", warp: "Warp", aperture: "Aperture", snapshot: "Snapshot", paper_tear: "Torn page",
  reels: "Reels", ribbons: "Ribbons", tiles_fall: "Falling tiles", melt: "Melt", dust: "Dust", video_wall: "Video wall", echo_slide: "Echo slide", colour_echo: "Colour echo", shatter: "Shatter", puzzle: "Jigsaw", spiral: "Spiral",
  shuffle: "Shuffle", jelly_push: "Jelly", drop_in: "Drop in", newspaper: "Newspaper", room: "Inside a room", zipper: "Zip", digital_rain: "Letter rain", tunnel: "Tunnel", heart: "Heart", bubbles: "Bubbles", chevrons: "Arrows", speed_lines: "Speed lines", equalizer: "Equaliser", soundwave: "Voice wave",
};
