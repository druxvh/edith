import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ease } from "../../lib/edl/animate";
import { typeface } from "../typefaces";
import { define, field, type GraphicDef, type Offers } from "./define";
import { clamp01, hash, inkOn, tone, useGraphic } from "./kit";
import { Art, hue, mix } from "./material";

/** Pictures that belong together: a sentence with pictures in it, a map of clues, years on a line, someone to meet. */

const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;
/** From this height for its width on a frame is truly tall. Squares and 4:5 are stacked as well, but have no room for a long column. */
const TALL = 1.5;
const GROUND = "#E8E8E0";
const INK = "#101010";

/** Soft colours for a picture that is not there yet: the same three every time, so a set belongs together, each leading in turn. */
const soft = (accent: string, i: number): [string, string, string] => [hue(accent, (i % 3) * 40), hue(accent, ((i + 1) % 3) * 40), hue(accent, ((i + 2) % 3) * 40)];
/** Heavy letters, set as tight as they go. */
const heavy = (size: number, weight = 800): CSSProperties => ({ ...typeface("inter-tight", weight), fontSize: size, lineHeight: 1, letterSpacing: "-0.055em" });
/** How far heavy letters run, in shares of their size, by sort. Good enough to choose a size or a moment by, never a place. */
const reach = (text: string) => [...text.normalize("NFD").replace(/\p{M}/gu, "")].reduce((sum, c) => sum + (c === " " ? 0.14 : /[ijlI]/.test(c) ? 0.21 : /[.,:;'’!|]/.test(c) ? 0.29 : /[frt1-]/.test(c) ? 0.34 : /[EFJL]/.test(c) ? 0.51 : /[ACDGHNOQUVXY]/.test(c) ? 0.7 : /[mwM@]/.test(c) ? 0.84 : c === "W" || c > "\u2e7f" ? 1 : /[A-Z0-9&]/.test(c) ? 0.6 : 0.54), 0);
/** Shares words out over a number of lines, as evenly as they go. */
function evenly(words: string[], lines: number): string[][] {
  const fill = (most: number) => words.reduce<string[][]>((rows, word) => {
    const last = rows.at(-1);
    if (last && reach([...last, word].join(" ")) <= most) last.push(word);
    else rows.push([word]);
    return rows;
  }, []);
  let most = Math.max(0.1, ...words.map(reach));
  while (fill(most).length > lines) most *= 1.03;
  return fill(most);
}

/** How far a pair of eyes is closed. They blink every second and a half or so, every other time twice. */
function blink(seconds: number): number {
  const k = Math.max(0, Math.floor(seconds / 1.5));
  const first = 0.5 + hash(k + 3) * 0.3;
  const lid = (at: number) => { const t = seconds - k * 1.5 - at; return t < 0 ? 0 : t < 0.1 ? ease("ease_out", t / 0.1) : 1 - ease("smooth", (t - 0.14) / 0.18); };
  return Math.max(lid(first), k % 2 ? lid(first + 0.32) : 0);
}
/** One eye, 100 wide. The lid comes down past the middle and the lower half rises to meet it, which leaves a thin smile. */
function eye(x: number, shut: number): string {
  const low = 49 * (1 - shut * 0.7);
  const top = 49 - shut * 58.5;
  return `M${x - 49} 50A49 ${low.toFixed(2)} 0 0 0 ${x + 49} 50A49 ${Math.abs(top).toFixed(2)} 0 0 ${top > 0 ? 0 : 1} ${x - 49} 50Z`;
}

export const wordCollage = define({
  name: "Words and pictures",
  category: "Pictures",
  seconds: 6,
  layout: "fill",
  fields: {
    text: field.text("Sentence, a picture for each *", "Real * people talking", { max: 120 }),
    pictures: field.pictures("Pictures, the first go into the line", 8),
    small: field.toggle("Small pictures around it", true),
    labels: field.list("Words beside the small pictures", ["at home", "on stage", "on the road", "in the studio"], 4, "Word"),
    eyes: field.toggle("Blinking eyes", true),
    rules: field.toggle("Lines above and below", true),
    size: field.number("Size", 230, 100, 400, 5),
    speed: field.number("Speed", 1, 0.2, 2, 0.05),
    ground: field.color("Ground", GROUND),
    ink: field.color("Letters", INK),
    color: field.color("Squares", "accent"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ text, pictures, small, labels, eyes, rules, size, speed, ground, ink, color, cover }) => {
    const { seconds, length, exit, u, palette, ramp, portrait, width, height, textIn } = useGraphic();
    const pen = textIn(tone(palette, ink));
    const [wide, tall] = [width / u(1), height / u(1)];
    const px = (n: number) => `${u(n).toFixed(2)}px`;
    const pieces = text.split("*").map((piece) => piece.trim());
    const stars = pieces.length - 1;

    // Letters stand between the rules, and between a rule and the small pictures is a strip for their words.
    const em = size * (1 + 0.3 * clamp01((tall / wide - 1) / 0.78));
    const rule = em * 0.66;
    const strip = Math.min(74, Math.max(44, em * 0.3));
    const high = 2 * (rule + strip);
    const shape = portrait ? 0.86 : 1.3;
    const low = Math.max(80, Math.min(high * 0.9, tall / 2 - high / 2 - (portrait ? tall * 0.08 : 54)));
    const [broad, across] = [high * shape, low * shape];
    const gap = em * 0.17;

    const around = small ? (pictures.length > 0 ? Math.max(0, pictures.length - stars) : 7) : 0;
    const corners = stars > 0 ? Math.min(4, around) : 0;
    const later = around - corners;
    // The later ones are spread over what follows, one width clear of those at the corners.
    const first = corners > 0 ? across * 2 : 0;
    const room = later > 0 ? first + later * across : 0;

    // How far the line runs is only guessed, for moments. Where it stands is worked out by the browser, exactly.
    const lead = pieces.slice(0, stars).reduce((sum, piece) => sum + reach(piece) * em + (piece ? gap : 0) + broad + gap, 0);
    const end = Math.max(room, reach(pieces[stars]) * em + (eyes ? em * 2.3 : 0));
    const margin = wide * 0.06;
    const start = stars > 0 ? Math.max(margin, wide * 0.46 - reach(pieces[0]) * em - gap - broad / 2) : margin;
    const stir = wide * 0.14;
    // A slow drift that never stops, and on top of it the way to the end of the sentence.
    const creep = Math.min(46 * speed, (stir * 0.8) / length);
    const far = wide - margin - start + creep * length;
    const travel = Math.max(stir - creep * length, lead + end - far);
    const arrive = Math.max(0.7, (length * 0.84) / speed);
    const share = (at: number) => { const c = clamp01((at - 0.3) / (arrive - 0.3)); return c * c * (3 - 2 * c); };
    const shift = (at: number) => creep * at + share(at) * travel;
    const when = (goal: number) => {
      let [before, after] = [0, length * 2];
      for (let i = 0; i < 18; i++) { const mid = (before + after) / 2; if (shift(mid) < goal) before = mid; else after = mid; }
      return before;
    };

    // The writing keeps up with the frame, so words are always written where they can be seen.
    const seen = (0.97 + share(seconds) * 0.1) * wide + shift(seconds) - start;
    const ready: number[] = [];
    let [left, letters] = [0, 0];
    const lines = pieces.map((piece, i) => {
      const all = [...piece];
      const from = 0.18 + letters / 24;
      const shown = Math.min(all.length, Math.max(0, Math.floor(Math.min((seconds - from) * 24, (seen - left) / (em * 0.5)))));
      ready.push(from + all.length / 24);
      letters += all.length;
      left += reach(piece) * em + (piece ? gap : 0) + (i < stars ? broad + gap : 0);
      return [all.slice(0, shown).join(""), all.slice(shown).join("")];
    });

    /** A square of colour jumps out of a corner, then the picture is drawn over it and its word written. */
    const jump = (i: number, from: number, up: boolean, place: CSSProperties) => {
      const grown = ease("swift", (seconds - from) / 0.62);
      const open = ease("glide", (seconds - from - 0.26) / 0.42);
      const hidden = ((1 - open) * 100).toFixed(2);
      const label = labels[i]?.trim() ?? "";
      const word = [...label].slice(0, Math.max(0, Math.floor((seconds - from - 0.5) * 24))).join("");
      return (
        <span key={i}>
          <span style={{ position: "absolute", ...place, [up ? "bottom" : "top"]: "100%", width: u(across), height: u(low), background: tone(palette, color), transform: `scale(${grown.toFixed(4)})`, transformOrigin: `${place.right ? 100 : 0}% ${up ? 100 : 0}%` }}>
            <span style={{ position: "absolute", inset: 0, overflow: "hidden", clipPath: open < 1 ? `inset(${up ? hidden : 0}% 0 ${up ? 0 : hidden}% 0)` : undefined }}>
              <Art src={pictures[stars + i] ?? ""} colors={soft(palette.accent, i + 1)} seed={i + 4} style={{ transform: `scale(${(1.16 - open * 0.1 + seconds * 0.006).toFixed(4)})` }} />
            </span>
          </span>
          {word ? <span style={{ position: "absolute", ...place, [up ? "top" : "bottom"]: 0, width: u(across), height: u(strip), display: "flex", alignItems: "center", justifyContent: place.left === "100%" ? "flex-end" : "flex-start", ...heavy(u(Math.min(strip * 0.6, (across * 0.98) / reach(label))), 700), letterSpacing: "-0.035em", color: pen }}>{word}</span> : null}
        </span>
      );
    };

    const picture = (i: number): ReactNode => {
      const from = i === 0 ? 0.1 : ready[i] - 0.15;
      const open = 0.05 + ease("glide", (seconds - from) / 0.7) * 0.95;
      return (
        <span style={{ position: "relative", flexShrink: 0, width: u(broad), height: "100%", marginRight: u(gap) }}>
          <span style={{ position: "absolute", inset: 0, overflow: "hidden", opacity: seconds >= from - 0.04 ? 1 : 0, clipPath: `inset(${((1 - open) * 50).toFixed(3)}% 0)` }}>
            <Art src={pictures[i] ?? ""} colors={soft(palette.accent, i)} seed={i + 2} style={{ transform: `scale(${(1.3 - open * 0.24 + seconds * 0.008).toFixed(4)})` }} />
          </span>
          {/* Top right goes first, because it stays in the frame longest, then its opposite. */}
          {i === 0 ? Array.from({ length: corners }, (_, k) => jump(k, from + 0.6 + k * 0.07, k === 0 || k === 3, k % 2 ? { right: "100%" } : { left: "100%" })) : null}
        </span>
      );
    };

    const shut = Math.max(blink(seconds), 1 - ramp(ready[stars], ready[stars] + 0.3));
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.1) }} />
        {rules ? [-1, 1].map((side) => <div key={side} style={{ position: "absolute", left: 0, right: 0, top: height / 2 + u(side * rule), height: Math.max(1, u(2.5)), marginTop: u(-1.25), background: pen, opacity: 0.62, transform: `scaleX(${ramp(side < 0 ? 0.08 : 0.16, side < 0 ? 1.3 : 1.45, "glide").toFixed(4)})`, transformOrigin: "0 50%" }} />) : null}
        <div style={{ position: "absolute", left: 0, top: height / 2, display: "flex", alignItems: "center", height: u(high), whiteSpace: "pre", ...heavy(u(em)), color: pen, transform: `translate3d(calc(max(${px(start)}, ${px(wide / 2 + stir / 2)} - 50%) - ${px(creep * seconds)} - ${share(seconds).toFixed(5)} * max(${px(stir - creep * length)}, 100% - ${px(far)})), -50%, 0)` }}>
          {lines.slice(0, stars).map(([shown, rest], i) => (
            <span key={i} style={{ display: "contents" }}>
              {shown || rest ? <span style={{ marginRight: u(gap) }}>{shown}<span style={{ opacity: 0 }}>{rest}</span></span> : null}
              {picture(i)}
            </span>
          ))}
          <span style={{ position: "relative", display: "flex", alignItems: "center", height: "100%", minWidth: u(room) }}>
            <span>{lines[stars][0]}<span style={{ opacity: 0 }}>{lines[stars][1]}</span></span>
            {eyes ? <svg viewBox="0 0 200 100" style={{ flexShrink: 0, width: u(em * 2), height: u(em), marginLeft: u(em * 0.3) }}>{[50, 150].map((x) => <path key={x} d={eye(x, shut)} fill={pen} />)}</svg> : null}
            {Array.from({ length: later }, (_, k) => {
              const along = later > 1 ? k / (later - 1) : 1;
              const stands = lead + first + (end - first - across) * along;
              const from = Math.max((corners > 0 ? 1 : 0.35) + k * 0.1, when(start + stands - wide + across * 0.55));
              return jump(corners + k, from, k % 2 === 0, { left: `calc(${px(first)} + ${along.toFixed(4)} * (100% - ${px(first + across)}))` });
            })}
          </span>
        </div>
      </div>
    );
  },
});

/** Where a picture hangs, measured from the middle of the board: x, y, width, height, tilt. */
type Place = [x: number, y: number, w: number, h: number, turn: number];
interface Board {
  /** The first is the middle. However many are used, the ones used hang in balance. */
  places: Place[];
  /** Threads between two places, in right angles. They end a little way under the pictures. Below zero stands for a block. */
  threads: [from: number, to: number, path: string][];
  /** Flat colour that sits on the threads: x, y, width, height, and how many pictures it takes for it to belong. */
  blocks: [x: number, y: number, w: number, h: number, least: number][];
}
const WIDE_BOARD: Board = {
  places: [[0, -10, 500, 440, 0], [-480, -300, 260, 330, -2.5], [560, 10, 400, 215, 1.5], [-560, 200, 340, 225, 2], [520, -340, 320, 230, -2], [480, 345, 290, 210, -1.5], [-10, -400, 380, 170, 1.5], [-800, -150, 210, 150, 2], [835, 330, 160, 240, 2.5], [-170, 400, 250, 150, -1.5]],
  threads: [
    [0, 1, "M-230-150H-300V-300H-370"], [0, 2, "M230-40H305V20H380"], [0, 3, "M-230 120H-320V200H-410"], [0, 4, "M230-160H300V-340H380"], [0, 5, "M190 190V345H355"], [0, 6, "M90-210V-262H40V-335"], [0, 7, "M-230-20H-650V-170H-715"], [0, 8, "M230 195H700V330H775"], [0, 9, "M-60 190V280H-120V345"],
    [1, 7, "M-590-400H-800V-205"], [7, 3, "M-885-150H-932V130H-710"], [3, 9, "M-420 292V430H-275"], [4, 8, "M660-380H830V230"], [5, 8, "M605 400H775"], [6, 4, "M160-420H380"], [6, 1, "M-180-430H-370"],
    [0, -3, "M50 190V310"], [5, -3, "M355 420H72"], [3, -4, "M-420 292V430H-605"], [4, -2, "M660-380H830V-330"], [1, 1, "M-480-445V-570"], [8, 8, "M895 330H990"],
  ],
  blocks: [[-800, -400, 140, 80, 8], [830, -230, 104, 240, 5], [50, 385, 84, 190, 3], [-690, 430, 210, 66, 4], [-830, 130, 90, 150, 8]],
};
const TALL_BOARD: Board = {
  places: [[0, -20, 500, 500, 0], [-310, -520, 300, 360, -2.5], [240, 480, 420, 270, 2], [-310, 500, 290, 340, 2], [260, -500, 380, 250, 2], [170, 790, 330, 190, -2], [130, -790, 400, 190, -1.5], [405, -60, 180, 240, 2.5], [-400, 60, 190, 150, -2], [-290, 820, 240, 150, -2]],
  threads: [
    [0, 1, "M-120-250V-430H-180"], [0, 4, "M225-250V-310H385V-395"], [0, 2, "M150 210V300H260V365"], [0, 3, "M-230 190H-285V350"], [0, 7, "M230-60H335"], [0, 8, "M-230 60H-325"],
    [2, 5, "M365 595V800H315"], [1, 6, "M-250-680V-790H-50"], [4, 6, "M380-605V-790H310"], [3, 9, "M-190 650V765"], [5, 9, "M25 820H-190"], [7, 2, "M478 40V210H410V365"], [1, 4, "M-180-470H90"], [3, 2, "M-185 520H50"], [8, 1, "M-400 5V-150H-488V-520H-440"],
    [6, 6, "M200-865V-1000"], [2, 2, "M430 480H580"], [5, -6, "M365 800H415"], [9, 9, "M-390 820H-580"],
  ],
  blocks: [[-330, -810, 170, 70, 7], [410, 210, 80, 130, 8], [-45, -470, 80, 190, 5], [-400, -150, 130, 60, 9], [-68, 520, 76, 180, 4], [430, 800, 70, 160, 6]],
};
/** For squares and 4:5. */
const SQUARE_BOARD: Board = {
  places: [[0, -10, 440, 420, 0], [-470, -400, 280, 350, -2.5], [460, 30, 340, 200, 1.5], [-440, 330, 330, 220, 2], [430, -400, 330, 230, -2], [450, 330, 270, 190, -1.5], [-30, -450, 320, 180, 1.5], [-470, 20, 200, 150, 2], [-110, 450, 190, 250, 2.5], [300, 580, 240, 150, -1.5]],
  threads: [
    [0, 1, "M-200-150H-275V-330H-350"], [0, 2, "M200-30H245V40H310"], [0, 3, "M-200 120H-247V330H-295"], [0, 4, "M200-160H240V-390H285"], [0, 5, "M200 150H258V330H335"], [0, 6, "M70-200V-270H30V-380"], [0, 7, "M-200 10H-390"], [0, 8, "M10 180V270H-80V345"], [0, 9, "M170 180V480H230V525"],
    [1, 6, "M-350-480H-170"], [6, 4, "M110-470H285"], [1, 7, "M-400-245V-35"], [7, 3, "M-400 75V240"], [4, 2, "M560-305V-50"], [2, 5, "M610 110V330H565"], [5, 9, "M540 405V580H400"], [3, 8, "M-295 400H-185"], [8, 9, "M-35 540H200"],
    [0, -1, "M90 180V315"], [3, -2, "M-400 420V575"], [6, 6, "M-60-520V-900"], [3, 3, "M-585 380H-1000"], [2, 2, "M610 0H1000"],
  ],
  blocks: [[90, 380, 76, 170, 3], [-440, 590, 200, 70, 4], [560, -165, 70, 110, 5], [560, 590, 90, 130, 10]],
};

/** A picture that puts itself together: four blocks of it grow like the arms of a pinwheel, one after the other. */
function assembled(seconds: number, w: number, h: number, seed: number): string | undefined {
  if (seconds >= 0.52) return undefined;
  const across = w * (0.36 + hash(seed * 3 + 1) * 0.28);
  const [left, right] = [h * (0.3 + hash(seed * 5 + 2) * 0.4), h * (0.3 + hash(seed * 7 + 3) * 0.4)];
  const grown = [0, 1, 2, 3].map((i) => ease("swift", (seconds - ((i + seed) % 4) * 0.06) / 0.34));
  const box = (x: number, y: number, x2: number, y2: number) => (x2 - x > 0.5 && y2 - y > 0.5 ? `M${x.toFixed(1)} ${y.toFixed(1)}H${x2.toFixed(1)}V${y2.toFixed(1)}H${x.toFixed(1)}Z` : "");
  return `path("M0 0${box(0, 0, across * grown[0], left)}${box(across, 0, w, right * grown[1])}${box(w - (w - across) * grown[2], right, w, h)}${box(0, h - (h - left) * grown[3], across, h)}")`;
}

export const evidenceBoard = define({
  name: "Map of clues",
  category: "Pictures",
  seconds: 6,
  layout: "fill",
  fields: {
    pictures: field.pictures("Pictures, the first hangs in the middle", 10),
    count: field.number("Places, while there are fewer pictures", 10, 3, 10, 1),
    labels: field.list("Words under the pictures", ["the first call", "an empty chair", "room 204", "tape three", "who else was there", "a second voice", "the studio door", "02:14", "the last guest", "one more question"], 10, "Words"),
    blocks: field.toggle("Blocks of colour", true),
    lines: field.color("Lines", "accent"),
    color: field.color("Blocks", "accent"),
    pin: field.choice("Held by", "none", [["none", "Nothing"], ["tape", "Tape"], ["pin", "Pins"]]),
    mono: field.toggle("Black and white", false),
    close: field.number("Starts close", 1.7, 1, 3, 0.05),
    ground: field.color("Ground", GROUND),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ pictures, count, labels, blocks, lines, color, pin, mono, close, ground, cover }) => {
    const { seconds, progress, exit, u, palette, ramp, portrait, width, height, textIn } = useGraphic();
    const [wide, tall] = [width / u(1), height / u(1)];
    const board = tall / wide > TALL ? TALL_BOARD : portrait ? SQUARE_BOARD : WIDE_BOARD;
    const used = board.places.slice(0, Math.max(count, pictures.length));
    const shown = blocks ? board.blocks.map((block, i) => ({ block, i })).filter(({ block }) => used.length >= block[4]) : [];
    const pen = textIn(inkOn(palette, tone(palette, ground)));
    const thread = tone(palette, lines);

    // The camera ends where everything that hangs there just fits, words included.
    const words = labels.some((label) => label.trim()) ? 44 : 0;
    const all = [...used.map(([x, y, w, h]) => [x - w / 2, y - h / 2, x + w / 2, y + h / 2 + words]), ...shown.map(({ block: [x, y, w, h] }) => [x - w / 2, y - h / 2, x + w / 2, y + h / 2])];
    const [x0, y0, x1, y1] = [Math.min(...all.map((b) => b[0])), Math.min(...all.map((b) => b[1])), Math.max(...all.map((b) => b[2])), Math.max(...all.map((b) => b[3]))];
    const fits = Math.min((wide - 90) / (x1 - x0), (tall - (portrait ? 130 : 60)) / (y1 - y0), 1.6);
    // Gently off, and still moving at the end.
    const back = progress * 0.25 + progress * progress * (3 - 2 * progress) * 0.75;
    const zoom = close ** (1 - back);
    const aside = close > 1 ? 1 - (zoom - 1) / (close - 1) : 1;

    // Bursts run from the middle outwards: what hangs at the same distance comes at the same moment.
    const born = (x: number, y: number) => (x === 0 ? 0.04 : 0.36 + Math.floor(Math.hypot(x / wide, y / tall) * 6.4) * 0.15);
    const at = (i: number) => { const [x, y] = i >= 0 ? board.places[i] : board.blocks[-i - 1]; return born(x, y); };
    const there = (i: number) => (i >= 0 ? i < used.length : shown.some((entry) => entry.i === -i - 1));
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.1) }} />
        <div style={{ position: "absolute", left: width / 2, top: height / 2, width: 0, height: 0, transform: `scale(${(fits * zoom).toFixed(5)}) translate(${u(-((x0 + x1) / 2) * aside).toFixed(2)}px, ${u(-((y0 + y1) / 2) * aside).toFixed(2)}px)` }}>
          <svg viewBox="0 0 1 1" style={{ position: "absolute", left: 0, top: 0, width: u(1), height: u(1), maxWidth: "none", overflow: "visible" }}>
            {board.threads.map(([from, to, path], i) => {
              const drawn = there(from) && there(to) ? ease("glide", (seconds - Math.max(at(from), at(to)) - 0.16) / 0.7) : 0;
              return drawn > 0 ? <path key={i} d={path} fill="none" stroke={thread} strokeWidth={2.6} pathLength={1} strokeDasharray="1 1" strokeDashoffset={(1 - drawn).toFixed(4)} /> : null;
            })}
          </svg>
          {shown.map(({ block: [x, y, w, h], i }) => {
            const grown = ease("swift", (seconds - born(x, y) - 0.1) / 0.5);
            return <span key={i} style={{ position: "absolute", left: u(x - w / 2), top: u(y - h / 2), width: u(w), height: u(h), background: tone(palette, color), transform: w > h ? `scaleX(${grown.toFixed(4)})` : `scaleY(${grown.toFixed(4)})`, transformOrigin: `${x > 0 ? 0 : 100}% ${y > 0 ? 0 : 100}%` }} />;
          })}
          {used.map(([x, y, w, h, turn], i) => {
            const since = seconds - born(x, y) - hash(i * 3.3) * 0.05;
            const out = 1 - ease("swift", since / 0.6);
            const label = labels[i]?.trim();
            return (
              <div key={i} style={{ position: "absolute", left: u(x - w / 2), top: u(y - h / 2), width: u(w), height: u(h), visibility: since > 0 ? undefined : "hidden", transform: `translate(${u(-x * out * 0.12).toFixed(2)}px, ${u(-y * out * 0.12).toFixed(2)}px) rotate(${turn}deg)` }}>
                <div style={{ position: "absolute", inset: 0, overflow: "hidden", clipPath: assembled(since, u(w), u(h), i + 1), filter: mono ? "grayscale(1) contrast(1.08)" : undefined, boxShadow: pin === "none" ? undefined : `0 ${u(10)}px ${u(26)}px rgba(0,0,0,0.26)` }}>
                  <Art src={pictures[i] ?? ""} colors={soft(palette.accent, i)} seed={i + 3} style={{ transform: `scale(${(1.03 + seconds * (0.006 + hash(i) * 0.006)).toFixed(4)})` }} />
                </div>
                {pin === "tape" ? <span style={{ position: "absolute", left: "50%", top: u(-17), width: u(104), height: u(34), marginLeft: u(-52), background: "rgba(250,240,205,0.78)", boxShadow: `0 ${u(2)}px ${u(6)}px rgba(0,0,0,0.16)`, transform: `rotate(${(hash(i * 7) * 14 - 7).toFixed(1)}deg) scaleX(${ease("back", (since - 0.3) / 0.25).toFixed(3)})` }} /> : null}
                {pin === "pin" ? <span style={{ position: "absolute", left: "50%", top: u(6), width: u(30), height: u(30), marginLeft: u(-15), borderRadius: "50%", background: `radial-gradient(circle at 36% 30%, ${mix(thread, "#ffffff", 0.6)}, ${thread} 46%, ${mix(thread, "#000000", 0.35)})`, boxShadow: `${u(5)}px ${u(9)}px ${u(9)}px rgba(0,0,0,0.35)`, transform: `translateY(${u((1 - ease("ease_in", (since - 0.26) / 0.14)) * -70).toFixed(2)}px)`, opacity: clamp01((since - 0.26) / 0.06) }} /> : null}
                {label ? <span style={{ position: "absolute", left: 0, top: "100%", marginTop: u(12), whiteSpace: "nowrap", ...typeface("geist-mono", 500), fontSize: u(portrait ? 25 : 21), lineHeight: 1.2, letterSpacing: "-0.02em", color: pen, opacity: clamp01((since - 0.35) / 0.2) }}>{label}</span> : null}
              </div>
            );
          })}
        </div>
      </div>
    );
  },
});

/** How wide something really is. It watches the element itself, because a typeface that arrives late changes the words without telling anyone. */
function useWidth(): [RefObject<HTMLDivElement | null>, number] {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const read = () => setWidth(element.offsetWidth);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return [box, width];
}

/** Head and shoulders, for as long as there is no picture of anyone. */
const PERSON = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 110"><path d="M50 6C60.5 6 66.6 13 66.6 24C69 23.4 69.6 26.5 68.8 29.5C68.2 32 67 33 65.8 32.8C64.9 37.5 62.7 41.5 59.6 44.4V53C60.4 58.5 70 61.5 80 65.5C92.5 70.5 98 79 99.5 110H0.5C2 79 7.5 70.5 20 65.5C30 61.5 39.6 58.5 40.4 53V44.4C37.3 41.5 35.1 37.5 34.2 32.8C33 33 31.8 32 31.2 29.5C30.4 26.5 31 23.4 33.4 24C33.4 13 39.5 6 50 6Z"/></svg>')}")`;
const person: CSSProperties = { maskImage: PERSON, maskSize: "contain", maskPosition: "50% 100%", maskRepeat: "no-repeat" };

export const introduction = define({
  name: "Introduce someone",
  category: "Story",
  seconds: 4.5,
  layout: "fill",
  fields: {
    image: field.image("Portrait"),
    name: field.text("Name", "Nora Field", { max: 40 }),
    role: field.text("Role", "Host of the evening show", { max: 60 }),
    fact: field.text("Something more, a little later", "", { long: true, max: 120 }),
    shape: field.choice("Portrait", "arch", [["cutout", "Cut out"], ["arch", "Arch"], ["circle", "Circle"], ["panel", "Half the frame"]]),
    side: field.choice("Ends up", "left", [["left", "Left"], ["right", "Right"]]),
    mono: field.toggle("Black and white", true),
    size: field.number("Size of the name", 250, 90, 380, 5),
    ground: field.color("Ground", GROUND),
    ink: field.color("Letters", INK),
    color: field.color("Behind the portrait", "accent"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ image, name, role, fact, shape, side, mono, size, ground, ink, color, cover }) => {
    const { seconds, length, exit, u, palette, ramp, portrait, width, height, textIn } = useGraphic();
    const [wide, tall] = [width / u(1), height / u(1)];
    const paint = tone(palette, color);
    const pen = textIn(tone(palette, ink));
    const quiet = textIn(mix(tone(palette, ink), tone(palette, ground), 0.42), 0.6);
    const sign = side === "left" ? -1 : 1;
    // Half a second in the middle, then aside, with weight.
    const aside = ease("glide", (seconds - 0.5) / 0.8);
    const mark = ease("swift", (seconds - 0.95) / 0.9);
    const breathe = 1 + seconds * 0.006;
    const look: CSSProperties = { filter: mono ? "grayscale(1) contrast(1.1)" : undefined };
    const colors = soft(palette.accent, 0);
    // A photo that still has its background cannot be cut out. It stands there as a tall picture instead.
    const boxed = /\.jpe?g$/i.test(image);
    const picture = image ? <Art src={image} colors={colors} style={{ objectPosition: "50% 26%" }} /> : (
      <>
        <Art src="" colors={colors} seed={5} />
        <span style={{ position: "absolute", inset: "14% 0 0", background: `linear-gradient(${mix(colors[1], "#ffffff", 0.72)}, ${mix(colors[1], "#ffffff", 0.3)})`, ...person }} />
      </>
    );

    const figure = (): ReactNode => {
      if (shape === "panel") {
        const half = 1 - aside * (portrait ? 0.46 : 0.5);
        const box: CSSProperties = portrait ? { left: 0, right: 0, bottom: 0, height: height * half } : { top: 0, bottom: 0, [side]: 0, width: width * half };
        const bar: CSSProperties = portrait ? { left: 0, right: 0, bottom: height * half, height: u(18), transform: `scaleX(${mark.toFixed(4)})`, transformOrigin: `${sign < 0 ? 0 : 100}% 50%` } : { top: 0, bottom: 0, [side]: width * half, width: u(18), transform: `scaleY(${mark.toFixed(4)})`, transformOrigin: "50% 100%" };
        return (
          <>
            <div style={{ position: "absolute", ...box, overflow: "hidden", ...look }}><div style={{ position: "absolute", inset: 0, transform: `scale(${(breathe * (1.08 - ease("swift", seconds / 0.9) * 0.06)).toFixed(4)})` }}>{picture}</div></div>
            <div style={{ position: "absolute", ...bar, background: paint }} />
          </>
        );
      }
      const round = portrait ? Math.min(wide * 0.78, tall * 0.47) : tall * 0.74;
      const [w, h] = shape === "circle" ? [round, round] : shape === "arch" ? (portrait ? [Math.min(wide * 0.72, tall * 0.43), tall * 0.55] : [tall * 0.6, tall * 0.87]) : portrait ? [wide, tall * 0.6] : [tall * 0.94, tall * 0.94];
      // Where the middle of it ends up. A circle floats, everything else stands on the bottom edge.
      const rests = shape !== "circle" ? tall - h / 2 : portrait ? tall * 0.45 + h / 2 : tall / 2;
      const [x, y] = [wide / 2 + sign * aside * wide * (portrait ? 0.045 : 0.235), shape === "cutout" || !portrait ? rests : tall / 2 + aside * (rests - tall / 2)];
      const size = (shape === "cutout" ? (portrait ? 1.24 - aside * 0.24 : 0.96 + aside * 0.08) : 1.1 - aside * 0.1) * (0.94 + ease("swift", seconds / 0.6) * 0.06) * breathe;
      const outline = shape === "circle" ? `M${w / 2} -26A${w / 2 + 26} ${w / 2 + 26} 0 1 1 ${w / 2 - 0.1} -26` : `M-26 ${h}V${w / 2}A${w / 2 + 26} ${w / 2 + 26} 0 0 1 ${w + 26} ${w / 2}V${h}`;
      return (
        <div style={{ position: "absolute", left: u(x - w / 2), top: u(y - h / 2), width: u(w), height: u(h), opacity: clamp01(seconds / 0.12), transform: `translateY(${u((1 - ease("swift", seconds / 0.6)) * 70).toFixed(2)}px) scale(${size.toFixed(4)})`, transformOrigin: shape === "circle" ? "50% 50%" : "50% 100%" }}>
          {shape === "cutout" ? (
            <>
              <span style={{ position: "absolute", left: "50%", bottom: "-6%", width: boxed ? "66%" : "46%", height: boxed ? "91%" : portrait ? "102%" : "112%", marginLeft: boxed ? `${-33 - sign * 7 * aside}%` : "-23%", background: paint, transform: `scaleY(${mark.toFixed(4)})`, transformOrigin: "50% 100%" }} />
              <span style={{ position: "absolute", inset: 0, ...look }}>
                {boxed ? <span style={{ position: "absolute", inset: "8% 17% 0", overflow: "hidden" }}>{picture}</span> : image ? <span style={{ position: "absolute", inset: 0, display: "flex", justifyContent: "center" }}><Art src={image} colors={colors} style={{ width: "auto", maxWidth: "none", flexShrink: 0 }} /></span> : <Art src="" colors={colors} seed={5} style={person} />}
              </span>
            </>
          ) : (
            <>
              <svg viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}><path d={outline} fill="none" stroke={paint} strokeWidth={7} pathLength={1} strokeDasharray="1 1" strokeDashoffset={(1 - mark).toFixed(4)} opacity={mark > 0 ? 1 : 0} /></svg>
              <div style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: shape === "circle" ? "50%" : `${u(w / 2)}px ${u(w / 2)}px 0 0`, ...look }}>{picture}</div>
            </>
          )}
        </div>
      );
    };

    // The name stands on as many lines as let it be largest. Longest line and height of the frame are the limits.
    const words = name.toUpperCase().split(/\s+/).filter(Boolean);
    const room = portrait ? wide - 160 : wide * (shape === "panel" ? 0.37 : shape === "cutout" ? 0.395 : 0.41);
    const deep = (portrait ? tall * 0.36 : tall * 0.8) - 90 - (fact ? 200 : 0);
    const { rows, em } = words.reduce<{ rows: string[][]; em: number }>((best, _, i) => {
      const rows = evenly(words, i + 1);
      const em = Math.min(size * (portrait ? 1.15 : 1), room / (1.06 * Math.max(...rows.map((row) => reach(row.join(" ")) + (row.length - 1) * 0.1))), deep / (rows.length * 0.88));
      return em > best.em * 1.03 ? { rows, em } : best;
    }, { rows: [], em: 0 });
    // A typeface chosen by hand can run much wider, so what does not fit after all is scaled down.
    const [block, runs] = useWidth();
    const shrink = Math.min(1, u(room) / Math.max(1, runs));
    const comes = (from: number) => { const t = ease("swift", (seconds - from) / 0.75); return { opacity: clamp01(t * 2), transform: `translateY(${u((1 - t) * 34).toFixed(2)}px)` }; };
    const late = Math.max(1.9, length * 0.5);
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.1) }} />
        {figure()}
        <div style={{ position: "absolute", display: "flex", flexDirection: "column", justifyContent: "center", ...(portrait ? { left: u(80), right: u(80), top: height * 0.045, height: height * 0.36, alignItems: sign < 0 ? "flex-start" : "flex-end", textAlign: side } : { top: 0, bottom: 0, left: width * (sign > 0 ? 0.055 : shape === "panel" ? 0.57 : shape === "cutout" ? 0.555 : 0.535), width: u(room), paddingBottom: height * (shape === "cutout" ? 0.14 : 0.04) }), transform: `translateX(${u(seconds * -4 * sign).toFixed(2)}px)` }}>
          <div ref={block} style={{ flexShrink: 0, width: "max-content", display: "flex", flexDirection: "column", alignItems: portrait && sign > 0 ? "flex-end" : "flex-start", marginLeft: u(em * -0.026), transform: shrink < 1 ? `scale(${shrink.toFixed(4)})` : undefined, transformOrigin: `${portrait && sign > 0 ? 100 : 0}% 100%` }}>
            {rows.map((row, r) => (
              <div key={r} style={{ display: "flex", columnGap: u(em * 0.24), ...heavy(u(em), 900), lineHeight: 0.88, letterSpacing: "-0.042em", whiteSpace: "nowrap", color: pen }}>
                {row.map((word, i) => <span key={i} style={{ flexShrink: 0, overflow: "hidden", padding: "0.16em 0.06em 0.05em 0", margin: "-0.16em -0.06em -0.05em 0" }}><span style={{ display: "block", transform: `translateY(${((1 - ease("swift", (seconds - 0.96 - (rows.slice(0, r).flat().length + i) * 0.08) / 0.8)) * 125).toFixed(2)}%)` }}>{word}</span></span>)}
              </div>
            ))}
          </div>
          {role ? <div style={{ ...typeface("inter-tight", 500), fontSize: u(42), lineHeight: 1.2, letterSpacing: "-0.02em", textWrap: "balance", color: quiet, marginTop: u(30), ...comes(1.24) }}>{role}</div> : null}
          {fact ? (
            <>
              <div style={{ flexShrink: 0, width: u(96), height: u(5), marginTop: u(48), background: pen, transform: `scaleX(${ramp(late, late + 0.6, "glide").toFixed(4)})`, transformOrigin: portrait && sign > 0 ? "100% 50%" : "0 50%" }} />
              <div style={{ ...typeface("inter-tight", 500), fontSize: u(40), lineHeight: 1.28, letterSpacing: "-0.02em", color: pen, maxWidth: u(660), textWrap: "pretty", marginTop: u(26), ...comes(late + 0.2) }}>{fact}</div>
            </>
          ) : null}
        </div>
      </div>
    );
  },
});

/** Splits "2019: First episode" into its two halves. */
const pair = (line: string): [string, string] => {
  const at = line.indexOf(":");
  return at === -1 ? [line.trim(), ""] : [line.slice(0, at).trim(), line.slice(at + 1).trim()];
};
/** Years, in a tall serif with figures of one height. */
const serif = (size: number): CSSProperties => ({ ...typeface("instrument-serif"), fontSize: size, lineHeight: 1, letterSpacing: "-0.02em", fontVariantNumeric: "lining-nums", whiteSpace: "nowrap" });
/** How much closer the opening is than the view of the whole line. */
const CLOSE = 5.4;

export const timeJourney = define({
  name: "Journey through time",
  category: "Story",
  seconds: 9,
  layout: "fill",
  fields: {
    events: field.list("Moments, as “year: what happened”", ["2019: First episode, in the kitchen", "2021: A room of our own", "2022: The hundredth guest", "2024: One night on stage", "2026: Still asking questions"], 8, "Moment", 90),
    pictures: field.pictures("Pictures, one for each moment", 8),
    visit: field.toggle("Visits every moment", true),
    streak: field.toggle("Races from the first year to the last", true),
    corners: field.number("Corners", 48, 0, 160, 2),
    ground: field.color("Ground", GROUND),
    ink: field.color("Letters and line", INK),
    color: field.color("Dots and stems", "accent"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ events, pictures, visit, streak, corners, ground, ink, color, cover }) => {
    const { seconds, length, frame, exit, u, palette, ramp, width, height, textIn } = useGraphic();
    const key = `rush${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
    const [wide, tall] = [width / u(1), height / u(1)];
    const upright = tall / wide > TALL;
    const pen = textIn(tone(palette, ink));
    const quiet = textIn(mix(tone(palette, ink), tone(palette, ground), 0.36), 0.66);
    const paint = tone(palette, color);
    const list = events.map((event, i) => ({ said: pair(event), src: pictures[i] ?? "", i })).filter(({ said }) => said[0] || said[1]);
    const art = (n: number, scale: number) => <Art src={list[n].src} colors={soft(palette.accent, list[n].i)} seed={list[n].i + 3} style={{ transform: `scale(${scale.toFixed(4)})` }} />;

    // The opening and the view of the whole take what they need, and the visits share the rest. A short block squeezes all of them alike.
    const [opens, stays] = streak ? [2.1, 1.4] : [0, 2.3];
    const tight = Math.min(1, length / (opens + stays + (visit ? list.length * 0.8 : 0.5)));
    const tour = (opens + stays) * tight;
    const each = Math.max(0.001, (length - tour) / Math.max(1, list.length));
    const stop = visit && list.length > 0 && seconds >= tour ? Math.min(list.length - 1, Math.floor((seconds - tour) / each)) : -1;

    const line = (): ReactNode => {
      const now = seconds / tight;
      const half = upright ? tall * 0.4 : wide * 0.42;
      const dash = streak ? ease("glide", (now - 0.74) / 0.6) : 1;
      const pull = streak ? ease("glide", (now - 1.7) / 0.72) : 1;
      const zoom = CLOSE ** (1 - pull) * (1.05 - 0.05 * clamp01((now - opens) / (visit ? stays : Math.max(1, length / tight - opens))));
      // The last year glides from the middle of the frame to its end of the line while everything around it shrinks.
      const [away, lift] = [(half * pull) / zoom, 26 * (1 - pull)];
      const along = pull > 0 ? half - away : half * (2 * dash - 1);
      const [x, y] = upright ? [0, along + lift * (2 * dash - 1)] : [along, -lift];
      // Design pixels a frame, for the streaks and for how far the first and the last year smear.
      const speed = streak && now < 1.6 ? Math.abs(ease("glide", (now - 0.72) / 0.6) - ease("glide", (now - 0.76) / 0.6)) * half * 2 * CLOSE * 0.83 : 0;
      const drawn = streak ? ease("glide", (now - 0.69) / 0.6) : ease("glide", (now - 0.1) / 0.9);
      const step = (half * 2) / Math.max(1, list.length);
      const [stem, near] = upright ? [48, 78] : [86, 118];
      const w = upright ? Math.min(400, wide / 2 - near - 56) : Math.min(400, step * 2 - 48, wide * 0.95 - 72 - half * 2 + step);
      const h = Math.min(w * (upright ? 0.74 : 0.6), upright ? step * 2 - (visit ? 40 : 150) : 260);
      const end = (first: boolean) => {
        const label = (first ? list[0] : list.at(-1))?.said[0] ?? "";
        const at = first ? -half : half;
        const size = Math.min(47, (wide * 0.8) / CLOSE / Math.max(1, label.length * 0.42));
        // In the view of the whole a long label leans inwards, so the edge of the frame does not cut it.
        const lean = upright ? 0 : Math.max(0, label.length * size * 0.21 - 120) * pull * (first ? 1 : -1);
        const grown = first ? (streak ? 0.24 + ease("glide", (now - 0.14) / 0.56) * 0.76 : ease("back", (now - 0.05) / 0.4)) : streak ? 1 : ease("back", (now - 0.85) / 0.4);
        const under = upright && !first;
        return (
          <div key={String(first)} style={{ position: "absolute", left: u((upright ? 0 : at) - 200), top: u((upright ? at : 0) - 110), width: u(400), height: u(220), filter: speed > 6 && first === (dash < 0.5) ? `url(#${key})` : undefined }}>
            <span style={{ position: "absolute", left: u(176), top: u(86), width: u(48), height: u(48), borderRadius: "50%", background: paint, transform: `scale(${grown.toFixed(4)})` }} />
            <span style={{ position: "absolute", left: 0, right: 0, textAlign: "center", ...(under ? { top: u(152 - size * 0.2) } : { bottom: u(154 - size * 0.16) }), ...serif(u(size)), color: pen, opacity: streak ? 1 : clamp01(grown * 2 - 0.6), transform: lean ? `translateX(${u(lean).toFixed(2)}px)` : undefined }}>{label}</span>
          </div>
        );
      };
      return (
        <>
          {speed > 60 ? Array.from({ length: 18 }, (_, i) => {
            // Streaks change place with every frame: at this speed nothing can be followed.
            const [across, start, size] = [hash(i * 5 + frame * 3), hash(i * 11 + frame * 7) * 1.3 - 0.4, 0.3 + hash(i * 3) * 0.6];
            const fade = `linear-gradient(${upright ? 180 : 90}deg, transparent, ${pen}, transparent)`;
            return <span key={i} style={{ position: "absolute", ...(upright ? { left: across * width, top: start * height, height: size * height, width: u(2 + hash(i) * 4) } : { top: across * height, left: start * width, width: size * width, height: u(2 + hash(i) * 4) }), background: fade, opacity: clamp01(speed / 900) * (0.08 + hash(i * 7) * 0.24) }} />;
          }) : null}
          {speed > 6 ? <svg width="0" height="0" style={{ position: "absolute" }}><filter id={key} x="-0.5" y="-0.5" width="2" height="2"><feGaussianBlur stdDeviation={upright ? `0 ${u(Math.min(12, speed / 24)).toFixed(2)}` : `${u(Math.min(12, speed / 24)).toFixed(2)} 0`} /></filter></svg> : null}
          <div style={{ position: "absolute", left: width / 2, top: height / 2, width: 0, height: 0, transform: `scale(${zoom.toFixed(5)}) translate(${u(-x).toFixed(3)}px, ${u(-y).toFixed(3)}px)` }}>
            <span style={{ position: "absolute", ...(upright ? { left: u(-2.2), top: u(-half), width: u(4.4), height: u(half * 2) } : { top: u(-2.2), left: u(-half), height: u(4.4), width: u(half * 2) }), background: pen, transform: upright ? `scaleY(${drawn.toFixed(5)})` : `scaleX(${drawn.toFixed(5)})`, transformOrigin: "0 0" }} />
            {pull > 0 ? (
              <>
                <svg viewBox="0 0 1 1" style={{ position: "absolute", left: 0, top: 0, width: u(1), height: u(1), maxWidth: "none", overflow: "visible", opacity: pull }}>
                  <path d={Array.from({ length: Math.max(1, list.length) * 4 - 1 }, (_, i) => { const at = (-half + ((i + 1) * step) / 4).toFixed(1); return i % 4 === 1 || Number(at) > half * (2 * drawn - 1) ? "" : upright ? `M-9 ${at}H9` : `M${at} -9V9`; }).join("")} stroke={pen} strokeWidth={2} />
                </svg>
                {list.map(({ said: [when, what] }, i) => {
                  const at = -half + step * (i + 0.5);
                  const side = i % 2 ? -1 : 1;
                  const from = (streak ? 1.9 : 0.55) + i * 0.06;
                  const grows = ease("swift", (now - from) / 0.45);
                  const pops = ease("swift", (now - from - 0.08) / 0.6);
                  if (grows <= 0) return null;
                  const stick: CSSProperties = upright ? { left: side > 0 ? 0 : u(-stem), top: u(-2), width: u(stem), height: u(4), transform: `scaleX(${grows.toFixed(4)})` } : { left: u(-2), top: side > 0 ? 0 : u(-stem), width: u(4), height: u(stem), transform: `scaleY(${grows.toFixed(4)})` };
                  const card: CSSProperties = upright ? { left: side > 0 ? u(near) : u(-near - w), top: u(-h / 2), transformOrigin: `${side > 0 ? 0 : 100}% 50%` } : { left: u(-w / 2), top: side > 0 ? u(near) : u(-near - h), transformOrigin: `50% ${side > 0 ? 0 : 100}%` };
                  return (
                    <div key={i} style={{ position: "absolute", left: u(upright ? 0 : at), top: u(upright ? at : 0), width: 0, height: 0 }}>
                      <span style={{ position: "absolute", ...stick, background: paint, transformOrigin: side > 0 ? "0 0" : "100% 100%" }} />
                      <span style={{ position: "absolute", left: u((upright ? side * stem : 0) - 10), top: u((upright ? 0 : side * stem) - 10), width: u(20), height: u(20), borderRadius: "50%", background: paint, transform: `scale(${clamp01(grows * 1.4 - 0.4).toFixed(4)})` }} />
                      <span style={{ position: "absolute", ...card, width: u(w), height: u(h), borderRadius: u(corners * 0.42), overflow: "hidden", opacity: clamp01(pops * 3), transform: `scale(${(0.7 + pops * 0.3).toFixed(4)})` }}>{art(i, 1.04 + now * 0.008)}</span>
                      {visit ? null : (
                        <span style={{ position: "absolute", width: u(w), ...(upright ? { left: card.left, top: u(h / 2 + 14) } : side > 0 ? { left: card.left, top: u(near + h + 14) } : { left: card.left, bottom: u(near + h + 14) }), opacity: ease("ease_out", (now - from - 0.35) / 0.4) }}>
                          <span style={{ display: "block", ...serif(u(50)), color: pen }}>{when}</span>
                          <span style={{ display: "block", ...typeface("inter-tight", 500), fontSize: u(upright ? 31 : 28), lineHeight: 1.2, letterSpacing: "-0.015em", color: quiet, marginTop: u(4), textWrap: "balance" }}>{what}</span>
                        </span>
                      )}
                    </div>
                  );
                })}
              </>
            ) : null}
            {end(true)}
            {end(false)}
          </div>
        </>
      );
    };

    /** One moment, large: its picture, its stem from the edge of the frame, and its year and words on either side of the stem. */
    const moment = (n: number): ReactNode => {
      const [when, what] = list[n].said;
      const local = Math.max(0, seconds - tour - n * each);
      const settle = 1 - ease("swift", local / 0.6);
      const side = n % 2 ? -1 : 1;
      const travel = settle * (upright ? tall : wide) * 0.047 - local * 9;
      const card = (style: CSSProperties) => <div style={{ position: "absolute", borderRadius: u(corners), overflow: "hidden", ...style }}>{art(n, 1.12 - (1 - settle) * 0.07 + local * 0.012)}</div>;
      const dot = (x: number, y: number, r: number) => <span style={{ position: "absolute", left: u(x - r), top: u(y - r), width: u(r * 2), height: u(r * 2), borderRadius: "50%", background: paint }} />;
      if (upright) {
        const [cardTall, year] = [tall * 0.47, Math.min(230, tall * 0.125, 880 / Math.max(1, when.length * 0.42))];
        const [left, right, top] = [side > 0 ? 152 : 72, side > 0 ? 72 : 152, tall * 0.145];
        const x = side > 0 ? 86 : wide - 86;
        const y = top + cardTall / 2;
        return (
          <div style={{ position: "absolute", inset: 0, transform: `translateY(${u(travel).toFixed(2)}px)` }}>
            <span style={{ position: "absolute", top: u(y - 5), height: u(10), background: paint, ...(side > 0 ? { left: 0, width: u(x) } : { right: 0, width: u(wide - x) }) }} />
            {dot(x, y, 32)}
            {card({ left: u(left), right: u(right), top: u(top), height: u(cardTall) })}
            <div style={{ position: "absolute", left: u(left), right: u(right), top: u(top + cardTall + tall * 0.026) }}>
              <div style={{ ...serif(u(year)), color: pen }}>{when}</div>
              <div style={{ ...typeface("inter-tight", 500), fontSize: u(56), lineHeight: 1.16, letterSpacing: "-0.025em", color: pen, marginTop: u(tall * 0.008), textWrap: "balance" }}>{what}</div>
            </div>
          </div>
        );
      }
      const [cardTall, y] = [tall * 0.565, side > 0 ? tall * 0.285 : tall * 0.715];
      const cardWide = Math.min(cardTall * 1.78, wide - 120);
      const half = wide / 2;
      const beside = Math.min(760, half - 128);
      const year = Math.min(210, beside / Math.max(1, when.length * 0.42));
      const words: CSSProperties = { position: "absolute", ...(side > 0 ? { top: 0, height: u(tall * 0.255) } : { bottom: u(tall * 0.042) }), display: "flex", alignItems: "flex-end" };
      return (
        <div style={{ position: "absolute", inset: 0, transform: `translateX(${u(travel).toFixed(2)}px)` }}>
          <span style={{ position: "absolute", left: u(half - 5), width: u(10), background: paint, ...(side > 0 ? { top: 0, height: u(y) } : { bottom: 0, height: u(tall - y) }) }} />
          {dot(half, y, 34)}
          {card({ left: u(half - cardWide / 2), width: u(cardWide), height: u(cardTall), ...(side > 0 ? { bottom: u(tall * 0.075) } : { top: u(tall * 0.075) }) })}
          <div style={{ ...words, right: u(half + 84), justifyContent: "flex-end" }}><span style={{ ...serif(u(year)), color: pen }}>{when}</span></div>
          <div style={{ ...words, left: u(half + 84), width: u(beside) }}><span style={{ ...typeface("inter-tight", 500), fontSize: u(beside < 600 ? 44 : 58), lineHeight: 1.16, letterSpacing: "-0.025em", color: pen, textWrap: "balance", paddingBottom: u(year * 0.1) }}>{what}</span></div>
        </div>
      );
    };

    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.1) }} />
        {stop < 0 ? line() : null}
        {/* The next moment is already there, unseen, so its picture has loaded when the cut comes. */}
        {visit ? list.map((_, i) => (i === stop || i === stop + 1 ? <div key={i} style={{ position: "absolute", inset: 0, visibility: i === stop ? undefined : "hidden" }}>{moment(i)}</div> : null)) : null}
      </div>
    );
  },
});

export const GRAPHICS: Record<string, GraphicDef> = {
  word_collage: wordCollage, evidence_board: evidenceBoard, meet: introduction, time_journey: timeJourney,
};

export const OFFERS: Offers = [
  ["word_collage"],
  ["word_collage", { name: "Words and pictures, dark", params: { text: "Every story * starts small", labels: [], ground: "#101010", ink: "#F2F0E8" } }],
  ["word_collage", { name: "One picture in a sentence", params: { text: "THE ROOM * WHERE IT ALL BEGAN", small: false, rules: false, eyes: false, size: 300 } }],
  ["evidence_board"],
  ["evidence_board", { name: "Case file", params: { mono: true, pin: "pin", lines: "#D6392B", color: "#101010", ground: "#DFD8C8" } }],
  ["meet"],
  ["meet", { name: "Introduce someone, cut out", params: { shape: "cutout" } }],
  ["meet", { name: "Introduce someone, half the frame", params: { shape: "panel", fact: "Asks every guest the same first question" } }],
  ["time_journey"],
  ["time_journey", { name: "Years on a line", params: { visit: false, streak: false }, seconds: 6 }],
];
