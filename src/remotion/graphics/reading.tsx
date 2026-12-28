import { useEffect, useState, type CSSProperties, type RefObject } from "react";
import { flushSync } from "react-dom";
import { ease } from "../../lib/edl/animate";
import { typeface } from "../typefaces";
import { define, field, type GraphicDef, type Offers } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useGraphic } from "./kit";
import { Art, bright, hue, isClip, mix } from "./material";
import { around, roughBoxes, useBoxes, type Box } from "./measure";

/** Pages people read along with: posts, articles, searches and comments, seen through a camera that knows where to look. */

const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;
const MODE = [["light", "Light"], ["dark", "Dark"]] as const;
/** Pages have a light and a dark of their own, whatever the look, because that is how people know them. */
const LIGHTS = {
  light: { ground: "#F4F3EE", screen: "#FCFCFA", desk: "#DBD8CE", ink: "#101010" },
  dark: { ground: "#0E0F10", screen: "#1A1A19", desk: "#070707", ink: "#F3F2ED" },
} as const;
/** The look's own reading serif. It is always there, but not among the typefaces to pick from. */
const SERIF = '"Newsreader", ui-serif, Georgia, serif';

/** Splits a line in two at the first of a sign, such as "Mara: Say that again". */
const halves = (line: string, sign: string): [string, string] => {
  const at = line.indexOf(sign);
  return at === -1 ? [line.trim(), ""] : [line.slice(0, at).trim(), line.slice(at + 1).trim()];
};

/**
 * `useBoxes`, and once more when a typeface arrives and moves every word. Remotion adds a typeface that has
 * loaded already, which sends no event, so the marked elements are watched for a change of size instead.
 */
function useSpots(key: string, guess: () => Box[]): [RefObject<HTMLDivElement | null>, Box[]] {
  const [round, setRound] = useState(0);
  const [page, boxes] = useBoxes(`${key}|${round}`, guess);
  useEffect(() => {
    // At once, so no picture is taken with new letters in old places.
    const watch = new ResizeObserver(() => flushSync(() => setRound((n) => n + 1)));
    page.current?.querySelectorAll("[data-spot]").forEach((spot) => watch.observe(spot));
    return () => watch.disconnect();
  }, [page, key]);
  return [page, boxes];
}

/* ------------------------------------------------------------------ */
/* Finding words, and sharing out the time to read them                 */
/* ------------------------------------------------------------------ */

/** Words next to each other, by their place in the text. */
interface Run {
  first: number;
  last: number;
}
const bare = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Every place where a phrase stands in a text. */
function placesOf(words: string[], phrase: string): Run[] {
  // A dash on its own is not a word, so it may be left out or put in.
  const spoken = words.flatMap((word, i) => (bare(word) ? [{ word: bare(word), i }] : []));
  const wanted = phrase.split(/\s+/).map(bare).filter(Boolean);
  if (wanted.length === 0) return [];
  return spoken.flatMap((_, k) => (wanted.every((word, n) => spoken[k + n]?.word === word) ? [{ first: spoken[k].i, last: spoken[k + wanted.length - 1].i }] : []));
}
/** The phrases someone reads out, in their order. One that comes twice is looked for further down the second time. */
function phrasesIn(words: string[], phrases: string[]): Run[] {
  const runs: Run[] = [];
  for (const phrase of phrases) {
    const places = placesOf(words, phrase);
    const run = places.find(({ first }) => first > (runs.at(-1)?.last ?? -1)) ?? places[0];
    if (run) runs.push(run);
  }
  return runs;
}
function sentencesOf(paragraphs: string[][]): Run[] {
  const runs: Run[] = [];
  let i = 0;
  for (const words of paragraphs) {
    let first = i;
    for (const [k, word] of words.entries()) {
      if (/[.!?…]["'”’)\]]*$/.test(word) || k === words.length - 1) {
        runs.push({ first, last: i });
        first = i + 1;
      }
      i++;
    }
  }
  return runs;
}

interface Reading extends Run {
  from: number;
  to: number;
  /** When each of its words is begun and done. */
  at: [number, number][];
}
/** Shares time out over phrases by their number of words, and inside a phrase by the length of each word. `rest` is how many words' time to wait after one. */
function schedule(words: string[], runs: Run[], start: number, end: number, hop: number, rest: (word: number) => number): Reading[] {
  const spokenIn = ({ first, last }: Run) => last - first + 1.5;
  const waits = ({ first, last }: Run) => words.slice(first, last + 1).reduce((sum, _, k) => sum + rest(first + k), 0);
  // Nobody reads slower than this. A few words are read and then left to stand.
  const unit = Math.min(0.7, (end - start - hop * (runs.length - 1)) / Math.max(1, runs.reduce((sum, run) => sum + spokenIn(run) + waits(run), 0)));
  let now = start;
  return runs.map((run) => {
    const own = words.slice(run.first, run.last + 1);
    const letter = (unit * spokenIn(run)) / own.reduce((sum, word) => sum + word.length + 1, 0);
    const from = now;
    const at = own.map((word, k): [number, number] => {
      const begun = now;
      now += (word.length + 1) * letter;
      const done = now;
      now += rest(run.first + k) * unit;
      return [begun, done];
    });
    const to = now;
    now += hop;
    return { ...run, from, to, at };
  });
}

/** The part of a phrase that stands on one line of the page. */
interface Line extends Run {
  x: number;
  right: number;
  y: number;
  h: number;
  from: number;
  to: number;
  phrase: number;
}
function linesOf(reading: Reading, phrase: number, boxes: Box[]): Line[] {
  const lines: Line[] = [];
  for (let i = reading.first; i <= reading.last; i++) {
    const { x, y, w, h } = boxes[i];
    const [from, to] = reading.at[i - reading.first];
    const line = lines.at(-1);
    if (line && Math.abs(line.y - y) < h / 2) Object.assign(line, { last: i, right: x + w, to });
    else lines.push({ first: i, last: i, x, right: x + w, y, h, from, to, phrase });
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* The camera                                                          */
/* ------------------------------------------------------------------ */

/** The point of a page in the middle of the frame, and how close it is. */
interface View {
  x: number;
  y: number;
  scale: number;
}
interface Shot {
  at: number;
  /** Seconds to get there. None is a cut. */
  over: number;
  view: (seconds: number) => View;
}
/** On the way between two views. The closer one weighs more, so what the camera goes to never swings away first. */
const between = (a: View, b: View, t: number): View => {
  const [far, near] = [a.scale * (1 - t), b.scale * t];
  return { x: (a.x * far + b.x * near) / (far + near), y: (a.y * far + b.y * near) / (far + near), scale: a.scale * (b.scale / a.scale) ** t };
};
/** Follows shots one after the other. A new one may start before the last has arrived. */
const follow = (first: View, shots: Shot[], seconds: number): View =>
  shots.reduce((now, { at, over, view }) => (seconds < at ? now : between(now, view(seconds), over > 0 ? ease("glide", (seconds - at) / over) : 1)), first);
/** A slow drift that starts at a speed and never gets further than its limit, however long a shot is held. */
const creep = (seconds: number, speed: number, limit: number) => limit * (1 - Math.exp((-Math.max(0, seconds) * speed) / limit));
const lookAt = ({ x, y, scale }: View, width: number, height: number): CSSProperties => ({ transformOrigin: "0 0", transform: `translate(${(width / 2 - x * scale).toFixed(3)}px, ${(height / 2 - y * scale).toFixed(3)}px) scale(${scale.toFixed(5)})` });

/* ------------------------------------------------------------------ */
/* Small parts                                                         */
/* ------------------------------------------------------------------ */

/** A round portrait, or the first letter of a name, not counting an article. */
function Round({ name, image = "", paint, letter = "#FFFFFF", size, opacity = 1 }: { name: string; image?: string; paint: string; letter?: string; size: number; opacity?: number }) {
  return (
    <span style={{ display: "grid", placeItems: "center", flexShrink: 0, width: size, height: size, borderRadius: "50%", overflow: "hidden", background: `linear-gradient(145deg, ${hue(paint, 24)}, ${paint} 70%)`, color: letter, ...typeface("geist", 600), fontSize: size * 0.42, lineHeight: 1, opacity }}>
      {image ? <Art src={image} colors={[paint, paint, paint]} /> : name.replace(/^[^\p{L}\p{N}]+|^(a|an|the)\s+/iu, "").charAt(0).toUpperCase()}
    </span>
  );
}

const MARKS = [["underline", "Underline"], ["selection", "Selection"], ["marker", "Marker pen"], ["words", "Words only"]] as const;
type Mark = (typeof MARKS)[number][0];
/** How far under the middle of a line its underline runs, in letter sizes. */
const UNDER = 0.55;
/** What is drawn on a line of words, around its middle, from its start to where the reader is. */
function markStyle(mark: Mark, paint: string, em: number): CSSProperties {
  if (mark === "selection") return { marginTop: em * -0.62, height: em * 1.26, background: paint };
  if (mark === "marker") return { marginTop: em * -0.54, height: em * 1.14, marginLeft: em * -0.13, paddingRight: em * 0.26, background: bright(paint, 0.82), borderRadius: `${em * 0.16}px ${em * 0.26}px ${em * 0.12}px ${em * 0.2}px`, transform: "skewX(-4deg)" };
  return { marginTop: em * UNDER, height: em * 0.08, background: paint, borderRadius: em };
}

/* ------------------------------------------------------------------ */

/** A box of its own for each word, so it stays whole and can be watched and found. */
const WORD: CSSProperties = { display: "inline-block", maxWidth: "100%", overflowWrap: "anywhere" };
const PAGES = [["post", "Post"], ["article", "Article"], ["web", "Web page"], ["paper", "Contract"]] as const;
type Page = (typeof PAGES)[number][0];
const CAMERAS = [["glide", "Glides"], ["cut", "Cuts"], ["still", "Stands still"]] as const;
/**
 * How each page is set, for a wide and for a tall frame. The contract is a sheet with a broad left margin, where
 * notes find room. `top` is where the words start, until they have been measured.
 */
const SETTING: Record<Page, { column: [number, number]; size: [number, number]; left: [number, number]; right: [number, number]; top: [number, number]; line: number; gap: number; face: () => CSSProperties }> = {
  post: { column: [1000, 500], size: [40, 35], left: [0, 0], right: [0, 0], top: [140, 124], line: 1.45, gap: 0.5, face: () => ({ ...typeface("geist", 400), letterSpacing: "-0.012em" }) },
  article: { column: [980, 500], size: [43, 37], left: [0, 0], right: [0, 0], top: [440, 400], line: 1.48, gap: 0.6, face: () => ({ fontFamily: SERIF, fontWeight: 400 }) },
  web: { column: [1000, 500], size: [38, 34], left: [0, 0], right: [0, 0], top: [310, 290], line: 1.6, gap: 0.7, face: () => typeface("inter-tight", 400) },
  paper: { column: [900, 470], size: [37, 32], left: [350, 208], right: [130, 40], top: [460, 390], line: 1.6, gap: 0.8, face: () => ({ fontFamily: SERIF, fontWeight: 400 }) },
};

/** What stands above the words of a page. Lines and faint words fall back with everything else, by `share`. */
function PageHead({ page, name, handle, headline, image, color, ink, share }: { page: Page; name: string; handle: string; headline: string; image: string; color: string; ink: string; share: number }) {
  const { u: base, portrait, palette } = useGraphic();
  const u = (px: number) => base(portrait ? px * 0.86 : px);
  const soft = alpha(ink, 0.56 * share);
  const rule = alpha(ink, 0.16 * share);
  const mark = (size: number) => <Round name={name} image={image} paint={tone(palette, color)} letter={inkOn(palette, color)} size={u(size)} opacity={0.12 + share * 0.88} />;
  if (page === "post") {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: u(24), marginBottom: u(38), ...typeface("geist", 400) }}>
        {mark(100)}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...typeface("geist", 600), fontSize: u(40), lineHeight: 1.18, letterSpacing: "-0.015em" }}>{name}</div>
          <div style={{ color: soft, fontSize: u(32), lineHeight: 1.3, overflowWrap: "anywhere" }}>{handle}</div>
        </div>
        <svg viewBox="0 0 36 8" style={{ width: u(38) }} fill={soft}>{[4, 18, 32].map((x) => <circle key={x} cx={x} cy={4} r={3.4} />)}</svg>
      </div>
    );
  }
  if (page === "article") {
    return (
      <>
        <div style={{ borderTop: `${u(6)}px solid ${alpha(ink, share)}`, borderBottom: `${u(2)}px solid ${rule}`, padding: `${u(20)}px 0 ${u(22)}px`, ...typeface("playfair", 800), fontSize: u(40), lineHeight: 1.1, letterSpacing: "-0.02em" }}>{name}</div>
        <div style={{ fontFamily: SERIF, fontWeight: 500, fontSize: u(96), lineHeight: 1.02, letterSpacing: "-0.035em", textWrap: "balance", marginTop: u(48) }}>{headline}</div>
        <div style={{ display: "flex", alignItems: "center", gap: u(18), margin: `${u(34)}px 0 ${u(42)}px`, color: soft, ...typeface("geist", 400), fontSize: u(29), lineHeight: 1.2 }}>{mark(58)}{handle}</div>
      </>
    );
  }
  if (page === "web") {
    return (
      <>
        <div style={{ display: "flex", alignItems: "center", gap: u(20), paddingBottom: u(26), borderBottom: `${u(2)}px solid ${rule}` }}>
          {mark(70)}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...typeface("inter-tight", 600), fontSize: u(32), lineHeight: 1.2 }}>{name}</div>
            <div style={{ color: soft, ...typeface("inter-tight", 400), fontSize: u(26), lineHeight: 1.25, overflowWrap: "anywhere" }}>{handle}</div>
          </div>
          <span style={{ display: "grid", gap: u(9) }}>{[0, 1, 2].map((bar) => <span key={bar} style={{ width: u(42), height: u(4), background: soft }} />)}</span>
        </div>
        <div style={{ ...typeface("inter-tight", 700), fontSize: u(84), lineHeight: 1.04, letterSpacing: "-0.035em", textWrap: "balance", margin: `${u(54)}px 0 ${u(34)}px` }}>{headline}</div>
      </>
    );
  }
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: u(20), paddingBottom: u(24), borderBottom: `${u(2)}px solid ${rule}`, fontFamily: SERIF, fontWeight: 500, fontSize: u(32), lineHeight: 1.2 }}>
        <span style={{ display: "flex", alignItems: "center", gap: u(16) }}>{mark(48)}{name}</span>
        <span style={{ color: soft, fontWeight: 400 }}>{handle}</span>
      </div>
      <div style={{ fontFamily: SERIF, fontWeight: 500, fontSize: u(portrait ? 70 : 80), lineHeight: 1.04, letterSpacing: "-0.03em", textWrap: "balance", margin: `${u(66)}px 0 ${u(50)}px` }}>{headline}</div>
    </>
  );
}

const ICONS = ["M20.5 11.6a8.4 8.4 0 0 1-12.3 7.4L3.500 20.500l1.500-4.500A8.400 8.400 0 1 1 20.500 11.600Z", "M17 2.500l3.500 3.500L17 9.500M3.500 11.500V9a3 3 0 0 1 3-3h14M7 21.500L3.500 18L7 14.500M20.500 12.500V15a3 3 0 0 1-3 3h-14", "M12 20.300C5.700 16 3 12.700 3 9A4.800 4.800 0 0 1 12 6.700A4.800 4.800 0 0 1 21 9C21 12.700 18.300 16 12 20.300Z", "M6 3.500h12v17l-6-4.300L6 20.500Z"];
/** What stands under the words of a page. */
function PageFoot({ page, headline, ink, share }: { page: Page; headline: string; ink: string; share: number }) {
  const { u: base, portrait } = useGraphic();
  const u = (px: number) => base(portrait ? px * 0.86 : px);
  const soft = alpha(ink, 0.56 * share);
  const rule = `${u(2)}px solid ${alpha(ink, 0.16 * share)}`;
  if (page === "post") {
    return (
      <>
        {headline ? <div style={{ marginTop: u(32), color: soft, ...typeface("geist", 400), fontSize: u(30), lineHeight: 1.3 }}>{headline}</div> : null}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: u(30), paddingTop: u(28), borderTop: rule }}>
          {ICONS.map((path) => <svg key={path} viewBox="0 0 24 24" style={{ width: u(42) }} fill="none" stroke={soft} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>)}
        </div>
      </>
    );
  }
  if (page === "paper") {
    return (
      <div style={{ display: "flex", gap: u(80), marginTop: u(150) }}>
        {[0, 1].map((side) => (
          <div key={side} style={{ flex: 1, borderTop: rule, paddingTop: u(18) }}>
            <svg viewBox="0 0 220 60" style={{ width: u(230), height: u(63), marginTop: u(-84), marginBottom: u(21), overflow: "visible", opacity: side === 0 ? 1 : 0 }} fill="none" stroke={alpha(ink, share)} strokeWidth={2.6} strokeLinecap="round"><path d="M6 44C22 6 40 -6 38 22S22 62 34 50S62 14 68 30S70 52 84 38S98 26 102 36S116 46 128 30S148 34 156 34S196 24 214 20" /></svg>
            <span style={{ display: "block", width: "46%", height: u(12), background: alpha(ink, 0.12 * share) }} />
          </div>
        ))}
      </div>
    );
  }
  return <div style={{ display: "grid", gap: u(24), marginTop: u(46), paddingTop: page === "article" ? 0 : u(8) }}>{[1, 0.94, 0.58].map((w) => <span key={w} style={{ width: `${w * 100}%`, height: u(14), background: alpha(ink, 0.1 * share) }} />)}</div>;
}

/** A note in the margin. A line leaves it, comes down to the height of an underline, and runs along to its words. */
interface Beside {
  note: string;
  when: number;
  onLeft: boolean;
  /** Which line of the reading it belongs to. */
  line: number;
  x: number;
  y: number;
  /** Its other end, away from the words. */
  far: number;
  path: string;
}

const readAlong = define({
  name: "Read along",
  category: "Reading",
  seconds: 8,
  layout: "fill",
  fields: {
    page: field.choice("Page", "post", PAGES),
    text: field.text("Text", "What I learned from asking strangers questions:\n– The best answer comes after the pause, so let the pause happen.\n– Nobody remembers a clever question. They remember that you listened.\n– When someone says “never mind”, ask once more.\n– Write less on your list. Look up more.", { long: true, max: 900 }),
    read: field.list("Read out, in this order", ["The best answer comes after the pause", "They remember that you listened", "ask once more"], 8, "Words", 160),
    name: field.text("Name, or where it is from", "Mara", { max: 40 }),
    handle: field.text("Handle, author or address", "@mara.asks", { max: 60 }),
    image: field.image("Portrait"),
    headline: field.text("Headline or date", "Late on a Tuesday", { long: true, max: 120 }),
    mark: field.choice("Marked with", "underline", MARKS),
    color: field.color("Mark colour", "#E4532B"),
    camera: field.choice("Camera", "glide", CAMERAS),
    zoom: field.number("How close", 1.9, 1, 4, 0.05, "×"),
    faint: field.number("The rest falls back", 0.8, 0, 0.95, 0.01),
    notes: field.list("Notes beside it, as “words = note”", [], 4, "Note", 120),
    mode: field.choice("Mode", "light", MODE),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ page, text, read, name, handle, image, headline, mark, color, camera, zoom, faint, notes, mode, cover }) => {
    const { seconds, length, progress, exit, u, palette, fonts, portrait, width, height, textIn, ramp } = useGraphic();
    const set = SETTING[page];
    const [column, size, edge, right, top] = [set.column, set.size, set.left, set.right, set.top].map((pick) => u(pick[portrait ? 1 : 0]));
    const sheet = edge + column + right;
    const paper = page === "paper";
    const paint = tone(palette, color);
    const light = LIGHTS[mode];
    const ink = textIn(light.ink);

    const paragraphs = text.split(/\n+/).map((line) => line.split(/\s+/).filter(Boolean)).filter((words) => words.length > 0);
    // Clauses get numbers, unless somebody has typed them already.
    const numbered = paper && !paragraphs.some(([first]) => /^\(?\d+[.)]*$/.test(first));
    const gutter = numbered ? size * 1.7 : 0;
    const words = paragraphs.flat();
    const starts = paragraphs.map((_, p) => paragraphs.slice(0, p).reduce((sum, before) => sum + before.length, 0));
    const asked = phrasesIn(words, read);
    const runs = asked.length > 0 ? asked : sentencesOf(paragraphs);
    // A colon will do for the equals sign.
    const written = notes.map((line) => halves(line, line.includes("=") ? "=" : ":")).flatMap(([wanted, note]) => {
      const run = note ? placesOf(words, wanted).find(({ first, last }) => runs.some((r) => first >= r.first && last <= r.last)) : undefined;
      return run ? [{ ...run, note }] : [];
    });

    // The whole page first, then the way in, then the reading, and a moment to let it stand.
    const intro = Math.min(1.35, length * 0.22);
    const end = length - Math.min(0.95, length * 0.15);
    const hop = Math.min(camera === "cut" ? 0.12 : 0.46, ((end - intro) * 0.34) / Math.max(1, runs.length));
    const readings = schedule(words, runs, intro, end, hop, (word) => (written.some(({ last }) => last === word) ? 2.6 : 0));

    const [ref, boxes] = useSpots([page, portrait, width, height, fonts.heading, name, handle, headline, image !== "", text].join("|"), () => {
      const spots = roughBoxes(paragraphs, { size, width: column - gutter, line: size * set.line, x: edge + gutter, y: top, gap: size * set.gap });
      return [...spots, { x: 0, y: around(spots).y + around(spots).h + u(paper ? 380 : 140), w: 0, h: 0 }];
    });
    const bottom = boxes[words.length].y;
    const lines = readings.flatMap((reading, phrase) => linesOf(reading, phrase, boxes));
    /** How far along a line the reader has come. Words and their mark both follow it. */
    const head = ({ first, last, x, right, phrase }: Line) => {
      const { at, first: begin } = readings[phrase];
      for (let i = last; i >= first; i--) {
        const [from, to] = at[i - begin];
        if (seconds >= from) return boxes[i].x + ((i < last ? boxes[i + 1].x : right) - boxes[i].x) * clamp01((seconds - from) / (to - from));
      }
      return x;
    };

    // Notes stand in the margin that is nearer to their words, each clear of the one before.
    const hand = u(portrait ? 37 : 42);
    const wide = u(portrait ? 150 : 262);
    const aside = u(portrait ? 46 : 84);
    const beside: Beside[] = [];
    for (const { first, last, note } of written) {
      const line = lines.findIndex((l) => last >= l.first && last <= l.last);
      if (line === -1) continue;
      const reading = readings[lines[line].phrase];
      const spot = around(boxes.slice(Math.max(first, lines[line].first), last + 1));
      const onLeft = paper || spot.x + spot.w / 2 < edge + column / 2;
      const long = note.length * hand * 0.42;
      const [x, turn, toX] = onLeft ? [edge - aside, edge, spot.x] : [edge + column + aside, edge + column, spot.x + spot.w];
      const middle = spot.y + spot.h / 2;
      const under = middle + size * (UNDER + 0.04);
      const above = beside.findLast((other) => other.onLeft === onLeft);
      const y = Math.max(middle - size * 0.14, above ? above.y + (Math.ceil(long / wide) + 0.35) * hand : 0);
      const bend = (x + turn) / 2;
      beside.push({ note, onLeft, line, x, y, far: x + Math.min(long, wide) * (onLeft ? -1 : 1), when: reading.at[last - reading.first][1], path: `M${x} ${y}C${bend} ${y} ${bend} ${under} ${turn} ${under}L${toX} ${under}` });
    }

    // The whole page rises a little as it comes. Paper comes from further down.
    const rise = (1 - ease("swift", seconds / 0.8)) * u(paper ? 110 : 28);
    const roomFor = sheet + (!paper && camera === "still" && beside.length > 0 ? (wide + aside) * 2 : 0);
    const fitted = Math.min((width * 0.88) / roomFor, (height * (portrait ? 0.8 : 0.84)) / Math.max(1, bottom), portrait ? 1.35 : 1.06);
    const whole: View = { x: sheet / 2, y: bottom / 2 - rise, scale: camera === "still" ? fitted : Math.min(fitted, zoom * 0.9) };

    // Then it stands before each line that is read, a little above the middle of the frame.
    const level = portrait ? 0.43 : 0.455;
    const drift = portrait ? 0.022 : 0.045;
    const shots = camera === "still" ? [] : lines.map((line, k): Shot => {
      const reachOf = (notes: Beside[]): [number, number] => [Math.min(line.x, ...notes.map(({ far }) => far)), Math.max(line.right, ...notes.map(({ far }) => far))];
      const fresh = beside.filter((note) => note.line === k);
      // A note from an earlier line of the same phrase stays in the picture if there is room, so there is time to read it.
      const kept = beside.filter((note) => note.line < k && lines[note.line].phrase === line.phrase);
      const room = reachOf(kept);
      const own = fresh.length > 0 ? fresh : (room[1] - room[0]) * zoom < width * 1.06 ? kept : [];
      const [from, to] = reachOf(own);
      // A note and its words belong in one picture, so the camera keeps back a little if it must.
      const scale = own.length > 0 ? Math.min(zoom, Math.max(zoom * 0.72, (width * 0.9) / (to - from))) : zoom;
      const view = width / scale;
      const phrase = around(lines.filter((l) => l.phrase === line.phrase).map((l) => ({ x: l.x, y: l.y, w: l.right - l.x, h: l.h })));
      const reach = view * (portrait ? 0.445 : 0.37);
      const [start, stop] = own.length > 0 ? [from + view * 0.45, to - view * 0.45] : [line.x + reach, line.right - reach];
      const middle = own.length > 0 ? (from + to) / 2 : column <= view * 0.92 ? edge + column / 2 : phrase.w <= reach * 2 ? phrase.x + phrase.w / 2 : Math.min(start, Math.max(stop, edge + column / 2));
      // A line too long for the frame is followed from its start to its end, but not away from a note nobody has read yet.
      const follows = stop > start && !(own.length === 0 && column <= view * 0.92);
      const waits = own.some(({ onLeft }) => onLeft) ? Math.min(line.to - 0.3, Math.max(...own.map(({ when }) => when)) + 0.4) : line.from;
      const same = k > 0 && lines[k - 1].phrase === line.phrase;
      const at = k === 0 ? intro * (camera === "cut" ? 0.92 : 0.46) : same ? line.from - 0.24 : camera === "cut" ? line.from - hop * 0.6 : lines[k - 1].to + 0.02;
      return {
        at,
        over: same ? 0.52 : camera === "cut" ? 0 : k === 0 ? 0.95 : 0.64,
        // It never quite stands still: along the line, and closer.
        view: (now) => ({
          x: (follows ? start + (stop - start) * ease("smooth", (now - waits) / Math.max(0.1, line.to - waits)) : middle) + (creep(now - at, 0.012, drift) - drift / 3) * view,
          y: line.y + line.h / 2 + ((0.5 - level) * height) / scale,
          scale: scale * (1 + creep(now - at, 0.009, drift)),
        }),
      };
    });
    const camAt = follow({ ...whole, scale: whole.scale * (1 + (camera === "still" ? progress * 0.05 : seconds * 0.02)) }, shots, seconds);

    const fall = ramp(intro * 0.5, intro * 0.88, "smooth");
    const share = 1 - faint * fall;
    const pale = alpha(ink, share);
    /** Once the next phrase has begun, the last one steps back, on a cut at once. */
    const past = (phrase: number) => {
      const next = readings[phrase + 1];
      if (!next) return 0;
      return camera === "cut" ? Number(seconds >= next.from - hop * 0.6) : ramp(next.from - hop * 0.7, next.from + 0.25, "smooth");
    };
    const lit = mark === "selection" ? inkOn(palette, color) : mark === "marker" ? "#14120C" : ink;
    const lookOf = (i: number): CSSProperties | undefined => {
      const line = lines.findLast((l) => i >= l.first && i <= l.last && seconds > l.from);
      if (!line) return undefined;
      const { x, w } = boxes[i];
      const done = (head(line) - x) / Math.max(1, w);
      if (done <= 0) return undefined;
      const rest = past(line.phrase);
      if (mark === "selection" && rest >= 1) return undefined;
      if (done < 1) {
        // The word being read turns letter by letter, softly unless there is a hard edge behind it.
        const soft = mark === "selection" || mark === "marker" ? 0.5 : Math.min(60, (size * 70) / Math.max(1, w));
        const edgeAt = done * (100 + soft);
        return { color: "transparent", backgroundImage: `linear-gradient(90deg, ${lit} ${(edgeAt - soft).toFixed(2)}%, ${pale} ${edgeAt.toFixed(2)}%)`, WebkitBackgroundClip: "text", backgroundClip: "text" };
      }
      if (mark === "marker") return { color: lit };
      if (mark === "selection") return { color: `color-mix(in oklab, ${pale} ${(rest * 100).toFixed(1)}%, ${lit})` };
      return { color: alpha(ink, 1 - faint * 0.62 * rest) };
    };

    const shown = ease("smooth", (seconds - 0.03) / Math.max(0.1, intro * 0.5));
    const veil = shown < 1 ? `linear-gradient(180deg, #000 ${(shown * 140 - 40).toFixed(2)}%, transparent ${(shown * 140).toFixed(2)}%)` : undefined;
    const furniture = { page, headline, ink, share };
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ ...FRAME, background: light[paper ? "desk" : page === "web" ? "screen" : "ground"], opacity: cover * ramp(0, 0.16) }} />
        <div ref={ref} style={{ position: "absolute", left: 0, top: 0, width: sheet, color: pale, ...lookAt(camAt, width, height), ...(paper && { background: light.screen, boxShadow: `0 ${u(2)}px ${u(6)}px rgba(20,16,8,0.16), 0 ${u(30)}px ${u(90)}px rgba(20,16,8,0.22)`, opacity: ramp(0, 0.25) }) }}>
          <div style={{ padding: paper ? `${u(portrait ? 70 : 100)}px ${right}px ${u(portrait ? 80 : 120)}px ${edge}px` : undefined, maskImage: veil, WebkitMaskImage: veil }}>
            <PageHead {...furniture} name={name} handle={handle} image={image} color={color} />
            <div style={{ ...set.face(), fontSize: size, lineHeight: set.line }}>
              {paragraphs.map((line, p) => (
                <div key={p} style={{ display: "flex", marginTop: p === 0 ? 0 : size * set.gap }}>
                  {numbered ? <span style={{ flexShrink: 0, width: gutter, color: alpha(ink, 0.5 * share) }}>{p + 1}.</span> : null}
                  <div style={{ minWidth: 0, textWrap: "pretty" }}>{line.map((word, k) => [k > 0 ? " " : "", <span key={k} data-spot="" style={{ ...WORD, ...lookOf(starts[p] + k) }}>{word}</span>])}</div>
                </div>
              ))}
            </div>
            <PageFoot {...furniture} />
          </div>
          <span data-spot="" style={{ display: "block" }} />
          {mark === "words" ? null : lines.map((line, k) => {
            const long = head(line) - line.x;
            const rest = past(line.phrase);
            if (seconds <= line.from || long <= 0 || (mark === "selection" && rest >= 1)) return null;
            return <span key={k} style={{ position: "absolute", zIndex: -1, left: line.x, top: line.y + line.h / 2, width: long, boxSizing: "content-box", opacity: mark === "underline" ? 1 - rest * 0.55 : mark === "selection" ? 1 - rest : 1, ...markStyle(mark, paint, size) }} />;
          })}
          {beside.length > 0 ? (
            <svg style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, overflow: "visible" }} fill="none" stroke={paint} strokeWidth={u(2.6) / Math.max(1, camAt.scale)} strokeLinecap="round">
              {beside.map(({ path, when }, k) => { const t = ease("glide", (seconds - when) / 0.55); return t > 0 ? <path key={k} d={path} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - t} /> : null; })}
            </svg>
          ) : null}
          {beside.map(({ note, onLeft, x, y, when }, k) => (seconds > when ? (
            <span key={k} style={{ position: "absolute", top: y, ...(onLeft ? { right: sheet - x + hand * 0.28, textAlign: "right" } : { left: x + hand * 0.28 }), width: "max-content", maxWidth: wide, transform: "translateY(-56%)", ...typeface("instrument-serif", 400, true), fontSize: hand, lineHeight: 1, wordSpacing: "0.06em", color: ink, textWrap: "balance" }}>
              {note.split(/\s+/).map((word, w) => <span key={w} style={{ opacity: ease("ease_out", (seconds - when - 0.12 - w * 0.09) / 0.35) }}>{w > 0 ? " " : ""}{word}</span>)}
            </span>
          ) : null))}
        </div>
      </div>
    );
  },
});

/* ------------------------------------------------------------------ */

/** Four voices for one phrase, taken in turn. */
const VOICES: (() => CSSProperties)[] = [
  () => ({ ...typeface("geist", 400), letterSpacing: "-0.02em" }),
  () => ({ fontFamily: SERIF, fontWeight: 400, letterSpacing: "-0.015em" }),
  () => ({ ...typeface("geist-mono", 400), letterSpacing: "-0.05em" }),
  () => ({ ...typeface("inter-tight", 800), letterSpacing: "-0.03em" }),
];
/** What else stands on a page around one of its lines: how many lines away, how large, and whether it runs on or stops short. */
const PLACES: [away: number, size: number, long: boolean][][] = [
  [[-2, 1, true], [-1, 1, true], [1, 1, true], [2, 1, false]],
  [[-1.25, 0.62, false], [1, 1, false], [2.6, 0.62, true]],
  [[-3, 1, true], [-1.5, 1, true], [1.5, 1, true], [3, 1, true]],
  [[-1.9, 1.5, false], [1.3, 0.72, true], [2.1, 0.72, true], [2.9, 0.72, false]],
  [[-2.6, 0.62, false], [-1, 1, true], [1, 1, false]],
  [[-1.8, 1, false], [1, 1, true], [2, 1, true], [3, 1, true]],
];

const phraseMatch = define({
  name: "Same words, many places",
  category: "Reading",
  seconds: 4,
  layout: "fill",
  fields: {
    phrase: field.text("Words that stay", "tell me more", { max: 48 }),
    lines: field.list("Sentences they stand in", [
      "She leaned in and said tell me more about the year you stopped",
      "Say tell me more before you say anything clever",
      "The kindest thing a host can say is tell me more, and then nothing at all",
      "He wrote it on a card, tell me more, and kept it by the microphone",
      "Tell me more is not a question, it is a door left open",
      "My grandmother had one question, tell me more, and she asked it all day",
      "Notes: tell me more works better than why",
      "You do not need a list, you need tell me more and some patience",
    ], 12, "Sentence", 160),
    pace: field.number("Cuts a second", 3.5, 1, 8, 0.25),
    size: field.number("Size", 104, 40, 220, 2),
    mark: field.choice("Marked with", "none", [["none", "Nothing"], ["underline", "Underline"], ["selection", "Selection"], ["marker", "Marker pen"]]),
    color: field.color("Mark colour", "#E4532B"),
    mixed: field.toggle("Different type each time", false),
    settle: field.toggle("End on the words alone", true),
    mode: field.choice("Mode", "light", MODE),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ phrase, lines, pace, size, mark, color, mixed, settle, mode, cover }) => {
    const { seconds, length, exit, u, palette, portrait, width, height, textIn } = useGraphic();
    const ink = textIn(LIGHTS[mode].ink);
    const paint = tone(palette, color);
    const words = phrase.trim();
    const em = Math.min(u(size), (width * (portrait ? 0.84 : 0.8)) / Math.max(1, words.length * 0.5));
    const pitch = em * 1.5;
    // Every sentence is taken apart at the phrase. One that does not have it opens in the middle to let it in.
    const parts = lines.filter((line) => line.trim()).map((line): [string, string] => {
      const at = words ? line.toLowerCase().indexOf(words.toLowerCase()) : -1;
      if (at !== -1) return [line.slice(0, at), line.slice(at + words.length)];
      const all = line.trim().split(/\s+/);
      const half = Math.ceil(all.length / 2);
      return [`${all.slice(0, half).join(" ")} `, ` ${all.slice(half).join(" ")}`];
    });
    if (parts.length === 0) parts.push(["", ""]);
    const n = parts.length;

    const last = settle ? length - Math.min(1.7, length * 0.42) : length;
    const cuts = Math.max(1, Math.round(last * pace));
    const cut = Math.min(cuts - 1, Math.floor(seconds * pace));
    const [before, after] = parts[cut % n];
    const voice = VOICES[mixed ? cut % VOICES.length : 0]();
    const rest = settle ? 1 - ease("smooth", (seconds - last) / 0.5) : 1;
    const pale = (away: number) => alpha(ink, (mode === "light" ? 0.24 : 0.28) * (1 - Math.min(0.6, Math.abs(away) * 0.13)));

    // Whether the start of the sentence can be seen. If so, the lines around it start there as well.
    const indoors = before.length * em * 0.5 < (width - words.length * em * 0.5) / 2;
    const pieces = (side: 0 | 1) => parts.map((part) => part[side].replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, "")).filter(Boolean);
    const [openings, endings] = [pieces(0), pieces(1)];
    /** The end of one sentence and the start of another, which is what a line of running text looks like. */
    const filler = (away: number, long: boolean) => {
      const pick = Math.abs(cut * 5 + Math.round(away * 2) + 40);
      const from = (list: string[], k: number) => list[k % list.length] ?? words;
      if (!long) return from(endings, pick + 1).split(" ").slice(0, 3 + (pick % 3)).join(" ");
      return `${from(endings, pick + 1)}. ${from(openings, pick + 3)}`;
    };
    const layout = [...PLACES[(cut * 5) % PLACES.length], ...(portrait ? [-5, -4, 4, 5].map((away): [number, number, boolean] => [away, 1, hash(cut * 7 + away) > 0.35]) : [])];
    const row = { position: "absolute", whiteSpace: "pre", lineHeight: 1 } as const;
    const nearby = layout.map(([away, scale, long], k) => (
      <span key={k} style={{ ...row, left: indoors ? 0 : -em * (0.4 + hash(cut * 3 + k) * 5), top: away * pitch + (em * (1 - scale)) / 2, fontSize: em * scale, color: pale(away) }}>{filler(away, long)}</span>
    ));
    const lit = mark === "selection" ? inkOn(palette, color) : mark === "marker" ? "#14120C" : ink;
    const drawn = ease("glide", (seconds - 0.12) / 0.4);
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ ...FRAME, background: LIGHTS[mode].ground, opacity: cover }} />
        <div style={{ ...voice, position: "absolute", left: 0, right: 0, top: height / 2 - em / 2, height: em, fontSize: em, lineHeight: 1 }}>
          {indoors ? null : <div style={{ position: "absolute", left: 0, top: 0, opacity: rest }}>{nearby}</div>}
          {/* The two outer columns are always equally wide, so the phrase cannot move. */}
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)", whiteSpace: "pre", color: pale(0) }}>
            <span style={{ display: "flex", justifyContent: "flex-end", opacity: rest }}><span style={{ position: "relative", flexShrink: 0 }}>{before}{indoors ? nearby : null}</span></span>
            <span style={{ position: "relative", isolation: "isolate", color: mark === "none" || drawn > 0.5 ? lit : ink }}>
              {mark === "none" || !words ? null : <span style={{ position: "absolute", zIndex: -1, left: 0, top: "50%", width: `${(drawn * 100).toFixed(2)}%`, boxSizing: "content-box", ...markStyle(mark, paint, em) }} />}
              {words}
            </span>
            <span style={{ opacity: rest }}>{after}</span>
          </div>
        </div>
      </div>
    );
  },
});

/* ------------------------------------------------------------------ */

const LENS = "M10.500 3.500a7 7 0 1 0 0 14a7 7 0 0 0 0-14ZM15.600 15.600L21 21";
const ARROW = "M4.500 2.500L4.500 19L8.700 15.200L11.600 21.500L14.400 20.200L11.600 14.100L17.300 13.700Z";
const HAND = "M9.200 13.200V4.300a1.700 1.700 0 0 1 3.400 0V10a1.600 1.600 0 0 1 3.100 .4a1.600 1.600 0 0 1 3 .6a1.500 1.500 0 0 1 2.900 .6V15.500c0 3.700-2.300 6-6 6h-1.700c-2.300 0-3.700-.9-5-2.700L5.300 14.300a1.650 1.650 0 0 1 2.600-2Z";

const webSearch = define({
  name: "Search and open",
  category: "Reading",
  seconds: 5.5,
  layout: "fill",
  fields: {
    query: field.text("Search for", "how to ask better questions", { max: 80 }),
    engine: field.text("Name above the field", "everywhere", { max: 20 }),
    suggestions: field.list("Suggestions", ["how to ask for help", "how to ask better questions in an interview", "how to ask someone to be on a podcast", "how to start a conversation", "how to record two people"], 5, "Suggestion", 80),
    site: field.text("Site", "The Listening Desk", { max: 40 }),
    address: field.text("Address", "https://example.com/questions", { max: 60 }),
    title: field.text("Link", "Ask better questions by asking fewer of them", { long: true, max: 80 }),
    text: field.text("Text under it", "Most questions are statements with a hook at the end. Better questions are short, a little open, and followed by silence.", { long: true, max: 200 }),
    click: field.toggle("Clicks the link", true),
    close: field.number("How close", 1, 0.6, 1.6, 0.01, "×"),
    color: field.color("Link colour", "#1C46C9"),
    mode: field.choice("Mode", "light", MODE),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ query, engine, suggestions, site, address, title, text, click, close, color, mode, cover }) => {
    const { seconds, length, exit, u: base, palette, portrait, width, height, textIn } = useGraphic();
    const u = (px: number) => base(px * close);
    const light = LIGHTS[mode];
    const ink = textIn(light.ink);
    const soft = alpha(ink, 0.6);
    const line = alpha(ink, 0.13);
    const link = mode === "dark" ? bright(tone(palette, color), 0.74) : tone(palette, color);

    // Typed, looked at for a moment, sent. The answer is a cut away.
    const cut = Math.max(0.4, length * 0.45);
    const typed = query.slice(0, Math.round(query.length * clamp01((seconds - 0.25) / Math.max(0.1, cut - 0.95))));
    const sent = seconds > cut - 0.3;
    const now = seconds - cut;
    const sharedWith = (other: string) => { let k = 0; while (k < typed.length && typed[k].toLowerCase() === other[k]?.toLowerCase()) k++; return k; };
    const step = Math.ceil(typed.length / 4);
    const offered = suggestions.filter((other) => other.trim() && other.toLowerCase() !== typed.toLowerCase())
      .map((other, i) => ({ other, same: sharedWith(other), turn: hash(i * 13 + step * 3.7) }))
      .sort((a, b) => b.same - a.same || a.turn - b.turn);
    const open = ease("swift", typed.length === 0 ? 0 : (seconds - 0.25 - (cut - 1.2) / Math.max(1, query.length)) / 0.35);

    const sans = typeface("geist", 400);
    const oneLine = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;
    const icon = (path: string, size: number) => <svg viewBox="0 0 24 24" style={{ width: u(size), height: u(size), flexShrink: 0 }} fill="none" stroke={soft} strokeWidth={2} strokeLinecap="round"><path d={path} /></svg>;
    const left = width * (portrait ? 0.08 : 0.21);
    const asking = (
      <div style={{ position: "absolute", left, top: height * (portrait ? 0.4 : 0.42), width: u(portrait ? 1700 : 2100), transformOrigin: "0 0", transform: `scale(${(1 + seconds * 0.012).toFixed(5)})` }}>
        <div style={{ position: "absolute", bottom: "100%", left: 0, width: width - left - u(portrait ? 60 : 110), paddingBottom: u(56), textAlign: "center", ...typeface("bricolage", 700), fontSize: Math.min(u(portrait ? 170 : 190), (width - left) / Math.max(1, engine.length * 0.56)), lineHeight: 1, letterSpacing: "-0.055em", color: ink, whiteSpace: "nowrap" }}>{engine}</div>
        <div style={{ borderRadius: u(76), background: mode === "light" ? "#FFFFFF" : "#1D1E20", boxShadow: `0 0 0 ${u(2)}px ${line}, 0 ${u(14)}px ${u(60)}px rgba(0,0,0,${mode === "light" ? 0.1 : 0.5})`, overflow: "hidden", ...sans, letterSpacing: "-0.01em", color: ink }}>
          <div style={{ display: "flex", alignItems: "center", gap: u(36), height: u(152), padding: `0 ${u(54)}px`, fontSize: u(66) }}>
            {icon(LENS, 58)}
            {/* What does not fit moves out at the front, as it does in a real field. */}
            <div style={{ display: "flex", justifyContent: "flex-end", overflow: "hidden", width: Math.max(u(200), width - left - u(portrait ? 200 : 260)) }}>
              <span style={{ display: "flex", alignItems: "center", flexShrink: 0, marginRight: "auto", whiteSpace: "pre" }}>{typed}<span style={{ width: Math.max(1, u(4)), height: u(74), marginLeft: u(4), background: ink, opacity: typed.length < query.length || seconds % 1 < 0.5 ? 1 : 0 }} /></span>
            </div>
          </div>
          <div style={{ height: u(22 + (offered.length + 1) * 112) * clamp01(open), overflow: "hidden", fontSize: u(56) }}>
            <div style={{ display: "flex", alignItems: "center", gap: u(40), height: u(112), padding: `0 ${u(56)}px`, borderTop: `${u(2)}px solid ${line}`, background: alpha(ink, sent ? 0.1 : 0.045), whiteSpace: "pre" }}>{icon(LENS, 50)}<span>{typed.trimEnd()}<span style={{ color: soft }}>{engine ? ` – ${engine}` : ""}</span></span></div>
            {offered.map(({ other, same }, i) => <div key={i} style={{ display: "flex", alignItems: "center", gap: u(40), height: u(112), padding: `0 ${u(56)}px`, whiteSpace: "pre" }}>{icon(LENS, 50)}<span>{other.slice(0, same)}<span style={typeface("geist", 600)}>{other.slice(same)}</span></span></div>)}
          </div>
        </div>
      </div>
    );

    const arrives = ease("glide", (now - 0.2) / 0.8);
    const over = now > 0.82;
    const clicked = click ? now - 1.25 : -1;
    const press = clicked > -0.1 ? Math.exp(-(((clicked - 0.03) * 13) ** 2)) : 0;
    const push = click ? ease("glide", (clicked - 0.05) / 1.1) * (portrait ? 0.07 : 0.15) : 0;
    const wanted = new Set(query.split(/\s+/).map(bare).filter((word) => word.length > 2));
    const found = (
      <div style={{ position: "absolute", left, top: height * (portrait ? 0.3 : 0.27) - base((close - 1) * 260), width: Math.max(u(400), Math.min(u(1380), width - left - base(96))), transformOrigin: "46% 24%", transform: `scale(${(1 + push + Math.max(0, now) * 0.012).toFixed(5)})`, ...sans, color: ink }}>
        <div style={{ display: "flex", alignItems: "center", gap: u(28) }}>
          <Round name={site} paint={tone(palette, color)} letter={inkOn(palette, color)} size={u(104)} />
          <div style={{ minWidth: 0 }}><div style={{ fontSize: u(44), lineHeight: 1.2 }}>{site}</div><div style={{ color: soft, fontSize: u(35), lineHeight: 1.3, ...oneLine }}>{address}</div></div>
        </div>
        <div style={{ position: "relative", marginTop: u(34), width: "fit-content", textWrap: "balance" }}>
          <span style={{ ...typeface("geist", 500), color: link, fontSize: u(portrait ? 92 : 104), lineHeight: 1.12, letterSpacing: "-0.035em", textDecorationLine: over ? "underline" : "none", textDecorationThickness: "0.055em", textUnderlineOffset: "0.13em" }}>{title}</span>
          {arrives > 0 ? (
            <span style={{ position: "absolute", left: `min(${u(250)}px, 60%)`, bottom: u(34), transform: `translate(${base((1 - arrives) * 620).toFixed(2)}px, ${base((1 - arrives) ** 1.4 * 460).toFixed(2)}px)` }}>
              {clicked > 0 && clicked < 0.6 ? <span style={{ position: "absolute", left: 0, top: 0, width: u(150), height: u(150), margin: `${u(-75)}px 0 0 ${u(-75)}px`, borderRadius: "50%", border: `${u(7)}px solid ${link}`, opacity: 1 - clicked / 0.6, transform: `scale(${(0.25 + ease("swift", clicked / 0.6) * 0.75).toFixed(4)})` }} /> : null}
              <svg viewBox="0 0 24 24" style={{ position: "absolute", left: 0, top: 0, width: u(110), height: u(110), marginLeft: u(over ? -50 : -20), marginTop: u(over ? -14 : -11), maxWidth: "none", overflow: "visible", transformOrigin: over ? "45% 12%" : "19% 10%", transform: `scale(${(1 - press * 0.14).toFixed(4)})`, filter: `drop-shadow(0 ${u(5)}px ${u(7)}px rgba(0,0,0,0.28))` }}><path d={over ? HAND : ARROW} fill={over ? "#FFFFFF" : "#101010"} stroke={over ? "#101010" : "#FFFFFF"} strokeWidth={1.5} strokeLinejoin="round" /></svg>
            </span>
          ) : null}
        </div>
        <div style={{ marginTop: u(28), color: soft, fontSize: u(46), lineHeight: 1.45 }}>{text.split(/(\s+)/).map((word, i) => (wanted.has(bare(word)) ? <span key={i} style={{ ...typeface("geist", 600), color: ink }}>{word}</span> : word))}</div>
        <div style={{ display: "grid", gap: u(36), marginTop: u(84), paddingTop: u(64), borderTop: `${u(2)}px solid ${line}`, color: alpha(ink, 0.42), fontSize: u(46), lineHeight: 1.2 }}>
          {suggestions.filter((other) => other.trim()).slice(0, 3).map((other, i) => <div key={i} style={{ display: "flex", alignItems: "center", gap: u(30), minWidth: 0 }}>{icon(LENS, 46)}<span style={oneLine}>{other}</span></div>)}
        </div>
      </div>
    );
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ ...FRAME, background: light.screen, opacity: cover * ease("ease_out", seconds / 0.12) }} />
        {now < 0 ? asking : found}
      </div>
    );
  },
});

/* ------------------------------------------------------------------ */

const THUMB = "M7.500 10.500V20.500H4.300a1.300 1.300 0 0 1-1.300-1.300V11.800a1.300 1.300 0 0 1 1.300-1.300ZM7.500 10.500L11.400 3.200a2.300 2.300 0 0 1 2.600 2.900L13.400 9.200H19a2 2 0 0 1 2 2.400L19.600 18.900a2 2 0 0 1-2 1.600H7.500";
/** Everybody else's colour: the same family, but quieter. */
const othersNext = (paint: string, i: number) => mix(hue(paint, 40 + i * 53), "#77756F", 0.42);
/** How long ago something was said, short enough to need no translation. */
const AGO = ["3h", "1d", "5h", "2d", "4d", "8h", "1w", "6d", "2w", "3d"];

interface Said {
  name: string;
  text: string;
}
interface Comments {
  said: Said[];
  /** The one it is all about. */
  chosen: number;
  em: number;
  column: number;
  likes: boolean;
  color: string;
  ink: string;
}
function Comment({ said, i, chosen, em, likes, color, ink }: Comments & { i: number }) {
  const { palette } = useGraphic();
  const { name, text } = said[i];
  const soft = alpha(ink, 0.55);
  const icon = (style: CSSProperties) => <svg viewBox="0 0 24 24" style={{ width: em * 0.86, ...style }} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round"><path d={THUMB} /></svg>;
  return (
    <div style={{ display: "flex", gap: em * 0.62, color: ink, ...typeface("geist", 400) }}>
      <Round name={name || text} size={em * 1.95} {...(i === chosen ? { paint: tone(palette, color), letter: inkOn(palette, color) } : { paint: othersNext(tone(palette, color), i) })} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: em * 0.36, fontSize: em * 0.74, lineHeight: 1.25 }}>
          {name ? <span style={typeface("geist", 600)}>{name}</span> : null}
          <span style={{ color: soft, fontSize: "0.92em" }}>{AGO[i % AGO.length]}</span>
        </div>
        <div style={{ fontSize: em, lineHeight: 1.36, letterSpacing: "-0.012em", marginTop: em * 0.12, textWrap: "pretty" }}>{text}</div>
        {likes ? <div style={{ display: "flex", alignItems: "center", gap: em * 0.28, marginTop: em * 0.32, color: soft, fontSize: em * 0.68, lineHeight: 1.2 }}>{icon({})}{Math.round(6 + hash(i * 9 + 2) ** 2 * 640)}{icon({ marginLeft: em * 0.4, transform: "scaleY(-1)" })}</div> : null}
      </div>
    </div>
  );
}

/** One long column that comes up fast and slows down until the chosen comment stands in the middle. */
function Rolling(props: Comments) {
  const { said, chosen, em, column, likes } = props;
  const { seconds, length, fonts, portrait, width, height } = useGraphic();
  const n = said.length;
  const gap = em * 1.15;
  // The list is repeated until it is longer than the frame. Then it can roll round without an end.
  const guess = said.map(({ text }) => em * (2.9 + Math.ceil((text.length * 0.5 * em) / (column - em * 2.7)) * 1.36 + (likes ? 1.15 : 0)));
  const rounds = Math.min(Math.ceil(26 / n), Math.ceil((height * 1.2 + Math.max(...guess)) / guess.reduce((a, b) => a + b, 0)));
  const rows = Array.from({ length: n * rounds }, (_, i) => i);
  const [ref, boxes] = useSpots([JSON.stringify(said), rounds, em, column, likes, fonts.heading].join("|"), () => {
    const tops = rows.map((i) => rows.slice(0, i).reduce((sum, before) => sum + guess[before % n], 0));
    return [...rows.map((i) => ({ x: 0, y: tops[i], w: column, h: guess[i % n] - gap })), { x: 0, y: guess.reduce((a, b) => a + b, 0) * rounds, w: 0, h: 0 }];
  });
  const loop = Math.max(1, boxes[rows.length].y);

  const rolls = Math.min(2.7, length * 0.46);
  const way = (1 - clamp01(seconds / rolls)) ** 2.7 * height * 2.6;
  const settled = ease("swift", (seconds - rolls + 0.25) / 0.8);
  const target = chosen + n * Math.floor(rounds / 2);
  const middle = boxes[target].y + boxes[target].h / 2;
  const grown = 1 + ((portrait ? 1.05 : 1.2) * (1 + Math.max(0, seconds - rolls) * 0.008) - 1) * settled;
  return (
    <div ref={ref} style={{ position: "absolute", left: (width - column) / 2, top: 0, width: column }}>
      {rows.map((i) => {
        const { y, h } = boxes[i];
        const own = i === target;
        // Whatever has left at the top comes in again at the bottom.
        const from = -h - gap;
        const at = ((((y - middle + height / 2 + way - from) % loop) + loop) % loop) + from;
        return <div key={i} data-spot="" style={{ marginBottom: gap, visibility: at > height ? "hidden" : undefined, opacity: own ? 1 : 1 - settled * 0.82, transform: `translateY(${(at - y).toFixed(2)}px)${own ? ` scale(${grown.toFixed(5)})` : ""}` }}><Comment {...props} i={i % n} /></div>;
      })}
      <span data-spot="" style={{ display: "block" }} />
    </div>
  );
}

/** Each comment alone in the middle, cut hard from one to the next, up to the chosen one. */
function OneByOne(props: Comments) {
  const { said, chosen, em, column } = props;
  const { seconds, length, portrait } = useGraphic();
  // The last one stays longest.
  const each = length / (chosen + 1.7);
  const now = Math.min(chosen, Math.floor(seconds / each));
  // As wide as the longest of them needs, so that all begin at the same place.
  const longest = Math.max(...said.slice(0, chosen + 1).map(({ text }) => text.length));
  return (
    <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
      <div style={{ width: Math.min(column, em * (3 + longest * 0.5)), transform: `scale(${((portrait ? 1.02 : 1.25) * (1 + (seconds - now * each) * 0.018)).toFixed(5)})` }}><Comment {...props} i={now} /></div>
    </div>
  );
}

const commentStream = define({
  name: "Comments rolling by",
  category: "Reading",
  seconds: 6,
  layout: "fill",
  fields: {
    comments: field.list("Comments, as “name: text”", [
      "Nadia: Listened to this twice on the same walk.",
      "Tom: The pause at minute twelve says more than the answer does.",
      "Ines: Please never cut the silences.",
      "Karim: My father and I talk about these every Sunday now. We never used to talk.",
      "June: I came for the guest and stayed for the questions.",
      "Olu: Wrote down three things. Did one of them.",
      "Petra: This is how people should talk to each other. Slowly, and one at a time.",
      "Sam: More like this, and longer.",
    ], 14, "Comment", 200),
    stop: field.number("Stops at", 5, 1, 14, 1),
    style: field.choice("Shown", "stream", [["stream", "Rolling by"], ["single", "One at a time"]]),
    likes: field.toggle("Thumbs and numbers", true),
    size: field.number("Text size", 44, 24, 80, 1),
    color: field.color("Colour of the chosen one", "#E4532B"),
    mode: field.choice("Mode", "light", MODE),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ comments, stop, style, likes, size, color, mode, cover }) => {
    const { seconds, exit, u, portrait, width, textIn } = useGraphic();
    const said = comments.filter((line) => line.trim()).map((line): Said => { const [name, text] = halves(line, ":"); return text ? { name, text } : { name: "", text: name }; });
    // Alone in a tall frame, a comment has to be larger to be more than a stamp.
    const em = u(size) * (portrait ? (style === "single" ? 1.4 : 1.1) : 1);
    const props = { said, chosen: Math.min(stop, said.length) - 1, em, column: Math.min(width * (portrait ? 0.86 : 0.66), em * 27), likes, color, ink: textIn(LIGHTS[mode].ink) };
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ ...FRAME, background: LIGHTS[mode].ground, opacity: cover * ease("ease_out", seconds / 0.12) }} />
        {said.length === 0 ? null : style === "single" ? <OneByOne {...props} /> : <Rolling {...props} />}
      </div>
    );
  },
});

/* ------------------------------------------------------------------ */

/** Where posts land, as shares of the frame from its middle, and how large they are. The one it goes in on comes last, near the middle. */
const SLOTS: Record<"wide" | "tall", [x: number, y: number, size: number][]> = {
  wide: [[-0.24, -0.25, 0.94], [0.25, 0.2, 1.06], [0.2, -0.29, 0.88], [-0.27, 0.27, 1.02], [-0.02, 0.35, 0.84], [0.3, -0.05, 0.92], [-0.31, 0.02, 0.86]],
  tall: [[-0.14, -0.33, 0.94], [0.16, 0.14, 1.04], [0.2, -0.2, 0.86], [-0.16, 0.3, 1], [0.14, 0.4, 0.82], [0.24, -0.03, 0.84], [-0.24, -0.1, 0.8]],
};
const LAST = { wide: [0.02, 0.02, 1.12], tall: [0, 0.02, 1.02] } as const;

const postStack = define({
  name: "Posts piling up",
  category: "Reading",
  seconds: 5,
  layout: "fill",
  fields: {
    posts: field.list("Posts, as “name: text”", [
      "Nadia: Nobody tells you that making a show is mostly listening.",
      "Tom: Recorded for two hours. Kept nine minutes. Worth it.",
      "Karim: The microphone was off. We did it again and it was better.",
      "June: Ask the second question. The first one is only the door.",
      "Ines: I cut the ums and leave in the laughter.",
      "Olu: Episode one is always bad. Put it out anyway.",
      "Petra: He cried. We kept the tape running and said nothing.",
      "Sam: You do not need a better camera. You need a better reason to press record.",
    ], 8, "Post", 200),
    focus: field.number("Goes in on", 4, 1, 8, 1),
    gap: field.number("Time between", 0.17, 0.05, 0.6, 0.01, "s"),
    close: field.number("How close", 1.9, 1, 3, 0.05, "×"),
    mode: field.choice("Mode", "dark", [["dark", "Dark"], ["light", "Light"]]),
    ground: field.color("Ground", "#0A0A0B"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ posts, focus, gap, close, mode, ground, cover }) => {
    const { seconds, length, exit, u, palette, portrait, width, height, textIn, ramp } = useGraphic();
    const ink = textIn(LIGHTS[mode].ink);
    const soft = alpha(ink, 0.55);
    const list = posts.filter((line) => line.trim()).map((line, i) => { const [name, text] = halves(line, ":"); return text ? { name, text, i } : { name: "", text: name, i }; });
    // The one that matters is kept for the end, so nothing lies on top of it.
    const chosen = list[Math.min(focus, list.length) - 1];
    const pile = [...list.filter((post) => post !== chosen), ...(chosen ? [chosen] : [])];
    const n = pile.length;
    const each = Math.min(gap, (length * 0.42) / Math.max(1, n));
    const starts = (k: number) => 0.06 + k * each;

    const kind = portrait ? "tall" : "wide";
    const card = u(portrait ? 740 : 720);
    const place = (k: number) => (k === n - 1 ? LAST[kind] : SLOTS[kind][k]);
    const [lx, ly, ls] = LAST[kind];
    // In it goes, once the last one has landed and been seen.
    const into = ease("glide", (seconds - starts(n - 1) - 0.62) / 0.95);
    const near = Math.min(close, (width * 0.9) / (card * ls));
    const whole: View = { x: 0, y: 0, scale: 1 + seconds * 0.012 };
    const view = between(whole, { x: lx * width, y: ly * height, scale: near * (1 + Math.max(0, seconds - starts(n - 1) - 0.6) * 0.012) }, into);
    const dark = mode === "dark";
    const post = (k: number) => {
      const { name, text, i } = pile[k];
      const t = seconds - starts(k);
      if (t < 0) return null;
      const [x, y, scale] = place(k);
      const land = ease("swift", t / 0.42);
      // Each one that lands pushes those under it a little out of its way.
      let [dx, dy] = [0, u(-40) * (1 - land)];
      for (let over = k + 1; over < n; over++) {
        const since = seconds - starts(over) - 0.08;
        if (since <= 0) break;
        const [ox, oy] = place(over);
        const kick = (Math.sin(Math.min(1, since / 0.12) * (Math.PI / 2)) * Math.exp(-since * 7) * u(16)) / (Math.hypot(x - ox, y - oy) || 1);
        dx += (x - ox) * kick;
        dy += (y - oy) * kick;
      }
      return (
        <div key={i} style={{ position: "absolute", left: x * width - card / 2, top: y * height, width: card, boxSizing: "border-box", padding: `${u(36)}px ${u(40)}px ${u(32)}px`, borderRadius: u(30), background: dark ? "#1A1B1D" : "#FFFFFF", boxShadow: `0 0 0 ${u(1.5)}px ${dark ? "rgba(255,255,255,0.13)" : "rgba(20,16,8,0.09)"}, 0 ${u(24 + (1 - land) * 60)}px ${u(70 + (1 - land) * 50)}px rgba(0,0,0,${dark ? 0.6 : 0.24})`, color: ink, ...typeface("geist", 400), opacity: clamp01(t / 0.1), transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) translateY(-50%) scale(${(scale * (1.22 - land * 0.22)).toFixed(4)})` }}>
          <div style={{ display: "flex", alignItems: "center", gap: u(18) }}>
            <Round name={name || text} paint={othersNext(palette.accent, i)} size={u(76)} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ ...typeface("geist", 600), fontSize: u(32), lineHeight: 1.2 }}>{name}</div>
              <div style={{ color: soft, fontSize: u(26), lineHeight: 1.25 }}>{name ? `@${bare(name)}` : ""}</div>
            </div>
            <span style={{ color: soft, fontSize: u(26) }}>{AGO[i % AGO.length]}</span>
          </div>
          <div style={{ marginTop: u(22), fontSize: u(38), lineHeight: 1.36, letterSpacing: "-0.012em", textWrap: "pretty" }}>{text}</div>
          <div style={{ display: "flex", gap: u(76), marginTop: u(26) }}>
            {ICONS.map((path) => <svg key={path} viewBox="0 0 24 24" style={{ width: u(32) }} fill="none" stroke={soft} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>)}
          </div>
        </div>
      );
    };
    const seen = { position: "absolute", left: 0, top: 0, ...lookAt(view, width, height) } as const;
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ ...FRAME, background: tone(palette, ground), opacity: cover * ramp(0, 0.12) }} />
        {/* The pile fades as one, so no words show through others. */}
        <div style={{ ...seen, opacity: 1 - into * 0.8 }}>{pile.slice(0, -1).map((_, k) => post(k))}</div>
        <div style={seen}>{n > 0 ? post(n - 1) : null}</div>
      </div>
    );
  },
});

/* ------------------------------------------------------------------ */

/** Roughly how wide a word is in the boldest, tightest type, in letter sizes. */
const breadth = (word: string) => [...word].reduce((sum, letter) => sum + (/[ijlI.,:;'’|!]/.test(letter) ? 0.25 : /[ftr–-]/.test(letter) ? 0.34 : /[mwMW]/.test(letter) ? 0.84 : /\p{Lu}/u.test(letter) ? 0.65 : 0.54), 0);
/** Breaks words into even lines, as many of them as let the type be largest in a space. */
function fillWith(text: string, width: number, height: number): { lines: string[]; em: number } {
  const words = text.split(/\s+/).filter(Boolean);
  const wide = words.map(breadth);
  const across = (from: number, to: number) => wide.slice(from, to).reduce((sum, w) => sum + w + 0.28, -0.28);
  let best: { lines: string[]; em: number } = { lines: [], em: 0 };
  // For the first word, the first two and so on: where the evenest lines would begin. One more line each time round.
  let ways = words.map((_, i) => ({ cost: across(0, i + 1) ** 2, begins: [0] }));
  for (let count = 1; count <= words.length; count++) {
    const { begins } = ways[words.length - 1];
    const longest = Math.max(...begins.map((from, k) => across(from, begins[k + 1] ?? words.length)));
    const em = Math.min(width / longest, height / (count * 0.86 + 0.12));
    if (em > best.em * 1.02) best = { lines: begins.map((from, k) => words.slice(from, begins[k + 1]).join(" ")), em };
    ways = words.map((_, i) => ways.slice(0, i).reduce((least, way, k) => {
      const cost = way.cost + across(k + 1, i + 1) ** 2;
      return cost < least.cost ? { cost, begins: [...way.begins, k + 1] } : least;
    }, { cost: Number.MAX_VALUE, begins: [0] }));
  }
  return best;
}
/** Hard cuts never show the same crop twice in a row. */
const CROPS = [1, 1.2, 0.9, 1.34, 1.08];

const headlineCuts = define({
  name: "Headlines, one after another",
  category: "Reading",
  seconds: 4,
  layout: "fill",
  fields: {
    headlines: field.list("Headlines, as “headline | small line”", [
      "I asked fifty strangers the same question | Kitchen recordings, 48K views",
      "What two seconds of silence can do | The slow interview, 112K views",
      "We recorded in a stairwell and kept it | Long answers only, 9K views",
      "The interview that went wrong, and why we still put it out | Kitchen recordings, 230K views",
      "How to sound calm when you are not | Questions at noon, 71K views",
      "The question I was afraid to ask my father | The slow interview, 88K views",
      "Two hours with someone who never says yes | Long answers only, 36K views",
      "Nobody listens to the end, so we moved the end | Questions at noon, 64K views",
    ], 12, "Headline", 160),
    style: field.choice("Shown as", "videos", [["videos", "Video list"], ["papers", "Newspapers"], ["loud", "Loud"]]),
    pace: field.number("Seconds each", 0.4, 0.2, 2, 0.05, "s"),
    pictures: field.pictures("Pictures for the video list", 8),
    size: field.number("Size", 1, 0.6, 1.6, 0.05, "×"),
    color: field.color("Colour", "#E4532B"),
    mode: field.choice("Mode", "light", MODE),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ headlines, style, pace, pictures, size, color, mode, cover }) => {
    const { seconds, exit, u: base, palette, portrait, width, height, textIn } = useGraphic();
    const list = headlines.filter((line) => line.trim()).map((line) => halves(line, "|"));
    const cut = Math.floor(seconds / pace + 0.0001);
    const since = seconds - cut * pace;
    const [headline, small] = list[cut % Math.max(1, list.length)] ?? ["", ""];
    const crop = CROPS[cut % CROPS.length];
    const u = (px: number) => base(px * size * crop);
    const light = LIGHTS[mode];
    const ink = textIn(light.ink);
    const soft = alpha(ink, 0.6);
    const paint = tone(palette, color);
    // Five colours that belong together, then round again.
    const own = hue(paint, (cut % 5) * 47);
    // One creeps sideways, the next one closer.
    const moves = cut % 2 ? `translateX(${base(-since * 42).toFixed(2)}px)` : `scale(${(1 + since * 0.05).toFixed(5)})`;

    let ground: string = light.screen;
    let page = null;
    if (style === "videos") {
      const [name, detail] = halves(small, ",");
      const left = base(portrait ? 54 : 110);
      const row = height * (portrait ? 0.45 : 0.4);
      page = (
        <>
          <div style={{ position: "absolute", left, top: 0, width: u(portrait ? 1500 : 2300), height: row, overflow: "hidden", borderRadius: `0 0 ${u(48)}px ${u(48)}px` }}>
            {/* Every picture stays loaded, so none of them is late for its cut. */}
            {(pictures.length > 0 ? pictures : [""]).map((src, i) => (i === cut % Math.max(1, pictures.length) || (src && !isClip(src)) ? <div key={i} style={{ position: "absolute", inset: 0, opacity: i === cut % Math.max(1, pictures.length) ? 1 : 0 }}><Art src={src} colors={[own, hue(paint, (cut % 5) * 47 + 40), hue(paint, (cut % 5) * 47 + 90)]} seed={cut + 3} style={{ objectPosition: "50% 38%" }} /></div> : null))}
          </div>
          <div style={{ position: "absolute", left, top: row + u(48), display: "flex", gap: u(40) }}>
            <Round name={name || headline} paint={othersNext(paint, cut)} size={u(portrait ? 124 : 148)} />
            <div style={{ width: portrait ? width - left - u(200) : undefined, whiteSpace: portrait ? undefined : "nowrap" }}>
              <div style={{ ...typeface("inter-tight", 700), fontSize: u(portrait ? 82 : 106), lineHeight: 1.12, letterSpacing: "-0.018em", color: ink }}>{headline}</div>
              <div style={{ ...typeface("inter-tight", 400), fontSize: u(portrait ? 48 : 56), lineHeight: 1.36, color: soft, marginTop: u(20) }}>{name}{detail ? <><br />{detail}</> : null}</div>
            </div>
          </div>
        </>
      );
    } else if (style === "papers") {
      ground = mode === "light" ? "#EFEADF" : "#141311";
      const flip = cut % 3 === 1;
      const rule = `${Math.max(1, base(2.5))}px solid ${alpha(ink, 0.35)}`;
      const bars = Array.from({ length: portrait ? 9 : 15 }, (_, i) => (i % 6 === 5 ? 0.56 : 0.93 + hash(cut * 7 + i) * 0.07));
      const column = <div style={{ flexShrink: 0, width: portrait ? "auto" : u(430), display: "grid", alignContent: "start", gap: u(30), padding: portrait ? `${u(60)}px 0 0` : `${u(16)}px ${u(44)}px`, ...(portrait ? { borderTop: rule } : flip ? { borderRight: rule } : { borderLeft: rule }) }}>{bars.map((w, i) => <span key={i} style={{ height: u(20), width: `${(w * 100).toFixed(1)}%`, background: alpha(ink, 0.17) }} />)}</div>;
      page = (
        <div style={{ position: "absolute", left: portrait ? base(56) : base(flip ? -260 : 120), right: portrait ? base(56) : undefined, top: height * (portrait ? 0.2 : [0.12, 0.2, 0.06][cut % 3]), display: "flex", flexDirection: portrait ? "column" : flip ? "row-reverse" : "row", gap: u(56) }}>
          <div style={{ width: portrait ? undefined : u(1330), flexShrink: 0 }}>
            <div style={{ height: u(18), background: ink }} />
            {small ? <div style={{ ...typeface("geist", 600), fontSize: u(42), lineHeight: 1.2, color: paint, padding: `${u(22)}px 0`, borderBottom: rule }}>{small}</div> : null}
            <div style={{ ...typeface("playfair", 800), fontSize: u(portrait ? 142 : 176), lineHeight: 0.98, letterSpacing: "-0.035em", color: ink, marginTop: u(36), textWrap: "balance" }}>{headline}</div>
          </div>
          {column}
        </div>
      );
    } else {
      ground = mode === "light" ? own : light.ground;
      const { lines, em } = fillWith(headline, width * 0.93, height * 0.96);
      page = <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", ...typeface("inter-tight", 900), fontSize: em * size, lineHeight: 0.86, letterSpacing: "-0.045em", wordSpacing: "0.08em", whiteSpace: "nowrap", paddingBottom: "0.07em", color: textIn(mode === "light" ? inkOn(palette, color) : own) }}>{lines.map((line, i) => <span key={i} style={{ paddingRight: "0.045em" }}>{line}</span>)}</div>;
    }
    return (
      <div style={{ ...FRAME, opacity: 1 - exit }}>
        <div style={{ ...FRAME, background: ground, opacity: cover }} />
        <div style={{ position: "absolute", inset: 0, transformOrigin: style === "videos" ? "20% 60%" : "50% 50%", transform: moves }}>{page}</div>
      </div>
    );
  },
});

export const GRAPHICS: Record<string, GraphicDef> = {
  read_along: readAlong, phrase_match: phraseMatch, web_search: webSearch, comment_stream: commentStream, post_stack: postStack, headline_cuts: headlineCuts,
};

export const OFFERS: Offers = [
  ["read_along"],
  ["read_along", {
    name: "Read an article",
    params: {
      page: "article", name: "The Evening Page", handle: "Words from the night desk", headline: "Why the best talks start with nothing to say",
      text: "Put two people at a table, give them an hour and no plan, and something odd happens. The first ten minutes are small talk. Then one of them says a thing they did not mean to say, and the whole room changes.\nYou cannot write that moment down in advance. You can only leave space for it, and be there when it comes.",
      read: ["something odd happens", "one of them says a thing they did not mean to say", "leave space for it"], mark: "marker", color: "#FFE14D",
    },
  }],
  ["read_along", {
    name: "Select on a web page",
    params: {
      page: "web", name: "Recording at home", handle: "example.com/recording-at-home", headline: "Before you press record",
      text: "Most rooms are louder than you think. Hard walls throw your voice back a moment later, and a microphone hears both. Soft things help: curtains, a sofa, a shelf full of books.\nSit close, about a hand away, and speak past the microphone instead of into it. Then listen to one minute before you record sixty.",
      read: ["a microphone hears both", "curtains, a sofa, a shelf full of books", "speak past the microphone"], mark: "selection", color: "#2F62D6", camera: "cut", faint: 0.55,
    },
  }],
  ["read_along", {
    name: "Read a contract",
    params: {
      page: "paper", name: "Your studio", handle: "Page 2 of 4", headline: "Guest agreement",
      text: "The guest keeps the rights to everything they say.\nThe show may cut the recording for length, but it may not change what was meant.\nEither side can ask for a part to be left out until the day before it goes out.\nIf the two do not agree, they talk first and write letters later.",
      read: ["The guest keeps the rights", "The show may cut the recording for length", "until the day before it goes out"], notes: ["The guest = that is you", "The show = that is us", "the day before = the last chance"], color: "#C8372A",
    },
  }],
  ["phrase_match"],
  ["phrase_match", { name: "Same words, other type", params: { mixed: true, mode: "dark", mark: "selection", color: "#2F62D6" } }],
  ["phrase_match", { name: "Same words, marked", params: { mark: "marker", color: "#FFE14D", pace: 2.5 } }],
  ["web_search"],
  ["comment_stream"],
  ["comment_stream", { name: "Comments, one at a time", params: { style: "single", stop: 4 } }],
  ["post_stack"],
  ["post_stack", { name: "Posts piling up, light", params: { mode: "light", ground: "#E8E8E0" } }],
  ["headline_cuts"],
  ["headline_cuts", { name: "Newspaper cuttings", params: { style: "papers", pace: 0.5, headlines: ["The café that asks you to stay longer | Weekend", "A small town learns to argue well | Page three", "Everyone is recording. Who is listening? | Opinion", "The last letter writer opens a school | Culture", "An old radio finds a new room | Local"] } }],
  ["headline_cuts", { name: "Loud words", params: { style: "loud", headlines: ["Say less", "Ask again", "Then wait", "Now listen", "Keep going"] } }],
];
