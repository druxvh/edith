import type { Ease, Motion, MotionKind } from "../../types/timeline";
import type { NewOverlay } from "../edl/edit";

/** Ready-made graphics. Each is ordinary timeline data, so everything stays editable after it lands. */
export const GRAPHIC_CATEGORIES = ["Titles", "Lower thirds", "Data", "Lists", "Callouts", "Social", "Media"] as const;
export type GraphicCategory = (typeof GRAPHIC_CATEGORIES)[number];

export interface GraphicTemplate {
  id: string;
  name: string;
  category: GraphicCategory;
  seconds: number;
  block: NewOverlay;
}

const at = (x: number, y: number, scale = 1, rotation = 0) => ({ x, y, scale, rotation, opacity: 1 });
const move = (into: MotionKind, frames: number, ease: Ease, extra: Partial<Motion> = {}): Motion => ({ in: { kind: into, durationInFrames: frames, ease }, ...extra });
const out = (kind: MotionKind, frames = 10): Pick<Motion, "out"> => ({ out: { kind, durationInFrames: frames, ease: "smooth" } });

type Row = [name: string, seconds: number, block: NewOverlay];
const group = (category: GraphicCategory, rows: Row[]): GraphicTemplate[] =>
  rows.map(([name, seconds, block]) => ({ id: `${category}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name, category, seconds, block }));

export const GRAPHICS: GraphicTemplate[] = [
  ...group("Titles", [
    ["Title card", 3.5, { type: "title_card", placement: "center", props: { eyebrow: "Chapter one", title: "Your title here", subtitle: "A short line that sets it up", design: "center" } }],
    ["Colour block", 3, { type: "title_card", placement: "center", props: { eyebrow: "Part two", title: "Make it bold", design: "block" } }],
    ["Outline", 3, { type: "title_card", placement: "center", props: { title: "Outline", subtitle: "Sits over the picture", design: "outline" }, transform: at(0, 260), motion: move("blur", 18, "ease_out", out("blur")) }],
    ["Stacked", 4, { type: "title_card", placement: "center", props: { eyebrow: "Lesson 3", title: "Say one thing well", subtitle: "Then stop", design: "stack" } }],
    ["Corner title", 5, { type: "title_card", placement: "center", props: { eyebrow: "Series name", title: "Episode title", design: "minimal" } }],
    ["Half and half", 4.5, { type: "title_card", placement: "center", props: { eyebrow: "Part one", title: "Where it all started", subtitle: "One room, one microphone", design: "half" }, stage: "right" }],
    ["Framed", 4, { type: "title_card", placement: "center", props: { eyebrow: "A conversation", title: "The long way round", subtitle: "Recorded in one take", design: "framed" } }],
    ["Cinema", 5, { type: "title_card", placement: "center", props: { eyebrow: "A film about", title: "Quiet people", subtitle: "Autumn", design: "cinema" } }],
    ["Poster", 4, { type: "title_card", placement: "center", props: { eyebrow: "Episode 12", title: "Nothing is wasted", subtitle: "With a friend", design: "poster" } }],
    ["Echo", 3.5, { type: "title_card", placement: "center", props: { title: "Say it again", design: "echo" } }],
    ["Band", 3.5, { type: "title_card", placement: "center", props: { eyebrow: "Round three", title: "Here we go", subtitle: "No notes", design: "band" } }],
    ["Between lines", 4, { type: "title_card", placement: "center", props: { eyebrow: "Chapter four", title: "What it cost", subtitle: "2019 to 2024", design: "rules" } }],
    ["Kinetic title", 4, { type: "kinetic_quote", placement: "center", props: { quote: "The one line people should remember", accentWord: "remember" } }],
    ["Plain text", 4, { type: "text", placement: "center", props: { text: "Your text", size: 96, align: "center", font: "heading", background: "none", shadow: true }, transform: at(0, 250) }],
    ["Boxed text", 4, { type: "text", placement: "center", props: { text: "Boxed text", size: 64, align: "center", font: "body", background: "solid", shadow: false }, transform: at(0, 270), motion: move("pop", 14, "back", out("shrink")) }],
    ["Big number", 3, { type: "text", placement: "center", props: { text: "01", size: 340, align: "left", font: "numeric", background: "none", shadow: true }, transform: at(-560, 0), motion: move("wipe_up", 16, "smooth", out("fade")) }],
    ["Slam", 2.5, { type: "text", placement: "center", props: { text: "Wait.", size: 260, align: "center", font: "heading", background: "none", shadow: true }, transform: at(0, 220), motion: move("stamp", 8, "ease_in", { ...out("glitch", 8), loop: { kind: "shake", amount: 0.2 } }) }],
    ["Typewriter", 4.5, { type: "typewriter", placement: "center", props: { text: "Typed out, one letter at a time" }, transform: at(0, 270) }],
    ["Countdown", 3, { type: "countdown", placement: "center", props: { from: 3 }, transform: at(560, 0, 0.8) }],
  ]),
  ...group("Lower thirds", [
    ["Accent bar", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "bar" } }],
    ["Two boxes", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "boxed" } }],
    ["Underline", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "line" } }],
    ["Name tag", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "tag" }, motion: move("from_left", 18, "snappy") }],
    ["Split centre", 4, { type: "lower_third", placement: "center", props: { heading: "Full name", subheading: "Role", design: "split" } }],
    ["Glass strap", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "glass" } }],
    ["Slanted", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "slanted" } }],
    ["Drawn outline", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "drawn" } }],
    ["Corners", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "corners" } }],
    ["Role on top", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "chip" } }],
    ["Marker pen", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "marker" } }],
    ["Hard shadow", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "offset" } }],
    ["One line", 4, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "dot" } }],
    ["Large name", 4.5, { type: "lower_third", placement: "left", props: { heading: "Full name", subheading: "Role, company", design: "grand" } }],
  ]),
  ...group("Data", [
    ["Stat", 4, { type: "stat_counter", placement: "right", props: { value: 100, suffix: "%", label: "What this measures", sublabel: "Where it comes from" } }],
    ["Money stat", 4, { type: "stat_counter", placement: "right", props: { value: 2.4, prefix: "$", suffix: "M", label: "What this measures" } }],
    ["Column chart", 6, { type: "bar_chart", placement: "right", props: { title: "Compare values", suffix: "%", items: [{ label: "Jan", value: 32 }, { label: "Feb", value: 41 }, { label: "Mar", value: 55 }, { label: "Apr", value: 71 }] } }],
    ["Row chart", 6, { type: "bar_chart", placement: "right", props: { title: "Ranked list", layout: "rows", items: [{ label: "First option", value: 86 }, { label: "Second option", value: 64 }, { label: "Third option", value: 41 }] } }],
    ["Line chart", 5, { type: "line_chart", placement: "right", props: { title: "Growth over time", suffix: "K", points: [{ label: "Q1", value: 12 }, { label: "Q2", value: 19 }, { label: "Q3", value: 31 }, { label: "Q4", value: 48 }] } }],
    ["Donut", 4.5, { type: "donut_chart", placement: "right", props: { title: "Share of total", percentage: 68, label: "What this is a share of" } }],
    ["Before and after", 4.5, { type: "comparison", placement: "right", props: { title: "What changed", suffix: " min", before: { label: "Before", value: 14 }, after: { label: "After", value: 3 } } }],
  ]),
  ...group("Lists", [
    ["Steps", 6, { type: "progress_steps", placement: "right", props: { title: "How it works", steps: ["First step", "Second step", "Third step"], activeIndex: 2 } }],
    ["Checklist", 5, { type: "checklist", placement: "right", props: { title: "What you need", items: ["First thing", "Second thing", "Third thing"], mark: "check" } }],
    ["Mistakes", 5, { type: "checklist", placement: "right", props: { title: "What to avoid", items: ["First mistake", "Second mistake", "Third mistake"], mark: "cross" } }],
    ["Bullets", 5, { type: "checklist", placement: "left", props: { title: "Key points", items: ["First point", "Second point"], mark: "dot" } }],
  ]),
  ...group("Callouts", [
    ["Label", 3, { type: "callout", placement: "center", props: { text: "Look here", arrow: "down" }, transform: at(520, -120) }],
    ["Label with note", 3.5, { type: "callout", placement: "center", props: { text: "This part", detail: "And why it matters", arrow: "left" }, transform: at(560, 60) }],
    ["Circle", 3, { type: "annotation", placement: "center", props: { shape: "circle", width: 420, height: 270, thickness: 12 }, transform: at(520, -60) }],
    ["Box", 3, { type: "annotation", placement: "center", props: { shape: "box", width: 440, height: 280, thickness: 10 }, transform: at(520, -60) }],
    ["Arrow", 3, { type: "annotation", placement: "center", props: { shape: "arrow", width: 340, height: 220, thickness: 14 }, transform: at(420, 60) }],
    ["Underline mark", 3, { type: "annotation", placement: "center", props: { shape: "underline", width: 620, height: 60, thickness: 12 }, transform: at(0, 360) }],
    ["Cross out", 2.5, { type: "annotation", placement: "center", props: { shape: "cross", width: 280, height: 280, thickness: 18 }, transform: at(520, -40), style: { accent: "#FF3B30" } }],
    ["Tick", 2.5, { type: "annotation", placement: "center", props: { shape: "check", width: 300, height: 240, thickness: 22 }, transform: at(540, -40), style: { accent: "#2EC27E" } }],
    ["Curly arrow", 3, { type: "annotation", placement: "center", props: { shape: "loop", width: 420, height: 240, thickness: 12 }, transform: at(420, 60) }],
    ["Wavy underline", 3, { type: "annotation", placement: "center", props: { shape: "wave", width: 620, height: 44, thickness: 11 }, transform: at(0, 360) }],
    ["Double underline", 3, { type: "annotation", placement: "center", props: { shape: "double", width: 620, height: 60, thickness: 10 }, transform: at(0, 360) }],
    ["Scribble out", 2.5, { type: "annotation", placement: "center", props: { shape: "scribble", width: 460, height: 150, thickness: 14 }, transform: at(520, 0) }],
    ["Highlighter", 3, { type: "annotation", placement: "center", props: { shape: "highlight", width: 640, height: 90, thickness: 12 }, transform: at(0, 330), style: { accent: "#FFE04A" } }],
    ["Corner marks", 4, { type: "annotation", placement: "center", props: { shape: "corners", width: 620, height: 620, thickness: 10 }, transform: at(0, -60), motion: move("shrink", 14, "ease_out", { loop: { kind: "breathe", amount: 0.4 } }) }],
    ["Rays", 2, { type: "annotation", placement: "center", props: { shape: "burst", width: 520, height: 520, thickness: 14 }, transform: at(520, -60) }],
    ["Star", 2.5, { type: "annotation", placement: "center", props: { shape: "star", width: 260, height: 260, thickness: 14 }, transform: at(560, -160), style: { accent: "#FFC83D" } }],
    ["Heart", 2.5, { type: "annotation", placement: "center", props: { shape: "heart", width: 260, height: 240, thickness: 16 }, transform: at(560, -160), style: { accent: "#FF4D6D" }, motion: move("pop", 14, "back", { loop: { kind: "pulse", amount: 0.6 } }) }],
    ["Focus frame", 4, { type: "annotation", placement: "center", props: { shape: "bracket", width: 760, height: 640, thickness: 10 }, transform: at(0, -60), motion: move("shrink", 14, "ease_out", { loop: { kind: "breathe", amount: 0.4 } }) }],
  ]),
  ...group("Social", [
    ["Follow", 4, { type: "social", placement: "center", props: { platform: "Instagram", handle: "@yourname", action: "Follow" }, transform: at(0, 300) }],
    ["Subscribe", 4, { type: "social", placement: "center", props: { platform: "YouTube", handle: "Your channel", action: "Subscribe" }, transform: at(0, 300), style: { accent: "#FF2D2D" } }],
    ["Comment", 4, { type: "message", placement: "right", props: { name: "Alex", text: "This changed how our whole team works.", side: "left" } }],
    ["Reply", 4, { type: "message", placement: "left", props: { name: "You", text: "Here is how we did it.", side: "right" } }],
    ["Link prompt", 3.5, { type: "callout", placement: "center", props: { text: "Link in bio", arrow: "down" }, transform: at(0, 260), motion: move("elastic_drop", 24, "bounce", { loop: { kind: "pulse", amount: 0.5 } }) }],
  ]),
  ...group("Media", [
    ["Picture card", 4, { type: "media", placement: "right", props: { kind: "image", fit: "card", width: 0.36 } }],
    ["Full-frame picture", 3.5, { type: "media", placement: "center", props: { kind: "image", fit: "full", width: 1 } }],
    ["Logo or sticker", 5, { type: "media", placement: "center", props: { kind: "image", fit: "free", width: 0.14 }, transform: at(760, -400), motion: move("fade", 12, "smooth", out("fade")) }],
    ["Round portrait", 4, { type: "media", placement: "left", props: { kind: "image", fit: "free", width: 0.2, round: 1 }, motion: move("pop", 14, "back", out("shrink")) }],
    ["Cutaway video", 4, { type: "media", placement: "center", props: { kind: "video", fit: "full", width: 1 } }],
    ["Video card", 4, { type: "media", placement: "right", props: { kind: "video", fit: "card", width: 0.38 } }],
    ["Visual with caption", 4.5, { type: "broll_card", placement: "right", props: { title: "Supporting visual", caption: "A line about it" } }],
  ]),
];
