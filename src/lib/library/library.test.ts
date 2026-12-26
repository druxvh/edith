import { describe, expect, it } from "vitest";
import { graphicDef, MOTION_GRAPHICS } from "../../remotion/graphics";
import { resolveParam } from "../../remotion/graphics/define";
import { placeFrom } from "../../remotion/graphics/land";
import { loopLook, MOTION_DEFAULTS, motionLook } from "../../remotion/fx/motion";
import { defaultColor, defaultDirection, transitionLook, TRANSITION_USES } from "../../remotion/fx/transitions";
import { PRESETS } from "../../remotion/presets";
import { closestWeight, TYPEFACES } from "../../remotion/typefaces";
import { sampleProject } from "../../data/sample-project";
import { CaptionOverrideSchema, LOOP_KINDS, MOTION_KINDS, PresetIdSchema, TimelineProjectSchema, TRANSITION_KINDS, TYPEFACE_IDS } from "../../types/timeline";
import { refit, setAspect } from "../edl/edit";
import { CAPTION_TEMPLATES } from "./animations";
import { MOTION_TEMPLATES } from "./motion";
import { RECIPES } from "./recipes";
import { TRANSITIONS } from "./transitions";

const steps = Array.from({ length: 21 }, (_, i) => i / 20);
/** Styles are text by the time they are drawn, so a sum gone wrong shows up as one of these words. */
const broken = /NaN|Infinity|undefined/;

describe("everything in the library", () => {
  it("draws every transition without a broken number, in every direction and shape of frame", () => {
    for (const kind of TRANSITION_KINDS) {
      for (const [width, height] of [[1920, 1080], [1080, 1920]]) {
        for (const direction of ["left", "right", "up", "down"] as const) {
          for (const p of steps) {
            const look = transitionLook(kind, p, { direction, ease: "smooth", intensity: 0.5, color: defaultColor(kind), accents: ["#10B981", "#FFFFFF", "#0B0D12"], width, height });
            expect(JSON.stringify(look), `${kind} ${direction} at ${p}`).not.toMatch(broken);
          }
        }
      }
    }
  });

  it("only offers transition settings that the kind uses", () => {
    for (const { name, kind, direction, intensity, color } of TRANSITIONS) {
      const uses = TRANSITION_USES[kind];
      expect([name, direction !== undefined && direction !== defaultDirection(kind) && !uses.direction, intensity !== undefined && !uses.intensity, color !== undefined && !uses.color]).toEqual([name, false, false, false]);
    }
  });

  it("moves blocks in and out without a broken number, and lets them rest", () => {
    for (const kind of MOTION_KINDS) {
      for (const p of steps) expect(JSON.stringify(motionLook(kind, p, MOTION_DEFAULTS[kind].ease, 1)), `${kind} at ${p}`).not.toMatch(broken);
      expect(motionLook(kind, 1, "smooth", 1)).toEqual({});
    }
    for (const kind of LOOP_KINDS) for (let frame = 0; frame < 240; frame += 7) expect(JSON.stringify(loopLook(kind, frame, 30, 0.8, 1)), kind).not.toMatch(broken);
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

  it("moves keyed positions along", () => {
    const keyed = { keyframes: { x: [{ frame: 0, value: 500, ease: "smooth" as const }], scale: [{ frame: 0, value: 2, ease: "smooth" as const }] } };
    expect(refit(keyed, "16:9", "9:16").keyframes).toEqual({ x: [{ frame: 0, value: 130, ease: "smooth" }], scale: [{ frame: 0, value: 2, ease: "smooth" }] });
  });
});
