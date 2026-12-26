import { describe, expect, it } from "vitest";
import { sampleProject } from "../../data/sample-project";
import { EFFECTS, effectParams, flashesPerSecond, worksOn } from "../../remotion/effects";
import { EFFECT_CATEGORIES, type Surface } from "../../remotion/effects/define";
import { drawEffects, type DrawnEffects, type EffectScene } from "../../remotion/effects/stack";
import { resolveParam, type Field } from "../../remotion/graphics/define";
import { PRESETS } from "../../remotion/presets";
import { EFFECT_PACES, MAX_EFFECTS, TimelineProjectSchema, type Effect, type Param } from "../../types/timeline";
import * as edit from "../edl/edit";
import { layerById, videoLayer } from "../edl/layers";
import { EFFECT_TEMPLATES } from "./effects";

const { palette } = Object.values(PRESETS)[0];
const scene = (on: Surface, at: number, more: Partial<EffectScene> = {}): EffectScene => ({ on, at, length: 120, fps: 30, unit: 1, width: 1920, height: 1080, screen: 1, voice: (offset = 0) => 0.5 + 0.4 * Math.sin((at + offset) / 4), palette, ...more });
const make = (kind: string, params: Record<string, Param> = {}, more: Partial<Effect> = {}): Effect => ({ id: "a", kind, amount: 1, params, ...more });
const draw = (kind: string, params: Record<string, Param>, on: Surface, at: number, more: Partial<EffectScene> = {}): DrawnEffects | null => drawEffects([make(kind, params)], scene(on, at, more), "t");
const broken = /NaN|Infinity|undefined|null/;
const frames = [0, 7, 40, 63, 119];

/** Other values worth trying for a setting: both ends of a range, every choice, the other way round. */
function others(spec: Field): Param[] {
  if (spec.type === "number") return [spec.min, spec.max, (spec.min + spec.max) / 2].filter((v) => v !== spec.value);
  if (spec.type === "toggle") return [!spec.value];
  if (spec.type === "choice") return spec.options.map(([value]) => value).filter((v) => v !== spec.value);
  if (spec.type === "color") return ["#12C48B", "#E0205A"];
  throw new Error(`No test values for ${spec.type}`);
}

/** Every name an SVG filter reads must have been made by an earlier step. */
function missingInputs(markup: string): string[] {
  const made = new Set(["SourceGraphic", "SourceAlpha"]);
  const missing: string[] = [];
  for (const [, tag, rest] of markup.matchAll(/<(\/?fe[A-Za-z]+)((?:\s+[a-zA-Z0-9-]+="[^"]*")*)\s*\/?>/g)) {
    for (const [, name] of rest.matchAll(/\sin2?="([^"]*)"/g)) if (!made.has(name)) missing.push(`${tag} reads ${name}`);
    for (const [, name] of rest.matchAll(/\sresult="([^"]*)"/g)) made.add(name);
  }
  // A merge names its result before its children, so a second look forgives those.
  return missing;
}

describe("effects", () => {
  it("draws every effect on everything it says it works on, at both ends of every setting", () => {
    for (const [kind, def] of Object.entries(EFFECTS)) {
      expect(def.on.length, kind).toBeGreaterThan(0);
      expect(EFFECT_CATEGORIES, kind).toContain(def.category);
      for (const on of def.on) {
        const tries: Record<string, Param>[] = [{}, ...Object.entries(def.fields).flatMap(([key, spec]) => others(spec).map((value) => ({ [key]: value })))];
        for (const params of tries) {
          for (const at of frames) {
            const drawn = draw(kind, params, on, at);
            expect(JSON.stringify(drawn ?? {}), `${kind} on ${on} at ${at} with ${JSON.stringify(params)}`).not.toMatch(broken);
            for (const { markup } of drawn?.defs ?? []) expect(missingInputs(markup), `${kind} on ${on} with ${JSON.stringify(params)}`).toEqual([]);
          }
        }
      }
    }
  });

  it("changes the picture with every setting of every effect", () => {
    const dead: string[] = [];
    for (const [kind, def] of Object.entries(EFFECTS)) {
      for (const [key, spec] of Object.entries(def.fields)) {
        const live = def.on.some((on) => {
          const plain = frames.concat([12, 18, 25, 33, 51, 77, 90, 104]).map((at) => JSON.stringify(draw(kind, {}, on, at)));
          return others(spec).some((value) => frames.concat([12, 18, 25, 33, 51, 77, 90, 104]).some((at, i) => JSON.stringify(draw(kind, { [key]: value }, on, at)) !== plain[i]));
        });
        // Some settings belong to one choice of another, such as a second colour that is off.
        const alone = live || Object.entries(def.fields).some(([other, spec2]) => other !== key && others(spec2).some((set) => def.on.some((on) => others(spec).some((value) => frames.some((at) => JSON.stringify(draw(kind, { [other]: set, [key]: value }, on, at)) !== JSON.stringify(draw(kind, { [other]: set }, on, at)))))));
        if (!alone) dead.push(`${kind}.${key}`);
      }
    }
    expect(dead).toEqual([]);
  });

  it("leaves the picture alone at no strength, when switched off, and where it does not belong", () => {
    for (const [kind, def] of Object.entries(EFFECTS)) {
      const on = def.on[0];
      expect(drawEffects([make(kind, {}, { amount: 0 })], scene(on, 40), "t"), kind).toBeNull();
      expect(drawEffects([make(kind, {}, { off: true })], scene(on, 40), "t"), kind).toBeNull();
      for (const other of (["picture", "graphic", "area"] as const).filter((s) => !worksOn(kind, s))) expect(drawEffects([make(kind)], scene(other, 40), "t"), `${kind} on ${other}`).toBeNull();
    }
    expect(drawEffects([make("from_the_future")], scene("picture", 0), "t")).toBeNull();
  });

  it("follows its pace, and never leaves 0 to 1", () => {
    const strength = (pace: Effect["pace"], at: number, tempo = 1) => Number(/opacity\(([\d.]+)\)/.exec(drawEffects([make("see_through", { opacity: 0 }, { pace, tempo })], scene("picture", at), "t")?.filter ?? "opacity(1)")![1]);
    // See-through at full strength leaves nothing, so what is left is one minus the strength.
    expect(strength("steady", 60)).toBe(0);
    expect(strength("fade_in", 0)).toBeGreaterThan(strength("fade_in", 20));
    expect(strength("fade_in", 60)).toBe(0);
    expect(strength("fade_out", 119)).toBeGreaterThan(strength("fade_out", 100));
    for (const pace of EFFECT_PACES) for (let at = 0; at < 120; at++) expect(strength(pace, at, 2.5), pace).toBeGreaterThanOrEqual(0);
  });

  it("offers ready-made effects with settings they understand, and shows every kind", () => {
    const used = new Set<string>();
    for (const { id, seeds, on } of EFFECT_TEMPLATES) {
      expect(on.length, id).toBeGreaterThan(0);
      for (const { kind, params = {} } of seeds) {
        used.add(kind);
        for (const [key, value] of Object.entries(params)) {
          expect(Object.keys(EFFECTS[kind].fields), `${id}: ${kind}`).toContain(key);
          expect(resolveParam(EFFECTS[kind].fields[key], value), `${id}: ${kind}.${key}`).toEqual(value);
        }
      }
    }
    expect([...used].sort()).toEqual(Object.keys(EFFECTS).sort());
    expect(new Set(EFFECT_TEMPLATES.map((t) => t.id)).size).toBe(EFFECT_TEMPLATES.length);
  });

  it("knows what flashes", () => {
    expect(flashesPerSecond(make("strobe"))).toBeLessThanOrEqual(3);
    expect(flashesPerSecond(make("strobe", { rate: 8 }))).toBe(8);
    expect(flashesPerSecond(make("blur", {}, { pace: "flicker" }))).toBeGreaterThan(3);
    expect(flashesPerSecond(make("strobe", {}, { off: true }))).toBe(0);
    expect(flashesPerSecond(make("blur"))).toBe(0);
  });

  it("falls back to its own settings when a stored one makes no sense", () => {
    expect(effectParams(EFFECTS.blur, { radius: "wide" as Param })).toEqual(effectParams(EFFECTS.blur, {}));
  });
});

describe("editing effects", () => {
  const sample = sampleProject("keynote");
  let count = 0;
  const id = () => `fx-${count++}`;
  const clip = { on: "clip" as const, id: sample.aRollSegments[0].id };

  it("adds, tunes, orders and removes", () => {
    let p = edit.addEffects(sample, clip, [{ kind: "blur" }, { kind: "vignette", params: { strength: 0.4 } }], id);
    const [blur, vignette] = edit.effectsOf(p, clip);
    p = edit.setEffectParam(p, clip, blur.id, "radius", 30);
    p = edit.moveEffect(p, clip, vignette.id, -1);
    expect(edit.effectsOf(p, clip).map((e) => [e.kind, e.params])).toEqual([["vignette", { strength: 0.4 }], ["blur", { radius: 30 }]]);
    p = edit.updateEffect(p, clip, blur.id, { amount: 0.5, pace: "pulse" });
    p = edit.resetEffect(p, clip, blur.id);
    expect(edit.effectsOf(p, clip)[1]).toEqual({ id: blur.id, kind: "blur", amount: 1, params: {} });
    expect(() => TimelineProjectSchema.parse(p)).not.toThrow();
    p = edit.removeEffect(edit.removeEffect(p, clip, blur.id), clip, vignette.id);
    expect(p.aRollSegments[0].effects).toBeUndefined();
  });

  it("holds no more than it may, and nothing that cannot work there", () => {
    const many = edit.addEffects(sample, clip, Array.from({ length: 30 }, () => ({ kind: "blur" })), id);
    expect(edit.effectsOf(many, clip)).toHaveLength(MAX_EFFECTS);
    expect(edit.addEffects(sample, clip, [{ kind: "drop_shadow" }], id)).toBe(sample);
  });

  it("asks for the same empty list every time, so nothing redraws for it", () => {
    expect(edit.effectsOf(sample, clip)).toBe(edit.effectsOf(sample, { on: "layer", id: videoLayer(sample).id }));
  });

  it("puts a block of effects on a layer of its own, behind the captions", () => {
    const p = edit.addAdjustment(sample, [{ kind: "blur" }], 30, { block: "b", layer: "l", effect: id })!;
    const layer = layerById(p, "l")!;
    expect(layer.role).toBe("effects");
    expect(p.layers.indexOf(layer)).toBe(p.layers.findIndex((l) => l.kind === "captions") + 1);
    expect(p.overlays.find((o) => o.id === "b")).toMatchObject({ type: "adjustment", startFrame: 30, layer: "l" });
    // A second one shares the layer when there is room, and gets another when there is not.
    const next = edit.addAdjustment(p, [{ kind: "blur" }], 400, { block: "c", layer: "m", effect: id })!;
    expect(next.overlays.find((o) => o.id === "c")!.layer).toBe("l");
    const both = edit.addAdjustment(p, [{ kind: "blur" }], 40, { block: "d", layer: "n", effect: id })!;
    expect(both.overlays.find((o) => o.id === "d")).toMatchObject({ layer: "n", startFrame: 40 });
    expect(both.layers.findIndex((l) => l.id === "n")).toBe(both.layers.findIndex((l) => l.id === "l") - 1);
    // A graphic added now goes behind the effects, on an ordinary layer.
    const graphic = edit.addOverlay(both, "stat_counter", 40, "g")!;
    expect(layerById(graphic, graphic.overlays.find((o) => o.id === "g")!.layer)?.role).toBeUndefined();
    expect(() => TimelineProjectSchema.parse(both)).not.toThrow();
    expect(edit.addAdjustment(sample, [{ kind: "shake" }], 0, { block: "x", layer: "y", effect: id })).toBeNull();
  });

  it("keeps effects when a clip is split, and gives every clip the same on request", () => {
    const p = edit.addEffects(sample, clip, [{ kind: "comic" }], id);
    const every = edit.effectsOnEveryClip(p, clip.id, id);
    expect(every.aRollSegments.every((s) => s.effects?.[0].kind === "comic")).toBe(true);
    const ids = every.aRollSegments.flatMap((s) => s.effects!.map((e) => e.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
