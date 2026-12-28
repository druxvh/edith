import type { CSSProperties, RefObject } from "react";
import { Sequence } from "remotion";
import { ease } from "../../lib/edl/animate";
import { typeface } from "../typefaces";
import { define, field, type GraphicDef, type Offers } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useGraphic } from "./kit";
import { Art, hue, isClip, mix } from "./material";
import { useBoxes, type Box } from "./measure";

/** Pictures and clips laid out on a plain ground: cards, reels, walls. */

const FRAME: CSSProperties = { position: "absolute", inset: 0, overflow: "hidden" };
const PAGE = "#E8E8E0";
const jitter = (n: number) => hash(n) * 2 - 1;
const blend = (a: number, b: number, share: number) => a + (b - a) * share;
/** Three neighbouring colours from the look's accent, which stand in for a picture. Every card starts with another of them. */
const soft = (accent: string, i: number): [string, string, string] => [hue(accent, (i % 3) * 40), hue(accent, ((i + 1) % 3) * 40), hue(accent, ((i + 2) % 3) * 40)];

/** A picture in its card. It never stands quite still, and each drifts its own way. A clip starts when its card comes in. */
function Shot({ src, seed, from = 0, push = 0 }: { src: string; seed: number; from?: number; /** Extra closeness, which settles as a card opens. */ push?: number }) {
  const { progress, fps, palette } = useGraphic();
  const near = hash(seed * 3.7 + 1) > 0.4 ? progress : 1 - progress;
  const colors = soft(palette.accent, seed);
  const art = <Art src={src} colors={colors} seed={seed + 2} />;
  return (
    // A clip takes a moment to load, and the card should not be a hole until then.
    <span style={{ position: "absolute", inset: 0, background: isClip(src) ? colors[0] : undefined, transform: `scale(${((1.03 + near * 0.05) * (1 + push)).toFixed(4)})`, transformOrigin: `${(25 + hash(seed * 5 + 2) * 50).toFixed(0)}% ${(25 + hash(seed * 9 + 4) * 50).toFixed(0)}%` }}>
      {isClip(src) && from > 0 ? <Sequence from={Math.round(from * fps)} premountFor={fps}>{art}</Sequence> : art}
    </span>
  );
}

/* Heavy words, set as large as their room allows. */

const LINE = 0.96;
const SPACE = 0.2;
const TIGHT = 0.035;
/** What a line has left above its capitals, and as much below them. */
const AIR = (LINE - 0.728) / 2;
/** Roughly how wide a word is in the heavy face, for one unit of size. Stands in until the page has been measured. */
const rough = (word: string) => [...word].reduce((sum, letter) => sum + (/[ijltfrI1.,:;'’|]/.test(letter) ? 0.34 : /[mwMW]/.test(letter) ? 0.88 : /[A-Z0-9&@]/.test(letter) ? 0.66 : 0.56), 0);

interface Setting { em: number; lines: number[][] }
/**
 * Breaks words into the lines that can be set largest in a space. One more line has to make them
 * a quarter larger, and even lines are worth a little, so that no short word is left on its own.
 */
function largest(widths: number[], room: { w: number; h: number }, most: number): Setting {
  let best: Setting = { em: 0, lines: [] };
  let score = 0;
  for (let a = 0; a < widths.length; a++) {
    let limit = -SPACE;
    for (let b = a; b < widths.length; b++) {
      limit += SPACE + widths[b];
      const lines: number[][] = [];
      const wide: number[] = [];
      widths.forEach((width, i) => {
        const at = lines.length - 1;
        if (at >= 0 && wide[at] + SPACE + width <= limit + 0.001) {
          lines[at].push(i);
          wide[at] += SPACE + width;
        } else {
          lines.push([i]);
          wide.push(width);
        }
      });
      const longest = Math.max(0.01, ...wide);
      const em = Math.min(most, room.w / longest, room.h / (lines.length * LINE));
      const worth = em * 0.8 ** lines.length * (0.85 + (0.15 * Math.min(...wide)) / longest);
      if (worth > score) [best, score] = [{ em, lines }, worth];
    }
  }
  return best;
}

type Large = Setting & { words: string[]; size: number };
function useLarge(text: string, room: { w: number; h: number }, most: number): [RefObject<HTMLDivElement | null>, Large] {
  const { u, fonts } = useGraphic();
  const words = text.split(/\s+/).filter(Boolean);
  const size = u(100);
  const [page, boxes] = useBoxes(`${text}/${fonts.heading}/${size}`, () => words.map((word) => ({ x: 0, y: 0, w: rough(word) * size, h: size })));
  // Tight setting pulls in the end of each word as well, so its last letter stands a little outside its box.
  const widths = words.map((word, i) => (boxes[i]?.w ?? rough(word) * size) / size + TIGHT);
  return [page, { words, size, ...largest(widths, room, most) }];
}

/** Each word rises out of its own line. The type is laid out at one size and scaled, so measuring it stays true. */
function LargeType({ page, set, color, center, rise, style }: { page: RefObject<HTMLDivElement | null>; set: Large; color: string; center?: boolean; rise: (word: number) => number; style: CSSProperties }) {
  return (
    <div ref={page} style={{ position: "absolute", width: "max-content", ...typeface("inter-tight", 900), fontSize: set.size, lineHeight: LINE, letterSpacing: `-${TIGHT}em`, color, ...style, transform: `${style.transform ?? ""} scale(${(set.em / set.size).toFixed(4)})` }}>
      {set.lines.map((line, l) => (
        <div key={l} style={{ display: "flex", justifyContent: center ? "center" : "flex-start", gap: `${SPACE}em`, whiteSpace: "nowrap" }}>
          {line.map((i) => <span key={i} data-spot="" style={{ clipPath: "inset(-0.12em -0.12em -0.1em)" }}><span style={{ display: "block", transform: `translateY(${((1 - rise(i)) * 125).toFixed(2)}%)` }}>{set.words[i]}</span></span>)}
        </div>
      ))}
    </div>
  );
}

/* Cards. */

/** Edges of a card in hundredths of the space, so that cards which share a line share it exactly. */
type Part = readonly [left: number, top: number, right: number, bottom: number];
const WHOLE: readonly Part[] = [[0, 0, 100, 100]];
const BRICKS: readonly Part[] = [[0, 0, 57, 33.34], [57, 0, 100, 33.34], [0, 33.34, 43, 66.67], [43, 33.34, 100, 66.67], [0, 66.67, 57, 100], [57, 66.67, 100, 100]];
/** One composition for each number of pictures, in a wide space, a nearly square one and a tall one. */
const MOSAICS: Record<"wide" | "even" | "tall", readonly (readonly Part[])[]> = {
  wide: [
    WHOLE,
    [[0, 0, 55, 100], [55, 0, 100, 100]],
    [[0, 0, 43, 100], [43, 0, 100, 50], [43, 50, 100, 100]],
    [[0, 0, 58, 50], [58, 0, 100, 50], [0, 50, 42, 100], [42, 50, 100, 100]],
    [[0, 0, 42, 100], [42, 0, 76, 50], [76, 0, 100, 50], [42, 50, 66, 100], [66, 50, 100, 100]],
    [[0, 0, 64, 64], [64, 0, 100, 32], [64, 32, 100, 64], [0, 64, 32, 100], [32, 64, 64, 100], [64, 64, 100, 100]],
  ],
  even: [
    WHOLE,
    [[0, 0, 100, 54], [0, 54, 100, 100]],
    [[0, 0, 100, 56], [0, 56, 50, 100], [50, 56, 100, 100]],
    [[0, 0, 56, 50], [56, 0, 100, 50], [0, 50, 44, 100], [44, 50, 100, 100]],
    [[0, 0, 58, 52], [58, 0, 100, 52], [0, 52, 33, 100], [33, 52, 67, 100], [67, 52, 100, 100]],
    BRICKS,
  ],
  tall: [
    WHOLE,
    [[0, 0, 100, 55], [0, 55, 100, 100]],
    [[0, 0, 100, 52], [0, 52, 50, 100], [50, 52, 100, 100]],
    [[0, 0, 100, 36], [0, 36, 56, 67], [56, 36, 100, 67], [0, 67, 100, 100]],
    [[0, 0, 56, 31], [56, 0, 100, 31], [0, 31, 100, 69], [0, 69, 44, 100], [44, 69, 100, 100]],
    BRICKS,
  ],
};

const cut = (area: Box, space: number, parts: readonly Part[]): Box[] =>
  parts.map(([left, top, right, bottom]) => ({ x: area.x + (left / 100) * (area.w + space), y: area.y + (top / 100) * (area.h + space), w: Math.max(1, ((right - left) / 100) * (area.w + space) - space), h: Math.max(1, ((bottom - top) / 100) * (area.h + space) - space) }));
const turned = (box: Box): Box => ({ x: box.y, y: box.x, w: box.h, h: box.w });

/** Side by side. Cards that would become slivers go on two lines, and none gets thinner than one to four. */
function inRow(area: Box, space: number, count: number): Box[] {
  const lines = count > 3 && (area.w / count) * 3.4 < area.h ? 2 : 1;
  const per = Math.ceil(count / lines);
  const high = Math.min(area.h, lines * ((area.w - (per - 1) * space) / per) * 3.9 + (lines - 1) * space);
  return cut({ ...area, y: area.y + (area.h - high) / 2, h: high }, space, Array.from({ length: count }, (_, i): Part => {
    const line = Math.floor(i / per);
    const here = line === 0 ? per : count - per;
    const at = i - line * per;
    return [(at / here) * 100, (line / lines) * 100, ((at + 1) / here) * 100, ((line + 1) / lines) * 100];
  }));
}
/** Side by side as well, each a step lower than the one before. `more` makes up for the room a narrow space lacks. */
function inSteps(area: Box, space: number, count: number, more = 0): Box[] {
  const share = count === 1 ? 1 : (count === 2 ? 0.62 : count === 3 ? 0.58 : 0.52) + more;
  return cut(area, space, Array.from({ length: count }, (_, i): Part => {
    const down = count === 1 ? 0 : (i / (count - 1)) * (1 - share);
    return [(i / count) * 100, down * 100, ((i + 1) / count) * 100, (down + share) * 100];
  }));
}
function arranged(how: "auto" | "row" | "column" | "steps", area: Box, space: number, count: number): Box[] {
  const ratio = area.w / Math.max(1, area.h);
  switch (how) {
    case "row": return inRow(area, space, count);
    case "column": return inRow(turned(area), space, count).map(turned);
    case "steps": return ratio > 1.25 ? inSteps(area, space, count) : inSteps(turned(area), space, count, 0.16).map(turned);
    default: return cut(area, space, MOSAICS[ratio > 1.3 ? "wide" : ratio < 0.8 ? "tall" : "even"][count - 1]);
  }
}

type Side = "bottom" | "right" | "top" | "left";
const TURNS: readonly Side[] = ["bottom", "right", "top", "left"];
/** The side of the page a card lies nearest to. */
function outerSide(box: Box, area: Box): Side {
  const x = (box.x + box.w / 2 - area.x) / area.w - 0.5;
  const y = (box.y + box.h / 2 - area.y) / area.h - 0.5;
  return Math.abs(x) >= Math.abs(y) ? (x > 0.01 ? "right" : "left") : y > 0 ? "bottom" : "top";
}
/** What is cut off a card that is open from one side. `along` is how much of that side has been drawn. */
function openFrom(side: Side, box: Box, open: number, along = 1, line = 0): string {
  const flat = side === "top" || side === "bottom";
  const deep = flat ? box.h : box.w;
  const off = Math.max(0, deep - Math.max(line, open * deep));
  const ends = ((1 - along) / 2) * (flat ? box.w : box.h);
  const insets = { bottom: [off, ends, 0, ends], right: [ends, 0, ends, off], top: [0, ends, off, ends], left: [ends, off, ends, 0] }[side];
  return insets.map((value) => `${value.toFixed(2)}px`).join(" ");
}

const pictureCards = define({
  name: "Picture cards",
  category: "Pictures",
  seconds: 5,
  layout: "fill",
  fields: {
    pictures: field.pictures("Pictures", 6),
    count: field.number("Cards while empty", 3, 1, 6, 1),
    arrange: field.choice("Laid out", "auto", [["auto", "Mosaic"], ["row", "In a row"], ["column", "On top of each other"], ["steps", "Stepped"]]),
    enter: field.choice("Entrance", "slit", [["slit", "Opens from a line"], ["wipe", "Is uncovered"], ["pop", "Pops up"], ["rise", "Slides up"]]),
    gap: field.number("Time between", 0.28, 0, 1.5, 0.02, "s"),
    space: field.number("Space between", 20, 0, 80, 1),
    margin: field.number("Margin", 56, 0, 200, 2),
    corners: field.number("Corners", 20, 0, 90, 1),
    ground: field.color("Ground", PAGE),
    words: field.text("Words beside them", "", { max: 40 }),
    leave: field.toggle("Closes at the end", true),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ pictures, count, arrange, enter, gap, space, margin, corners, ground, words, leave, cover }) => {
    const { seconds, length, exit, u, palette, portrait, width, height, ramp, progress, textIn } = useGraphic();
    const n = pictures.length || Math.round(count);
    const ink = inkOn(palette, ground);
    const edge = u(margin);
    const inner: Box = { x: edge, y: edge, w: width - 2 * edge, h: height - 2 * edge };
    const apart = Math.max(u(space), u(64));
    const split = width * 0.58;
    const [page, set] = useLarge(words, portrait ? { w: inner.w, h: height * 0.24 } : { w: width - edge - split - apart, h: inner.h }, u(portrait ? 420 : 360));
    // Under the pictures the words stand on the margin and keep their distance from the tops of their capitals. Letters that hang lower get their room.
    const air = set.em * AIR;
    const drop = /[gjpqyQ,;]/.test((set.lines.at(-1) ?? []).map((i) => set.words[i]).join("")) ? 0 : air;
    const written = set.em * LINE * set.lines.length;
    const area: Box = set.lines.length === 0 ? inner : portrait ? { ...inner, h: inner.h - (written - air - drop) - apart } : { ...inner, w: split - edge };
    const boxes = arranged(arrange, area, u(space), n);
    // Everybody is there in good time, however short the block is.
    const each = n > 1 ? Math.min(gap, Math.max(0, length - (leave ? 2.2 : 1.3)) / (n - 1)) : 0;
    const starts = (i: number) => 0.1 + i * each;
    // The last to come goes first, and all of them are gone before the ground starts to fade.
    const leaving = (i: number, late: number) => (leave ? clamp01((length - 0.4 - i * late - seconds) / 0.5) : 1);
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.2) }} />
        <div style={{ position: "absolute", inset: 0, transform: `scale(${(0.985 + progress * 0.015).toFixed(5)})` }}>
          {boxes.map((box, i) => {
            const [here, stays] = [clamp01((seconds - starts(i)) / 0.8), leaving(i, Math.min(each, 0.07))];
            const t = Math.min(here, stays);
            // Comes fast and settles, but gathers speed before it goes.
            const settled = ease("swift", here) * ease("glide", stays);
            const open = enter === "slit" ? ease("glide", (t - 0.2) / 0.8) : enter === "wipe" ? settled : 1;
            const radius = u(corners);
            const clip = enter === "slit" ? `inset(${openFrom(TURNS[i % 4], box, open, ease("swift", t / 0.35), u(4))} round ${radius}px)` : enter === "wipe" ? `inset(${openFrom(outerSide(box, area), box, open)})` : undefined;
            const move = enter === "pop" ? `scale(${(0.45 + ease("spring", t) * 0.55).toFixed(4)})` : enter === "rise" ? `translateY(${((1 - settled) * (height - box.y + u(40))).toFixed(1)}px)` : undefined;
            return (
              <div key={i} style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: radius, overflow: "hidden", clipPath: clip, transform: move, opacity: enter === "pop" ? clamp01(t * 5) : t > 0 ? 1 : 0 }}>
                <Shot src={pictures[i] ?? ""} seed={i} from={starts(i)} push={(1 - open) * 0.2} />
                {enter === "slit" && open < 0.12 ? <span style={{ position: "absolute", inset: 0, background: ink, opacity: 1 - open / 0.12 }} /> : null}
              </div>
            );
          })}
          {set.lines.length > 0 ? (
            <LargeType page={page} set={set} color={textIn(ink)} rise={(i) => ease("swift", (seconds - 0.4 - i * 0.1) / 0.75) * ease("glide", leaving(i, 0.05))} style={portrait ? { left: edge, top: height - edge - written + drop, transformOrigin: "0 0" } : { left: split + apart, top: "50%", transform: "translateY(-50%)", transformOrigin: "0 50%" }} />
          ) : null}
        </div>
      </div>
    );
  },
});

/* A strip, a run of cuts or a pile. */

const pictureReel = define({
  name: "Picture reel",
  category: "Pictures",
  seconds: 6,
  layout: "fill",
  fields: {
    pictures: field.pictures("Pictures", 10),
    how: field.choice("Next picture", "across", [["across", "Slides across"], ["up", "Slides up"], ["cut", "Cuts"], ["drop", "Lands on top"]]),
    size: field.number("Size", 0.72, 0.3, 0.95, 0.01),
    opens: field.toggle("Starts full screen", true),
    ends: field.toggle("Ends full screen", true),
    space: field.number("Space between", 36, 0, 160, 2),
    corners: field.number("Corners", 26, 0, 120, 1),
    ground: field.color("Ground", PAGE),
    captions: field.list("Captions, one for each picture", [], 10, "Caption"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ pictures, how, size, opens, ends, space, corners, ground, captions, cover }) => {
    const { seconds, length, exit, u, palette, portrait, width, height, ramp, textIn } = useGraphic();
    const shots = pictures.length > 0 ? pictures : ["", "", "", ""];
    const last = shots.length - 1;
    const strip = how === "across" || how === "up";
    const ink = inkOn(palette, ground);
    // The opening, the moves and the ending take what they need, the pictures share the rest. Many pictures squeeze everything alike.
    const [wantsOpen, wantsMove, wantsEnd] = [opens ? 0.95 : 0.3, how === "cut" ? 0 : how === "drop" ? 0.5 : 0.62, ends ? 1.25 : 0.15];
    const busy = wantsOpen + wantsEnd + last * wantsMove;
    const squeeze = Math.min(1, length / (busy + shots.length * 0.15));
    const rest = (length - busy * squeeze) / shots.length;
    const [open, move, end] = [wantsOpen * squeeze, wantsMove * squeeze, wantsEnd * squeeze];
    const begins = (i: number) => (i <= 0 ? 0 : open + i * rest + (i - 1) * move);
    const arrived = (i: number) => (i <= 0 ? 1 : move > 0 ? clamp01((seconds - begins(i)) / move) : seconds >= begins(i) ? 1 : 0);
    const at = shots.reduce((sum, _, i) => sum + (i > 0 ? ease("glide", arrived(i)) : 0), 0);
    // The camera gives a little while the strip is under way, which is where its weight comes from.
    const give = strip ? shots.reduce((sum, _, i) => sum + (i > 0 ? Math.sin(arrived(i) * Math.PI) : 0), 0) : 0;
    const full = (i: number) => Math.max(i === 0 && opens ? 1 - ease("glide", (seconds - open * 0.24) / (open * 0.74)) : 0, i === last && ends ? ease("glide", (seconds - (length - end)) / (end * 0.6)) : 0);

    const wide = portrait ? width * Math.min(0.94, size * 1.12) : width * size;
    // How far the corners of a tilted card stick out, so that a caption is never set on top of one.
    const sticks = how === "drop" ? wide * 0.058 + height * 0.018 : how === "cut" ? wide * 0.022 : 0;
    const foot = captions.some((caption) => caption.trim()) ? u(80) : 0;
    const tall = Math.min(portrait ? height * size * 0.84 : height * size, foot > 0 ? height - foot - 2 * sticks - u(56) : height);
    const middle = (height - foot) / 2;
    // A film strip carries on before its first picture and after its last, so both edges of the frame are always filled.
    const beyond = strip && shots.length > 2 ? 2 : 0;
    const cards = Array.from({ length: shots.length + 2 * beyond }, (_, k) => {
      const i = k - beyond;
      const own = (i + shots.length) % shots.length;
      const f = full(i);
      const loose = strip ? 0 : 1 - f;
      const side = i % 2 ? 1 : -1;
      const small = how === "cut" ? [0.84 + hash(i * 3 + 1) * 0.16, 0.9 + hash(i * 7 + 2) * 0.1] : [1, 1];
      const turn = loose * (how === "drop" ? side * (1.6 + hash(i * 7 + 3) * 5) : jitter(i * 7 + 3) * 2.4);
      const [dx, dy] = how === "drop" ? [loose * -side * (0.012 + hash(i * 5 + 1) * 0.035) * width, loose * jitter(i * 11 + 2) * 0.018 * height] : [0, 0];
      return { i, own, f, turn, dx, dy, w: blend(wide * small[0], width, f), h: blend(tall * small[1], height, f), y: blend(middle, height / 2, f) };
    });
    // Middles of the cards along the strip. A card that fills the frame pushes its neighbours out of it.
    const pitch = how === "up" ? u(space) + foot : u(space);
    const long = (k: number) => (how === "up" ? cards[k].h : cards[k].w);
    const middles = cards.reduce<number[]>((list, _, k) => [...list, k === 0 ? 0 : list[k - 1] + long(k - 1) / 2 + pitch + long(k) / 2], []);
    const before = Math.min(last, Math.floor(at)) + beyond;
    const camera = blend(middles[before], middles[Math.min(middles.length - 1, before + 1)], at + beyond - before);
    const enter = opens ? 0 : 1 - ease("swift", seconds / 0.9);
    const current = strip ? Math.round(at) : shots.reduce((top, _, i) => (arrived(i) > 0 ? i : top), 0);
    const type: CSSProperties = { ...typeface("inter-tight", 600), fontSize: u(portrait ? 38 : 34), lineHeight: 1.2, letterSpacing: "-0.015em", color: textIn(alpha(ink, 0.74), 0.74), whiteSpace: "nowrap" };
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * (opens ? 1 : ramp(0, 0.2)) }} />
        <div style={{ position: "absolute", inset: 0, transform: give > 0 ? `scale(${(1 - give * 0.045).toFixed(4)})` : undefined }}>
          {cards.map(({ i, own, f, w, h, y, turn, dx, dy }, k) => {
            if (strip ? Math.abs(i - at) > 2.6 : how === "cut" ? i !== current : arrived(i) <= 0) return null;
            const off = middles[k] - camera;
            const land = how === "drop" && (i > 0 || !opens) ? ease("swift", i > 0 ? arrived(i) : seconds / 0.5) : 1;
            const [right, down] = how === "across" ? [off + enter * width, 0] : how === "up" ? [0, off + enter * height] : [dx, dy - (1 - land) * u(120)];
            const lives = how === "cut" ? 1 + clamp01((seconds - begins(i)) / 3) * 0.035 * (1 - f) : 1;
            return (
              <div key={i} style={{ position: "absolute", left: (width - w) / 2, top: y - h / 2, width: w, height: h, opacity: clamp01(land * 4), transform: `translate(${right.toFixed(1)}px, ${down.toFixed(1)}px) rotate(${(turn + (1 - land) * (i % 2 ? 9 : -9)).toFixed(2)}deg) scale(${(lives * (1.4 - land * 0.4)).toFixed(4)})` }}>
                <div style={{ position: "absolute", inset: 0, borderRadius: u(corners) * (1 - f), overflow: "hidden", boxShadow: how === "drop" ? `0 ${u(16)}px ${u(54)}px rgba(20,18,12,${(0.3 * (1 - f)).toFixed(3)})` : undefined }}><Shot src={shots[own]} seed={own} from={begins(strip ? i - 1 : i)} /></div>
                {strip && captions[own] ? <div style={{ ...type, position: "absolute", left: 0, top: h + u(24), maxWidth: w, overflow: "hidden", textOverflow: "ellipsis", opacity: (1 - clamp01(f * 3)) * (1 - clamp01(Math.abs(i - at)) * 0.6) }}>{captions[own]}</div> : null}
              </div>
            );
          })}
          {!strip && captions[current] ? <div style={{ ...type, position: "absolute", left: u(60), right: u(60), top: middle + tall / 2 + sticks + u(26), textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", opacity: 1 - clamp01(cards[current].f * 3) }}>{captions[current]}</div> : null}
        </div>
      </div>
    );
  },
});

/* A wall of small pictures. */

/** Deals a few pictures over a wall so that none lies beside itself, not even while columns slide past each other. */
function deal(count: number, columns: number, rows: number): number[] {
  const dealt: number[] = [];
  const used = Array.from({ length: count }, () => 0);
  for (let c = 0; c < columns; c++) {
    for (let r = 0; r < rows; r++) {
      const at = (left: number, down: number) => (r + down < 0 || r + down >= rows ? -1 : (dealt[(c - left) * rows + r + down] ?? -1));
      const above = at(0, -1);
      const beside = [at(1, 0), at(1, -1), at(1, 1), at(1, -2), at(1, 2)];
      let [best, least] = [0, Infinity];
      for (let p = 0; p < count; p++) {
        const cost = (p === above ? 100 : 0) + beside.reduce((sum, other, k) => sum + (p === other ? [100, 40, 40, 14, 14][k] : 0), 0) + used[p] + hash(p * 31 + c * 7.3 + r * 13.7) * 3;
        if (cost < least) [best, least] = [p, cost];
      }
      used[best]++;
      dealt.push(best);
    }
  }
  return dealt;
}
/** Where the few clips that are allowed to play lie, counted from the middle tile. */
const PLAYING = [[0, 0], [2, 1], [-2, -1], [1, -2]] as const;
/** How far columns have slid, from 0 to 1. They wait until the wall stands, set off gently and keep their pace. */
function slid(share: number): number {
  const t = clamp01((share - 0.1) / 0.9);
  return (t - (1 - Math.exp(-8 * t)) / 8) / 0.875;
}
const MOST_TILES = 156;

const pictureWall = define({
  name: "Picture wall",
  category: "Pictures",
  seconds: 5,
  layout: "fill",
  fields: {
    pictures: field.pictures("Pictures", 12),
    across: field.number("Tiles across", 8, 3, 14, 1),
    enter: field.choice("Entrance", "wave", [["wave", "Diagonal wave"], ["rows", "Row by row"], ["all", "All at once"]]),
    move: field.choice("Movement", "drift", [["drift", "Drifts"], ["out", "Pulls back"], ["columns", "Columns slide"]]),
    tilt: field.number("Leans back", 0, 0, 1, 0.01),
    corners: field.number("Corners", 10, 0, 80, 1),
    space: field.number("Space between", 10, 0, 60, 1),
    title: field.text("Words over the wall", "Everyone we talked to", { max: 60 }),
    darken: field.number("Darken the wall", 0.54, 0, 1, 0.01),
    into: field.toggle("Ends inside a picture", false),
    ground: field.color("Ground", "#0E0E0C"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ pictures, across, enter, move, tilt, corners, space, title, darken, into, ground, cover }) => {
    const { seconds, length, exit, u, palette, portrait, width, height, progress, ramp, textIn } = useGraphic();
    const stills = pictures.filter((src) => !isClip(src));
    const clips = pictures.filter((src) => isClip(src));
    // A tall frame is narrower, so tiles of a similar size leave fewer across.
    const columns = portrait ? Math.max(2, Math.round(across * 0.6)) : Math.round(across);
    const cols = columns + 2;
    const wide = width / columns;
    const tall = Math.max(wide * (portrait ? 1.28 : 0.72), height / (Math.floor(MOST_TILES / cols) - 2));
    const rows = Math.ceil(height / tall - 0.001) + 2;
    const dealt = deal(stills.length || 9, cols, rows);
    const middle = [Math.floor(cols / 2), Math.floor(rows / 2)];
    const playing = new Map(clips.length > 0 ? PLAYING.map(([c, r], k) => [(middle[0] + c) * rows + middle[1] + r, clips[k % clips.length]] as const).filter(([, src]) => src) : []);

    const [w, h] = [Math.max(1, wide - u(space)), Math.max(1, tall - u(space))];
    const placed = (i: number, share: number) => {
      const [c, r] = [Math.floor(i / rows), i % rows];
      const sway = share - 0.5;
      const x = (c - (cols - 1) / 2) * wide - (move === "drift" ? sway * wide * 0.8 : 0);
      // Columns start level with each other, so that rows can arrive without running over their neighbours.
      const y = (r - (rows - 1) / 2) * tall + (move === "columns" ? (c % 2 ? 1 : -1) * slid(share) * tall * 0.98 : move === "drift" ? -sway * tall * 0.6 : 0);
      return { c, r, x, y };
    };

    // Leaning back shrinks the far edge, so the wall comes closer until it covers the frame again.
    const angle = (tilt * 40 * Math.PI) / 180;
    const eye = height * 1.6;
    const reach = ((height / 2) * eye) / (eye * Math.cos(angle) - (height / 2) * Math.sin(angle));
    const far = eye / (eye + reach * Math.sin(angle));
    const near = Math.max(1, reach / ((rows * tall) / 2 - tall * 0.98), width / 2 / far / ((cols * wide) / 2 - wide * 0.4));
    const closest = near * (move === "out" ? 2.1 : 1);
    const base = near * (move === "out" ? 2.1 ** (1 - ease("ease_out", seconds / Math.max(1, length * 0.75))) : 1);

    // Lands early enough for the picture to be seen full screen before the block goes.
    const flight = Math.max(0, length - 1.4);
    const dive = into ? ease("glide", (seconds - flight) / 0.85) : 0;
    const distance = (i: number) => { const { x, y } = placed(i, flight / length); return Math.hypot(x, y); };
    const target = into ? dealt.reduce((best, _, i) => (distance(i) < distance(best) ? i : best), 0) : -1;
    // The tile takes the shape of the frame on the way, so the whole picture is there when it fills it.
    const [endW, endH] = [Math.max(w, (h * width) / height), Math.max(h, (w * height) / width)];
    const most = height / endH;
    const zoom = base * (most / base) ** dive;
    const hero = into ? placed(target, progress) : { x: 0, y: 0 };
    const pull = (base * (most - zoom)) / Math.max(0.001, most - base) - zoom;
    const lean = tilt * 40 * (1 - dive);

    const [page, set] = useLarge(title, { w: width * (portrait ? 0.86 : 0.8), h: height * 0.5 }, u(230));
    const gone = into ? ease("ease_in", (seconds - (flight - 0.4)) / 0.4) : 0;
    const dark = darken * ramp(0.55, 1.35, "smooth") * (1 - ease("smooth", gone));
    const tile = (i: number) => {
      const { c, r, x, y } = placed(i, progress);
      // The wave crosses what can be seen, which is less than the whole wall while the camera is close.
      const diagonal = clamp01(0.5 + (((c - (cols - 1) / 2) * wide) / width + ((r - (rows - 1) / 2) * tall) / height) * closest * 0.5);
      const t = enter === "wave" ? ease("swift", (seconds - diagonal * 0.75) / 0.6) : enter === "all" ? ease("swift", seconds / 0.8) : 1;
      const slide = enter === "rows" ? (1 - ease("swift", (seconds - r * 0.055) / 1)) * (r % 2 ? 1 : -1) * width * 1.15 : 0;
      const grown = i === target ? dive : 0;
      const [tw, th] = [blend(w, endW, grown), blend(h, endH, grown)];
      // Each tile shows another part of its picture: the picture is larger than the tile, which cuts its window out of it.
      const closer = blend(1.03 + hash(i * 7 + 3) * 0.4, 1, grown);
      const [left, top] = [(closer - 1) * tw * hash(i * 3 + 1), (closer - 1) * th * hash(i * 5 + 2)];
      const colors = soft(palette.accent, dealt[i]);
      return (
        <Art
          key={i}
          src={playing.get(i) ?? stills[dealt[i]] ?? ""}
          colors={colors}
          seed={dealt[i] + 2}
          style={{ position: "absolute", left: width / 2 + x - tw / 2 - left, top: height / 2 + y - th / 2 - top, width: tw * closer, height: th * closer, maxWidth: "none", ...(playing.has(i) && { background: colors[0] }), clipPath: `inset(${top.toFixed(2)}px ${((closer - 1) * tw - left).toFixed(2)}px ${((closer - 1) * th - top).toFixed(2)}px ${left.toFixed(2)}px round ${(u(corners) * (1 - grown)).toFixed(2)}px)`, opacity: clamp01(t * 2), transformOrigin: `${(left + tw / 2).toFixed(1)}px ${(top + th / 2).toFixed(1)}px`, transform: slide !== 0 || t < 1 ? `translateX(${slide.toFixed(1)}px) scale(${(0.6 + t * 0.4).toFixed(4)})` : undefined }}
        />
      );
    };
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.2) }} />
        <div style={{ position: "absolute", inset: 0, transform: `${lean > 0 ? `perspective(${eye.toFixed(0)}px) ` : ""}translate(${(hero.x * pull).toFixed(2)}px, ${(hero.y * pull).toFixed(2)}px)${lean > 0 ? ` rotateX(${lean.toFixed(3)}deg)` : ""} scale(${zoom.toFixed(5)})` }}>
          {dealt.map((_, i) => (i === target ? null : tile(i)))}
          {into ? tile(target) : null}
        </div>
        {/* What is far away sinks into the ground. */}
        {lean > 0 ? <div style={{ position: "absolute", inset: 0, background: `linear-gradient(${alpha(tone(palette, ground), Math.min(1, lean / 32) * 0.86)}, transparent 52%)`, opacity: cover }} /> : null}
        {dark > 0 ? <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at 50% 50%, rgba(0,0,0,${clamp01(dark * 1.12).toFixed(3)}), rgba(0,0,0,${(dark * 0.86).toFixed(3)}))` }} /> : null}
        {set.lines.length > 0 ? <LargeType page={page} set={set} center color={textIn("#FFFFFF")} rise={(i) => ease("swift", (seconds - 0.9 - i * 0.17) / 0.7) * (1 - gone)} style={{ left: "50%", top: "50%", transform: "translate(-50%, -50%)", transformOrigin: "50% 50%" }} /> : null}
      </div>
    );
  },
});

/* A row of years. */

/** How wide the pictures are beside each other. The outer two are wide, so that their labels stay inside the row. */
const INNER = [0.88, 1, 0.84, 0.97, 0.9];
const widthOf = (i: number, count: number) => (i === 0 ? 1.14 : i === count - 1 ? 1.07 : INNER[i - 1]);
/** Capitals and figures of the condensed face are this tall, so a line of this height holds them exactly. */
const CAPS = 0.86;

/** A picture seen through upright slats, each uncovered from its left edge. */
const slatted = (w: number, h: number, slats: number, gap: number, open: (slat: number) => number) =>
  `path("${Array.from({ length: slats }, (_, k) => `M${((k * (w + gap)) / slats).toFixed(2)} 0h${(Math.max(0.5, (w + gap) / slats - gap) * open(k)).toFixed(2)}v${h.toFixed(2)}H${((k * (w + gap)) / slats).toFixed(2)}Z`).join("")}")`;

const pictureYears = define({
  name: "Pictures by year",
  category: "Pictures",
  seconds: 5,
  layout: "fill",
  fields: {
    items: field.list("Years, as “2021: what happened”", ["2022: First episode", "2023: A second chair", "2024: The long ones", "2025: Live, at last"], 7, "Year"),
    pictures: field.pictures("Pictures", 7),
    gap: field.number("Time between", 0.34, 0, 1.5, 0.02, "s"),
    slats: field.number("Slats", 3, 1, 6, 1),
    active: field.number("Picked out, 0 for none", 0, 0, 7, 1),
    color: field.color("Picked-out label", "accent"),
    size: field.number("Size", 100, 60, 135, 1, "%"),
    ground: field.color("Ground", PAGE),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ items, pictures, gap, slats, active, color, size, ground, cover }) => {
    const { seconds, length, exit, u, palette, portrait, width, height, ramp, fonts, textIn } = useGraphic();
    const n = Math.min(7, Math.max(items.length, pictures.length));
    const ink = inkOn(palette, ground);
    const entries = Array.from({ length: n }, (_, i) => {
      const [label = "", ...note] = (items[i] ?? "").split(":");
      return { label: label.trim(), note: note.join(":").trim() };
    });
    const scale = size / 100;
    // The row runs across a wide frame and down a tall one. `deep` is the side all pictures share.
    const run = portrait ? height : width;
    const deep = u(portrait ? 400 : 430) * scale;
    const apart = u(24);
    const shares = entries.map((_, i) => widthOf(i, n));
    const unit = Math.min(Math.max(1, run - 2 * u(portrait ? 130 : 84) - (n - 1) * apart) / Math.max(1, shares.reduce((a, b) => a + b, 0)), deep * 1.3);
    const lengths = shares.map((share) => share * unit);
    const first = (run - lengths.reduce((a, b) => a + b, 0) - (n - 1) * apart) / 2;
    const offsets = lengths.map((_, i) => first + lengths.slice(0, i).reduce((a, b) => a + b, 0) + i * apart);
    const across = ((portrait ? width : height) - deep) / 2;

    const base = u(100);
    const [page, boxes] = useBoxes(`${entries.map((entry) => entry.label).join("/")}/${fonts.heading}/${base}`, () => entries.map(({ label }) => ({ x: 0, y: 0, w: Math.max(1, label.length) * base * 0.44, h: base })));
    // One size for all labels: the largest at which each still has room beside its neighbours and inside the frame.
    const roomFor = (i: number) => (portrait ? across - u(74) : i === 0 || i === n - 1 ? lengths[i] : lengths[i] + (n > 4 ? unit * 0.5 : unit * 0.16));
    const em = Math.max(u(24), entries.reduce((least, _, i) => Math.min(least, (Math.max(1, roomFor(i)) / Math.max(1, boxes[i]?.w ?? 1)) * base), Math.min(u(210) * scale, portrait ? Infinity : (across - u(120)) / CAPS)));

    const each = n > 1 ? Math.min(gap, Math.max(0, length - 1.9) / (n - 1)) : 0;
    const starts = (i: number) => 0.15 + i * each;
    const picked = active >= 1 && active <= n ? active - 1 : -1;
    const pick = picked === -1 ? 0 : ramp(starts(n - 1) + 0.75, starts(n - 1) + 1.25, "smooth");
    const hug = u(24);
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.2) }} />
        <div ref={page} style={{ position: "absolute", inset: 0 }}>
          {entries.map(({ label, note }, i) => {
            const [w, h] = portrait ? [deep, lengths[i]] : [lengths[i], deep];
            const [x, y] = portrait ? [across, offsets[i]] : [offsets[i], across];
            const after = i % 2 === 0;
            const wiped = ease("glide", (seconds - starts(i) - 0.1) / 0.6);
            const said = ease("swift", (seconds - starts(i) - 0.4) / 0.6);
            // The label lies against the picture, the note on its far side. In a column the two are centred on it together.
            const heart = y + h / 2 - (note ? u(26) : 0);
            const [labelAt, noteAt]: [CSSProperties, CSSProperties] = portrait
              ? after
                ? [{ left: x + w + hug, top: heart - (base * CAPS) / 2, transformOrigin: "0 50%" }, { left: x + w + hug, top: heart + (em * CAPS) / 2 + u(20), width: across - u(70) }]
                : [{ right: width - x + hug, top: heart - (base * CAPS) / 2, transformOrigin: "100% 50%" }, { right: width - x + hug, top: heart + (em * CAPS) / 2 + u(20), width: across - u(70), textAlign: "right" }]
              : after
                ? [{ left: x + w / 2, top: y + h + hug, transformOrigin: "50% 0" }, { left: x - apart / 2, width: w + apart, top: y + h + hug + em * CAPS + u(20), textAlign: "center" }]
                : [{ left: x + w / 2, bottom: height - y + hug, transformOrigin: "50% 100%" }, { left: x - apart / 2, width: w + apart, bottom: height - y + hug + em * CAPS + u(20), textAlign: "center" }];
            return (
              <div key={i} style={{ opacity: i === picked ? 1 : 1 - pick * 0.74 }}>
                <div style={{ position: "absolute", left: x, top: y, width: w, height: h, overflow: "hidden", clipPath: slatted(w, h, Math.round(slats), u(5), (k) => ease("glide", (seconds - starts(i) - k * 0.07) / 0.6)) }}><Shot src={pictures[i] ?? ""} seed={i} from={starts(i)} /></div>
                <span data-spot="" style={{ position: "absolute", ...labelAt, whiteSpace: "nowrap", ...typeface("anton"), fontSize: base, lineHeight: CAPS, color: i === picked && pick > 0 ? mix(textIn(ink), tone(palette, color), pick) : textIn(ink), clipPath: `inset(-12% ${((1 - wiped) * 100).toFixed(2)}% -12% -4%)`, transform: `${portrait ? "" : "translateX(-50%) "}scale(${(em / base).toFixed(4)})` }}>{label}</span>
                {note ? <span style={{ position: "absolute", ...noteAt, ...typeface("inter-tight", 500), fontSize: u(34), lineHeight: 1.16, letterSpacing: "-0.01em", color: textIn(alpha(ink, 0.56), 0.56), textWrap: "balance", opacity: said }}>{note}</span> : null}
              </div>
            );
          })}
        </div>
      </div>
    );
  },
});

export const GRAPHICS: Record<string, GraphicDef> = {
  picture_cards: pictureCards, picture_reel: pictureReel, picture_wall: pictureWall, picture_years: pictureYears,
};

export const OFFERS: Offers = [
  ["picture_cards"],
  ["picture_cards", { name: "Picture and a word", params: { count: 1, words: "The first studio", enter: "wipe" } }],
  ["picture_cards", { name: "Stepped pictures", params: { arrange: "steps", count: 2, enter: "rise", gap: 0.16 } }],
  ["picture_cards", { name: "Six pictures", params: { count: 6, enter: "pop", gap: 0.1 } }],
  ["picture_reel"],
  ["picture_reel", { name: "Picture column", params: { how: "up" } }],
  ["picture_reel", { name: "Quick cuts", params: { how: "cut", size: 0.68, opens: false, ends: false, corners: 6 }, seconds: 4 }],
  ["picture_reel", { name: "Pictures landing", params: { how: "drop", size: 0.6, opens: false, ends: false, corners: 12 } }],
  ["picture_wall"],
  ["picture_wall", { name: "Sliding columns", params: { across: 5, enter: "rows", move: "columns", title: "", darken: 0, corners: 22, space: 22, ground: PAGE } }],
  ["picture_wall", { name: "Leaning wall", params: { across: 9, enter: "all", tilt: 0.65, title: "", darken: 0 } }],
  ["picture_wall", { name: "Into a picture", params: { across: 7, move: "out", into: true, title: "", darken: 0 } }],
  ["picture_years"],
  ["picture_years", { name: "One year picked out", params: { active: 3 } }],
];
