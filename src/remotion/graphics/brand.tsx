import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Img } from "remotion";
import { ease } from "../../lib/edl/animate";
import { define, field, type GraphicDef, type Offers } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useChapters, useGraphic } from "./kit";
import { Art, mix } from "./material";
import { around, type Box } from "./measure";

/** What makes videos of one show look like they belong together: the logo, the opening, the ending. */

const FRAME = { position: "absolute", inset: 0, overflow: "hidden" } as const;
const FILL = { position: "absolute", inset: 0 } as const;
/** Trims lines to their capitals, so that words stand exactly in the middle of what is beside them. */
const CAPITALS = { textBox: "trim-both cap alphabetic" } as const;
const between = (from: number, to: number, share: number) => from + (to - from) * share;

/** Breaks a line into rows of about the same length, so that a box around them is no wider than the words. */
function rows(text: string, count: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const most = Math.max(1, count);
  const pack = (room: number) => words.reduce<string[]>((done, word) => {
    const last = done[done.length - 1];
    return last !== undefined && last.length + word.length < room ? [...done.slice(0, -1), `${last} ${word}`] : [...done, word];
  }, []);
  let room = Math.ceil(text.length / most);
  while (pack(room).length > most) room++;
  return pack(room);
}

/**
 * Where the parts marked `data-spot` stand on a page, in its own pixels. Read again on every picture and
 * whenever one of them changes size, because somebody's logo and the typeface can both arrive after the
 * page was first drawn. Until then, and on a server, `guess` stands in.
 */
function useSpots(guess: () => Box[]): [RefObject<HTMLDivElement | null>, Box[]] {
  const page = useRef<HTMLDivElement>(null);
  // Kept as text, so finding the same places again changes nothing.
  const [found, setFound] = useState("[]");
  useLayoutEffect(() => {
    const spots = [...(page.current?.querySelectorAll<HTMLElement>("[data-spot]") ?? [])];
    const read = () => setFound(JSON.stringify(spots.map((spot) => ({ x: spot.offsetLeft, y: spot.offsetTop, w: spot.offsetWidth, h: spot.offsetHeight }))));
    read();
    const watch = new ResizeObserver(read);
    spots.forEach((spot) => watch.observe(spot));
    return () => watch.disconnect();
  });
  const boxes = JSON.parse(found) as Box[];
  return [page, boxes.length > 0 ? boxes : guess()];
}

/**
 * Somebody's own logo: never cropped, squashed or coloured. Its height is given and its width follows,
 * and one that would be wider than `max` gets lower instead. Until there is a picture, the first letter
 * of the name stands in on a tile.
 */
function Logo({ src, name, height, max, ink, ground, round = false, onShape }: { src: string; name: string; height: number; max: number; ink: string; ground: string; /** The stand-in is a disc. */ round?: boolean; onShape?: (shape: number) => void }) {
  const { heading } = useGraphic();
  const [shape, setShape] = useState(0);
  if (src) {
    const look = (picture: HTMLImageElement) => {
      const found = picture.naturalWidth / Math.max(1, picture.naturalHeight);
      setShape(found);
      onShape?.(found);
    };
    return <Img alt="" src={src} onImageFrame={look} style={{ display: "block", flexShrink: 0, width: "auto", height: shape > 0 ? Math.min(height, max / shape) : height, maxWidth: max, objectFit: "contain" }} />;
  }
  const letter = /[\p{L}\p{N}]/u.exec(name)?.[0];
  return (
    <span style={{ display: "grid", placeItems: "center", flexShrink: 0, width: height, height, borderRadius: round ? "50%" : height * 0.23, background: ink }}>
      {letter ? <span style={{ ...heading, ...CAPITALS, display: "block", color: ground, fontSize: height * 0.6, lineHeight: 1, letterSpacing: 0 }}>{letter.toUpperCase()}</span> : <span style={{ width: "40%", height: "40%", borderRadius: "50%", background: ground }} />}
    </span>
  );
}

/** A band of light that crosses a logo and stays inside its shape: the same logo in white, and in black at the edges of the band, seen through a moving slit. */
function Glint({ at, children }: { at: number; children: ReactNode }) {
  if (at <= 0 || at >= 1) return null;
  const x = between(-40, 140, at);
  const slit = (half: number) => { const image = `linear-gradient(112deg, transparent ${(x - half).toFixed(1)}%, #000 ${x.toFixed(1)}%, transparent ${(x + half).toFixed(1)}%)`; return { maskImage: image, WebkitMaskImage: image }; };
  return (
    <>
      <span style={{ ...FILL, filter: "brightness(0)", opacity: 0.4, ...slit(38) }}>{children}</span>
      <span style={{ ...FILL, filter: "brightness(0) invert(1)", ...slit(20) }}>{children}</span>
    </>
  );
}

/** The letter size a title is measured in. It is always the same, so the size it gets can never change what was measured. */
const SAMPLE = 100;
/** A title broken into rows, in the largest size at which they fill a room. It has to be drawn with `Rows`. */
function useTitle(text: string, { wide, tall, leading, most, rowsAtLeast = 1, rowsAtMost = 5 }: { wide: number; tall: number; leading: number; most: number; rowsAtLeast?: number; rowsAtMost?: number }) {
  const { heading } = useGraphic();
  // Which number of rows gives the largest letters is a guess, by how wide letters usually are. The size itself is measured.
  const letter = heading.textTransform === "uppercase" ? 0.66 : 0.5;
  const plans = Array.from({ length: rowsAtMost - rowsAtLeast + 1 }, (_, i) => rowsAtLeast + i).map((count) => {
    const lines = rows(text, count);
    return { lines, size: Math.min(most, wide / (Math.max(1, ...lines.map((line) => line.length)) * letter), tall / (Math.max(1, lines.length) * leading)) };
  });
  const { lines, size: planned } = plans.reduce((best, next) => (next.size > best.size * 1.16 ? next : best));
  const [page, found] = useSpots(() => lines.map((line) => ({ x: 0, y: 0, w: line.length * letter * SAMPLE, h: SAMPLE })));
  const widest = Math.max(0, ...found.map((box) => box.w)) / SAMPLE;
  const size = widest > 0 ? Math.min(most, wide / widest, tall / (lines.length * leading)) : planned;
  return { page, lines, size, leading, wide: widest * size };
}

/** The rows of a title, each in a mask of its own that it can rise from. */
function Rows({ title: { page, lines, size, leading }, ink, last = ink, align = "left", rise }: { title: ReturnType<typeof useTitle>; ink: string; /** Colour of the last row. */ last?: string; align?: "left" | "center"; /** How far a row has come up, 0 to 1. */ rise?: (row: number) => number }) {
  const { heading } = useGraphic();
  return (
    <div style={{ position: "relative", ...heading, ...CAPITALS, textWrap: "nowrap", textAlign: align, fontSize: size, lineHeight: leading }}>
      <div ref={page} aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, visibility: "hidden", fontSize: SAMPLE, letterSpacing: heading.letterSpacing }}>{lines.map((line, i) => <span key={i} data-spot style={{ display: "block", width: "max-content" }}>{line}</span>)}</div>
      {lines.map((line, i) => {
        const up = rise ? rise(i) : 1;
        return <div key={i} style={{ clipPath: up < 1 ? "inset(-0.1em -0.2em -0.26em)" : undefined, color: i === lines.length - 1 ? last : ink }}><span style={{ display: "inline-block", transform: up < 1 ? `translateY(${((1 - up) * 1.5).toFixed(4)}em)` : undefined }}>{line}</span></div>;
      })}
    </div>
  );
}

/** A flat piece of colour between two corners of the frame. */
function Slab({ box: [x0, y0, x1, y1], paint, style }: { box: readonly [x0: number, y0: number, x1: number, y1: number]; paint: string; style?: CSSProperties }) {
  return <div style={{ position: "absolute", left: x0, top: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0), background: paint, ...style }} />;
}

const STYLES = [["bar", "Colour bar"], ["slit", "Opens from a line"], ["type", "Written"], ["zoom", "From far away"], ["halves", "Two halves"], ["rings", "Rings"], ["shine", "Shine"], ["blocks", "Blocks"]] as const;

export const logoReveal = define({
  name: "Logo reveal",
  category: "Brand",
  seconds: 3.5,
  layout: "fill",
  fields: {
    image: field.image("Logo"),
    name: field.text("Name", "Your show", { max: 40 }),
    line: field.text("Small line", "Conversations that take their time", { max: 70 }),
    style: field.choice("Arrives", "bar", STYLES),
    beside: field.choice("Name stands", "beside", [["beside", "Beside the logo"], ["under", "Under the logo"], ["none", "Not shown"]]),
    size: field.number("Size", 240, 80, 520, 5),
    ground: field.color("Ground", "#E8E8E0"),
    ink: field.color("Words", "#101010"),
    color: field.color("Colour", "accent"),
    color2: field.color("Second colour", "#C5C4B6"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ image, name, line, style, beside, size, ground, ink, color, color2, cover }) => {
    const { seconds, exit, u, width, height, portrait, palette, heading, body, textIn, ramp } = useGraphic();
    const base = tone(palette, ground);
    const text = textIn(tone(palette, ink));
    const [first, second] = [tone(palette, color), tone(palette, color2)];
    const across = beside === "beside";
    const down = beside === "under";
    const title = beside === "none" ? [] : rows(name, portrait && across ? Math.ceil(name.length / 13) : name.length > 18 ? 2 : 1);
    const note = rows(line, Math.ceil(line.length / (!portrait ? 56 : across ? 22 : 44)));
    const speaks = title.length + note.length > 0;
    const gap = u(size * (style === "bar" ? 0.36 : 0.27));
    const em = u(size * (across ? 0.6 : 0.5) * (title.length > 1 ? 0.74 : 1));
    const fine = u(Math.max(26, size * (portrait ? 0.2 : 0.17)));

    const [page, boxes] = useSpots(() => {
      const tile = u(size);
      const wide = Math.max(0, ...title.map((row) => row.length * em * 0.5), ...note.map((row) => row.length * fine * 0.48));
      const tall = title.length * em * 0.9 + note.length * fine * 1.5;
      if (!speaks) return [{ x: 0, y: 0, w: tile, h: tile }];
      return across
        ? [{ x: 0, y: Math.max(0, (tall - tile) / 2), w: tile, h: tile }, { x: tile + gap, y: Math.max(0, (tile - tall) / 2), w: wide, h: tall }]
        : [{ x: Math.max(0, (wide - tile) / 2), y: 0, w: tile, h: tile }, { x: Math.max(0, (tile - wide) / 2), y: tile + gap, w: wide, h: tall }];
    });
    const mark = boxes[0];
    const words = boxes[1] ?? mark;
    const whole = around(boxes);
    const grow = Math.min(1, (width - u(portrait ? 130 : 260)) / Math.max(1, whole.w), (height * 0.74) / Math.max(1, whole.h)) * (1 + Math.max(0, seconds - 1) * 0.011);

    // In some styles the mark stands alone in the middle at first, then it makes room for the words.
    const letters = (said: string[]) => [...said.join("")].length;
    const count = letters(title.length > 0 ? title : note);
    const typing = Math.min(1.1, Math.max(1, count) * 0.07);
    const open = !speaks ? 1 : style === "bar" ? ramp(0.72, 1.38, "swift") : style === "type" ? ramp(0.5, 0.62 + typing, "smooth") : style === "zoom" ? ramp(0.72, 1.36, "swift") : style === "rings" ? ramp(0.72, 1.37, "swift") : 1;
    const shift = { x: (whole.x + whole.w / 2 - mark.x - mark.w / 2) * grow * (1 - open), y: (whole.y + whole.h / 2 - mark.y - mark.h / 2) * grow * (1 - open) };
    const place = (x: number, y: number) => [width / 2 + shift.x + (x - whole.x - whole.w / 2) * grow, height / 2 + shift.y + (y - whole.y - whole.h / 2) * grow];
    const [left, top] = place(mark.x, mark.y);
    const [right, bottom] = place(mark.x + mark.w, mark.y + mark.h);
    const [midX, midY] = [(left + right) / 2, (top + bottom) / 2];

    const logo = <Logo src={image} name={name} height={u(size)} max={u(size * 3.4)} ink={text} ground={base} />;
    const lockup = ({ all, mark: own, mask, words: said, typed }: { all?: CSSProperties; mark?: CSSProperties; mask?: CSSProperties; words?: CSSProperties; typed?: number } = {}, measured = true) => (
      <div ref={measured ? page : undefined} style={{ position: "absolute", left: "50%", top: "50%", width: "max-content", display: "flex", flexDirection: across ? "row" : "column", alignItems: "center", gap, transform: `translate(-50%, -50%) translate(${shift.x.toFixed(2)}px, ${shift.y.toFixed(2)}px) scale(${grow.toFixed(4)})`, ...all }}>
        <div data-spot style={{ position: "relative", ...own }}>{logo}{style === "shine" ? <Glint at={(seconds - 2.1) / 0.9}>{logo}</Glint> : null}</div>
        {speaks ? (
          <div data-spot style={mask}>
            <div style={{ textAlign: across ? "left" : "center", whiteSpace: "nowrap", ...said }}>
              {title.length > 0 ? <div style={{ ...heading, ...CAPITALS, color: text, fontSize: em, lineHeight: 1.04 }}>{title.map((row, i) => <div key={i}>{typed === undefined ? row : written(row, typed - letters(title.slice(0, i)), i === title.length - 1)}</div>)}</div> : null}
              {note.length > 0 ? <div style={{ ...body, ...CAPITALS, color: alpha(text, 0.68), fontSize: fine, lineHeight: 1.34, marginTop: title.length > 0 ? fine * 0.95 : 0, opacity: typed === undefined || title.length === 0 ? 1 : ramp(0.7 + typing, 1.2 + typing) }}>{note.map((row, i) => <div key={i}>{typed === undefined || title.length > 0 ? row : written(row, typed - letters(note.slice(0, i)), i === note.length - 1)}</div>)}</div> : null}
            </div>
          </div>
        ) : null}
      </div>
    );
    /** A row as far as it has been typed. The rest is there already, unseen, so nothing moves while the letters come. */
    const written = (row: string, typed: number, last: boolean) => {
      const all = [...row];
      const done = Math.min(all.length, Math.max(0, typed));
      const here = typed >= 0 && (typed < all.length || last);
      const blink = typed >= all.length && seconds % 1 > 0.55;
      const cursor = here && !blink ? <span style={{ position: "absolute", left: "100%", top: "50%", width: "0.075em", height: "0.92em", marginLeft: "0.07em", transform: "translateY(-50%)", background: first }} /> : null;
      return (
        <>
          {all.slice(0, Math.max(0, done - 1)).join("")}
          <span style={{ position: "relative" }}>{all[done - 1] ?? ""}{cursor}</span>
          <span style={{ color: "transparent" }}>{all.slice(done).join("")}</span>
        </>
      );
    };
    const floor = (look: CSSProperties = {}) => <div style={{ ...FILL, background: base, opacity: cover, ...look }} />;
    /** The words slide out from the side of the mark, as if they had been behind it. */
    const slideOut = (late: number): { mask: CSSProperties; words: CSSProperties } => ({
      mask: { clipPath: across ? `inset(-30% -10% -30% ${-gap * late}px)` : `inset(${-gap * late}px -30% -30% -30%)` },
      words: { transform: across ? `translateX(${((open - 1) * (words.w + gap)).toFixed(1)}px)` : `translateY(${((open - 1) * (words.h + gap)).toFixed(1)}px)`, visibility: open > 0 ? undefined : "hidden" },
    });

    const scene = (): ReactNode => {
      switch (style) {
        case "bar": {
          // One bar does it all: it brings the ground, leaves the logo behind, gets slim beside it and lets the name out.
          const [long, wide] = down ? [height, width] : [width, height];
          const [near, far] = down ? [top, bottom] : [left, right];
          const [start, end] = down ? [left, right] : [top, bottom];
          const band = long * 0.16;
          const slim = u(Math.max(5, size * 0.045));
          const front = ramp(-0.12, 0.6, "glide") * (long + band);
          const stays = speaks && beside !== "none";
          const stop = stays ? far + (gap * grow - slim) / 2 : long + band;
          const tail = between(-band, stop, ramp(0.08, 0.84, "glide"));
          const head = between(0, stop + slim, ramp(-0.06, 0.7, "glide"));
          const thin = stays ? ramp(0.5, 0.92, "glide") : 0;
          const [a, b] = [between(0, start, thin), between(wide, end, thin)];
          const seen = ((1 - clamp01((tail - near) / Math.max(1, far - near))) * 100).toFixed(2);
          const laid = ((1 - clamp01((front - band) / long)) * 100).toFixed(2);
          return (
            <>
              {floor({ clipPath: down ? `inset(0 0 ${laid}% 0)` : `inset(0 ${laid}% 0 0)` })}
              <Slab box={down ? [0, front - band, wide, front] : [front - band, 0, front, wide]} paint={second} />
              {lockup({ mark: { clipPath: down ? `inset(-5% -5% ${seen}% -5%)` : `inset(-5% ${seen}% -5% -5%)` }, ...(stays ? slideOut(0.5) : { words: { opacity: ramp(0.8, 1.3) } }) })}
              <Slab box={down ? [a, tail, b, head] : [tail, a, head, b]} paint={first} />
            </>
          );
        }
        case "slit": {
          // A line draws itself, then the frame opens along it, and the logo opens the same way a moment later.
          const [one, two] = [ramp(0.18, 0.74, "glide"), ramp(0.28, 0.86, "glide")];
          const k = ramp(0.46, 1.22, "swift");
          const thick = u(6);
          const drawn = ramp(-0.06, 0.26, "glide");
          const pad = u(size * 0.3);
          const half = ((whole.h * grow) / 2 + pad) * k;
          const [reach, back] = [((whole.w * grow) / 2 + pad) * ramp(0.32, 0.72, "swift"), ramp(1.15, 1.75, "glide") * (whole.w * grow + pad * 2)];
          return (
            <>
              {[-1, 1].map((way) => <Slab key={way} box={way < 0 ? [0, ((1 - one) * height) / 2, width, ((1 - two) * height) / 2] : [0, ((1 + two) * height) / 2, width, ((1 + one) * height) / 2]} paint={second} />)}
              {floor({ clipPath: `inset(${((1 - two) * 50).toFixed(2)}% 0)` })}
              {[-1, 1].map((way) => <Slab key={way} box={[0, height / 2 - thick / 2, width, height / 2 + thick / 2]} paint={first} style={{ transform: `translateY(${(way * one * (height / 2 + thick)).toFixed(1)}px) scaleX(${drawn.toFixed(4)})` }} />)}
              {lockup({ all: { clipPath: `inset(${((1 - k) * 56 - 6).toFixed(2)}% -4%)` } })}
              {k > 0 && back < whole.w * grow + pad * 2 ? [-1, 1].map((way) => <Slab key={way} box={[width / 2 - reach + (way < 0 ? back : 0), height / 2 + way * half - thick / 2, width / 2 + reach - (way > 0 ? back : 0), height / 2 + way * half + thick / 2]} paint={first} style={{ opacity: clamp01(k * 4) }} />) : null}
            </>
          );
        }
        case "type": {
          const born = ramp(0.1, 0.55, "back");
          const tile = ramp(0, 0.34, "swift") - ramp(0.34, 0.62, "ease_in");
          return (
            <>
              {floor({ opacity: cover * ramp(0, 0.16) })}
              <Slab box={[left, top, right, bottom]} paint={second} style={{ borderRadius: u(size * 0.23), transform: `scale(${(tile * 1.45).toFixed(4)}) rotate(${((1 - tile) * 24).toFixed(2)}deg)` }} />
              {lockup({ mark: { opacity: clamp01(born * 3), transform: `scale(${(0.4 + born * 0.6).toFixed(4)})` }, typed: seconds < 0.62 ? -1 : Math.floor(((seconds - 0.62) / typing) * count) })}
            </>
          );
        }
        case "zoom": {
          // It falls away from the camera and hits the ground: slow at first, fast at the end, then a short thud.
          const land = 0.5;
          const fall = clamp01(seconds / land) ** 2.1;
          const depth = between(0.085, 1, fall);
          const since = Math.max(0, seconds - land);
          const thud = Math.exp(-since * 8) * Math.sin(since * 24) * 0.1;
          const [out, gone] = [ease("swift", since / 0.4), ease("glide", (since - 0.06) / 0.38)];
          const stripe = (bottom - top) * 0.32;
          return (
            <>
              {floor()}
              {out > 0 && gone < 1 ? [first, second].map((paint, i) => <Slab key={i} box={[0, midY + (i - 1) * stripe, width, midY + i * stripe]} paint={paint} style={{ transform: `scale(${out.toFixed(4)}, ${(1 - gone).toFixed(4)})`, transformOrigin: `${((midX / width) * 100).toFixed(2)}% ${i === 0 ? 100 : 0}%` }} />) : null}
              {lockup({ mark: { position: "relative", zIndex: 1, transform: `translate(${(((fall - 1) * width * 0.055) / depth).toFixed(1)}px, ${(((1 - fall) * height * 0.03) / depth).toFixed(1)}px) scale(${(1 / depth - thud).toFixed(4)})` }, ...slideOut(1) })}
            </>
          );
        }
        case "halves": {
          // The frame itself comes in two parts, each with its half of the logo.
          const thick = u(6);
          const [one, two] = [ramp(0, 0.8, "swift"), ramp(0.06, 0.86, "swift")];
          const edge = width * 0.14;
          const seam = 1 - ramp(0.62, 1.15, "glide");
          return (
            <>
              {[one, two].map((t, i) => (
                <div key={i} style={{ position: "absolute", left: 0, right: 0, top: i === 0 ? 0 : height / 2, height: height / 2, transform: `translateX(${((i === 0 ? t - 1 : 1 - t) * (width + edge)).toFixed(1)}px)` }}>
                  <div style={{ ...FILL, background: base, opacity: cover }} />
                  <div style={{ position: "absolute", top: 0, bottom: 0, width: edge, left: i === 0 ? "100%" : undefined, right: i === 0 ? undefined : "100%", background: i === 0 ? first : second }} />
                  <div style={{ ...FILL, overflow: "hidden" }}><div style={{ position: "absolute", left: 0, top: i === 0 ? 0 : -height / 2, width, height }}>{lockup({}, i === 0)}</div></div>
                </div>
              ))}
              {seam > 0 ? <Slab box={[0, height / 2 - thick / 2, width, height / 2 + thick / 2]} paint={first} style={{ transform: `scaleX(${seam.toFixed(4)})`, opacity: ramp(0.3, 0.5) }} /> : null}
            </>
          );
        }
        case "rings": {
          const far = Math.hypot(width, height) / 2 + u(20);
          const [one, two, three] = [ramp(-0.12, 0.5, "glide") * far, ramp(-0.02, 0.62, "glide") * far, ramp(0.09, 0.77, "glide") * far];
          const born = ramp(0.3, 0.85, "back");
          const reach = Math.hypot(right - left, bottom - top) / 2;
          return (
            <>
              {three < far ? <div style={{ ...FILL, background: `radial-gradient(circle at 50% 50%, transparent ${(three - 1).toFixed(1)}px, ${second} ${three.toFixed(1)}px, ${second} ${(two - 1).toFixed(1)}px, ${first} ${two.toFixed(1)}px, ${first} ${(one - 1).toFixed(1)}px, transparent ${one.toFixed(1)}px)` }} /> : null}
              {floor({ clipPath: `circle(${three.toFixed(1)}px at 50% 50%)` })}
              <svg viewBox={`0 0 ${width} ${height}`} style={{ ...FILL, width: "100%", height: "100%" }}>
                {Array.from({ length: 5 }, (_, i) => {
                  const age = (seconds - 0.45 - i * 0.5) / 2.5;
                  if (age <= 0) return null;
                  const t = age % 1;
                  return <circle key={i} cx={midX.toFixed(1)} cy={midY.toFixed(1)} r={(reach * (0.8 + ease("ease_out", t) * 2.6)).toFixed(1)} fill="none" stroke={i % 2 ? second : first} strokeWidth={u(4)} opacity={((1 - t) ** 1.4 * clamp01(t * 12)).toFixed(3)} />;
                })}
              </svg>
              {lockup({ mark: { position: "relative", zIndex: 1, opacity: clamp01(born * 4), transform: `scale(${Math.max(0, born).toFixed(4)})` }, ...slideOut(1) })}
            </>
          );
        }
        case "shine": {
          // The logo waits in the dark until the light has crossed it.
          const beam = between(-0.6, 1.6, ramp(0.2, 1.5, "linear"));
          const spot = ((beam * width - (width - whole.w * grow) / 2) / (whole.w * grow)) * 100;
          const dim = 0.14 * ramp(0.05, 0.4);
          const lit = `linear-gradient(105deg, #000 ${(spot - 14).toFixed(1)}%, rgba(0,0,0,${dim.toFixed(3)}) ${(spot + 4).toFixed(1)}%)`;
          const ray = (wide: number, paint: string, look: CSSProperties = {}) => <div style={{ position: "absolute", top: "-10%", bottom: "-10%", left: width * (beam - wide / 2), width: width * wide, transform: "skewX(-15deg)", background: `linear-gradient(90deg, transparent, ${paint}, transparent)`, ...look }} />;
          return (
            <>
              {floor({ opacity: cover * ramp(0, 0.3) })}
              {ray(0.9, `${alpha(second, 0.3)} 30%, ${alpha(first, 0.28)} 50%, ${alpha(second, 0.3)} 70%`)}
              {ray(0.34, "rgba(255,255,255,0.85)")}
              {lockup({ all: { maskImage: lit, WebkitMaskImage: lit } })}
              {ray(0.1, "rgba(255,255,255,0.75)")}
            </>
          );
        }
        case "blocks": {
          const side = u(216);
          const [columns, lines] = [Math.ceil(width / side), Math.ceil(height / side)];
          const hidden = seconds < 0.44 ? "hidden" : undefined;
          return (
            <>
              {floor({ visibility: hidden })}
              {lockup({ all: { visibility: hidden } })}
              {Array.from({ length: columns * lines }, (_, i) => {
                const [x, y] = [i % columns, Math.floor(i / columns)];
                const [dx, dy] = [(x - columns / 2) * side, (y - lines / 2) * side];
                // They come from one corner to the other and go from the middle outwards, none quite in line.
                const late = (x / columns + y / lines) * 0.1 + hash(i * 3) * 0.08 - 0.04;
                const clears = 0.5 + (Math.hypot(dx + side / 2, dy + side / 2) / Math.hypot(width, height)) * 0.7 + hash(i * 7) * 0.14;
                const open = ramp(late, late + 0.2, "glide") - ramp(clears, clears + 0.26, "glide");
                if (open <= 0) return null;
                const hinge = hash(i * 5) > 0.5 ? "0%" : "100%";
                const lying = hash(i * 11) > 0.5;
                return <Slab key={i} box={[width / 2 + dx, height / 2 + dy, width / 2 + dx + side + u(6), height / 2 + dy + side + u(6)]} paint={hash(i * 13 + 2) > 0.5 ? first : second} style={{ transform: lying ? `scaleX(${open.toFixed(4)})` : `scaleY(${open.toFixed(4)})`, transformOrigin: lying ? `${hinge} 50%` : `50% ${hinge}` }} />;
              })}
            </>
          );
        }
      }
    };
    return <div style={{ ...FRAME, opacity: 1 - exit }}>{scene()}</div>;
  },
});

const PLACES = [["top_left", "Top left"], ["top", "Top"], ["top_right", "Top right"], ["left", "Left"], ["middle", "Middle"], ["right", "Right"], ["bottom_left", "Bottom left"], ["bottom", "Bottom"], ["bottom_right", "Bottom right"]] as const;

export const logoBug = define({
  name: "Logo in the corner",
  category: "Brand",
  seconds: 6,
  layout: "fill",
  fields: {
    image: field.image("Logo"),
    name: field.text("Name", "Your show", { max: 40 }),
    words: field.toggle("Show the name", false),
    handle: field.text("Slides out now and then", "@yourshow", { max: 40 }),
    place: field.choice("Stands", "top_right", PLACES),
    size: field.number("Size", 96, 24, 400, 2),
    margin: field.number("Space to the edge", 56, 0, 240, 2),
    opacity: field.number("Opacity", 1, 0.05, 1, 0.01),
    plate: field.choice("Behind it", "none", [["none", "Nothing"], ["pill", "Pill"], ["square", "Square"], ["circle", "Circle"], ["bar", "Bar to the edge"]]),
    plate_color: field.color("Colour behind it", "#101010"),
    ink: field.color("Words", "white"),
    enter: field.choice("Arrives", "pop", [["none", "Is there at once"], ["fade", "Fades in"], ["slide", "Slides in"], ["pop", "Pops up"]]),
    alive: field.choice("Now and then", "shine", [["still", "Stays still"], ["shine", "Shines"], ["turn", "Turns over"], ["breathe", "Breathes"]]),
    every: field.number("Time between", 8, 4, 60, 1, "s"),
    shadow: field.number("Shadow", 0.45, 0, 1, 0.01),
  },
  Component: ({ image, name, words, handle, place, size, margin, opacity, plate, plate_color, ink, enter, alive, every, shadow }) => {
    const { seconds, exit, u, width, unit, palette, heading, body, textIn, ramp } = useGraphic();
    const text = textIn(tone(palette, ink));
    const behind = tone(palette, plate_color);
    const right = place.endsWith("right");
    const left = place.endsWith("left");
    const [top, bottom] = [place.startsWith("top"), place.startsWith("bottom")];
    const solid = plate === "pill" || plate === "square" || plate === "bar";
    const [padX, padY] = solid ? [size * (plate === "pill" ? 0.34 : 0.26), size * 0.24] : [0, 0];

    // It may stand for an hour, so everything goes by the clock and starts again every few seconds.
    const at = seconds < 1.2 ? -1 : (seconds - 1.2) % every;
    const out = handle ? ease("glide", (at - 0.7) / 0.6) - ease("glide", (at - 3.4) / 0.5) : 0;

    // The words get smaller rather than leave the frame.
    const room = width / unit - margin * 2 - padX * 2;
    const max = Math.min(size * 4, room * (words || handle ? 0.6 : 1));
    const texts = [words ? rows(name, name.length > 16 ? 2 : 1) : [], [handle]];
    const longest = texts.map((said) => Math.max(1, ...said.map((row) => row.length)));
    const [page, boxes] = useSpots(() => [{ x: 0, y: 0, w: u(size), h: u(size) }, ...longest.map((count) => ({ x: 0, y: 0, w: u(count * size * 0.2), h: u(size * 0.4) }))]);
    const [mark, called, reached] = boxes;
    const ems = longest.map((count, i) => Math.min(size * (texts[i].length > 1 ? 0.36 : 0.42), Math.max(size * 0.1, (room - mark.w / unit - size * 0.3) / (count * 0.58))));
    const drawer = between(words ? called.w : 0, reached.w, out);
    const gap = u(size * 0.28) * (words ? 1 : clamp01(out));

    const logo = <Logo src={image} name={name} height={u(size)} max={u(plate === "circle" ? size * 1.2 : max)} ink={text} ground={behind} round={plate === "circle"} />;
    const angle = alive === "turn" && at >= 0 ? ease("glide", at / 1.1) * 360 : 0;
    const breath = alive === "breathe" && at >= 0 ? Math.sin(clamp01(at / 1.8) * Math.PI) ** 2 * 0.09 : 0;
    const shade = `0 ${u(size * 0.05)}px ${u(size * 0.22)}px rgba(0,0,0,${(shadow * 0.8).toFixed(3)})`;

    const here = enter === "none" ? 1 : ramp(0, 0.6, enter === "pop" ? "back" : enter === "slide" ? "swift" : "ease_out") * (1 - (enter === "pop" ? ease("ease_in", exit) : exit));
    // As far out as it is wide or high, and past the margin and its shadow.
    const away = `calc(${((left || (top && !right) ? -1 : 1) * (1 - here)).toFixed(4)} * (100% + ${u(margin + size * 0.4)}px))`;
    const move = enter === "slide" ? (left || right ? `translateX(${away})` : `translateY(${away})`) : enter === "pop" ? `scale(${Math.max(0, here).toFixed(4)})` : undefined;
    const edge = { left: left || place === "middle" ? -width : 0, right: right || place === "middle" ? -width : 0, top: place === "top" ? -width : 0, bottom: place === "bottom" ? -width : 0 };
    return (
      <div style={{ ...FRAME, display: "flex", padding: u(margin), justifyContent: left ? "flex-start" : right ? "flex-end" : "center", alignItems: top ? "flex-start" : bottom ? "flex-end" : "center" }}>
        <div style={{ position: "relative", opacity: opacity * (enter === "fade" ? here : 1), transform: move, transformOrigin: `${left ? 0 : right ? 100 : 50}% ${top ? 0 : bottom ? 100 : 50}%` }}>
          {solid ? <span style={{ ...FILL, ...(plate === "bar" && edge), background: behind, borderRadius: plate === "pill" ? u(size) : plate === "square" ? u(size * 0.2) : 0, boxShadow: shadow > 0 ? shade : undefined }} /> : null}
          <div ref={page} style={{ position: "relative", display: "flex", flexDirection: right ? "row-reverse" : "row", alignItems: "center", padding: `${u(padY)}px ${u(padX)}px`, filter: !solid && shadow > 0 ? `drop-shadow(${shade})` : undefined }}>
            <div data-spot style={{ position: "relative", flexShrink: 0, zIndex: 1, transform: angle || breath ? `perspective(${u(size * 6)}px) rotateY(${(angle > 90 && angle < 270 ? angle - 180 : angle).toFixed(2)}deg) scale(${(1 + breath).toFixed(4)})` : undefined, ...(plate === "circle" && { display: "grid", placeItems: "center", width: u(size * 1.62), height: u(size * 1.62), borderRadius: "50%", background: behind }) }}>
              <div style={{ position: "relative" }}>{logo}{alive === "shine" ? <Glint at={at / 1.1}>{logo}</Glint> : null}</div>
            </div>
            <div style={{ position: "relative", overflow: "hidden", flexShrink: 0, width: drawer, height: u(size), marginLeft: right ? 0 : gap, marginRight: right ? gap : 0 }}>
              {texts.map((said, i) => (
                <span key={i} data-spot style={{ position: "absolute", top: 0, bottom: 0, left: right ? undefined : 0, right: right ? 0 : undefined, display: "flex", alignItems: "center", ...(i === 0 ? heading : { ...body, fontWeight: 600 }), textWrap: "nowrap", color: text, textShadow: !solid && shadow > 0 ? `0 0.03em 0.12em rgba(0,0,0,${(shadow * 0.9).toFixed(3)}), 0 0 0.6em rgba(0,0,0,${(shadow * 0.8).toFixed(3)})` : undefined, fontSize: u(ems[i]), lineHeight: 1.08, transform: words ? `translateY(${((i === 0 ? -out : 1 - out) * 100).toFixed(2)}%)` : `translateX(${((right ? 1 : -1) * (1 - out) * reached.w).toFixed(1)}px)` }}>
                  <span style={{ ...CAPITALS, textAlign: right ? "right" : "left" }}>{said.map((row, k) => <span key={k} style={{ display: "block" }}>{row}</span>)}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  },
});

/** What an opening and an ending share, so they look like one hand made them: how lines arrive, the small type, and the logo with the name of the show. */
function useStationery({ image, show, ink, ground }: { image: string; show: string; ink: string; ground: string }) {
  const { u, portrait, heading, body, ramp } = useGraphic();
  const [shape, setShape] = useState(0);
  const loud = heading.textTransform === "uppercase" ? 0.74 : 0.54;
  /** The rows of a title come up one after another. */
  const rise = (late: number, gap = 0.09) => (row: number) => ramp(late + row * gap, late + row * gap + 0.85, "swift");
  /** A small thing fades in while it finds its place, from below or from above. */
  const settle = (late: number, way = 1): CSSProperties => {
    const t = ramp(late, late + 0.7, "swift");
    return { opacity: clamp01(t * 1.6), transform: `translateY(${u((1 - t) * 28 * way).toFixed(2)}px)` };
  };
  const note = (on = ink, size = portrait ? 40 : 36): CSSProperties => ({ ...body, ...CAPITALS, display: "block", color: alpha(on, 0.74), fontSize: u(size), lineHeight: 1.3 });
  const strong = (size: number, on = ink): CSSProperties => ({ ...heading, ...CAPITALS, display: "block", color: on, fontSize: u(size), lineHeight: 1.08 });
  /** The name of the show in as many rows as it needs for a width. */
  const called = (size: number, wide: number, on = ink) => <span style={{ ...strong(size, on), textWrap: "nowrap" }}>{rows(show, Math.ceil((show.length * size * loud) / Math.max(1, wide))).map((row, i) => <span key={i} style={{ display: "block" }}>{row}</span>)}</span>;
  const badge = (size: number, wide: number, on = ink, under = ground) => (
    <div style={{ display: "flex", alignItems: "center", gap: u(size * 0.32) }}>
      <Logo src={image} name={show} height={u(size)} max={u(Math.min(size * 4, wide * 0.5))} ink={on} ground={under} onShape={setShape} />
      {show && !(image && shape > WRITTEN_OUT) ? called(size * (show.length > 20 ? 0.4 : 0.5), wide - size * (image ? 2.4 : 1.32), on) : null}
    </div>
  );
  return { rise, settle, note, strong, called, badge };
}

/** This much wider than high, a logo is the name written out, and the name beside it would say it twice. */
const WRITTEN_OUT = 1.9;

const DESIGNS = [["clean", "Clean"], ["split", "Split"], ["giant", "Giant title"], ["frames", "Frames"], ["stack", "Stacked lines"], ["spotlight", "Spotlight"]] as const;

export const introCard = define({
  name: "Intro",
  category: "Brand",
  seconds: 5,
  layout: "fill",
  fields: {
    image: field.image("Logo"),
    title: field.text("Title", "How to ask a better question", { long: true, max: 90 }),
    show: field.text("Name of the show", "Your show", { max: 40 }),
    line: field.text("Small line", "Episode 12, with a friend", { max: 70 }),
    design: field.choice("Design", "clean", DESIGNS),
    picture: field.image("Picture behind it"),
    ground: field.color("Ground", "#E8E8E0"),
    ink: field.color("Words", "#101010"),
    color: field.color("Colour", "accent"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ image, title, show, line, design, picture, ground, ink, color, cover }) => {
    const { seconds, progress, exit, u, unit, width, height, portrait, palette, heading, textIn, ramp } = useGraphic();
    const [W, H] = [width / unit, height / unit];
    // A phone held upright has room above and below that a square does not have.
    const slender = H > W * 1.4;
    const base = tone(palette, ground);
    const text = textIn(tone(palette, ink));
    const paint = tone(palette, color);
    const onPaint = textIn(inkOn(palette, color));
    const m = portrait ? 80 : 120;
    const head = slender ? 200 : portrait ? 84 : 100;
    const panel = portrait ? H * 0.36 : W / 3;
    const lines = 6;
    const step = portrait ? 24 : 30;
    const inset = 36 + step * (lines - 1);
    const room = {
      clean: { wide: W - m * 2 - (portrait ? 0 : 140), tall: H - head * 2 - (portrait ? 420 : 320), leading: 1.04, most: 176 },
      split: { wide: portrait ? W - m * 2 : W - panel - 230, tall: portrait ? H - panel - (slender ? 420 : 280) : H - 420, leading: 1.02, most: 170 },
      giant: { wide: W - m * 2, tall: H - head * 2 - (portrait ? 420 : 330), leading: 0.98, most: 270 },
      frames: { wide: W - inset * 2 - (portrait ? 110 : 170), tall: H - inset * 2 - (portrait ? 440 : 390), leading: 1.03, most: 170 },
      stack: { wide: (W - m * 2) / 1.025, tall: H - head - m - (slender ? 460 : portrait ? 300 : 190), leading: 0.93, most: 340 },
      spotlight: { wide: W * (portrait ? 0.8 : 0.52), tall: H * (slender ? 0.26 : 0.3), leading: 1.04, most: 132 },
    }[design];
    const words = useTitle(title, { wide: u(room.wide), tall: u(room.tall), leading: room.leading, most: u(room.most), rowsAtLeast: design === "stack" ? 3 : 1 });
    const [stage, [lit]] = useSpots(() => [{ x: 0, y: 0, w: u(170), h: u(170) }]);
    const { rise, settle, note, called, badge } = useStationery({ image, show, ink: text, ground: base });
    const push = 1 + progress * 0.025;

    /** The ground, with the picture under it when there is one. */
    const wall = (look: CSSProperties = {}) => (
      <div style={{ ...FILL, overflow: "hidden", opacity: cover, background: base, ...look }}>
        {picture ? <><div style={{ ...FILL, transform: `scale(${(1.04 + progress * 0.05).toFixed(4)})`, filter: "grayscale(1) contrast(1.1)" }}><Art src={picture} colors={[base, base, base]} /></div><div style={{ ...FILL, background: base, opacity: 0.84 }} /></> : null}
      </div>
    );
    const logo = (size: number, max: number, on = text, under = base) => <Logo src={image} name={show} height={u(size)} max={u(max)} ink={on} ground={under} />;

    const scene = (): ReactNode => {
      switch (design) {
        case "clean": {
          const rule = ramp(0.55, 1.35, "glide");
          return (
            <>
              {wall({ opacity: cover * ramp(0, 0.25) })}
              <div style={{ position: "absolute", left: 0, right: 0, top: u(head), display: "flex", justifyContent: "center", ...settle(0.1, -1) }}>{logo(portrait ? 120 : 96, W * 0.4)}</div>
              <div style={{ ...FILL, display: "grid", placeItems: "center", transform: `scale(${push.toFixed(4)})` }}><Rows title={words} ink={text} align="center" rise={rise(0.22)} /></div>
              <div style={{ position: "absolute", left: u(m), right: u(m), bottom: u(slender ? 220 : 84) }}>
                <div style={{ height: Math.max(1, u(3)), background: paint, transform: `scaleX(${rule.toFixed(4)})` }} />
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: show ? "space-between" : "center", gap: `${u(26)}px ${u(60)}px`, marginTop: u(38), ...settle(0.85) }}><span style={{ ...note(), color: text }}>{show}</span><span style={note()}>{line}</span></div>
              </div>
            </>
          );
        }
        case "split": {
          // The colour takes the whole frame with the logo in it, then draws back to its third and leaves the title.
          const long = portrait ? H : W;
          const reach = between(0, long, ramp(0, 0.46, "glide")) - (long - panel) * ramp(0.86, 1.52, "glide");
          const born = ramp(0.24, 0.72, "back");
          const calm = ramp(0.86, 1.52, "glide");
          return (
            <>
              {wall({ visibility: seconds < 0.46 ? "hidden" : undefined })}
              <div style={{ position: "absolute", left: u(portrait ? m : panel + 110), right: u(portrait ? m : 100), top: u(portrait ? panel + 90 : 112), bottom: u(slender ? 200 : 100), display: "flex", flexDirection: "column", justifyContent: "space-between", transform: `translate${portrait ? "Y" : "X"}(${u(-16 * progress).toFixed(2)}px)` }}>
                <span style={{ ...note(), ...settle(1.5) }}>{line}</span>
                <Rows title={words} ink={text} rise={rise(1.14)} />
              </div>
              <div style={{ position: "absolute", left: 0, top: 0, width: portrait ? "100%" : u(reach), height: portrait ? u(reach) : "100%", background: paint, overflow: "hidden" }}>
                <div style={{ position: "absolute", left: "50%", top: "50%", transform: `translate(-50%, -50%) scale(${(Math.max(0, born) * between(1.3, 1, calm)).toFixed(4)})` }}>{logo(portrait ? (slender ? 230 : 150) : 240, portrait ? W * 0.6 : panel * 0.7, onPaint, paint)}</div>
                <div style={{ position: "absolute", left: u(portrait ? m : 72), bottom: u(portrait ? 60 : 100), ...settle(1.45) }}>{called(44, portrait ? W - m * 2 : panel - 130, onPaint)}</div>
              </div>
            </>
          );
        }
        case "giant": {
          // The words fly past larger than the frame, then a cut, and all of them stand there.
          const cut = 1.25;
          const huge = H * (portrait ? 0.56 : 0.96);
          if (seconds < cut) {
            const wide = title.length * huge * (heading.textTransform === "uppercase" ? 0.66 : 0.5);
            const way = Math.min(W * (portrait ? 1.5 : 0.8), Math.max(W * 0.2, wide - W * 0.5));
            const x = (wide > W ? W * 0.24 : (W - wide + way) / 2) - way * between(seconds / cut, ease("ease_out", seconds / cut), 0.5);
            return (
              <div style={{ ...FILL, overflow: "hidden" }}>
                <div style={{ ...FILL, background: paint, opacity: cover }} />
                <span style={{ ...heading, ...CAPITALS, position: "absolute", left: 0, top: "50%", color: onPaint, fontSize: u(huge), lineHeight: 1, textWrap: "nowrap", transform: `translate(${u(x).toFixed(1)}px, -50%)` }}>{title}</span>
                <div style={{ visibility: "hidden" }}><Rows title={words} ink={text} /></div>
              </div>
            );
          }
          const slide = (1 - ease("swift", (seconds - cut) / 1.1)) * 70 + (1 - progress) * 14;
          return (
            <>
              {wall()}
              <div style={{ position: "absolute", left: u(m), right: u(m), top: u(head) }}>{badge(portrait ? 104 : 88, W - m * 2)}</div>
              <div style={{ position: "absolute", left: u(m), top: 0, bottom: 0, display: "grid", alignItems: "center", transform: `translateX(${u(slide).toFixed(2)}px)` }}><Rows title={words} ink={text} /></div>
              <span style={{ ...note(), position: "absolute", left: u(m), right: u(m), bottom: u(slender ? 220 : head) }}>{line}</span>
            </>
          );
        }
        case "frames": {
          return (
            <>
              {wall({ opacity: cover * ramp(0, 0.2) })}
              {Array.from({ length: lines }, (_, i) => {
                const inner = i === lines - 1;
                const t = ramp(0.02 + (lines - 1 - i) * 0.055, 0.8 + (lines - 1 - i) * 0.055, "swift");
                const at = u(between(-40, 36 + i * step + progress * 3 * (i + 1), t));
                return <span key={i} style={{ position: "absolute", left: at, right: at, top: at, bottom: at, border: `${u(inner ? 7 : 3)}px solid ${paint}`, opacity: 0.3 + (i / (lines - 1)) * 0.7 }} />;
              })}
              <div style={{ position: "absolute", inset: u(inset), display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", padding: `${u(slender ? 110 : 88)}px 0 ${u(slender ? 116 : 94)}px` }}>
                <div style={settle(0.75, -1)}>{badge(portrait ? 92 : 76, room.wide)}</div>
                <Rows title={words} ink={text} align="center" rise={rise(0.4)} />
                <span style={{ ...note(), textAlign: "center", maxWidth: u(room.wide), ...settle(0.95) }}>{line}</span>
              </div>
            </>
          );
        }
        case "stack": {
          return (
            <>
              {wall({ clipPath: `inset(${((1 - ramp(0, 0.5, "glide")) * 100).toFixed(2)}% 0 0 0)` })}
              <div style={{ position: "absolute", left: u(m), right: u(m), top: u(head), display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: u(30), ...settle(0.95, -1) }}>{badge(portrait ? 104 : 88, W - m * 2)}<span style={note()}>{line}</span></div>
              <div style={{ position: "absolute", left: u(m), bottom: u(slender ? 220 : m - 16), transform: `scale(${push.toFixed(4)})`, transformOrigin: "0% 100%" }}><Rows title={words} ink={text} last={paint} rise={rise(0.3, 0.12)} /></div>
            </>
          );
        }
        case "spotlight": {
          const [find, open] = [ramp(0.06, 0.88, "glide"), ramp(1.15, 2, "glide")];
          const tile = slender ? 200 : 156;
          const low = H * (slender ? 0.36 : 0.28);
          const drop = slender ? 130 : 112;
          const row = room.wide / (portrait ? 21 : 19);
          const small = show.length + line.length > row - 3 ? Math.ceil(show.length / row) + Math.ceil(line.length / row) : 1;
          const [first, end] = [low - tile / 2, low + tile / 2 + drop + (words.lines.length * words.leading * words.size) / unit + 60 + small * 48];
          const half = Math.max(words.wide / unit, Math.min(room.wide, (show.length + line.length) * 19 + 44)) / 2;
          // Round while it is on the logo alone, then as wide and high as everything that is written.
          // It is bright to two thirds of its radius and fades from there.
          const bright = 0.68;
          const reach = Math.hypot(lit.w, lit.h) / unit / 2 + 34;
          const x = between(between(W * -0.05, W * 0.5, find), W * 0.5, open) + Math.sin(seconds * 1.3) * 6;
          const y = between(between(H * 0.62, low, find), (first + end) / 2, open);
          const high = ((end - first) / 2) * 1.14 + 24;
          const rx = between(reach, Math.max(half * 1.1 + 24, high * 0.9), open) / bright;
          const ry = between(reach, high, open) / bright;
          const dark = mix(base, "#000000", 0.93);
          const lamp = { x: W * 0.5, y: -H * 0.12 };
          const aim = (Math.atan2(x - lamp.x, y - lamp.y) * 180) / Math.PI;
          const spread = (Math.atan2(rx, Math.hypot(x - lamp.x, y - lamp.y)) * 180) / Math.PI;
          // It flickers once as it comes on.
          const on = ramp(0, 0.1) * (1 - 0.6 * Math.exp(-Math.max(0, seconds - 0.12) * 30));
          const pool = `${u(rx).toFixed(1)}px ${u(ry).toFixed(1)}px at ${u(x).toFixed(1)}px ${u(y).toFixed(1)}px`;
          const light = `radial-gradient(${pool}, #000 ${bright * 100}%, transparent 114%)`;
          // The beam is seen in the dark only, and ends where it meets the wall. Once the light is wide there is little of it left.
          const beam = alpha(mix(paint, "#ffffff", 0.55), 0.34 * on * between(1, slender ? 1 : 0, open));
          const ends = `linear-gradient(#000, transparent ${((Math.max(0, y - ry * 0.62) / H) * 100).toFixed(1)}%)`;
          return (
            <>
              <div style={{ ...FILL, opacity: cover, background: `radial-gradient(${pool}, ${mix(dark, paint, 0.62 * on)} 80%, ${dark} 132%)` }} />
              <div style={{ ...FILL, opacity: on, maskImage: light, WebkitMaskImage: light }}>
                {wall()}
                <div style={{ position: "absolute", left: 0, right: 0, top: u(low), display: "flex", justifyContent: "center", transform: "translateY(-50%)" }}><div ref={stage}><div data-spot>{logo(tile, W * (portrait ? 0.5 : 0.3))}</div></div></div>
                <div style={{ position: "absolute", left: 0, right: 0, top: u(low + tile / 2 + drop), display: "flex", flexDirection: "column", alignItems: "center", gap: u(60) }}>
                  <Rows title={words} ink={text} align="center" rise={rise(1.2)} />
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: `${u(22)}px ${u(44)}px`, maxWidth: u(room.wide), ...settle(1.6) }}>{show ? <span style={{ ...note(), color: text }}>{show}</span> : null}{line ? <span style={{ ...note(), textAlign: "center" }}>{line}</span> : null}</div>
                </div>
              </div>
              <div style={{ ...FILL, mixBlendMode: "screen", background: `conic-gradient(from ${(180 - aim - spread * 1.1).toFixed(2)}deg at ${u(lamp.x).toFixed(1)}px ${u(lamp.y).toFixed(1)}px, transparent 0deg, ${beam} ${(spread * 0.5).toFixed(2)}deg, ${beam} ${(spread * 1.7).toFixed(2)}deg, transparent ${(spread * 2.2).toFixed(2)}deg)`, maskImage: ends, WebkitMaskImage: ends }} />
            </>
          );
        }
      }
    };
    return <div style={{ ...FRAME, opacity: 1 - exit }}>{scene()}</div>;
  },
});

/** How many rows small words take when they stand side by side in a width, going by how wide letters usually are. */
function laps(said: string[], size: number, wide: number): number {
  let [count, used] = [0, Infinity];
  for (const words of said.filter(Boolean)) {
    const needs = words.length * size * 0.54;
    if (used + needs > wide) [count, used] = [count + Math.max(1, Math.ceil(needs / wide)), 0];
    used += needs + 50;
  }
  return count;
}

/** A button that gets pressed: a pointer comes, the button gives way, and its colour spreads from where it was touched. */
function Press({ label, paint, on, ink, at, size }: { label: string; paint: string; on: string; ink: string; /** When it is pressed, in seconds. */ at: number; size: number }) {
  const { seconds, u, body, ramp } = useGraphic();
  const came = ramp(at - 1.7, at - 1.1, "back");
  const near = ramp(at - 0.75, at - 0.05, "swift");
  const gone = ramp(at + 0.55, at + 1.05, "ease_in");
  const down = Math.exp(-(((seconds - at) * 11) ** 2));
  const spread = ramp(at, at + 0.45, "ease_out");
  const pill: CSSProperties = { ...body, fontWeight: 600, fontSize: u(size), lineHeight: 1, padding: `${u(size * 0.72)}px ${u(size * 1.35)}px`, borderRadius: u(size * 2), whiteSpace: "nowrap" };
  return (
    <div style={{ position: "relative", width: "max-content", opacity: clamp01(came * 3), transform: `scale(${(Math.max(0, came) * (1 - down * 0.06)).toFixed(4)})` }}>
      <div style={{ ...pill, color: ink, boxShadow: `inset 0 0 0 ${u(4)}px ${paint}` }}>{label}</div>
      <div aria-hidden="true" style={{ ...FILL, ...pill, color: on, background: paint, clipPath: `circle(${(spread * 125).toFixed(1)}% at 74% 62%)` }}>{label}</div>
      <svg viewBox="0 0 24 24" style={{ position: "absolute", left: "72%", top: "56%", width: u(size * 1.7), height: u(size * 1.7), overflow: "visible", opacity: near * (1 - gone), transform: `translate(${u((1 - near) * 260 + gone * 60).toFixed(1)}px, ${u((1 - near) * 220 + gone * 90).toFixed(1)}px) scale(${(1 - down * 0.16).toFixed(3)})`, transformOrigin: "15% 10%", filter: `drop-shadow(0 ${u(4)}px ${u(7)}px rgba(0,0,0,0.35))` }}>
        <path d="M4 2L20 11.5L12.5 13.2L9 20.5Z" fill="#fff" stroke="#111" strokeWidth={1.4} strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export const outroCard = define({
  name: "Outro",
  category: "Brand",
  seconds: 7,
  layout: "fill",
  fields: {
    image: field.image("Logo"),
    thanks: field.text("Thanks", "Thanks for listening", { max: 60 }),
    show: field.text("Name of the show", "Your show", { max: 40 }),
    line: field.text("Small line", "A new conversation every Thursday", { max: 70 }),
    links: field.list("Where to find it", ["yourshow.com", "@yourshow"], 5, "Address"),
    button: field.text("Button", "Subscribe", { max: 20 }),
    design: field.choice("Design", "clean", [["clean", "Clean"], ["split", "Split"], ["band", "Running band"], ["credits", "Rolling credits"]]),
    slots: field.choice("Room for the next video", "0", [["0", "No frames"], ["1", "One frame"], ["2", "Two frames"]]),
    slot_label: field.text("Over the frames", "Next video", { max: 30 }),
    ground: field.color("Ground", "#E8E8E0"),
    ink: field.color("Words", "#101010"),
    color: field.color("Colour", "accent"),
    cover: field.number("Cover the video", 1, 0, 1, 0.01),
  },
  Component: ({ image, thanks, show, line, links, button, design, slots, slot_label, ground, ink, color, cover }) => {
    const { seconds, length, exit, u, unit, width, height, portrait, palette, heading, textIn, ramp } = useGraphic();
    const [W, H] = [width / unit, height / unit];
    const slender = H > W * 1.4;
    const base = tone(palette, ground);
    const text = textIn(tone(palette, ink));
    const paint = tone(palette, color);
    const onPaint = textIn(inkOn(palette, color));
    const places = links.filter((link) => link.trim() !== "");
    const count = Number(slots);
    const m = portrait ? 80 : 120;
    const head = slender ? 190 : 84;
    const inside = W - m * 2;
    const panel = portrait ? H * (slender ? (count === 2 ? 0.36 : 0.42) : count === 0 ? 0.48 : 0.42) : W * 0.43;

    const fine = portrait ? 40 : places.length > 3 ? 32 : 36;
    const letter = heading.textTransform === "uppercase" ? 0.7 : 0.5;

    // The frames keep still from the first moment to the last: a video is laid over them later.
    const extra = Math.max(0, H - W);
    const wished = {
      clean: portrait ? (count === 2 ? (slender ? 580 : 440) : slender ? inside : 600 + extra * 0.7) : count === 2 ? (inside - 56) / 2 : 860,
      split: portrait ? (count === 2 ? (slender ? 580 : 440) : slender ? inside : 480 + extra * 0.7) : count === 2 ? 660 : W - panel - 200,
      band: portrait ? (count === 2 ? (slender ? 520 : 440) : slender ? 860 : 480 + extra * 0.7) : 640,
      credits: portrait ? (count === 2 ? 440 : slender ? 860 : 480 + extra * 0.4) : count === 2 ? 660 : 800,
    }[design];
    const aside = count > 0 && !portrait;
    const room = {
      clean: count === 2 && !portrait ? { wide: inside - 420, tall: 130, most: 124 } : { wide: aside ? inside - wished - 150 : inside - (portrait ? 0 : 160), tall: portrait ? (count === 0 ? H * 0.36 : slender && count === 1 ? 300 : 140) : 380, most: portrait ? (count === 2 ? 110 : 170) : 200 },
      split: { wide: portrait ? inside : panel - 170, tall: portrait ? panel - (slender ? 478 : 336) : count > 0 ? Math.min(330, H - 580 - laps([line], 36, panel - 170) * 47 - laps(places, fine, panel - 170) * 66) : 430, most: 170 },
      // It runs, so long thanks may be wider than the frame and are still read to the end.
      band: { wide: Math.min(W * (portrait ? 1.9 : 1.35), Math.max(W * (portrait ? 1.5 : 0.88), thanks.length * letter * 150)), tall: count > 0 && !slender ? 128 : 260, most: 250 },
      credits: { wide: aside ? inside - wished - 120 : inside, tall: portrait ? 330 : 280, most: 150 },
    }[design];
    const words = useTitle(thanks, { wide: u(room.wide), tall: u(room.tall), leading: 1, most: u(room.most), rowsAtMost: design === "band" ? 1 : design === "clean" && count === 2 ? 2 : 4 });
    // Where they share a column with the words, they take what the words leave.
    const stack = slender ? count : 1;
    const left = H - head - (slender ? 304 : 156) - (words.lines.length + 0.14) * (words.size / unit) - laps([line], 40, inside) * 52 - (button ? 158 : 0) - 97 - laps(places, fine, inside) * 74 - stack * 46 - (stack - 1) * 54 - 110;
    const frame = design === "clean" && portrait ? Math.min(wished, Math.max(260, ((left / Math.max(1, stack)) * 16) / 9)) : wished;
    const { rise, settle, note, strong, badge } = useStationery({ image, show, ink: text, ground: base });

    const wall = (look: CSSProperties = {}) => <div style={{ ...FILL, background: base, opacity: cover, ...look }} />;
    const press = (at: number, on = text, fill = paint, over = onPaint) => (button ? <Press label={button} paint={fill} on={over} ink={on} at={at} size={portrait ? 42 : 38} /> : null);
    const addresses = (late: number, justifyContent: CSSProperties["justifyContent"], gap = 48, look: CSSProperties = { color: text }) => (
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent, gap: `${u(28)}px ${u(gap)}px` }}>
        {places.map((place, i) => <span key={i} style={{ ...note(text, fine), ...look, ...settle(late + i * 0.08) }}>{place}</span>)}
      </div>
    );
    const rule = (late: number) => <div style={{ height: Math.max(1, u(3)), background: paint, transform: `scaleX(${ramp(late, late + 0.8, "glide").toFixed(4)})` }} />;
    /** Room for a video, in its proportions: a thin outline that draws itself, and a word over it. */
    const slot = (i: number, late: number) => {
      const [w, h] = [u(frame), u((frame * 9) / 16)];
      const thin = u(3);
      return (
        <div key={i} style={{ width: w }}>
          {slot_label ? <span style={{ ...note(text, portrait ? 34 : 30), marginBottom: u(22), ...settle(late + 0.5) }}>{slot_label}</span> : null}
          <svg viewBox={`0 0 ${w} ${h}`} style={{ display: "block", width: w, height: h, overflow: "visible" }}>
            <rect x={thin / 2} y={thin / 2} width={w - thin} height={h - thin} rx={u(16)} fill={alpha(text, 0.05 * ramp(late + 0.3, late + 1))} stroke={alpha(text, 0.6)} strokeWidth={thin} pathLength={1} strokeDasharray="1 1" strokeDashoffset={(1 - ramp(late, late + 1, "glide")).toFixed(4)} />
          </svg>
        </div>
      );
    };
    const frames = (late: number, across = !portrait || !slender) => (count > 0 ? <div style={{ display: "flex", flexDirection: across ? "row" : "column", alignItems: "center", justifyContent: "center", gap: u(across ? (portrait ? 40 : 56) : 54) }}>{Array.from({ length: count }, (_, i) => slot(i, late + i * 0.15))}</div> : null);

    const scene = (): ReactNode => {
      switch (design) {
        case "clean": {
          const page: CSSProperties = { position: "absolute", left: u(m), right: u(m), top: u(head), bottom: u(slender ? 200 : 84), display: "flex", flexDirection: "column", justifyContent: "space-between" };
          const end = <div style={{ display: "grid", gap: u(38) }}>{rule(0.6)}{count === 2 && !portrait ? <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: u(60) }}><div style={settle(0.9)}>{badge(72, 520)}</div>{addresses(1, "flex-end", 56)}</div> : addresses(0.95, places.length > 1 ? "space-between" : "center")}</div>;
          const said = (align: "left" | "center") => (
            <div style={{ display: "flex", flexDirection: "column", alignItems: align === "left" ? "flex-start" : "center", gap: u(slender || !portrait ? 56 : 34) }}>
              <Rows title={words} ink={text} align={align} rise={rise(0.2)} />
              {line ? <span style={{ ...note(), textAlign: align, ...settle(0.6), marginTop: words.size * 0.14 }}>{line}</span> : null}
              {count === 2 && !portrait ? null : press(2.6)}
            </div>
          );
          return (
            <>
              {wall({ opacity: cover * ramp(0, 0.25) })}
              {count === 2 && !portrait ? (
                <div style={page}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>{said("left")}{press(2.6)}</div>{frames(0.5)}{end}</div>
              ) : aside ? (
                <div style={page}><div style={settle(0.1, -1)}>{badge(88, inside)}</div><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>{said("left")}{frames(0.5)}</div>{end}</div>
              ) : (
                <div style={page}><div style={{ display: "flex", justifyContent: "center", ...settle(0.1, -1) }}>{badge(portrait ? (slender ? 104 : 72) : 88, inside)}</div>{said("center")}{frames(0.5)}{end}</div>
              )}
            </>
          );
        }
        case "split": {
          const t = ramp(0, 0.7, "glide");
          const list = count === 0;
          return (
            <>
              {wall({ opacity: cover * ramp(0, 0.25) })}
              <div style={{ position: "absolute", left: u(portrait ? m : panel + 100), right: u(portrait ? m : 100), top: u(portrait ? panel + (slender ? 90 : 50) : 90), bottom: u(slender ? 190 : portrait ? 60 : 90), display: "flex", flexDirection: "column", justifyContent: "center", alignItems: list ? "stretch" : "center", gap: u(slender || !portrait ? 70 : 44) }}>
                {list ? <div>{places.map((place, i) => (
                  <div key={i} style={{ position: "relative", padding: `${u(places.length > 3 ? 34 : 52)}px 0`, ...settle(0.6 + i * 0.09) }}>
                    <span style={strong(Math.min(places.length > 3 ? 56 : places.length > 2 ? 76 : 96, (portrait ? inside : W - panel - 200) / (Math.max(...places.map((p) => p.length)) * (heading.textTransform === "uppercase" ? 0.72 : 0.56))))}>{place}</span>
                    <span style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: Math.max(1, u(3)), background: alpha(text, 0.22), transform: `scaleX(${ramp(0.7 + i * 0.09, 1.5 + i * 0.09, "glide").toFixed(4)})`, transformOrigin: "0 50%" }} />
                  </div>
                ))}</div> : frames(0.6, portrait && !slender)}
                {list ? press(2.7) : portrait ? <div style={{ alignSelf: "stretch", display: "flex", justifyContent: "space-between", alignItems: "center", gap: u(40) }}>{addresses(1, "flex-start", 40)}{press(2.7)}</div> : null}
              </div>
              <div style={{ position: "absolute", left: 0, top: 0, width: portrait ? "100%" : u(panel), height: portrait ? u(panel) : "100%", background: paint, transform: portrait ? `translateY(${((t - 1) * 101).toFixed(2)}%)` : `translateX(${((t - 1) * 101).toFixed(2)}%)` }}>
                <div style={{ position: "absolute", left: u(portrait ? m : 90), right: u(portrait ? m : 80), top: u(portrait ? (slender ? 150 : 64) : 100), bottom: u(portrait ? 70 : 100), display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                  <div style={settle(0.45, -1)}>{badge(portrait && !slender ? 72 : 104, portrait ? inside : panel - 170, onPaint, paint)}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: u(46) }}>
                    <Rows title={words} ink={onPaint} rise={rise(0.4)} />
                    {line ? <span style={{ ...note(onPaint), ...settle(0.85), marginTop: words.size * 0.16 }}>{line}</span> : null}
                    {list || portrait || places.length === 0 ? null : addresses(1, "flex-start", 44, { color: onPaint, fontWeight: 600 })}
                    {list || portrait ? null : press(2.7, onPaint, onPaint, paint)}
                  </div>
                </div>
              </div>
            </>
          );
        }
        case "band": {
          // The thanks run round and round. One turn is as wide as the words and the space after them.
          const tall = words.size * 1.48;
          const gap = words.size * 0.8;
          const wide = words.wide + gap + 1;
          const copies = Math.ceil(width / wide) + 1;
          const t = ramp(0, 0.75, "glide");
          const run = (seconds * u(110) + (1 - ramp(0.1, 1.2, "swift")) * -width * 0.5) % wide;
          return (
            <>
              {wall({ opacity: cover * ramp(0, 0.25) })}
              <div style={{ position: "absolute", left: 0, right: 0, top: u(head), bottom: u(slender ? 190 : 84), display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: u(40), padding: `0 ${u(m)}px`, ...settle(0.4, -1) }}>{badge(portrait ? (slender ? 104 : 76) : 88, portrait ? inside : inside * 0.55)}{portrait ? null : <span style={note()}>{line}</span>}</div>
                {frames(0.6)}
                <div style={{ position: "relative", height: tall, overflow: "hidden", clipPath: `inset(0 ${((1 - t) * 100).toFixed(2)}% 0 0)`, background: paint }}>
                  <div style={{ position: "absolute", left: 0, top: "50%", display: "flex", gap, transform: `translate(${(-run).toFixed(1)}px, -50%)` }}>
                    {Array.from({ length: Math.min(24, copies) }, (_, i) => <div key={i} style={{ flexShrink: 0 }}>{i === 0 ? <Rows title={words} ink={onPaint} /> : <span style={{ ...heading, ...CAPITALS, display: "block", textWrap: "nowrap", color: onPaint, fontSize: words.size, lineHeight: 1 }}>{words.lines[0] ?? ""}</span>}</div>)}
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: portrait ? "column" : "row", justifyContent: "space-between", alignItems: "center", gap: u(slender ? 62 : 40), padding: `0 ${u(m)}px` }}>
                  {portrait && line ? <span style={{ ...note(), textAlign: "center", ...settle(0.8) }}>{line}</span> : null}
                  {addresses(0.9, portrait ? "center" : "flex-start", 64)}
                  {press(2.8)}
                </div>
              </div>
            </>
          );
        }
        case "credits": {
          // Rolls up like the end of a film and comes to rest in the middle.
          const t = clamp01(seconds / Math.max(1, Math.min(4.6, length * 0.62)));
          const rolled = t < 0.7 ? t * 1.176 : 0.8235 + ease("ease_out", (t - 0.7) / 0.3) * 0.1765;
          // Soft at the edges while it moves, clear once it stands.
          const soft = 13 * (1 - ease("smooth", (rolled - 0.75) / 0.25));
          const fade = soft > 0.05 ? `linear-gradient(transparent, #000 ${soft.toFixed(2)}%, #000 ${(100 - soft).toFixed(2)}%, transparent)` : undefined;
          const gap = slender || !portrait ? 78 : 44;
          const small = places.length > 3 ? 44 : 54;
          const stands = H - (count > 0 && portrait ? (slender ? 300 : 140) + (frame * 9) / 16 : 0);
          const high = [words.lines.length * words.size / unit, line ? 28 : 0, places.length * (small * 0.72 + 40), portrait && !slender ? 72 : 96, button ? 94 : 0].reduce((sum, part) => sum + (part > 0 ? part + gap : 0), -gap);
          const fits = Math.min(1, (stands * 0.88) / Math.max(1, high));
          return (
            <>
              {wall({ opacity: cover * ramp(0, 0.25) })}
              {aside ? <div style={{ position: "absolute", right: u(m), top: 0, bottom: 0, display: "grid", placeItems: "center" }}>{frames(0.5, false)}</div> : null}
              {count > 0 && portrait ? <div style={{ position: "absolute", left: 0, right: 0, bottom: u(slender ? 200 : 70) }}>{frames(0.5, count === 2)}</div> : null}
              <div style={{ position: "absolute", top: 0, left: u(m), right: u(aside ? m + frame + 100 : m), bottom: count > 0 && portrait ? u((slender ? 300 : 140) + (frame * 9) / 16) : 0, maskImage: fade, WebkitMaskImage: fade, overflow: "hidden" }}>
                <div style={{ position: "absolute", left: 0, right: 0, top: "50%", height: 0, transform: `translateY(${u((1 - rolled) * (stands * 0.4 + (high * fits) / 2)).toFixed(1)}px)` }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: u(gap), transform: `translateY(-50%) scale(${fits.toFixed(4)})` }}>
                    <Rows title={words} ink={paint} align="center" />
                    {line ? <span style={{ ...note(), textAlign: "center" }}>{line}</span> : null}
                    {places.length > 0 ? <div style={{ display: "grid", justifyItems: "center", gap: u(40) }}>{places.map((place, i) => <span key={i} style={strong(small)}>{place}</span>)}</div> : null}
                    {badge(portrait && !slender ? 72 : 96, room.wide)}
                    {press(Math.min(length - 1.4, 5))}
                  </div>
                </div>
              </div>
            </>
          );
        }
      }
    };
    return <div style={{ ...FRAME, opacity: 1 - exit }}>{scene()}</div>;
  },
});

export const topicBar = define({
  name: "Topic bar",
  category: "Brand",
  seconds: 8,
  layout: "fill",
  fields: {
    image: field.image("Logo"),
    follow: field.toggle("Follow the chapters", true),
    topics: field.list("Topics, when there are no chapters", ["How it all started", "What nobody tells you", "Questions from you"], 8, "Topic"),
    show: field.text("Name of the show", "Your show", { max: 40 }),
    place: field.choice("Stands", "bottom", [["top", "Top"], ["bottom", "Bottom"]]),
    style: field.choice("Look", "solid", [["solid", "Solid"], ["glass", "Glass"], ["line", "Line"], ["tabs", "Tabs"]]),
    size: field.number("Height", 88, 48, 160, 2),
    margin: field.number("Space to the edge", 0, 0, 120, 2),
    clock: field.toggle("Clock", true),
    ground: field.color("Ground", "#101010"),
    ink: field.color("Words", "white"),
    color: field.color("Colour", "accent"),
  },
  Component: ({ image, follow, topics, show, place, style, size, margin, clock, ground, ink, color }) => {
    const { seconds, length, exit, u, unit, width, portrait, palette, heading, body, numeric, textIn, ramp } = useGraphic();
    const base = tone(palette, ground);
    const text = textIn(tone(palette, ink));
    const paint = tone(palette, color);
    const onPaint = textIn(inkOn(palette, color));
    const [shape, setShape] = useState(0);
    const chapters = useChapters();
    const listed = topics.filter((topic) => topic.trim() !== "");
    // Chapters come with times of their own. A list is shared out over the length of the bar.
    const share = length / Math.max(1, listed.length);
    const spans = follow && chapters.length > 0 ? chapters : listed.map((title, i) => ({ title, from: i * share, to: (i + 1) * share }));
    const said = spans.map((span) => span.title);
    const now = spans.findLastIndex((span, i) => span.from <= seconds || i === 0);
    const { from: began, to: ends } = spans[now] ?? { from: 0, to: length };
    const since = seconds - began;
    // The first topic comes with the bar, every other one pushes the last one out.
    const turn = now <= 0 ? 1 : ease("swift", since / 0.6);
    const gone = clamp01(since / Math.max(0.1, ends - began));
    const top = place === "top";
    const enter = ramp(0, 0.65, "swift") - ease("ease_in", exit);
    const away = (top ? -1 : 1) * (1 - enter);

    // In a tall frame there is no room for everything on one line, so the show stands over the topic.
    const tabs = style === "tabs";
    const tall = size * (portrait ? (tabs ? 1.86 : 1.42) : 1);
    const pad = margin > 0 && style !== "line" ? size * 0.32 : Math.max(size * 0.36, portrait ? 40 : 48);
    // Somebody's logo and the name of the show take what they need, and the topics get the rest.
    const [page, [emblem, called]] = useSpots(() => [{ x: 0, y: 0, w: u(size * 0.56), h: u(size * 0.56) }, { x: 0, y: 0, w: u(show.length * size * 0.24), h: u(size * 0.4) }]);
    const soft = `0 ${u(2)}px ${u(5)}px rgba(0,0,0,0.5), 0 0 ${u(22)}px rgba(0,0,0,0.55)`;
    const shadow = style === "line" ? soft : undefined;
    const time = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
    const mark = <span data-spot style={{ flexShrink: 0 }}><Logo onShape={setShape} src={image} name={show} height={u(size * (portrait ? (tabs ? 0.5 : 0.74) : 0.56))} max={u(size * (portrait ? 2 : 2.4))} ink={text} ground={base} /></span>;
    // A long name stands on two rows, or there would be nothing left for the topic.
    const names = image && shape > WRITTEN_OUT ? [] : rows(show, !portrait && show.length > 18 ? 2 : 1);
    const name = (em: number, look: CSSProperties = {}) => <span data-spot style={{ ...heading, ...CAPITALS, display: "block", flexShrink: 0, textWrap: "nowrap", color: text, fontSize: u(em * (names.length > 1 ? 0.7 : 1)), lineHeight: 1.1, textShadow: shadow, ...look }}>{names.map((row, i) => <span key={i} style={{ display: "block" }}>{row}</span>)}</span>;
    const watch = clock ? <span style={{ ...numeric, ...CAPITALS, display: "block", marginLeft: "auto", flexShrink: 0, color: alpha(text, 0.78), fontSize: u(size * 0.4), lineHeight: 1, textShadow: shadow }}>{time}</span> : null;
    const roll = (em: number, room: number) => {
      const line = (topic: string, y: number) => <span style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, display: "flex", alignItems: "center", transform: `translateY(${(y * 100).toFixed(2)}%)` }}><span style={{ ...body, ...CAPITALS, fontWeight: 600, display: "block", textWrap: "nowrap", color: text, fontSize: u(Math.min(em, room / (Math.max(1, topic.length) * 0.56))), lineHeight: 1, textShadow: shadow }}>{topic}</span></span>;
      return (
        <div style={{ position: "relative", flex: 1, minWidth: 0, alignSelf: "stretch", overflow: "hidden" }}>
          {now > 0 && turn < 1 ? line(said[now - 1], -turn) : null}
          {now >= 0 ? line(said[now], 1 - turn) : null}
        </div>
      );
    };

    const strip: CSSProperties = {
      position: "absolute", left: u(margin), right: u(margin), [top ? "top" : "bottom"]: u(margin), height: u(tall), boxSizing: "border-box",
      transform: `translateY(${(away * (100 + (margin / tall) * 100 + 4)).toFixed(2)}%)`,
      ...(style === "glass"
        ? { background: alpha(base, 0.46), backdropFilter: `blur(${u(18)}px) saturate(1.5)`, WebkitBackdropFilter: `blur(${u(18)}px) saturate(1.5)`, borderRadius: margin > 0 ? u(tall * 0.32) : 0, boxShadow: `inset 0 0 0 ${Math.max(1, u(1.5))}px ${alpha(text, 0.2)}, inset 0 ${u(1.5)}px 0 ${alpha(text, 0.28)}` }
        : style === "line" ? {} : { background: base, borderRadius: margin > 0 ? u(size * 0.16) : 0 }),
      overflow: "hidden",
    };
    /** Along the inner side: how far this topic has come. */
    const progress = <span style={{ position: "absolute", left: 0, right: 0, [top ? "bottom" : "top"]: 0, height: u(style === "line" ? 4 : 5), background: style === "line" ? alpha(text, 0.42) : undefined }}><span style={{ ...FILL, background: paint, transform: `scaleX(${gone.toFixed(4)})`, transformOrigin: "0 50%" }} /></span>;
    const divider = <span style={{ flexShrink: 0, width: u(4), height: u(size * 0.42), background: paint }} />;

    const row: CSSProperties = { display: "flex", alignItems: "center", gap: u(size * 0.32), padding: `0 ${u(style === "line" && margin > 0 ? 0 : pad)}px` };
    if (tabs) {
      const label = size * 0.36;
      const need = said.map((topic) => topic.length * label * 0.56 + size * 0.7);
      const taken = portrait ? 0 : (emblem.w + called.w) / unit + pad + size * 0.72 + (clock ? size * 1.5 : 0);
      const room = width / unit - margin * 2 - taken;
      const stub = Math.min(size * 0.86, (room * 0.45) / Math.max(1, said.length - 1));
      // When they do not all fit, only the one being talked about is written out and the others are numbers.
      const cramped = need.reduce((a, b) => a + b, 0) > room;
      const full = room - stub * (said.length - 1);
      const open = said.map((_, i) => (i === now ? turn : i === now - 1 ? 1 - turn : 0));
      const widths = said.map((_, i) => (cramped ? between(stub, full, open[i]) : (need[i] / need.reduce((a, b) => a + b, 0)) * room));
      const starts = widths.map((_, i) => widths.slice(0, i).reduce((a, b) => a + b, 0));
      const lit = { x: between(starts[Math.max(0, now - 1)] ?? 0, starts[now] ?? 0, turn), w: between(widths[Math.max(0, now - 1)] ?? 0, widths[now] ?? 0, turn) };
      const list = (
        <div style={{ position: "relative", width: u(room), height: u(size), flexShrink: 0 }}>
          {now >= 0 ? <span style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: u(lit.w), background: paint, transform: `translateX(${u(lit.x).toFixed(2)}px)` }}><span style={{ position: "absolute", left: 0, right: 0, [top ? "bottom" : "top"]: 0, height: u(5), background: alpha(onPaint, 0.75), transform: `scaleX(${gone.toFixed(4)})`, transformOrigin: "0 50%" }} /></span> : null}
          {said.map((topic, i) => {
            const lead = open[i] > 0.5;
            const em = Math.min(label, (widths[i] - size * 0.5) / (topic.length * 0.56));
            return (
              <span key={i} style={{ position: "absolute", top: 0, bottom: 0, left: u(starts[i]), width: u(widths[i]), display: "grid", placeItems: "center", overflow: "hidden", boxShadow: i > 0 ? `inset ${u(2)}px 0 0 ${alpha(text, 0.14)}` : undefined, color: lead ? onPaint : alpha(text, 0.7) }}>
                <span style={{ ...body, ...CAPITALS, display: "block", textWrap: "nowrap", color: "inherit", fontWeight: 600, fontSize: u(cramped && !lead ? label : Math.max(1, em)), lineHeight: 1 }}>{cramped && !lead ? i + 1 : topic}</span>
              </span>
            );
          })}
        </div>
      );
      return (
        <div style={FRAME}>
          <div ref={page} style={{ ...strip, display: "flex", flexDirection: portrait ? "column" : "row", justifyContent: "space-between" }}>
            <div style={{ ...row, flex: 1, minWidth: 0, gap: u(size * 0.26), ...(portrait ? {} : { paddingRight: 0 }) }}>{mark}{name(size * 0.36)}{portrait ? watch : null}</div>
            {list}
            {!portrait && clock ? <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: u(size * 1.5), flexShrink: 0 }}><span style={{ ...numeric, ...CAPITALS, color: alpha(text, 0.78), fontSize: u(size * 0.34), lineHeight: 1 }}>{time}</span></div> : null}
          </div>
        </div>
      );
    }
    const room = width / unit - margin * 2 - (style === "line" && margin > 0 ? 0 : pad * 2) - emblem.w / unit - (clock ? size * 1.5 : 0) - (portrait ? size * 0.5 : called.w / unit + size * 1.1);
    return (
      <div style={FRAME}>
        <div ref={page} style={{ ...strip, ...row }}>
          {progress}
          {mark}
          {portrait ? (
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, minWidth: 0, height: "100%" }}>
              <div style={{ marginTop: show ? u(size * 0.24) : 0 }}>{name(Math.max(26, size * 0.28), { color: alpha(text, 0.72) })}</div>
              <div style={{ display: "flex", flex: 1 }}>{roll(size * 0.4, room)}</div>
            </div>
          ) : (
            <>
              {name(size * 0.42)}
              {said.length > 0 && (show || image) ? divider : null}
              {roll(size * 0.4, room)}
            </>
          )}
          {watch}
        </div>
      </div>
    );
  },
});

export const GRAPHICS: Record<string, GraphicDef> = {
  logo_reveal: logoReveal, logo_bug: logoBug, intro_card: introCard, outro_card: outroCard, topic_bar: topicBar,
};

/** Light words on a dark ground, for the variations that are at home there. */
const NIGHT = { ground: "#101010", ink: "#F4F3EC" };

export const OFFERS: Offers = [
  ["logo_reveal"],
  ["logo_reveal", { name: "Logo, written", params: { style: "type", ground: "#DEE2F8", ink: "#1C2150", color: "#5560E6", color2: "#B9C1F1", line: "" } }],
  ["logo_reveal", { name: "Logo from far away", params: { style: "zoom", beside: "under" } }],
  ["logo_reveal", { name: "Logo with rings", params: { ...NIGHT, style: "rings", beside: "under", color2: "#4A4A44" } }],
  ["logo_reveal", { name: "Logo in the light", params: { ...NIGHT, style: "shine", color2: "#3A3A36" } }],
  ["logo_reveal", { name: "Logo behind blocks", params: { style: "blocks", color2: "#101010" } }],
  ["logo_reveal", { name: "Logo in two halves", params: { style: "halves", beside: "none", size: 300, line: "", color2: "#101010" } }],
  ["logo_bug"],
  ["logo_bug", { name: "Logo with the name", params: { words: true, plate: "pill", plate_color: "white", ink: "#101010", place: "bottom_left", size: 76, alive: "breathe" } }],
  ["logo_bug", { name: "Logo that turns", params: { plate: "circle", plate_color: "accent", place: "top_left", size: 80, alive: "turn", handle: "" } }],
  ["intro_card"],
  ["intro_card", { name: "Intro, split", params: { design: "split", title: "The year we stopped guessing" } }],
  ["intro_card", { name: "Intro, giant title", params: { design: "giant", title: "Start before you are ready", line: "Episode 4, on first drafts" } }],
  ["intro_card", { name: "Intro in frames", params: { ...NIGHT, design: "frames", title: "What we heard when we listened", line: "Episode 21, live" } }],
  ["intro_card", { name: "Intro, stacked", params: { design: "stack", title: "Say less and mean more", line: "Episode 9, with two guests" } }],
  ["intro_card", { name: "Intro in the spotlight", params: { design: "spotlight", title: "One mistake we still talk about", line: "Episode 30" } }],
  ["outro_card"],
  ["outro_card", { name: "Outro with two videos", params: { design: "split", slots: "2" } }],
  ["outro_card", { name: "Outro, running band", params: { ...NIGHT, design: "band", thanks: "See you next week" } }],
  ["outro_card", { name: "Outro, rolling credits", params: { ...NIGHT, design: "credits", links: ["yourshow.com", "@yourshow", "hello@yourshow.com"], button: "" } }],
  ["topic_bar"],
  ["topic_bar", { name: "Topic bar, glass", params: { style: "glass", place: "top", margin: 40 } }],
  ["topic_bar", { name: "Topic tabs", params: { style: "tabs" } }],
];
