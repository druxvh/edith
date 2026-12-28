import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ease } from "../../lib/edl/animate";
import { typeface } from "../typefaces";
import { define, field, type GraphicDef, type Offers } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useGraphic } from "./kit";
import { iconFor } from "./icons";
import { decimalsOf, hue, mix, written } from "./material";

/** Titles and figures that come in pieces: tiles that flip, digits that count in, letters in a crowd, a price that draws itself. And three small interfaces that do one thing. */

const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;

/** Roughly how wide a text is, in letter heights, when a capital is `wide` on average. */
const rough = (text: string, wide: number) => [...text].reduce((sum, letter) => sum + wide * (/[MW@%]/.test(letter) ? 1.35 : /[IJijlrtf1.,:;'’|\s]/.test(letter) ? 0.5 : /\p{Ll}/u.test(letter) ? 0.8 : 1), 0);

/** The size of the copies that are measured. Large, because widths are read off in whole pixels. */
const RULE = 400;
/**
 * How wide each text stands in a typeface, in letter heights, and the hidden copies this is read
 * off. They are watched: the file of a typeface often arrives after the first picture was drawn.
 */
function useWidths(texts: string[], face: CSSProperties, wide: number): [ruler: ReactNode, widths: number[]] {
  const ruler = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<number[]>([]);
  const key = JSON.stringify([texts, face]);
  useLayoutEffect(() => {
    const copies = [...(ruler.current?.children ?? [])] as HTMLElement[];
    const read = () => setFound((before) => {
      const now = copies.map((copy) => copy.offsetWidth / RULE);
      return now.length === before.length && now.every((w, i) => w === before[i]) ? before : now;
    });
    read();
    // At once, so that an export never takes a picture with the old widths.
    const watch = new ResizeObserver(() => flushSync(read));
    copies.forEach((copy) => watch.observe(copy));
    return () => watch.disconnect();
  }, [key]);
  const copies = (
    <div ref={ruler} aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, width: 0, height: 0, overflow: "hidden", visibility: "hidden", whiteSpace: "pre", ...face, fontSize: RULE }}>
      {texts.map((text, i) => <span key={i} style={{ position: "absolute" }}>{text}</span>)}
    </div>
  );
  return [copies, texts.map((text, i) => Math.max(0.01, found[i] ?? rough(text, wide)))];
}

/** Typefaces that can carry a letter as tall as the frame. `cap` is the height of a capital, `middle` where its centre lies in a line of its own height. */
const FACES = {
  tall: { type: () => typeface("anton", 400), capitals: true, tracking: "-0.005em", cap: 0.86, middle: 0.494, wide: 0.48 },
  heavy: { type: () => typeface("archivo-black", 400), capitals: true, tracking: "-0.045em", cap: 0.69, middle: 0.49, wide: 0.72 },
  serif: { type: () => typeface("playfair", 900), capitals: false, tracking: "-0.035em", cap: 0.71, middle: 0.561, wide: 0.6 },
};

export const giantTitle = define({
  name: "Giant, then small",
  category: "Text effects",
  seconds: 3.2,
  layout: "fill",
  fields: {
    title: field.text("Title", "3 quick questions", { max: 60 }),
    count: field.text("Count in first, with spaces between", "3 2 1", { max: 40 }),
    line: field.text("Small line", "", { max: 80 }),
    face: field.choice("Typeface", "tall", [["tall", "Tall"], ["heavy", "Heavy"], ["serif", "Serif"]]),
    giant: field.number("Giant size", 108, 50, 200, 1, "%"),
    size: field.number("Title size", 180, 60, 340, 2),
    way: field.choice("Slides", "left", [["left", "To the left"], ["right", "To the right"]]),
    hold: field.number("Giant for", 1.2, 0.3, 4, 0.05, "s"),
    ground: field.color("Ground", "#DDDDFB"),
    ink: field.color("Letters", "#8E92EE"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ title, count, line, face, giant, size, way, hold, ground, ink, cover }) => {
    const { seconds, length, exit, u, palette, portrait, width, height, textIn } = useGraphic();
    const { type, capitals, tracking, cap, middle, wide } = FACES[face];
    const style: CSSProperties = { ...type(), letterSpacing: tracking, textTransform: capitals ? "uppercase" : "none", fontVariantNumeric: "lining-nums", whiteSpace: "nowrap" };
    const parts = count.split(/\s+/).filter(Boolean);
    const words = title.split(/\s+/).filter(Boolean);
    const [ruler, widths] = useWidths([...parts, ...words], style, wide);
    const paint = textIn(tone(palette, ink));
    const dir = way === "left" ? -1 : 1;
    // Whatever was asked for, there is time left to read the title.
    const cut = Math.min(hold, length * 0.7);
    // Both sides of the cut move at the same speed, so the eye carries the movement across.
    const rush = 0.11 * width * ease("ease_in", (seconds - cut + 0.32) / 0.32);
    const row = (key: number, text: string, em: number, x: number, y = height / 2) => (
      <span key={key} style={{ ...style, position: "absolute", left: 0, top: y - em * middle, fontSize: em, lineHeight: 1, transform: `translateX(${x.toFixed(2)}px)` }}>{text}</span>
    );

    const counted = () => {
      const sizes = widths.slice(0, parts.length);
      const letters = Math.max(...parts.map((part) => [...part].length));
      // Words stand on top of each other in a tall frame. Digits, and words in a wide one, share a line.
      const stacked = portrait && letters > 2;
      const most = stacked ? 1.5 : Math.min(2, 0.94 + letters * 0.16);
      const em = Math.min((height * giant) / 100 / cap / (stacked ? parts.length * 1.09 : 1), (width * most * (giant / 108)) / Math.max(...sizes));
      const every = Math.min(0.32, (cut * 0.7) / parts.length);
      const push = (k: number) => ease("swift", (seconds - k * every) / 0.34);
      const come = (k: number) => k === 0 || seconds >= k * every;
      if (stacked) {
        const below = parts.reduce((sum, _, k) => sum + (k > 0 ? push(k) : 0), 0);
        return parts.map((part, k) => (come(k) ? row(k, part, em, width * 0.05 + dir * (width * 0.05 * seconds + rush - (k > 0 ? (1 - push(k)) * width * 0.4 : 0)), height / 2 + (k - below / 2) * em * cap * 1.09) : null));
      }
      const space = letters > 2 ? 0.22 : 0;
      const starts = parts.map((_, k) => sizes.slice(0, k).reduce((sum, w) => sum + w + space, 0) * em);
      /** Where the line begins once part `k` has joined it: all of it in the middle, or the newest part in full. */
      const rest = (k: number) => {
        const [own, whole] = [sizes[k] * em, starts[k] + sizes[k] * em];
        if (whole <= width * 1.12) return (width - whole) / 2;
        return (own <= width * 0.94 ? width * 0.97 - own : Math.max((width - own) / 2, width * -0.05)) - starts[k];
      };
      const begin = parts.reduce((sum, _, k) => (k === 0 ? rest(0) : sum + (rest(k) - rest(k - 1)) * push(k)), 0) + width * (0.012 - seconds * 0.05) - rush;
      return parts.map((part, k) => {
        if (!come(k)) return null;
        // The newest comes in a little apart, closes the gap and takes the line with it.
        const x = begin + starts[k] + (k === 0 ? 0 : (1 - push(k)) * em * 0.24);
        return row(k, part, em, dir < 0 ? x : width - x - sizes[k] * em);
      });
    };

    const titled = () => {
      const own = widths.slice(parts.length);
      const all = words.map((_, w) => w);
      const per = portrait ? Math.ceil(words.length / 4) : words.length;
      const lines = Array.from({ length: Math.ceil(words.length / per) }, (_, i) => all.slice(i * per, (i + 1) * per));
      const full = (height * giant) / (portrait ? 105 : 100);
      const em = portrait ? Math.min(full / Math.max(2, lines.length) / cap / 1.09, (width * giant) / 108 / 2.2 / wide) : full / cap;
      const pitch = em * cap * 1.09;
      // One line fills a wide frame. In a tall one the words stand on top of each other, said again until it is full.
      const rows = portrait ? Math.max(lines.length, Math.round(full / pitch)) : 1;
      const far = width * 0.3;
      return Array.from({ length: rows }, (_, r) => {
        const inRow = lines[r % lines.length];
        const whole = inRow.reduce((sum, w) => sum + own[w], (inRow.length - 1) * 0.24) * em;
        const speed = 1 + (r % 2) * 0.3;
        const from = whole <= width ? (width - whole - dir * far) / 2 : width * 0.05 - (dir > 0 ? far * speed : 0);
        return row(r, inRow.map((w) => words[w]).join(" "), em, from + dir * speed * ((far * seconds) / cut + rush), height / 2 + (r - (rows - 1) / 2) * pitch);
      });
    };

    const after = seconds - cut;
    const late = width * 0.13 * (1 - ease("swift", after / 1.15)) - u(7) * Math.max(0, after);
    const room = u(portrait ? 940 : 1680);
    const em = Math.min(u(size), room / Math.max(0.5, ...widths.slice(parts.length)));
    const under = ease("swift", (after - 0.28) / 0.7);
    return (
      <div style={{ ...FRAME, opacity: 1 - exit, color: paint }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover }} />
        {ruler}
        {seconds < cut ? (parts.length > 0 ? counted() : words.length > 0 ? titled() : null) : (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeContent: "center", justifyItems: "center", transform: `translateX(${(-dir * late).toFixed(2)}px)` }}>
            <div style={{ ...style, maxWidth: room, fontSize: em, lineHeight: capitals ? cap * 1.22 : 1.04, textAlign: "center", whiteSpace: "normal", textWrap: "balance" }}>{title}</div>
            {line ? <div style={{ ...typeface("geist", 500), color: textIn(mix(tone(palette, ink), inkOn(palette, ground), 0.42)), fontSize: Math.max(u(40), em * 0.26), lineHeight: 1.3, marginTop: em * 0.2, maxWidth: room, textAlign: "center", textWrap: "balance", opacity: under, transform: `translateX(${(-dir * u(70) * (1 - under)).toFixed(2)}px)` }}>{line}</div> : null}
          </div>
        )}
      </div>
    );
  },
});

/** A square that has lost a corner, by a share of its side. */
const cutCorner = (corner: number, share: number) => {
  const [near, far] = [`${(share * 100).toFixed(1)}%`, `${(100 - share * 100).toFixed(1)}%`];
  return [`polygon(${near} 0, 100% 0, 100% 100%, 0 100%, 0 ${near})`, `polygon(0 0, ${far} 0, 100% ${near}, 100% 100%, 0 100%)`, `polygon(0 0, 100% 0, 100% ${far}, ${far} 100%, 0 100%)`, `polygon(0 0, 100% 0, 100% 100%, ${near} 100%, 0 ${far})`][corner];
};
const isVowel = (letter: string) => "aeiou".includes(letter.normalize("NFD").charAt(0).toLowerCase());

export const tileSwap = define({
  name: "Flipping tiles",
  category: "Text effects",
  seconds: 5,
  layout: "fill",
  fields: {
    before: field.text("First word", "2025", { max: 14 }),
    after: field.text("Second word", "2026", { max: 14 }),
    label: field.text("Label above", "STUDIO", { max: 24 }),
    outline: field.toggle("Vowels as outlines", true),
    stickers: field.list("Stickers in the corner", ["on", "air", "+"], 5, "Sticker"),
    at: field.number("Flips at", 2, 0.8, 12, 0.1, "s"),
    across: field.number("Tiles across", 8, 4, 12, 1),
    order: field.choice("Order", "scattered", [["scattered", "Scattered"], ["wave", "In a wave"], ["rows", "Row by row"]]),
    size: field.number("Size", 1180, 500, 1700, 10),
    first: field.color("First tiles", "#8E92EE"),
    ink1: field.color("First letters", "#FFFFFF"),
    second: field.color("Second tiles", "#EE86A5"),
    ink2: field.color("Second letters", "#101010"),
    ground: field.color("Ground", "#FAFAF7"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ before, after, label, outline, stickers, at, across, order, size, first, ink1, second, ink2, ground, cover }) => {
    const { seconds, length, exit, u, palette, progress, portrait, width, height, textIn } = useGraphic();
    // Figures and capitals can stand closer than words.
    const style: CSSProperties = { ...typeface("inter-tight", 800), letterSpacing: /\p{Ll}/u.test(before + after) ? "-0.045em" : "-0.065em", fontVariantNumeric: "lining-nums", whiteSpace: "nowrap" };
    const signs = stickers.map((sticker) => [...sticker.trim()].slice(0, 8).join("")).filter(Boolean);
    const [ruler, [wide1, wide2, wideLabel, ...wideSigns]] = useWidths([before, after, label, ...signs], style, 0.56);
    const back = tone(palette, ground);
    const ink = textIn(inkOn(palette, ground));

    // Worked out for a grid one unit wide, then made as large as was asked for or as fits. A tall frame gets a taller wall.
    const share = 0.88 / Math.max(0.5, wide1, wide2);
    const spare = !portrait ? 0 : height > width * 1.3 ? 4 : 2;
    const rows = Math.max(2, Math.min(Math.ceil(share * 0.73 * across + 1), Math.floor(across * 0.62)));
    const letters = Math.min(share, (rows - 0.5) / across / 0.73);
    const sign = signs.length > 0 ? Math.min(1 / across, 0.13) : 0;
    const head = label ? Math.min(0.112, 0.8 / wideLabel) : 0;
    const high = rows + spare;
    const whole = high / across + head * 0.98 + sign;
    const pitch = Math.round(Math.min(u(size), width * (portrait ? 0.86 : 0.84), (height * 0.86) / whole) / across);
    const grid = pitch * across;
    const gap = Math.max(1, Math.round(u(3)));
    const [left, top] = [(width - grid) / 2, (height - whole * grid) / 2 + head * 0.98 * grid];
    // The label stands out on one side and the stickers on the other, which sets the block in motion.
    const out = Math.min(pitch, sign * grid, left - u(30));

    const begins = label ? 0.4 : 0.05;
    const flipped = at + 1.15;
    const signsAt = at < length - 0.4 ? flipped - 0.1 : begins + 1;
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: back, opacity: cover }} />
        {ruler}
        <div style={{ position: "absolute", inset: 0, transform: `scale(${(1 + progress * 0.035).toFixed(5)})` }}>
          <div style={{ position: "absolute", left: left - out * 0.62, top: top - head * grid * 1.06, height: head * grid, ...style, fontSize: head * grid, lineHeight: 1, letterSpacing: "-0.035em", color: ink }}>
            {[...label].map((letter, i) => {
              const t = ease("swift", (seconds - i * 0.035) / 0.4);
              const hollow = outline && isVowel(letter);
              return <span key={i} style={{ display: "inline-block", whiteSpace: "pre", opacity: clamp01(t * 3), transform: `translateX(${((1 - t) * -0.5).toFixed(3)}em)`, ...(hollow && { margin: "0 0.022em", color: back, WebkitTextStroke: `${u(5)}px ${ink}`, paintOrder: "stroke fill" }) }}>{letter}</span>;
            })}
          </div>
          {Array.from({ length: high * across }, (_, i) => {
            const [r, c] = [Math.floor(i / across), i % across];
            const turnOrder = order === "scattered" ? hash(i * 7.3 + 2) : order === "wave" ? (c + r * 0.7) / (across + high * 0.7) : i / (high * across);
            const born = ease("swift", (seconds - begins - turnOrder * 0.55) / 0.5);
            if (born <= 0) return null;
            const turn = ease("glide", (seconds - at - turnOrder * 0.75) / 0.4);
            const over = turn > 0.5;
            const angle = turn > 0 ? (over ? turn - 1 : turn) * 180 : (born - 1) * 86;
            const upright = order === "scattered" ? hash(i * 3.7) > 0.5 : order === "wave";
            const edge = Math.sin((Math.abs(angle) / 180) * Math.PI);
            return (
              <span key={i} style={{ position: "absolute", left: left + c * pitch, top: top + r * pitch, width: pitch - gap, height: pitch - gap, overflow: "hidden", background: mix(tone(palette, over ? second : first), "#000000", edge * 0.2), transform: angle === 0 ? undefined : `perspective(${pitch * 5}px) rotate${upright ? "Y" : "X"}(${angle.toFixed(2)}deg)`, clipPath: edge > 0.01 && hash(i * 5.9 + 1) > 0.4 ? cutCorner(Math.floor(hash(i * 11.3) * 4), edge * 0.5) : undefined }}>
                <span style={{ position: "absolute", left: -c * pitch, top: -r * pitch, width: grid - gap, height: high * pitch - gap, ...style, fontSize: letters * grid, lineHeight: `${high * pitch - gap}px`, textAlign: "center", color: textIn(tone(palette, over ? ink2 : ink1)) }}>{over ? after : before}</span>
              </span>
            );
          })}
          {signs.map((text, i) => {
            const t = ease("back", (seconds - signsAt - i * 0.17) / 0.36);
            const side = sign * grid;
            return t > 0 ? <span key={i} style={{ position: "absolute", left: left + grid + out - (signs.length - i) * side, top: top + high * pitch, width: side - gap, height: side - gap, display: "grid", placeItems: "center", background: back, boxShadow: `inset 0 0 0 ${u(3)}px ${ink}`, color: ink, ...style, letterSpacing: "-0.03em", fontSize: Math.min(side * 0.5, (side * 0.74) / wideSigns[i]), lineHeight: 1, transform: `scale(${Math.max(0, t).toFixed(3)}) rotate(${((1 - t) * -30).toFixed(1)}deg)` }}>{text}</span> : null;
          })}
        </div>
      </div>
    );
  },
});

const CAPITALS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Breaks a long word near its middle, before a consonant that a vowel follows: micro-phone, conver-sations. */
function broken(word: string): string[] {
  const middle = word.length / 2;
  const places = [...word.matchAll(/(?:[CPSTW]H|[^AEIOUY])(?=[AEIOUY])/g)].map((match) => match.index).filter((i) => i > 1 && i < word.length - 1);
  const at = places.reduce((best, i) => (Math.abs(i - middle) < Math.abs(best - middle) ? i : best), places[0] ?? Math.ceil(middle));
  return [`${word.slice(0, at)}-`, word.slice(at)];
}
/** Spreads words over lines the way that lets them stand largest, and says how large that is. `apart` are the ones that have to begin a line. */
function stack(widths: number[], apart: boolean[], wide: number, high: number, leading: number): { em: number; lines: number[][] } {
  let best: { em: number; lines: number[][] } = { em: 1, lines: [] };
  for (let cuts = 0; widths.length > 0 && cuts < 2 ** (widths.length - 1); cuts++) {
    const lines: number[][] = [[]];
    widths.forEach((_, i) => {
      if (i > 0 && (apart[i] || (cuts >> (i - 1)) & 1)) lines.push([]);
      lines[lines.length - 1].push(i);
    });
    const longest = Math.max(...lines.map((line) => line.reduce((sum, i) => sum + widths[i], (line.length - 1) * 0.4)));
    const em = Math.min(wide / longest, high / (lines.length * leading));
    if (em > best.em) best = { em, lines };
  }
  return best;
}

export const letterField = define({
  name: "Words in the crowd",
  category: "Text effects",
  seconds: 4,
  layout: "fill",
  fields: {
    words: field.list("Words, one after another", ["FIND", "YOUR", "VOICE"], 4, "Word"),
    letters: field.text("The crowd is made of, empty for any letters", "", { long: true, max: 300 }),
    density: field.number("Rows", 42, 14, 60, 1),
    gap: field.number("Time between", 0.55, 0.1, 2, 0.05, "s"),
    bright: field.toggle("Words light up", false),
    strength: field.number("How clear they are", 0.96, 0.2, 1, 0.01),
    drift: field.number("Drift", 0.6, 0, 2, 0.05),
    ground: field.color("Ground", "#0A0A0B"),
    ink: field.color("Letters", "#8F8F92"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ words, letters, density, gap, bright, strength, drift, ground, ink, cover }) => {
    const { seconds, exit, u, unit, palette, width, height, ramp, textIn } = useGraphic();
    const id = useId().replace(/[^a-zA-Z0-9]/g, "");
    const heavy: CSSProperties = { ...typeface("archivo-black", 400), letterSpacing: "-0.03em" };
    const small = typeface("geist-mono", 700);
    // A word has to be a few rows high to be seen, so a long one is broken over two lines.
    const parts = words.map((word) => word.trim().toUpperCase()).filter(Boolean).flatMap((word, w) => (word.length > (height >= width ? 7 : 10) ? broken(word) : [word]).map((text, k) => ({ text, w, apart: k > 0 })));
    const said = parts.map((part) => part.text);
    const [ruler, widths] = useWidths(said, heavy, 0.74);
    // How far one letter of the crowd reaches on average, in case someone picks a typeface that is not as even.
    const [smallRuler, [alphabet]] = useWidths([CAPITALS], small, 0.6);
    const base = tone(palette, ground);
    const paint = textIn(tone(palette, ink));
    const lit = textIn(inkOn(palette, ground));

    const { em, lines } = stack(widths, parts.map((part) => part.apart), width * 0.9, height * 0.88, 0.86);
    // Words that cannot stand large, as long ones in a tall frame, get a finer crowd, or they would get lost in it.
    const short = Math.min(width, height) * (height > width ? 0.92 : 1);
    const finer = said.length > 0 ? Math.min(1, (em * 0.69) / ((short / 42) * 6.5)) : 1;
    const line = Math.max(14.5 * unit, (short * finer) / density);
    const cell = line * 0.7;
    const [rows, columns] = [Math.ceil(height / line), Math.ceil(width / cell) + 3];
    const own = letters.toUpperCase().replace(/\s+/g, "");
    // Everything is in motion at first. Then the field calms down, and a few letters stay restless.
    const restless = 0.045 + 0.9 * (1 - ramp(0, 0.75, "ease_out"));
    const tick = Math.floor(seconds * 11);
    const shift = (g: number) => (drift * [1, -0.7, 0.5, -1.2][g] * seconds * 58 * unit) / cell;
    // One in four rows as one text, because rows that move alike can be moved together: all of its letters, and only the restless ones.
    const crowd = [0, 1, 2, 3].map((g) => {
      const from = Math.floor(shift(g));
      const [all, some]: [string[], string[]] = [[], []];
      for (let r = 0; r < rows; r++) {
        let [letter, everyone, few] = ["", "", ""];
        for (let c = 0; r % 4 === g && c < columns; c++) {
          const i = c + from;
          const beat = Math.floor(seconds * 1.6 + hash(r * 5.1 + i * 2.3) * 40);
          const changing = hash(r * 7.7 + i * 3.3 + beat * 1.9) < restless;
          if (changing) letter = CAPITALS[Math.floor(hash(r * 3.1 + i * 11.1 + tick * 5.7) * 26)];
          else if (own) letter = own[(((i + r * 17) % own.length) + own.length) % own.length];
          else letter = CAPITALS[Math.floor(hash(r * 131.7 + i * 17.3) * 26)];
          everyone += letter;
          few += changing ? letter : " ";
        }
        all.push(everyone);
        some.push(few);
      }
      return { all: all.join("\n"), some: some.join("\n"), x: ((from - shift(g)) * cell).toFixed(2) };
    });
    const sheet = (color: string, which: "all" | "some") => crowd.map((group, g) => (
      <div key={g} style={{ position: "absolute", left: 0, top: 0, ...small, fontSize: line * 1.04, lineHeight: `${line}px`, letterSpacing: cell - (line * 1.04 * alphabet) / CAPITALS.length, whiteSpace: "pre", color, transform: `translateX(${group.x}px)` }}>{group[which]}</div>
    ));

    const starts = lines.map((inLine) => (width - (inLine.reduce((sum, i) => sum + widths[i], (inLine.length - 1) * 0.4) - 0.03) * em) / 2);
    const place = said.map((_, i) => {
      const l = Math.max(0, lines.findIndex((inLine) => inLine.includes(i)));
      return { x: (starts[l] ?? 0) + (lines[l] ?? []).filter((k) => k < i).reduce((sum, k) => sum + (widths[k] + 0.4) * em, 0), y: height / 2 + (l - (lines.length - 1) / 2) * em * 0.86 + em * 0.344 };
    });
    /** The parts of the field that have already turned: a few letters here and there, then all of them. */
    const turned = (i: number, t: number) => {
      const wide = cell * 3;
      let d = "";
      for (let r = Math.floor((place[i].y - em * 0.75) / line); r * line < place[i].y + em * 0.06; r++) for (let c = Math.floor((place[i].x - em * 0.05) / wide); c * wide < place[i].x + (widths[i] + 0.05) * em; c++) if (hash(r * 9.1 + c * 5.3 + i * 31) * 0.55 < t) d += `M${(c * wide).toFixed(1)} ${(r * line).toFixed(1)}h${(wide + 0.5).toFixed(1)}v${(line + 0.5).toFixed(1)}h${(-wide - 0.5).toFixed(1)}z`;
      return d;
    };
    const times = parts.map((part) => seconds - 0.55 - part.w * gap);
    const glyphs = (i: number, fill: string) => <text key={i} x={place[i].x.toFixed(2)} y={place[i].y.toFixed(2)} fill={fill} clipPath={times[i] < 0.55 ? `url(#${id}t${i})` : undefined} style={{ ...heavy, fontSize: em }}>{said[i]}</text>;
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: base, opacity: cover }} />
        {ruler}{smallRuler}
        <div style={{ position: "absolute", inset: 0, opacity: ramp(0, 0.3) * (bright ? 0.5 : 1) }}>{sheet(paint, "all")}</div>
        <div style={{ position: "absolute", inset: 0, opacity: ramp(0, 0.3) * (bright ? 0.6 : 0.85) }}>{sheet(mix(paint, lit, 0.7), "some")}</div>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, width, height, opacity: bright ? undefined : strength }}>
          {said.map((_, i) => (times[i] > 0 && times[i] < 0.55 ? <clipPath key={i} id={`${id}t${i}`}><path d={turned(i, times[i])} /></clipPath> : null))}
          {bright ? <clipPath id={id}>{said.map((_, i) => (times[i] > 0 ? glyphs(i, "#000") : null))}</clipPath> : said.map((_, i) => (times[i] > 0 ? glyphs(i, base) : null))}
        </svg>
        {bright && times[0] > 0 ? <div style={{ position: "absolute", inset: 0, clipPath: `url(#${id})`, opacity: strength }}>{sheet(lit, "all")}</div> : null}
        <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at 50% 50%, transparent 55%, ${alpha(base, 0.7)} 125%)`, opacity: cover, margin: -u(2) }} />
      </div>
    );
  },
});

/** The page figures are shown on. It has its own light and dark, whatever the look. */
const PAGES = {
  light: { page: "#F3F2ED", card: "#FFFFFF", line: "rgba(24,20,10,0.12)", ink: "#101010", soft: "rgba(16,16,16,0.62)" },
  dark: { page: "#0E0F12", card: "#181A1F", line: "rgba(255,255,255,0.13)", ink: "#F3F4F6", soft: "rgba(243,244,246,0.62)" },
} as const;
const MODE = [["light", "Light"], ["dark", "Dark"]] as const;

const MARKS = [["selection", "Selected"], ["underline", "Underlined"], ["circle", "Circled"], ["none", "Not marked"]] as const;
/**
 * Marks the words it stands in front of, from left to right. `wide` is how far they reach, in letter
 * heights. It hangs on their baseline, because every typeface sits at another height in its line.
 */
function Mark({ kind, t, wide, color, strength = 0.34 }: { kind: (typeof MARKS)[number][0]; t: number; wide: number; color: string; strength?: number }) {
  if (kind === "none" || t <= 0) return null;
  const drawn = { transform: `scaleX(${t.toFixed(4)})`, transformOrigin: "0 50%", background: color };
  // Once around by hand, a little further than where it began.
  const [rx, ry] = [wide * 50 + 26, 64];
  const loop = () => Array.from({ length: 49 }, (_, i) => {
    const turn = i / 48;
    const a = -2.2 - turn * 6.75;
    const reach = 0.95 + turn * 0.09;
    return `${i ? "L" : "M"}${(Math.cos(a) * rx * reach).toFixed(1)} ${(Math.sin(a) * ry * reach - Math.cos(a) * 5).toFixed(1)}`;
  }).join("");
  return (
    <span aria-hidden="true" style={{ position: "relative", display: "inline-block", width: 0, height: 0 }}>
      {kind === "selection" ? <span style={{ position: "absolute", left: "-0.07em", top: "-0.93em", width: `${(wide + 0.14).toFixed(3)}em`, height: "1.17em", opacity: strength, ...drawn }} />
      : kind === "underline" ? <span style={{ position: "absolute", left: 0, top: "0.1em", width: `${wide.toFixed(3)}em`, height: "0.085em", borderRadius: "0.05em", ...drawn }} />
      : <svg viewBox={`${-rx * 1.1} -80 ${rx * 2.2} 160`} style={{ position: "absolute", left: `${(wide / 2 - (rx * 1.1) / 100).toFixed(3)}em`, top: "-1.15em", width: `${((rx * 2.2) / 100).toFixed(3)}em`, height: "1.6em", maxWidth: "none", overflow: "visible" }}><path d={loop()} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={`${t.toFixed(4)} 2`} /></svg>}
    </span>
  );
}

const pair = (line: string): [string, string] => {
  const at = line.indexOf(":");
  return at === -1 ? [line.trim(), ""] : [line.slice(0, at).trim(), line.slice(at + 1).trim()];
};
/** A figure on its way up from nothing, written the way it was typed. */
function risen(figure: string, t: number): string {
  const found = /^([^\d]*)(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(figure);
  if (!found || t >= 1) return figure;
  const now = Number(found[2].replace(/,/g, "")) * t;
  const decimals = found[2].split(".")[1]?.length ?? 0;
  return `${found[1]}${found[2].includes(",") ? written(now, decimals) : now.toFixed(decimals)}${found[3]}`;
}

export const figureRow = define({
  name: "Figures, then one",
  category: "Data",
  seconds: 5.5,
  layout: "fill",
  fields: {
    title: field.text("Small line on top", "What changed since the first episode", { max: 80 }),
    figures: field.list("Figures, as “+24%: what it means”", ["+24%: people who stayed to the end", "61%: listened on the way home", "3.4K: questions sent in", "+18%: came back a week later", "47: guests so far", "9 h: of talking we cut"], 6, "Figure"),
    focus: field.number("Goes in on card, 0 for none", 1, 0, 6, 1),
    at: field.number("Goes in at", 2, 0.5, 12, 0.1, "s"),
    close: field.number("How close", 1, 0.4, 1.6, 0.05),
    mark: field.choice("The figure is", "selection", MARKS),
    color: field.color("Colour", "accent"),
    mode: field.choice("Page", "light", MODE),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ title, figures, focus, at, close, mark, color, mode, cover }) => {
    const { seconds, exit, u, palette, portrait, width, height, body, numeric, ramp, textIn } = useGraphic();
    const page = PAGES[mode];
    const [ink, soft] = [textIn(page.ink), textIn(page.soft)];
    const paint = tone(palette, color);
    const list = figures.map(pair).filter(([figure, meaning]) => figure || meaning);
    const n = Math.max(1, list.length);
    const [ruler, widths] = useWidths(list.map(([figure]) => figure), numeric, 0.6);

    // Everything is laid out in design pixels, so the camera knows where each card stands.
    const [wide, high] = [width / u(1), height / u(1)];
    const gap = 20;
    const columns = !portrait ? n : n > 2 ? 2 : 1;
    const rows = Math.ceil(n / columns);
    const cardW = portrait ? (columns === 1 ? 640 : (wide - 128 - gap) / 2) : Math.min(400, (wide - 192 - (n - 1) * gap) / n);
    const rowW = columns * cardW + (columns - 1) * gap;
    const titleSize = portrait ? 38 : 34;
    const titleH = Math.ceil((rough(title, 0.62) * titleSize) / rowW) * titleSize * 1.2;
    const head = title ? titleH + 82 : 0;
    const cardH = Math.min(cardW * 1.44, portrait ? 470 : 520, (high - 150 - head - (rows - 1) * gap) / rows);
    const rowH = rows * cardH + (rows - 1) * gap;
    const [left, top] = [(wide - rowW) / 2, (high - head - rowH) / 2 + head];
    const place = (i: number) => ({ x: left + (i % columns) * (cardW + gap), y: top + Math.floor(i / columns) * (cardH + gap) });
    // The sign stands above the figure, or beside it when the card is not high enough for both.
    const low = cardH < cardW * 0.7;
    const [headroom, step] = low ? [28, 0] : portrait ? [32, 98] : [40, 114];
    const k = Math.min(cardW / 262, cardH / (headroom + step + 208));
    const [pad, over, sign] = [29 * k, headroom * k, 50 * k];
    const em = Math.min(84 * k, (cardW - pad * 2 - (low ? sign * 1.2 : 0)) / Math.max(0.5, ...widths));
    const [figureAt, meaningAt] = [over + step * k, over + step * k + em * 1.16 + 14 * k];
    // A long explanation is set smaller, for all cards alike, until it stays inside its card.
    const longest = Math.max(1, ...list.map(([, meaning]) => meaning.length));
    const small = Math.min(25 * k, Math.sqrt(((cardH - meaningAt - pad * 0.7) * (cardW - pad * 1.7)) / (longest * 0.74)));

    // The camera: one card and the one next to it, which is the one below in a tall frame.
    const chosen = Math.min(Math.round(focus), list.length) - 1;
    const beside = [portrait ? chosen + columns : chosen + 1, portrait ? chosen - columns : chosen - 1, chosen + 1, chosen - 1].find((i) => i >= 0 && i < list.length && i !== chosen) ?? chosen;
    const [one, other] = [place(Math.max(0, chosen)), place(Math.max(0, beside))];
    const zoom = Math.max(1, close * (portrait ? (wide * 0.94) / cardW : (wide * 0.9) / (cardW * 2 + gap)));
    const both = { x: one.x + cardW / 2 + (other.x - one.x) * 0.36, y: one.y + (over + meaningAt + 64 * k) / 2 + (other.y - one.y) * 0.36 };
    // Closer than two cards, it stays with the figure and never cuts off where that begins.
    const nearer = clamp01((close - 1) / 0.45);
    const goal = { x: Math.min(both.x, one.x + pad + (wide * 0.43) / zoom), y: both.y + (one.y + figureAt + em * 0.75 - both.y) * nearer };
    const go = chosen < 0 ? 0 : ease("glide", (seconds - at) / 0.95);
    const scale = (1 + (zoom - 1) * go) * (1 + go * Math.max(0, seconds - at) * 0.012);
    const shift = { x: wide / 2 + (goal.x - wide / 2) * (1 - go) - goal.x * scale, y: high / 2 + (goal.y - high / 2) * (1 - go) - goal.y * scale };
    const camera = chosen < 0 ? undefined : `translate(${u(shift.x).toFixed(2)}px, ${u(shift.y).toFixed(2)}px) scale(${scale.toFixed(5)})`;
    const rule = ramp(0.05, 0.9, "glide");
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: page.page, opacity: cover * ramp(0, 0.25) }} />
        {ruler}
        <div style={{ position: "absolute", inset: 0, transformOrigin: "0 0", transform: camera }}>
          {title ? (
            <div style={{ position: "absolute", left: u(left), top: u(top - head), width: u(rowW), height: u(head) }}>
              <div style={{ ...body, color: ink, fontSize: u(titleSize), lineHeight: 1.2, textWrap: "pretty", opacity: ramp(0, 0.5), transform: `translateY(${u((1 - ramp(0, 0.7, "swift")) * 26)}px)` }}>{title}</div>
              <div style={{ position: "absolute", left: 0, right: 0, top: u(titleH + 22), height: Math.max(1, u(2)), background: ink, transform: `scaleX(${rule.toFixed(4)})`, transformOrigin: "0 50%" }} />
            </div>
          ) : null}
          {list.map(([figure, meaning], i) => {
            const t = ease("swift", (seconds - 0.25 - i * 0.12) / 0.75);
            const { x, y } = place(i);
            const m = ease("glide", (seconds - at - (chosen < 0 ? i * 0.3 : 0.75)) / 0.5);
            const own = hue(paint, i * 34);
            const share = /(\d+(?:\.\d+)?)\s*%/.exec(figure);
            const count = ease("swift", (seconds - 0.3 - i * 0.12) / 1.1);
            return (
              <div key={i} style={{ position: "absolute", left: u(x), top: u(y), width: u(cardW), height: u(cardH), boxSizing: "border-box", borderRadius: u(18 * k), background: page.card, boxShadow: `inset 0 0 0 ${Math.max(1, u(1.5))}px ${page.line}`, opacity: clamp01(t * 2), transform: t < 1 ? `translateY(${u((1 - t) * 90).toFixed(2)}px)` : undefined }}>
                <svg viewBox="0 0 24 24" style={{ position: "absolute", left: u(low ? cardW - pad - sign : pad), top: u(low ? over + (em * 1.16 - sign) / 2 : over), width: u(sign), height: u(sign) }} fill="none" strokeLinecap="round" strokeLinejoin="round">
                  {share ? <><circle cx={12} cy={12} r={9.6} stroke={own} strokeOpacity={0.22} strokeWidth={4.8} /><circle cx={12} cy={12} r={9.6} stroke={own} strokeWidth={4.8} strokeLinecap="butt" pathLength={100} strokeDasharray={`${(Math.min(100, Number(share[1])) * count).toFixed(2)} 200`} transform="rotate(-90 12 12)" /></> : <><circle cx={12} cy={12} r={12} fill={own} /><path d={/^[+↑]/.test(figure) ? "M8.4 15.6L15.6 8.4M9.6 8.4H15.6V14.4" : /^[-−–↓]/.test(figure) ? "M8.4 8.4L15.6 15.6M15.6 9.6V15.6H9.6" : "M8 13.8V11.2M12 16V8M16 13.8V10.4"} stroke={inkOn(palette, color)} strokeWidth={2.2} /></>}
                </svg>
                <div style={{ position: "absolute", left: u(pad), top: u(figureAt), ...numeric, color: ink, fontSize: u(em), lineHeight: 1.16, whiteSpace: "nowrap" }}>
                  {i === chosen || chosen < 0 ? <Mark kind={mark} t={m} wide={widths[i]} color={paint} strength={mode === "dark" ? 0.5 : 0.34} /> : null}
                  <span style={{ position: "relative" }}>{risen(figure, count)}</span>
                </div>
                <div style={{ position: "absolute", left: u(pad), right: u(pad * 0.7), top: u(meaningAt), ...body, color: soft, fontSize: u(small), lineHeight: 1.3, textWrap: "balance" }}>{meaning}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  },
});

export const sharePrice = define({
  name: "Price on the move",
  category: "Data",
  seconds: 6,
  layout: "fill",
  fields: {
    name: field.text("Name", "One hour in the studio", { max: 40 }),
    prices: field.table("Prices, from the first to the last", [{ label: "Jan 25", value: 48.2 }, { label: "Feb 25", value: 46.4 }, { label: "Mar 25", value: 43.1 }, { label: "Apr 25", value: 45.6 }, { label: "May 25", value: 51.8 }, { label: "Jun 25", value: 56.3 }, { label: "Jul 25", value: 53.9 }, { label: "Aug 25", value: 60.7 }, { label: "Sep 25", value: 66.2 }, { label: "Oct 25", value: 63.4 }, { label: "Nov 25", value: 72.5 }, { label: "Dec 25", value: 80.1 }, { label: "Jan 26", value: 76.8 }, { label: "Feb 26", value: 88.3 }, { label: "Mar 26", value: 97.4 }, { label: "Apr 26", value: 104.6 }], 16),
    before: field.text("Before the price", "$", { max: 4 }),
    close: field.toggle("Two close-ups at the end", true),
    mark: field.toggle("Mark the change", true),
    up: field.color("Higher than at first", "#0F9D58"),
    down: field.color("Lower than at first", "#E04438"),
    mode: field.choice("Page", "light", MODE),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ name, prices, before, close, mark, up, down, mode, cover }) => {
    const { seconds, length, exit, u, palette, portrait, width, height, body, numeric, ramp, textIn } = useGraphic();
    const id = useId().replace(/[^a-zA-Z0-9]/g, "");
    const page = mode === "light" ? { ...PAGES.light, page: "#FFFFFF" } : PAGES.dark;
    const [ink, soft] = [textIn(page.ink), textIn(page.soft)];
    const [rise, fall] = [tone(palette, up), tone(palette, down)];
    const list = prices.length > 1 ? prices : [0, 1].map(() => prices[0] ?? { label: "", value: 0 });
    const values = list.map((p) => p.value);
    const [first, last] = [values[0], values[values.length - 1]];
    const decimals = values.some((value) => decimalsOf(value) > 0) ? 2 : 0;
    const said = (value: number) => `${value < 0 ? "−" : ""}${before}${written(Math.abs(value), decimals)}`;
    const grown = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : 0;
    const change = `${written(Math.abs(grown), Math.abs(grown) < 100 ? 1 : 0)}%`;
    // The change stands clear of the widest price that passes by.
    const [ruler, [changeEm, lastEm, ...allEm]] = useWidths([change, said(last), ...values.map(said)], numeric, 0.6);
    const priceEm = Math.max(lastEm, ...allEm);
    const [nameRuler, [nameEm]] = useWidths([name], body, 0.5);

    // The page, in design pixels: the name, the price and its change on top, the line under them.
    const [wide, high] = [width / u(1), height / u(1)];
    const tall = high > wide * 1.25;
    const side = portrait ? 76 : 132;
    const top = tall ? high * 0.17 : 104;
    const [priceSize, changeSize] = [Math.min(tall ? 168 : 116, (wide - side * 2) / (tall ? 1 : 1.75) / priceEm), tall ? 62 : 48];
    const priceAt = { x: side, y: top + 58 };
    const changeAt = tall ? { x: side, y: priceAt.y + priceSize * 1.16 } : { x: side + priceEm * priceSize + 44, y: priceAt.y + priceSize * 0.6 - changeSize * 0.62 };
    const chart = { top: tall ? changeAt.y + 190 : 420, bottom: tall ? high * 0.78 : high - 170 };

    // The line draws itself, then two hard cuts go closer. Without them it takes its time. From nothing there is no change in per cent.
    const cuts = close ? [length * 0.5, first === 0 ? Infinity : length * 0.71] : [Infinity, Infinity];
    const scene = seconds < cuts[0] ? 0 : seconds < cuts[1] ? 1 : 2;
    // The first cut comes while the price is still rising, and its last step is seen close up.
    const drawn = close ? cuts[0] + 0.5 : Math.min(length * 0.62, length - 1.4);
    const t = ramp(0.35, drawn, "smooth");
    const [least, most] = [Math.min(...values), Math.max(...values)];
    const x = (i: number) => side + (i / (list.length - 1)) * (wide - side * 2);
    const y = (value: number) => (most === least ? (chart.top + chart.bottom) / 2 : chart.bottom - 26 - ((value - least) / (most - least)) * (chart.bottom - chart.top - 26));
    const at = t * (list.length - 1);
    const k = Math.min(list.length - 2, Math.floor(at));
    const now = values[k] + (values[k + 1] - values[k]) * (at - k);
    const head = { x: x(at), y: y(now) };
    const line = [...values.slice(0, k + 1).map((value, i) => `${x(i).toFixed(1)} ${y(value).toFixed(1)}`), `${head.x.toFixed(1)} ${head.y.toFixed(1)}`].join("L");
    const start = y(first);
    // Half of the line's thickness belongs to the side it goes to first, or to the upper one if it never moves.
    const split = start + ((values.find((value) => value !== first) ?? first) < first ? -3.5 : 3.5);
    const paint = now >= first ? rise : fall;
    const near = list[Math.round(at)];
    // As many dates under the line as there is room for. The first one stands to the right of its place, so it needs half as much again.
    const dateSize = portrait ? 32 : 28;
    const dates = Math.min(portrait ? 3 : 5, Math.floor((wide - side * 2) / (Math.max(...list.map((p) => rough(p.label, 0.6))) * dateSize * 1.5 + 30)));
    const every = Math.ceil((list.length - 1) / Math.max(1, dates));

    const nameSize = tall ? 44 : 38;
    const [own, named] = [lastEm * priceSize, nameEm * nameSize];
    const large = Math.min((wide * (portrait ? 0.86 : 0.6)) / own, (wide * (portrait ? 0.86 : 0.72)) / named, (high * 0.72) / (priceSize + 80));
    const goal = scene === 1
      ? { x: side + (portrait ? Math.max(own, named) * 0.5 : (wide * 0.36) / large), y: priceAt.y + priceSize * (tall ? 0.62 : 0.42), zoom: large }
      : { x: changeAt.x + changeSize * (changeEm * 0.5 + (portrait ? 0.5 : 0.9)), y: changeAt.y + changeSize * 0.62, zoom: (wide * (portrait ? 0.76 : 0.46)) / ((changeEm + 1) * changeSize) };
    const since = scene === 1 ? seconds - cuts[0] : seconds - cuts[1];
    const zoom = goal.zoom * (1 + since * 0.02);
    const slide = wide * 0.035 * (1 - ease("swift", since)) - since * 12;
    const camera = scene === 0 ? `scale(${(1 + ramp(0, length, "linear") * 0.02).toFixed(5)})` : `translate(${u(wide / 2 + slide - goal.x * zoom).toFixed(2)}px, ${u(high / 2 - goal.y * zoom).toFixed(2)}px) scale(${zoom.toFixed(5)})`;
    const marked = mark ? ease("glide", (seconds - (close ? cuts[1] + 0.35 : drawn + 0.35)) / 0.5) : 0;
    const label = { text: said(now), date: near.label };
    const labelW = rough(label.text, 0.56) * 40 + rough(label.date, 0.52) * 31 + (label.date ? 76 : 52);
    const percent = first !== 0 ? ((now - first) / Math.abs(first)) * 100 : 0;
    const still = Math.abs(percent) < 0.05;
    const tint = still ? soft : percent > 0 ? rise : fall;
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: page.page, opacity: cover * ramp(0, 0.2) }} />
        {ruler}{nameRuler}
        <div style={{ position: "absolute", inset: 0, transformOrigin: scene === 0 ? "50% 50%" : "0 0", transform: camera, opacity: ramp(0, 0.35) }}>
          <div style={{ position: "absolute", left: u(side), top: u(top), ...body, color: soft, fontSize: u(nameSize), lineHeight: 1.2, whiteSpace: "nowrap", opacity: scene === 2 ? 0 : 1 }}>{name}</div>
          <div style={{ position: "absolute", left: u(priceAt.x), top: u(priceAt.y), ...numeric, color: ink, fontSize: u(priceSize), lineHeight: 1.16, whiteSpace: "nowrap", opacity: scene === 2 ? 0.2 : 1 }}>{said(now)}</div>
          {first === 0 ? null : <div style={{ position: "absolute", left: u(changeAt.x), top: u(changeAt.y), display: "flex", alignItems: "baseline", gap: u(changeSize * 0.32), ...numeric, color: textIn(tint), fontSize: u(changeSize), lineHeight: 1.24, whiteSpace: "nowrap" }}>
            <svg viewBox="0 0 24 24" style={{ width: "0.68em", height: "0.68em", flexShrink: 0, transform: `translateY(0.04em) rotate(${percent < 0 ? 180 : 0}deg)` }} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d={still ? "M4 12H20" : "M12 21V3M4 11L12 3L20 11"} /></svg>
            <span style={{ position: "relative" }}><Mark kind="selection" t={marked} wide={changeEm} color={tint} strength={mode === "dark" ? 0.42 : 0.26} /><span style={{ position: "relative" }}>{t < 1 ? `${written(Math.abs(percent), 1)}%` : change}</span></span>
            <span style={{ ...body, color: soft, fontSize: "0.74em", letterSpacing: "normal", marginLeft: "0.1em" }}>{list[0].label ? `since ${list[0].label}` : ""}</span>
          </div>}
          {scene === 0 ? (
            <>
              <svg viewBox={`0 0 ${wide} ${high}`} style={{ position: "absolute", left: 0, top: 0, width, height, overflow: "visible" }}>
                <defs>
                  <linearGradient id={`${id}a`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={y(most)} y2={Math.max(start, y(most) + 1)}><stop offset="0" stopColor={rise} stopOpacity={0.2} /><stop offset="1" stopColor={rise} stopOpacity={0} /></linearGradient>
                  <linearGradient id={`${id}b`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={Math.min(start, y(least) - 1)} y2={y(least)}><stop offset="0" stopColor={fall} stopOpacity={0} /><stop offset="1" stopColor={fall} stopOpacity={0.22} /></linearGradient>
                  <clipPath id={`${id}c`}><rect x={0} y={0} width={wide} height={split} /></clipPath>
                  <clipPath id={`${id}d`}><rect x={0} y={split} width={wide} height={high} /></clipPath>
                </defs>
                <line x1={side} x2={side + (wide - side * 2) * ramp(0.1, 0.9, "glide")} y1={chart.bottom + 24} y2={chart.bottom + 24} stroke={page.line} strokeWidth={2} />
                <line x1={side} x2={side + (wide - side * 2) * ramp(0.2, 1, "glide")} y1={start} y2={start} stroke={soft} strokeOpacity={0.5} strokeWidth={2} strokeDasharray="2 10" strokeLinecap="round" />
                {[[`${id}c`, `${id}a`, rise], [`${id}d`, `${id}b`, fall]].map(([clip, fill, stroke]) => (
                  <g key={clip} clipPath={`url(#${clip})`}><path d={`M${line}L${head.x.toFixed(1)} ${start.toFixed(1)}L${side} ${start.toFixed(1)}Z`} fill={`url(#${fill})`} /><path d={`M${line}`} fill="none" stroke={stroke} strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" /></g>
                ))}
                <line x1={head.x} x2={head.x} y1={head.y} y2={chart.bottom + 24} stroke={soft} strokeWidth={2} strokeDasharray="7 8" />
                <circle cx={head.x} cy={head.y} r={24} fill={paint} opacity={0.16} /><circle cx={head.x} cy={head.y} r={10.5} fill={paint} stroke={page.page} strokeWidth={4} />
              </svg>
              {list.map((p, i) => (i % every === 0 || i === list.length - 1) && (i === list.length - 1 || list.length - 1 - i >= every * 0.6) ? <span key={i} style={{ position: "absolute", left: u(x(i)), top: u(chart.bottom + 44), ...body, color: soft, fontSize: u(dateSize), lineHeight: 1.2, whiteSpace: "nowrap", opacity: ramp(0.2 + i * 0.03, 0.6 + i * 0.03), transform: `translateX(${i === 0 ? 0 : i === list.length - 1 ? -100 : -50}%)` }}>{p.label}</span> : null)}
              <div style={{ position: "absolute", left: 0, top: 0, padding: `${u(13)}px ${u(24)}px`, borderRadius: u(12), background: mode === "light" ? "#FFFFFF" : "#24272E", boxShadow: `0 ${u(2)}px ${u(5)}px rgba(0,0,0,0.12), 0 ${u(10)}px ${u(30)}px rgba(0,0,0,0.16)`, whiteSpace: "nowrap", opacity: ramp(0.3, 0.55), transform: `translate(${u(Math.min(wide - side * 0.5 - labelW, Math.max(side * 0.5, head.x - labelW / 2))).toFixed(2)}px, ${u(head.y - 126).toFixed(2)}px)` }}>
                <span style={{ position: "relative", ...numeric, color: ink, fontSize: u(40), lineHeight: 1.2 }}>{label.text}</span>
                <span style={{ position: "relative", ...body, color: soft, fontSize: u(31), marginLeft: u(18) }}>{label.date}</span>
              </div>
            </>
          ) : null}
        </div>
      </div>
    );
  },
});

/** The arrow of a mouse, with its tip on the point it is placed at. */
function Pointer({ size, style }: { size: number; style: CSSProperties }) {
  const { u } = useGraphic();
  return (
    <svg viewBox="0 0 24 24" style={{ position: "absolute", width: size, height: size, overflow: "visible", transformOrigin: "0 0", filter: `drop-shadow(0 ${u(3)}px ${u(5)}px rgba(0,0,0,0.35))`, ...style }}>
      <path d="M0 0V18.2L4.4 14.1L7.3 20.9L10.5 19.5L7.6 12.9H13.6Z" fill="#101114" stroke="#fff" strokeWidth={1.7} strokeLinejoin="round" />
    </svg>
  );
}

export const yearRoll = define({
  name: "Rolling back the years",
  category: "Mockups",
  seconds: 3,
  layout: "free",
  fields: {
    from: field.number("From the year", 2026, 1800, 2100, 1),
    to: field.number("To the year", 1998, 1800, 2100, 1),
    month: field.text("Beside the year", "June", { max: 14 }),
    button: field.text("Button", "Today", { max: 14 }),
    size: field.number("Size", 104, 40, 200, 2),
    mode: field.choice("Mode", "light", MODE),
    color: field.color("Pressed arrow", "accent"),
    pointer: field.toggle("Pointer", true),
  },
  Component: ({ from, to, month, button, size, mode, color, pointer }) => {
    const { seconds, length, exit, u, palette, portrait, ramp, textIn } = useGraphic();
    const dark = mode === "dark";
    const [bar, line, letters, faint] = dark ? ["#17181C", "rgba(255,255,255,0.16)", "#F3F4F6", "rgba(243,244,246,0.6)"] : ["#FFFFFF", "rgba(17,19,24,0.16)", "#111318", "rgba(17,19,24,0.58)"];
    const [ink, soft] = [textIn(letters), textIn(faint)];
    const paint = tone(palette, color);
    const type = typeface("geist", 500);
    const [ruler, [monthEm, yearEm, buttonEm]] = useWidths([month || "|", String(Math.max(from, to)), button || "|"], { ...type, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums" }, 0.58);
    const whole = (button ? buttonEm * 0.46 + 1.25 : 0) + 2.6 + (month ? monthEm + 0.3 : 0) + yearEm + 1.5;
    const em = Math.min(size, (portrait ? 960 : 1740) / whole);

    // The first press is seen, the next ones come faster and faster, and the last one lands on the year.
    const [steps, way] = [Math.abs(to - from), to > from ? 1 : -1];
    const first = 0.72;
    const span = Math.min(Math.max(0.3, length - first - 1.05), steps * 0.34);
    const pace = 2.1;
    const moment = (k: number) => first + (steps < 2 ? 0 : span * ((k - 1) / (steps - 1)) ** (1 / pace));
    const done = seconds < first ? 0 : Math.min(steps, steps < 2 ? steps : Math.floor(1 + (steps - 1) * clamp01((seconds - first) / span) ** pace + 1e-6));
    const wait = done === 0 || done >= steps ? 0.24 : Math.min(0.24, moment(done + 1) - moment(done));
    const roll = done === 0 ? 1 : ease("ease_out", (seconds - moment(done)) / wait);
    const [year, before] = [from + way * done, from + way * Math.max(0, done - 1)].map((y) => String(y).padStart(4, "0"));
    const land = moment(Math.max(1, steps));
    const after = seconds - land;
    // Held down once the years run.
    const press = steps === 0 || seconds < first - 0.08 ? 0 : after > 0 ? 1 - ease("ease_out", after / 0.3) : seconds < first ? ease("ease_out", (seconds - first + 0.08) / 0.08) : wait < 0.14 ? 1 : 1 - 0.75 * Math.sin(roll * Math.PI);
    const rest = 1 - 0.66 * ease("smooth", (after - 0.1) / 0.45);
    const born = ease("swift", seconds / 0.7);
    const come = ease("glide", (seconds - 0.12) / 0.55);
    const leave = ease("smooth", (after - 0.3) / 0.7);
    const arrow = (side: -1 | 1) => {
      const on = side === way ? press : 0;
      return (
        <span style={{ position: "relative", display: "grid", placeItems: "center", width: u(em * 1.06), height: u(em * 1.06), borderRadius: "50%", background: side === way ? alpha(paint, 0.14 + on * 0.86) : undefined, transform: `scale(${(1 - on * 0.1).toFixed(4)})` }}>
          <svg viewBox="0 0 24 24" style={{ width: u(em * 0.52), height: u(em * 0.52) }} fill="none" stroke={side === way ? mix(letters, inkOn(palette, color), on) : soft} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d={side < 0 ? "M14.5 5L7.5 12L14.5 19" : "M9.5 5L16.5 12L9.5 19"} /></svg>
          {pointer && side === way ? <Pointer size={u(em * 0.92)} style={{ left: "56%", top: "58%", opacity: clamp01(come * 4) * (1 - leave), transform: `translate(${u((1 - come) * em * 3.4 + leave * em * 0.9).toFixed(2)}px, ${u((1 - come) * em * 2.5 + leave * em * 0.8).toFixed(2)}px) scale(${(1 - press * 0.12).toFixed(3)})` }} /> : null}
        </span>
      );
    };
    return (
      <div style={{ position: "relative", display: "flex", alignItems: "center", height: u(em * 1.95), padding: `0 ${u(em * 0.72)}px 0 ${u(em * 0.46)}px`, borderRadius: u(em * 0.56), background: bar, ...type, letterSpacing: "-0.03em", color: ink, fontSize: u(em), lineHeight: 1, whiteSpace: "nowrap", boxShadow: `inset 0 0 0 ${Math.max(1, u(1.5))}px ${line}, 0 ${u(em * 0.3)}px ${u(em * 0.8)}px rgba(0,0,0,0.3)`, opacity: clamp01(born * 2) * (1 - exit), transform: `translateY(${u((1 - born) * 70).toFixed(2)}px) scale(${(0.94 + born * 0.06 + ramp(0, length, "linear") * 0.02).toFixed(4)})` }}>
        {ruler}
        {button ? <span style={{ display: "grid", placeItems: "center", height: u(em * 1.04), padding: `0 ${u(em * 0.42)}px`, marginRight: u(em * 0.34), borderRadius: u(em * 0.52), boxShadow: `inset 0 0 0 ${Math.max(1, u(em * 0.022))}px ${line}`, fontSize: u(em * 0.46), color: soft, opacity: rest }}>{button}</span> : null}
        <span style={{ display: "flex", gap: u(em * 0.06), marginRight: u(em * 0.4), opacity: rest }}>{arrow(-1)}{arrow(1)}</span>
        {month ? <span style={{ marginRight: u(em * 0.26), color: soft, opacity: rest }}>{month}</span> : null}
        <span style={{ position: "relative", display: "flex", ...typeface("geist", 600), fontVariantNumeric: "tabular-nums", transform: after > 0 ? `scale(${(1 + 0.07 * Math.sin(clamp01(after / 0.4) * Math.PI)).toFixed(4)})` : undefined }}>
          {[...year].map((digit, i) => {
            const old = before[i];
            const move = (share: number) => `translateY(${(share * -0.62 * way).toFixed(3)}em)`;
            return (
              <span key={i} style={{ position: "relative", display: "inline-block" }}>
                {old !== digit && roll < 1 ? <span style={{ position: "absolute", inset: 0, opacity: 1 - roll, transform: move(roll) }}>{old}</span> : null}
                <span style={{ display: "inline-block", ...(old !== digit && roll < 1 && { opacity: roll, transform: move(roll - 1) }) }}>{digit}</span>
              </span>
            );
          })}
        </span>
      </div>
    );
  },
});

export const taskPill = define({
  name: "Working on it",
  category: "Mockups",
  seconds: 3.5,
  layout: "free",
  fields: {
    working: field.text("While it works", "Working on it", { max: 40 }),
    done: field.text("When it is done", "Done", { max: 40 }),
    at: field.number("Done at", 1.6, 0.8, 12, 0.1, "s"),
    size: field.number("Size", 104, 30, 180, 2),
    mode: field.choice("Mode", "dark", [["dark", "Dark"], ["light", "Light"]]),
    color: field.color("When it is done", "#1FA855"),
    glow: field.number("Glow", 0.5, 0, 1, 0.05),
  },
  Component: ({ working, done, at, size, mode, color, glow }) => {
    const { seconds, exit, u, palette, portrait, textIn } = useGraphic();
    const dark = mode === "dark";
    const [skin, letters] = dark ? ["#0C0D10", "#FFFFFF"] : ["#FFFFFF", "#0C0D10"];
    const paint = tone(palette, color);
    const type: CSSProperties = { ...typeface("geist", 500), letterSpacing: "-0.03em" };
    const [ruler, [first, last]] = useWidths([working, done], type, 0.56);
    // Heights are in letters: a circle is one pill height wide, and the words follow the sign.
    const [tall, tail] = [2.05, 0.92];
    const open = (words: number, text: string) => (text ? tall * 0.86 + words + tail : tall);
    const most = Math.max(open(first, working), open(last, done));
    const em = Math.min(size, (portrait ? 940 : 1700) / most);

    const born = ease("swift", seconds / 0.5);
    const spread = ease("swift", (seconds - 0.16) / 0.7);
    const close = ease("glide", (seconds - at) / 0.42);
    // The colour comes once the pill is a circle, and the tick on top of it.
    const flood = ease("ease_out", (seconds - at - 0.34) / 0.28);
    const tick = ease("ease_out", (seconds - at - 0.46) / 0.28);
    const again = ease("spring", (seconds - at - 0.7) / 0.8);
    const wide = again > 0 ? tall + (open(last, done) - tall) * again : tall + (open(first, working) - tall) * spread * (1 - close);
    const over = seconds > at + 0.66;
    const hop = Math.sin(clamp01((seconds - at - 0.3) / 0.36) * Math.PI);
    const ink = textIn(over ? inkOn(palette, color) : letters);
    const breath = 0.5 + 0.5 * Math.sin(seconds * 3.4);
    const shine = glow * (over ? 1 : flood > 0 ? 0.35 + flood * 0.65 : 0.2 + breath * 0.16);
    return (
      <div style={{ position: "relative", display: "grid", placeItems: "center", width: u(em * most), height: u(em * tall), ...type, fontSize: u(em), lineHeight: 1, opacity: clamp01(born * 2.5) * (1 - exit), transform: `translateY(${u((1 - born) * 60).toFixed(2)}px) scale(${(0.7 + born * 0.3 + hop * 0.09 - exit * 0.06).toFixed(4)})` }}>
        {ruler}
        <div style={{ position: "relative", width: u(em * wide), height: u(em * tall), borderRadius: u(em * tall), overflow: "hidden", background: over ? paint : skin, boxShadow: `0 0 ${u(em * 1.5)}px ${u(em * 0.16)}px ${alpha(paint, shine * 0.9)}, 0 ${u(em * 0.24)}px ${u(em * 0.7)}px rgba(0,0,0,0.34)`, whiteSpace: "nowrap" }}>
          {flood > 0 && !over ? <span style={{ position: "absolute", left: u(em * (wide - tall) * 0.5), top: 0, width: u(em * tall), height: u(em * tall), borderRadius: "50%", background: paint, transform: `scale(${(flood * 1.2).toFixed(4)})` }} /> : null}
          <span style={{ position: "absolute", left: 0, top: 0, width: u(em * tall), height: u(em * tall), display: "grid", placeItems: "center" }}>
            {flood < 1 ? (
              <svg viewBox="-12 -12 24 24" style={{ gridArea: "1 / 1", width: u(em * 0.96), height: u(em * 0.96), opacity: 1 - flood, transform: `rotate(${(seconds * 250 + close * 90).toFixed(1)}deg) scale(${(1 - flood * 0.7).toFixed(3)})` }}>
                {Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return <circle key={i} cx={Math.cos(a) * 9.4} cy={Math.sin(a) * 9.4} r={1.25 + (i / 7) * 1.05} fill={textIn(letters)} opacity={0.16 + (i / 7) ** 1.6 * 0.84} />; })}
              </svg>
            ) : null}
            {tick > 0 ? <svg viewBox="0 0 24 24" style={{ gridArea: "1 / 1", width: u(em * 1.06), height: u(em * 1.06) }} fill="none" stroke={textIn(inkOn(palette, color))} strokeWidth={3.1} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.8L10 17.6L19.2 7.2" pathLength={1} strokeDasharray={`${tick.toFixed(4)} 2`} /></svg> : null}
          </span>
          <span style={{ position: "absolute", left: u(em * tall * 0.86), top: 0, lineHeight: tall, color: ink, opacity: over ? clamp01(again * 1.6) : clamp01(spread * 2 - 0.7) * (1 - clamp01(close * 2.4)), transform: `translateX(${(over ? (1 - again) * 0.5 : close * -0.5).toFixed(3)}em)` }}>{over ? done : working}</span>
        </div>
      </div>
    );
  },
});

export const promptPill = define({
  name: "Glowing prompt",
  category: "Mockups",
  seconds: 4.5,
  layout: "fill",
  fields: {
    text: field.text("Typed text", "Find the best minute of this episode", { long: true, max: 120 }),
    placeholder: field.text("Before typing", "What comes next?", { max: 60 }),
    close: field.number("How close", 1.1, 0.5, 1.6, 0.05),
    press: field.toggle("Presses the button", true),
    color1: field.color("Light, inside", "#FF9A4D"),
    color2: field.color("Light, in between", "#FF3D7F"),
    color3: field.color("Light, outside", "#6C4DFF"),
    field: field.color("Pill", "#08080A"),
    ink: field.color("Letters", "#FFFFFF"),
    ground: field.color("Ground", "#050506"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ text, placeholder, close, press, color1, color2, color3, field: pill, ink, ground, cover }) => {
    const { seconds, length, exit, u, palette, portrait, width, height, ramp, textIn } = useGraphic();
    const [inner, middle, outer] = [tone(palette, color1), tone(palette, color2), tone(palette, color3)];
    const skin = tone(palette, pill);
    const letters = textIn(tone(palette, ink));
    const type: CSSProperties = { ...typeface("geist", 400), letterSpacing: "-0.025em" };
    const [ruler, [textEm]] = useWidths([text], type, 0.52);

    // Everything in pixels of the frame: `z` is a length on the pill, however close it is seen.
    const z = (px: number) => u(px * close * (portrait ? 1.1 : 1));
    const [tall, size, knob] = [z(430), z(108), z(270)];
    const [indent, edge] = [z(196), (tall - knob) / 2];
    const base = z(portrait ? 1570 : 3070);
    const needed = indent + textEm * size + z(120) + knob + edge;
    const long = base > width * 0.82 ? Math.max(base, needed) : Math.min(Math.max(base, needed), width * 0.82);
    const near = ease("smooth", (long - width * 0.82) / (width * 0.3));
    const rest = (width - long) * 0.5 * (1 - near) + width * 0.15 * near;

    // It slides in, the text is typed, and the camera goes along to the button.
    const starts = 1.15;
    const typing = Math.max(0.3, Math.min(text.length / 17, length - starts - (press ? 1.65 : 0.9)));
    const typed = clamp01((seconds - starts) / typing);
    const count = Math.floor(typed * text.length + 0.0001);
    const ready = starts + typing;
    const along = press ? ease("glide", (seconds - ready - 0.2) / 0.65) : 0;
    const pressed = press ? Math.exp(-(((seconds - ready - 1.02) * 9) ** 2)) : 0;
    const caret = rest + indent + textEm * size * typed;
    const hidden = clamp01((textEm * size * typed - (long - indent - edge - knob - z(60))) / z(50));
    const follow = near * Math.max(0, caret - width * 0.84);
    const atButton = near * Math.max(0, rest + long - width * (portrait ? 0.82 : 0.78));
    const arrive = 1 - ease("swift", seconds / 1.35);
    const left = rest + width * (0.2 + near * 0.3) * arrive - Math.max(0, follow) * (1 - along) - atButton * along - near * u(10) * seconds * (1 - along);

    // Three glows inside each other make the ring. The same ring in the next colours is seen through a soft wave that runs along it.
    const born = ramp(0, 0.35);
    const swell = 0.45 + 0.55 * ease("swift", (seconds - 0.1) / 1.5) + Math.sin(seconds * 1.7) * 0.03 + pressed * 0.16;
    const ring = (first: string, second: string, third: string) => [[74, 90, first], [150, 130, second], [212, 190, third]].map(([spread, blur, color]) => `0 0 ${z(Number(blur) * swell).toFixed(1)}px ${z(Number(spread) * swell).toFixed(1)}px ${color}`).join(", ");
    const reach = Math.ceil(z(400));
    const [wave, run] = [z(1700), seconds * z(620)];
    const mask = `repeating-linear-gradient(102deg, ${Array.from({ length: 9 }, (_, i) => `rgba(0,0,0,${(0.5 - Math.cos((i / 8) * Math.PI * 2) / 2).toFixed(3)}) ${(run + (i / 8) * wave).toFixed(1)}px`).join(", ")})`;
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ position: "absolute", inset: 0, background: tone(palette, ground), opacity: cover * ramp(0, 0.15) }} />
        {ruler}
        <div style={{ position: "absolute", left: 0, top: (height - tall) / 2, width: long, height: tall, opacity: born, transform: `translateX(${left.toFixed(2)}px)` }}>
          <div style={{ position: "absolute", inset: 0, borderRadius: tall, boxShadow: ring(inner, middle, outer) }} />
          <div style={{ position: "absolute", inset: -reach, maskImage: mask, WebkitMaskImage: mask }}>
            <div style={{ position: "absolute", inset: reach, borderRadius: tall, boxShadow: ring(middle, outer, mix(outer, middle, 0.3)) }} />
          </div>
          <div style={{ position: "absolute", inset: 0, borderRadius: tall, overflow: "hidden", background: skin, boxShadow: `inset 0 0 ${z(46)}px ${alpha(inner, 0.22)}` }}>
            <div style={{ position: "absolute", left: indent, right: edge + knob + z(60), top: 0, bottom: 0, display: "flex", justifyContent: "flex-end", alignItems: "center", overflow: "hidden", ...(hidden > 0 && { maskImage: `linear-gradient(90deg, transparent, #000 ${z(90 * hidden).toFixed(1)}px)`, WebkitMaskImage: `linear-gradient(90deg, transparent, #000 ${z(90 * hidden).toFixed(1)}px)` }), ...type, fontSize: size, lineHeight: 1.3, whiteSpace: "pre", color: letters }}>
              {/* Longer than its field, a text runs out on the left, the way typing does. */}
              <span style={{ marginRight: "auto", flexShrink: 0, position: "relative" }}>
                {seconds < starts ? <span style={{ position: "absolute", left: 0, top: 0, opacity: 0.5 * ramp(0.15, 0.5) * (1 - ramp(starts - 0.25, starts - 0.05)) }}>{placeholder}</span> : null}
                {text.slice(0, count)}
                <span style={{ display: "inline-block", width: z(7), height: "1.08em", marginLeft: z(8), verticalAlign: "-0.2em", borderRadius: z(4), background: letters, opacity: seconds > starts - 0.1 && along < 0.5 && (typed < 1 || Math.floor((seconds - ready) * 2.4) % 2 === 0) ? 1 : 0 }} />
              </span>
            </div>
            <span style={{ position: "absolute", right: edge, top: edge, width: knob, height: knob, borderRadius: "50%", display: "grid", placeItems: "center", background: count > 0 ? letters : alpha(letters, 0.22), color: skin, transform: `scale(${(1 - pressed * 0.15).toFixed(4)})` }}>
              <svg viewBox="0 0 24 24" style={{ width: "44%", height: "44%" }} fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><path d="M12 20V4.5M5 11.5L12 4.5L19 11.5" /></svg>
            </span>
          </div>
          {along > 0 ? <Pointer size={z(150)} style={{ left: long - edge - knob * 0.36, top: tall / 2 + knob * 0.16, opacity: clamp01(along * 3 - 0.6), transform: `translate(${(z(360) * (1 - ease("swift", (seconds - ready - 0.45) / 0.55))).toFixed(1)}px, ${(z(300) * (1 - ease("swift", (seconds - ready - 0.45) / 0.55))).toFixed(1)}px) scale(${(1 - pressed * 0.14).toFixed(3)})` }} /> : null}
        </div>
      </div>
    );
  },
});

/** Which icon belongs to which word, in their order. */
const ICON_KEYS = ["first", "second", "third", "fourth", "fifth", "sixth"] as const;

/** A few things that are named one after another, each landing with its word. */
export const iconRow = define({
  name: "Icons with words",
  category: "Data",
  seconds: 5,
  layout: "free",
  fields: {
    words: field.list("Words", ["Record", "Edit", "Share", "Reply", "Rate", "Repeat"], 6, "Word"),
    first: field.icon("First icon", "mic", { list: "words", count: 1 }),
    second: field.icon("Second icon", "wand", { list: "words", count: 2 }),
    third: field.icon("Third icon", "megaphone", { list: "words", count: 3 }),
    fourth: field.icon("Fourth icon", "message", { list: "words", count: 4 }),
    fifth: field.icon("Fifth icon", "star", { list: "words", count: 5 }),
    sixth: field.icon("Sixth icon", "check", { list: "words", count: 6 }),
    gap: field.number("Time between", 0.35, 0, 3, 0.05, "s"),
    across: field.number("In a row", 3, 1, 6, 1),
    size: field.number("Size", 300, 140, 520, 5),
    look: field.choice("Tiles", "card", [["card", "Cards"], ["solid", "In colour"], ["glass", "Glass"]]),
    color: field.color("Colour", "accent"),
  },
  Component: ({ words, gap, across, size, look, color, ...icons }) => {
    const { seconds, exit, u, palette, card, heading, textIn, portrait } = useGraphic();
    const paint = tone(palette, color);
    const said = words.map((word, i) => ({ word: word.trim(), icon: icons[ICON_KEYS[i]] })).filter(({ word }) => word !== "").slice(0, 6);
    const columns = Math.min(across, said.length, portrait ? 3 : 6);
    const side = Math.min(size, ((portrait ? 960 : 1760) - (columns - 1) * size * 0.09) / Math.max(1, columns));
    const ink = look === "solid" ? inkOn(palette, color) : look === "glass" ? "#FFFFFF" : palette.text;
    const ground: CSSProperties = look === "solid" ? { background: paint } : look === "glass" ? { background: "rgba(255,255,255,0.16)", backdropFilter: `blur(${u(22)}px) saturate(1.5)`, WebkitBackdropFilter: `blur(${u(22)}px) saturate(1.5)`, boxShadow: `inset 0 0 0 ${u(2)}px rgba(255,255,255,0.28)` } : { background: palette.surface, boxShadow: card.shadow === "none" ? undefined : card.shadow };
    return (
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, columns)}, ${u(side)}px)`, gap: u(side * 0.09), opacity: 1 - exit }}>
        {said.map(({ word, icon }, i) => {
          const since = seconds - i * gap;
          const t = ease("spring", since / 0.7);
          const Icon = iconFor(icon);
          // Long words get smaller, so that every tile keeps its size.
          const em = Math.min(side * 0.15, (side * 0.84) / Math.max(1, word.length * 0.56));
          return (
            <div key={i} style={{ position: "relative", width: u(side), height: u(side), borderRadius: u(card.radius === 0 ? 0 : side * 0.14), display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: u(side * 0.1), opacity: clamp01(since * 6), transform: `translateY(${u((1 - t) * side * 0.24).toFixed(2)}px) scale(${(0.8 + t * 0.2).toFixed(4)})`, ...ground }}>
              <Icon size={u(side * 0.38)} strokeWidth={1.9} color={look === "card" ? paint : ink} aria-hidden="true" style={{ transform: `rotate(${((1 - t) * -14).toFixed(2)}deg)` }} />
              <span style={{ ...heading, position: "relative", color: textIn(ink), fontSize: u(em), lineHeight: 1.05, textWrap: "nowrap", textTransform: "none" }}>{word}</span>
            </div>
          );
        })}
      </div>
    );
  },
});

export const GRAPHICS: Record<string, GraphicDef> = {
  icon_row: iconRow,
  giant_title: giantTitle, tile_swap: tileSwap, letter_field: letterField,
  figure_row: figureRow, share_price: sharePrice,
  year_roll: yearRoll, task_pill: taskPill, prompt_pill: promptPill,
};

export const OFFERS: Offers = [
  ["icon_row", { stage: "dim" }],
  ["icon_row", { name: "Icons in colour", params: { words: ["Morning", "Noon", "Night"], first: "sun", second: "cloud", third: "moon", look: "solid" }, stage: "blur" }],
  ["giant_title"],
  ["giant_title", { name: "Giant word, then small", params: { count: "", title: "Listen closer", face: "heavy", line: "A show about paying attention", ground: "#E8E8E0", ink: "#101010", way: "right" } }],
  ["giant_title", { name: "Giant serif, then small", params: { title: "Three things we kept", face: "serif", ground: "#F6DCCB", ink: "#E4643C" } }],
  ["tile_swap"],
  ["tile_swap", { name: "Tiles in a wave", params: { before: "Monday", after: "Tomorrow", label: "NEXT EPISODE", stickers: ["at", "9 pm"], order: "wave", across: 10, ground: "#101010", first: "#2A2A2C", ink1: "#F4F1EA", second: "#FF6A3D" } }],
  ["letter_field"],
  ["letter_field", { name: "Words light up", params: { words: ["LISTEN", "AGAIN"], bright: true } }],
  ["letter_field", { name: "Words in the crowd, on paper", params: { words: ["A", "QUIET", "ROOM"], ground: "#EDE8DD", ink: "#8C8577", density: 50 } }],
  ["figure_row"],
  ["figure_row", { name: "Figures on black, circled", params: { mode: "dark", mark: "circle", focus: 3 } }],
  ["share_price"],
  ["share_price", { name: "Price line on black", params: { mode: "dark", close: false } }],
  ["year_roll", { stage: "blur" }],
  ["year_roll", { name: "Forward through the years", params: { from: 1984, to: 2026, month: "", mode: "dark" }, stage: "blur" }],
  ["task_pill", { stage: "blur" }],
  ["task_pill", { name: "Working on it, light", params: { mode: "light", working: "Listening back", done: "Ready" }, stage: "blur" }],
  ["prompt_pill"],
  ["prompt_pill", { name: "Glowing prompt, whole pill", params: { close: 0.5, color1: "#8CF5C8", color2: "#2F9BFF", color3: "#5B2BE0" } }],
];
