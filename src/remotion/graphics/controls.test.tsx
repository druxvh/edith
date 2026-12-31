import type { ComponentType, CSSProperties, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GRAPHICS, type GraphicTemplate } from "../../lib/library/graphics";
import { makeStop } from "../../lib/map/stops";
import type { OverlayBlock, Param, StyleOverride } from "../../types/timeline";
import { OverlayLayer } from "../components/OverlayLayer";
import { getPreset } from "../presets";
import { StyledTheme, ThemeProvider } from "../theme";
import type { Field } from "./define";
import { graphicParams, MOTION_GRAPHICS } from "./index";
import { ChaptersProvider } from "./kit";
import { STYLE_GAPS } from "./style-gaps";

/** Where the renderer's clock stands while a picture is drawn as plain text. */
const clock = vi.hoisted(() => ({ frame: 0, length: 150 }));
vi.mock("remotion", async (original) => ({
  ...(await original<typeof import("remotion")>()),
  useCurrentFrame: () => clock.frame,
  useVideoConfig: () => ({ fps: 30, width: 1920, height: 1080, durationInFrames: clock.length, id: "test", defaultProps: {}, props: {}, defaultCodec: null }),
  // eslint-disable-next-line @next/next/no-img-element
  Img: ({ src, style }: { src: string; style?: CSSProperties }) => <img src={src} style={style} alt="" />,
  OffthreadVideo: ({ src, style }: { src: string; style?: CSSProperties }) => <video src={src} style={style} />,
  Sequence: ({ children }: { children: ReactNode }) => children,
}));

/** A style around a graphic would give it other ids, and then every colour would seem to do something. */
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), useId: () => "same" }));

const LOOK = getPreset("keynote");
const CHAPTERS = [{ title: "How it began", from: 0, to: 70 }, { title: "Later on", from: 70, to: 900 }];
function draw(kind: string, params: Record<string, Param>, at: number, style?: StyleOverride): string {
  const def = MOTION_GRAPHICS[kind];
  clock.length = Math.round(def.seconds * 30);
  clock.frame = Math.floor(at * (clock.length - 1));
  const Graphic = def.Component as unknown as ComponentType<Record<string, Param>>;
  return renderToStaticMarkup(<ThemeProvider theme={LOOK}><ChaptersProvider value={CHAPTERS}><StyledTheme style={style}><Graphic {...graphicParams(kind, params)} /></StyledTheme></ChaptersProvider></ThemeProvider>);
}

/** Other values to try for a control. All of those marked `all` have to change something, otherwise one is enough. */
function others(spec: Field): { all: boolean; values: Param[] } {
  switch (spec.type) {
    case "text": return { all: true, values: ["Zebra 7"] };
    case "number": { const step = spec.step ?? 0.01; return { all: false, values: [spec.max, spec.min, Math.round((spec.min + (spec.max - spec.min) / 2) / step) * step] }; }
    case "color": return { all: true, values: ["#12AB34"] };
    case "choice": return { all: true, values: spec.options.map(([value]) => value).filter((value) => value !== spec.value) };
    case "toggle": return { all: true, values: [!spec.value] };
    case "list": return { all: true, values: [(spec.item === "Number" ? ["12", "55", "90", "31"] : ["Zebra: 3", "Yak: 9", "Fox: 5"]).slice(0, spec.max)] };
    case "table": return { all: true, values: [[{ label: "Zebra", value: 3 }, { label: "Yak", value: 9 }, { label: "Fox", value: 5 }].slice(0, spec.max)] };
    case "image": return { all: true, values: ["/a.jpg"] };
    case "pictures": return { all: true, values: [["/a.jpg", "/b.jpg", "/c.mp4"].slice(0, spec.max)] };
    case "panorama": return { all: true, values: ["/a.jpg"] };
    case "stops": return { all: true, values: [[makeStop({ name: "Zebra", lng: 10, lat: 48 }), makeStop({ name: "Yak", lng: 14, lat: 50, zoom: 9 })]] };
    case "icon": return { all: true, values: ["star", "heart"].filter((value) => value !== spec.value) };
  }
}
/** Settings that can bring other settings to life, such as a design that shows a second colour. */
const around = (fields: Record<string, Field>): Record<string, Param>[] => [{}, ...Object.entries(fields).flatMap(([key, spec]) => (spec.type === "color" || spec.type === "icon" || spec.type === "table" ? [] : others(spec).values.map((value) => ({ [key]: value }))))];
const MOMENTS = [0.6, 0.3, 0.1, 0.9, 0.97, 0.03];
/** For what only happens now and then. */
const EVERY = Array.from({ length: 60 }, (_, i) => i / 60);
/** Drawn by a script on a canvas, which leaves no trace in the page. */
const PAINTED = new Set(["backdrop_dither"]);

/** ONLY=read_along,meet looks at a few while they are being made. */
const only = process.env.ONLY?.split(",");
const kinds = Object.keys(MOTION_GRAPHICS).filter((kind) => !only || only.includes(kind));
const parts = [0, 1, 2, 3].map((part) => kinds.filter((_, i) => i % 4 === part));

describe("every motion graphic", () => {
  it.each(parts)("changes with each of its controls (from %s on)", (...some) => {
    const idle: string[] = [];
    for (const kind of some.filter((k) => !PAINTED.has(k))) {
      const { fields } = MOTION_GRAPHICS[kind];
      const seen = new Map<string, string>();
      const plain = (params: Record<string, Param>, at: number) => { const key = `${JSON.stringify(params)}@${at}`; if (!seen.has(key)) seen.set(key, draw(kind, params, at)); return seen.get(key)!; };
      for (const [key, spec] of Object.entries(fields)) {
        const differs = (params: Record<string, Param>, value: Param, moments: number[]) => moments.some((at) => draw(kind, { ...params, [key]: value }, at) !== plain(params, at));
        const works = (value: Param) => around(fields).some((params) => !(key in params) && differs(params, value, MOMENTS)) || differs({}, value, EVERY);
        const { all, values } = others(spec);
        if (all) idle.push(...values.filter((value) => !works(value)).map((value) => `${kind}.${key} = ${JSON.stringify(value)}`));
        else if (!values.some(works)) idle.push(`${kind}.${key}`);
      }
    }
    expect(idle).toEqual([]);
  }, 300_000);

  it.each(parts)("draws without a broken number, at both ends of every slider (from %s on)", (...some) => {
    const broken: string[] = [];
    for (const kind of some) {
      const { fields } = MOTION_GRAPHICS[kind];
      const tries = [{}, ...Object.entries(fields).flatMap(([key, spec]): Record<string, Param>[] => (spec.type === "number" ? [{ [key]: spec.min }, { [key]: spec.max }] : spec.type === "text" ? [{ [key]: "" }] : spec.type === "list" || spec.type === "table" ? [{ [key]: [] }] : []))];
      for (const params of tries) for (const at of [0, 0.4, 1]) if (/NaN|Infinity|undefined/.test(draw(kind, params, at).replace(/url\(&quot;data:.*?&quot;\)/g, ""))) broken.push(`${kind} ${JSON.stringify(params)} at ${at}`);
    }
    expect(broken).toEqual([]);
  }, 300_000);

  it.skipIf(only)("offers colours and a font only where they do something", () => {
    const measured: Record<string, string[]> = {};
    for (const kind of kinds) {
      const sets = around(MOTION_GRAPHICS[kind].fields);
      const reacts = (style: StyleOverride) => sets.some((params) => [0.6, 0.3].some((at) => draw(kind, params, at, style) !== draw(kind, params, at)));
      const words = () => sets.some((params) => draw(kind, params, 0.6).replace(/<(style|title)[\s\S]*?<\/\1>|<[^>]*>/g, "").trim() !== "");
      const gaps = [!PAINTED.has(kind) && reacts({ accent: "#12AB34" }) ? "" : "accent", reacts({ surface: "#AB1234" }) ? "" : "surface", reacts({ text: "#1234AB" }) ? "" : "text", words() ? "" : "font"].filter(Boolean);
      if (gaps.length > 0) measured[kind] = gaps;
    }
    // The ordinary graphics, by sort: every template of a sort counts, because their designs differ.
    const ordinary = Object.groupBy(GRAPHICS, (t) => t.block.type);
    for (const [type, templates] of Object.entries(ordinary)) {
      if (type === "motion") continue;
      const one = ({ block, seconds }: GraphicTemplate, style?: StyleOverride) => {
        [clock.length, clock.frame] = [seconds * 30, seconds * 16];
        const overlay = { placement: "center", ...block, ...(block.type === "media" && { props: { ...block.props, src: "/a.jpg" } }), id: "t", layer: "t", startFrame: 0, durationInFrames: seconds * 30, style: { ...block.style, ...style } } as OverlayBlock;
        return renderToStaticMarkup(<ThemeProvider theme={LOOK}><OverlayLayer overlays={[overlay]} /></ThemeProvider>);
      };
      const shown = (style?: StyleOverride) => templates!.map((template) => one(template, style)).join("");
      const plain = shown();
      const gaps = [shown({ accent: "#12AB34" }) === plain && "accent", shown({ surface: "#AB1234" }) === plain && "surface", shown({ text: "#1234AB" }) === plain && "text", plain.replace(/<(style|title)[\s\S]*?<\/\1>|<[^>]*>/g, "").trim() === "" && "font"].filter((gap) => gap !== false);
      if (gaps.length > 0) measured[type] = gaps;
      // Name straps and titles come in many designs, and the text colour has to reach each of them.
      if (type === "lower_third" || type === "title_card") for (const template of templates!) expect(one(template, { text: "#1234AB" }), template.name).not.toBe(one(template));
    }
    if (process.env.PRINT_GAPS) process.stdout.write(`GAPS ${JSON.stringify(measured)}\n`);
    expect(STYLE_GAPS).toEqual(measured);
  }, 300_000);
});
