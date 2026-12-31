import { describe, expect, it } from "vitest";
import { graphicDef, MOTION_GRAPHICS } from "../../remotion/graphics";
import { resolveParam } from "../../remotion/graphics/define";
import { placeFrom } from "../../remotion/graphics/land";
import { loopLook, MOTION_DEFAULTS, MOTION_USES, motionLook, motionStyles, VOICE_LOOPS } from "../../remotion/fx/motion";
import { defaultDirection, transitionLook, transitionParams, TRANSITION_USES, type TransitionSettings } from "../../remotion/fx/transitions";
import { PRESETS } from "../../remotion/presets";
import { closestWeight, TYPEFACES } from "../../remotion/typefaces";
import { sampleProject } from "../../data/sample-project";
import { CaptionOverrideSchema, EASES, LOOP_KINDS, MOTION_KINDS, PresetIdSchema, TimelineProjectSchema, TRANSITION_KINDS, TYPEFACE_IDS, type Ease, type MotionKind } from "../../types/timeline";
import { refit, setAspect } from "../edl/edit";
import { GROUNDS } from "../edl/visibility";
import { CAPTION_TEMPLATES } from "./animations";
import { MOTION_TEMPLATES } from "./motion";
import { RECIPES } from "./recipes";
import { TRANSITIONS } from "./transitions";

const steps = Array.from({ length: 21 }, (_, i) => i / 20);
/** Styles are text by the time they are drawn, so a sum gone wrong shows up as one of these words. */
const broken = /NaN|Infinity|undefined/;

describe("everything in the library", () => {
  const { palette } = PRESETS[0];
  const wide = { width: 1920, height: 1080 };
  const drawAt = (kind: (typeof TRANSITION_KINDS)[number], settings: TransitionSettings, p: number, size = wide) => JSON.stringify(transitionLook(kind, p, transitionParams(kind, settings, palette, size)));

  it.each([["wide", wide], ["tall", { width: 1080, height: 1920 }]])("draws every transition without a broken number in a %s frame", (_, size) => {
    const wrong: string[] = [];
    for (const kind of TRANSITION_KINDS) {
      const [, least, most] = TRANSITION_USES[kind].pieces ?? ["", 2, 80];
      const tries: TransitionSettings[] = [{ direction: "left" }, { direction: "right" }, { direction: "up" }, { direction: "down" }, { pieces: least }, { pieces: most }, { intensity: 0 }, { intensity: 1 }, { blur: 1 }, { x: 0, y: 0 }, { x: 1, y: 0.3 }, { ease: "elastic" }, { ease: "back" }];
      for (const settings of tries) for (const p of steps) if (broken.test(drawAt(kind, settings, p, size))) wrong.push(`${kind} ${JSON.stringify(settings)} at ${p}`);
    }
    expect(wrong).toEqual([]);
    // About twenty thousand pictures, which a busy computer needs a while for.
  }, 180_000);

  it("starts and ends every transition on a clean picture", () => {
    for (const kind of TRANSITION_KINDS) {
      const [start, end] = [0, 1].map((p) => transitionLook(kind, p, transitionParams(kind, {}, palette, wide)));
      // Whatever else is drawn at the very start or end, the scene that should fill the frame is not cut, filtered or see-through.
      for (const [scene, edge, key] of [[start.outgoing, start, "outgoing"], [end.incoming, end, "incoming"]] as const) {
        expect(scene.opacity ?? 1, `${kind} ${key}`).toBe(1);
        expect(edge.svgFilter?.[key] ?? edge.stageFilter?.[key], `${kind} ${key}`).toBeUndefined();
      }
    }
  });

  it("has a control for every setting that does something, and none that do nothing", () => {
    const tries: Record<string, TransitionSettings[]> = {
      direction: [{ direction: "left" }, { direction: "right" }, { direction: "up" }, { direction: "down" }],
      intensity: [{ intensity: 0.05 }, { intensity: 0.95 }],
      color: [{ color: "#123456" }],
      color2: [{ color2: "#654321" }],
      pieces: [{ pieces: 3 }, { pieces: 13 }],
      ease: [{ ease: "linear" }, { ease: "ease_in" }],
      blur: [{ blur: 1 }],
      center: [{ x: 0.2, y: 0.7 }],
      image: [{ image: "/a.png" }],
    };
    const wrong: string[] = [];
    for (const kind of TRANSITION_KINDS) {
      const plain = steps.map((p) => drawAt(kind, {}, p));
      for (const [setting, options] of Object.entries(tries)) {
        const works = options.some((settings) => steps.some((p, i) => drawAt(kind, settings, p) !== plain[i]));
        const offered = setting === "ease" || Boolean(TRANSITION_USES[kind][setting as keyof (typeof TRANSITION_USES)[typeof kind]]);
        if (works !== offered) wrong.push(`${kind}.${setting} ${works ? "works but is not offered" : "is offered but does nothing"}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 180_000);

  it("only offers transition settings that the kind uses", () => {
    const keys = ["direction", "intensity", "color", "color2", "pieces", "blur"] as const;
    const extra = TRANSITIONS.flatMap((t) => keys.filter((key) => t[key] !== undefined && !(key === "direction" && t.direction === defaultDirection(t.kind)) && !TRANSITION_USES[t.kind][key]).map((key) => `${t.name}: ${key}`));
    expect(extra).toEqual([]);
    expect(new Set(TRANSITIONS.map((t) => t.kind)).size).toBe(TRANSITION_KINDS.length);
    expect(new Set(TRANSITIONS.map((t) => t.id)).size).toBe(TRANSITIONS.length);
  });

  const voice = (offset = 0) => 0.5 + 0.4 * Math.sin(offset);

  it("moves blocks in and out without a broken number, and lets them rest", () => {
    for (const kind of MOTION_KINDS) {
      for (const settings of [{}, { amount: 0 }, { amount: 3 }, { flip: true }, { amount: 2, flip: true }]) {
        for (const p of steps) expect(JSON.stringify(motionLook(kind, p, MOTION_DEFAULTS[kind].ease, 1, settings)), `${kind} at ${p}`).not.toMatch(broken);
        expect(motionLook(kind, 1, "smooth", 1, settings)).toEqual({});
      }
    }
    for (const kind of LOOP_KINDS) for (const speed of [0.1, 1, 4]) for (let frame = 0; frame < 240; frame += 7) expect(JSON.stringify(loopLook(kind, frame, 30, 0.8, 1, { speed, voice })), kind).not.toMatch(broken);
  });

  it("has a control for every setting of an animation that does something, and none that do nothing", () => {
    const wrong: string[] = [];
    const looks = (kind: MotionKind, easing: Ease, settings = {}) => JSON.stringify(steps.map((p) => motionLook(kind, p, easing, 1, settings)));
    for (const kind of MOTION_KINDS) {
      const { ease } = MOTION_DEFAULTS[kind];
      const plain = looks(kind, ease);
      const works = {
        amount: [0.2, 2.5].some((amount) => looks(kind, ease, { amount }) !== plain),
        flip: looks(kind, ease, { flip: true }) !== plain,
        ease: EASES.some((other) => looks(kind, other) !== plain),
      };
      for (const key of ["amount", "flip", "ease"] as const) if (works[key] !== Boolean(MOTION_USES[kind][key])) wrong.push(`${kind}.${key} ${works[key] ? "works but is not offered" : "is offered but does nothing"}`);
    }
    for (const kind of LOOP_KINDS.filter((k) => k !== "none")) {
      const loop = (amount: number, options = {}) => JSON.stringify(Array.from({ length: 60 }, (_, i) => loopLook(kind, i * 5, 30, amount, 1, { voice: (offset = 0) => 0.5 + 0.4 * Math.sin(i + offset), ...options })));
      if (loop(0.3) === loop(0.9)) wrong.push(`${kind}: strength does nothing`);
      if (loop(0.5, { speed: 0.4 }) === loop(0.5)) wrong.push(`${kind}: speed does nothing`);
      if ((loop(0.5, { voice: () => 0 }) !== loop(0.5)) !== VOICE_LOOPS.has(kind)) wrong.push(`${kind}: voice`);
    }
    expect(wrong).toEqual([]);
  });

  it("waits before an entrance, and is gone before the end when asked", () => {
    const edge = { kind: "fade" as const, ease: "linear" as const, durationInFrames: 10, wait: 20 };
    const at = (frame: number) => motionStyles({ in: edge, out: edge }, frame, 120, 30, 1).edge;
    expect(at(5)).toEqual({ opacity: 0 });
    expect(at(24).opacity).toBeGreaterThan(0);
    expect(at(60)).toEqual({});
    expect(at(95).opacity).toBeLessThan(1);
    expect(at(110)).toEqual({ opacity: 0 });
  });

  it("gives every motion graphic settings it understands", () => {
    const used = new Set<string>();
    for (const { id, block } of MOTION_TEMPLATES) {
      if (block.type !== "motion") continue;
      const def = graphicDef(block.props.kind)!;
      used.add(block.props.kind);
      for (const [key, value] of Object.entries(block.props.params)) expect(resolveParam(def.fields[key], value), `${id}: ${key}`).toEqual(value);
    }
    expect([...used].sort()).toEqual(Object.keys(MOTION_GRAPHICS).sort());
    expect(new Set(MOTION_TEMPLATES.map((t) => t.id)).size).toBe(MOTION_TEMPLATES.length);
  });

  it("knows which motion graphics hide the video", () => {
    // Maps and 360° photos are the picture while they are there, so they have nothing to set.
    const grounds = Object.entries(MOTION_GRAPHICS).filter(([, def]) => "cover" in def.fields || def.category === "Maps").map(([kind, def]) => [kind, Number(def.fields.cover?.value ?? 1)]);
    expect(GROUNDS).toEqual(Object.fromEntries(grounds));
  });

  it("has caption styles, typefaces and looks that hold together", () => {
    for (const { name, style } of CAPTION_TEMPLATES) if (style) expect(CaptionOverrideSchema.safeParse(style).success, name).toBe(true);
    for (const id of TYPEFACE_IDS) expect(TYPEFACES[id].weights).toContain(closestWeight(id, 650));
    expect(PRESETS.map((p) => p.id)).toEqual(PresetIdSchema.options);
  });

  it("leaves a valid project behind every finished style", () => {
    let n = 0;
    for (const recipe of RECIPES) expect(TimelineProjectSchema.safeParse(recipe.apply(sampleProject("editorial-dark"), (prefix) => `${prefix}-${n++}`)).success, recipe.id).toBe(true);
  });

  it("finds places by name, and by their own coordinates", () => {
    expect(placeFrom("São Paulo")?.lat).toBeCloseTo(-23.5);
    expect(placeFrom("The studio: 48.2, 16.4")).toEqual({ name: "The studio", lat: 48.2, lon: 16.4 });
    expect(placeFrom("Atlantis")).toBeNull();
  });
});

describe("changing the shape of the frame", () => {
  it("keeps graphics in the picture, and puts them back where they were", () => {
    const base = sampleProject("editorial-dark");
    const placed = { ...base, overlays: base.overlays.map((o, i) => (i === 0 ? { ...o, transform: { x: 600, y: -300, scale: 1, rotation: 0, opacity: 1 } } : { ...o, transform: undefined, keyframes: undefined })) };
    const tall = setAspect(placed, "9:16");
    expect(Math.abs(tall.overlays[0].transform!.x)).toBeLessThan(200);
    expect(tall.overlays[0].transform!.y).toBeLessThan(-300);
    const back = setAspect(tall, "16:9").overlays[0].transform!;
    expect(Math.abs(back.x - 600)).toBeLessThan(3);
    expect(Math.abs(back.y + 300)).toBeLessThan(3);
    expect(tall.overlays[1]).toBe(placed.overlays[1]);
  });

  it("takes a graphic beside the speaker to the free half under them, and back", () => {
    const beside = { stage: "left" as const, transform: { x: 470, y: -56, scale: 1.4, rotation: 0, opacity: 1 } };
    const tall = refit(beside, "16:9", "9:16");
    expect(tall.transform).toMatchObject({ x: 0, y: -28, scale: 1.14 });
    const back = refit(tall, "9:16", "16:9").transform;
    expect(Math.abs(back.x - 470) + Math.abs(back.y + 56)).toBeLessThan(5);
    expect(back.scale).toBeCloseTo(1.4, 1);
    expect(refit({ ...beside, stage: "right" as const, transform: { ...beside.transform, x: -500 } }, "16:9", "1:1").transform.x).toBe(-8);
    // One that stands on the picture itself goes where it always went.
    expect(refit({ ...beside, transform: { ...beside.transform, x: -300 } }, "16:9", "9:16").transform).toMatchObject({ x: -78, scale: 1.4 });
  });

  it("moves keyed positions along", () => {
    const keyed = { keyframes: { x: [{ frame: 0, value: 500, ease: "smooth" as const }], scale: [{ frame: 0, value: 2, ease: "smooth" as const }] } };
    expect(refit(keyed, "16:9", "9:16").keyframes).toEqual({ x: [{ frame: 0, value: 130, ease: "smooth" }], scale: [{ frame: 0, value: 2, ease: "smooth" }] });
  });
});
