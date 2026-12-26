import { MOTION_GRAPHICS } from "../../remotion/graphics";
import { MOTION_CATEGORIES, type MotionCategory } from "../../remotion/graphics/define";
import type { Param, Placement, Stage } from "../../types/timeline";
import type { GraphicTemplate } from "./graphics";

export { MOTION_CATEGORIES };

/**
 * Ready-made motion graphics. The picture behind matters as much as the graphic: big type
 * dims the speaker, side by side layouts make room, small things stay out of the way.
 */
interface Extra {
  name?: string;
  params?: Record<string, Param>;
  y?: number;
  x?: number;
  scale?: number;
  stage?: Stage;
  placement?: Placement;
  seconds?: number;
}
const make = (kind: string, { name, params = {}, x = 0, y = 0, scale = 1, stage, placement, seconds }: Extra = {}): MotionTemplate => {
  const def = MOTION_GRAPHICS[kind];
  return {
    id: `motion-${kind}${name ? `-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : ""}`,
    name: name ?? def.name,
    category: def.category,
    seconds: seconds ?? def.seconds,
    block: {
      type: "motion",
      placement: placement ?? (def.layout === "card" ? "right" : "center"),
      props: { kind, params },
      ...((x !== 0 || y !== 0 || scale !== 1) && { transform: { x, y, scale, rotation: 0, opacity: 1 } }),
      ...(stage && { stage }),
    },
  };
};
export type MotionTemplate = Omit<GraphicTemplate, "category"> & { category: MotionCategory };

export const MOTION_TEMPLATES: MotionTemplate[] = [
  // Text effects
  make("keynote_headline", { stage: "dim" }),
  make("keynote_headline", { name: "Colour headline", params: { text: "Made of light", fill: "aurora", size: 210 }, stage: "dim" }),
  make("editorial_headline", { stage: "dim" }),
  make("video_in_type"),
  make("slab_title", { stage: "blur" }),
  make("designer_cursor", { stage: "dim" }),
  make("flap_board", { stage: "blur" }),
  make("deep_type", { stage: "dim" }),
  make("fading_lines", { stage: "dim" }),
  make("turning_badge", { x: 640, y: -250 }),
  make("word_reveal", { y: 270 }),
  make("word_reveal", { name: "Blur in", params: { style: "blur", by: "letters", stagger: 0.03, text: "Out of the blur", highlight: "" }, y: 270 }),
  make("word_reveal", { name: "Flip in", params: { style: "flip", by: "letters", stagger: 0.04, text: "Letters stand up", highlight: "up" }, y: 270 }),
  make("highlighter", { y: 270 }),
  make("highlighter", { name: "Strike out", params: { text: "The old way still works", highlight: "still works", style: "strike", marker: "#FF3B30" }, y: 270 }),
  make("highlighter", { name: "Boxed words", params: { text: "Look at this part here", highlight: "this part", style: "box" }, y: 270 }),
  make("scramble", { y: 270 }),
  make("sliced_title", { stage: "dim" }),
  make("echo_text", { stage: "dim" }),
  make("outline_fill", { stage: "dim" }),
  make("shine_text", { stage: "dim" }),
  make("word_swap", { y: 280 }),
  make("word_swap", { name: "Boxed swap", params: { boxed: true, before: "Built for", words: ["podcasts", "interviews", "courses"] }, y: 280 }),
  make("wave_text", { y: 270 }),
  make("neon_sign", { stage: "dim" }),
  make("sticker_text", { x: 520, y: -230 }),
  make("stacked_type"),
  make("stacked_type", { name: "Type over video", params: { cover: false, lines: ["THIS", "CHANGES", "EVERYTHING"] }, stage: "dim" }),
  make("text_rows"),
  make("text_rows", { name: "Single ribbon", params: { rows: 1, cover: false, angle: -6, size: 130, text: "BREAKING", outline: false, color: "white" } }),
  // Glass
  make("glass_panel", { x: 430, y: 170 }),
  make("glass_panel", { name: "Smoked panel", params: { tint: "dark", icon: "lightbulb", title: "Write this down", text: "One idea at a time. Everything else waits its turn." }, x: 430, y: 170 }),
  make("live_pill", { y: -390 }),
  make("live_pill", { name: "Live pill, progress", params: { title: "Two minutes left", text: "Stay for the last question", icon: "timer", meter: "ring" }, y: -390 }),
  make("glass_name", { x: -480, y: 300 }),
  make("voice_note", { y: 270 }),
  make("now_playing", { y: 250 }),
  make("ai_prompt", { stage: "blur" }),
  make("ai_prompt", { name: "AI prompt, light", params: { mode: "light", text: "Give me one question nobody has asked them", answer: "What did you stop believing this year?" }, stage: "blur" }),
  // Data
  make("glowing_chart"),
  make("bento_stats", { stage: "blur" }),
  make("globe", { stage: "dim" }),
  make("bar_race"),
  make("activity_rings"),
  make("dot_matrix", { stage: "dim" }),
  make("to_scale", { stage: "blur" }),
  make("connected", { stage: "blur" }),
  make("activity_grid"),
  // Sketch
  make("scribble", { name: "Scribble circle" }),
  make("scribble", { name: "Scribble arrow", params: { shape: "arrow", width: 420, height: 260, label: "look here" }, x: -640, y: -120 }),
  make("scribble", { name: "Loop arrow", params: { shape: "loop_arrow", width: 500, height: 420, drawing: 0.8 }, x: -620, y: -120 }),
  make("scribble", { name: "Hand underline", params: { shape: "underline", width: 760, height: 120, thick: 22, drawing: 0.45 }, y: 300 }),
  make("scribble", { name: "Hand tick", params: { shape: "tick", width: 260, height: 220, thick: 34, drawing: 0.35, color: "#3DDC84" }, x: 560, y: -190 }),
  make("scribble", { name: "Hand cross", params: { shape: "cross", width: 240, height: 230, thick: 34, drawing: 0.4, color: "#FF4B3E" }, x: 560, y: -190 }),
  make("scribble", { name: "Hand burst", params: { shape: "burst", width: 1120, height: 940, thick: 26, drawing: 0.35 }, y: -60 }),
  make("scribble", { name: "Hand crown", params: { shape: "crown", width: 330, height: 210, thick: 16, drawing: 0.7, color: "#FFD84D" }, y: -380 }),
  make("torn_paper", { y: 230 }),
  make("cutout_letters", { stage: "dim" }),
  make("sticky_note", { x: 520, y: -60 }),
  make("photo_pile", { stage: "blur" }),
  make("photo_pile", { name: "Photo row", params: { layout: "row", count: 3 }, stage: "blur" }),
  make("photo_pile", { name: "Photo fan", params: { layout: "fan", count: 4, size: 460, stagger: 0.22 }, stage: "blur" }),
  make("hand_list"),
  // Accents
  make("glowing_edges"),
  make("glowing_edges", { name: "Accent edges", params: { palette: "accent", size: 44 } }),
  make("lens_flare"),
  make("light_sweep"),
  make("icon_badge", { x: 560, y: -60 }),
  make("icon_badge", { name: "Warning", params: { icon: "warning", color: "#FFB020", label: "Careful here", shape: "square" }, x: 560, y: -60 }),
  make("burst", { x: 520, y: -120 }),
  make("confetti"),
  make("spotlight"),
  make("spotlight", { name: "Box spotlight", params: { shape: "box", size: 460, wide: 1.5, y: 48 } }),
  make("speed_lines"),
  make("moving_arrows", { x: 420, y: -40 }),
  make("pulse_rings", { x: 520, y: -60 }),
  make("twinkles"),
  // Story
  make("timeline", { y: 240 }),
  make("versus"),
  make("versus", { name: "Versus strip", params: { cover: false }, stage: "dim" }),
  make("definition", { stage: "left", scale: 1.12, x: -30 }),
  make("quote", { stage: "left", scale: 1.1, x: -30 }),
  make("feature_table", { stage: "left", scale: 1.05, x: -20 }),
  make("ranking", { stage: "left", x: -40 }),
  make("gauge", { stage: "left", x: -60 }),
  make("people_count", { stage: "left", x: -60 }),
  make("rolling_number", { stage: "dim" }),
  make("flow", { y: 220 }),
  // Mockups
  make("article"),
  make("keyboard_keys", { stage: "blur" }),
  make("calendar_page", { stage: "blur" }),
  make("price_drop", { stage: "blur" }),
  make("browser", { stage: "blur" }),
  make("code", { stage: "blur" }),
  make("terminal", { stage: "blur" }),
  make("search_bar", { y: 40, stage: "blur" }),
  make("notifications", { x: 480, y: -120 }),
  make("chat", { stage: "left", x: -60 }),
  make("post", { stage: "left", x: -40 }),
  make("phone", { stage: "left", x: -110 }),
  make("click", { y: 290 }),
  // Camera
  make("viewfinder"),
  make("camcorder"),
  make("cinema_bars"),
  make("border"),
  make("border", { name: "Corner marks", params: { style: "corners", margin: 44, thickness: 7 } }),
  make("progress_bar"),
  make("progress_bar", { name: "Chapters", params: { chapters: ["Intro", "The problem", "The fix"], place: "top", thickness: 10 }, seconds: 12 }),
  make("news_bar"),
  // Sound
  make("voice_visualiser", { y: 380, scale: 0.8 }),
  make("voice_visualiser", { name: "Scrolling wave", params: { style: "wave", count: 70, width: 1200, height: 180 }, y: 390 }),
  make("voice_visualiser", { name: "Voice line", params: { style: "line", width: 1500, height: 260, count: 60 }, y: 380 }),
  make("voice_visualiser", { name: "Voice ring", params: { style: "ring", width: 560, count: 64 }, x: 560, y: -20 }),
  make("voice_visualiser", { name: "Voice blob", params: { style: "blob", width: 420 }, x: 600, y: -40 }),
  make("voice_visualiser", { name: "Dot meter", params: { style: "dots", width: 760, height: 220, count: 32 }, y: 370 }),
  // Social
  make("review"),
  make("live_reactions"),
  make("subscribe", { y: 330 }),
  make("poll", { stage: "left", x: -40 }),
  make("where_to_follow", { stage: "dim" }),
  make("end_screen"),
  // Backdrops
  make("backdrop_mesh"),
  make("backdrop_beams"),
  make("backdrop_silk"),
  make("backdrop_stars"),
  make("backdrop_aurora"),
  make("backdrop_dither"),
  make("backdrop_grid"),
  make("backdrop_dots"),
  make("backdrop_shapes"),
  make("backdrop_sunburst"),
];
