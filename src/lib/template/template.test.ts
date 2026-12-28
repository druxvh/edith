import { describe, expect, it } from "vitest";
import { sampleProject } from "../../data/sample-project";
import { BrandTemplateSchema, type BrandTemplate } from "../../types/template";
import { TimelineProjectSchema, type TimelineProject } from "../../types/timeline";
import { addOverlay, deleteSegment } from "../edl/edit";
import { isStill, packSegments, talkSpan, totalDuration } from "../edl/segments";
import { applyTemplate, factsFor, filled, removeTemplate } from "./apply";
import { collectTemplate, templateParts } from "./collect";
import { fromStarter, STARTERS } from "./starters";

const ids = () => { let n = 0; return (prefix: string) => `${prefix}-t${n++}`; };
const today = new Date(2027, 0, 5);
const plain = sampleProject("editorial-dark");
const made = STARTERS.map((starter, i): BrandTemplate => ({ ...fromStarter(starter, `t${i}`, 1, { show: "The Long Table", logo: "/api/media/logo.png" }), host: { name: "Mira Osei", role: "Host" } }));
const put = (template: BrandTemplate, on: TimelineProject = plain) => applyTemplate(on, template, factsFor(template, on, today), ids());
const sound = (project: TimelineProject) => {
  expect(TimelineProjectSchema.safeParse(project).error).toBeUndefined();
  expect(project.aRollSegments).toEqual(packSegments(project.aRollSegments));
  expect(project.durationInFrames).toBe(totalDuration(project.aRollSegments));
  const layers = new Set(project.layers.map((l) => l.id));
  for (const block of [...project.overlays, ...(project.audio ?? [])]) {
    expect(layers.has(block.layer), block.id).toBe(true);
    expect(block.startFrame + block.durationInFrames, block.id).toBeLessThanOrEqual(project.durationInFrames);
  }
  for (const layer of layers) {
    const row = [...project.overlays, ...(project.audio ?? [])].filter((b) => b.layer === layer).sort((a, b) => a.startFrame - b.startFrame);
    row.forEach((b, i) => i > 0 && expect(b.startFrame, `${layer}: ${b.id}`).toBeGreaterThanOrEqual(row[i - 1].startFrame + row[i - 1].durationInFrames));
  }
};

it("fills in names, and leaves nothing behind for what is not known", () => {
  const facts = { ...factsFor({ show: "The Long Table", logo: "", host: undefined }, { title: "On rest" }, today) };
  expect(filled({ a: "{title}", b: ["{show}, {date}"], c: { d: "{logo}" }, e: 3, f: "{nobody}" }, facts)).toEqual({ a: "On rest", b: ["The Long Table, 5 January 2027"], c: { d: "" }, e: 3, f: "{nobody}" });
});

describe.each(made.map((t) => [t.name, t] as const).map(([, t], i) => [STARTERS[i].name, t] as const))("the “%s” template", (_, template) => {
  it("is a valid document and says what it does", () => {
    expect(BrandTemplateSchema.safeParse(template).error).toBeUndefined();
    expect(templateParts(template)).toEqual(expect.arrayContaining(["Intro", "Name straps", "Outro"]));
  });

  it("dresses a video and comes off again without a trace", () => {
    const dressed = put(template);
    sound(dressed);
    const { from, to } = talkSpan(dressed.aRollSegments);
    expect(from).toBe(template.intro!.durationInFrames);
    expect(dressed.durationInFrames - to).toBe(template.outro!.durationInFrames);
    expect(to - from).toBe(plain.durationInFrames);
    expect(JSON.stringify(dressed)).not.toMatch(/\{(title|show|logo|host|role|date)\}/);
    // What was made by hand is all still there, on the words it belongs to.
    for (const o of plain.overlays) expect(dressed.overlays.find((n) => n.id === o.id)!.startFrame).toBe(o.startFrame + from);
    const bare = removeTemplate(dressed);
    sound(bare);
    expect(bare.aRollSegments.map((s) => s.id)).toEqual(plain.aRollSegments.map((s) => s.id));
    expect(bare.overlays.map((o) => [o.id, o.startFrame])).toEqual(plain.overlays.map((o) => [o.id, o.startFrame]));
    expect(bare.layers.map((l) => l.id)).toEqual(plain.layers.map((l) => l.id));
    expect(bare.transitions).toEqual(plain.transitions);
  });

  it("can be put on again, or over another one, without doubling anything", () => {
    const once = put(template);
    const twice = put(template, once);
    sound(twice);
    expect(twice.aRollSegments.filter(isStill)).toHaveLength(2);
    expect(twice.overlays).toHaveLength(once.overlays.length);
    expect(put(made[(made.indexOf(template) + 1) % made.length], once).aRollSegments.filter(isStill)).toHaveLength(2);
  });

  it("keeps the logo on for the whole talk when the talk is cut", () => {
    const dressed = put(template);
    const cut = deleteSegment(dressed, dressed.aRollSegments[3].id);
    sound(cut);
    const { from, to } = talkSpan(cut.aRollSegments);
    for (const o of cut.overlays.filter((b) => b.lasts === "talk")) expect([o.startFrame, o.startFrame + o.durationInFrames]).toEqual([from, to]);
  });

  it("survives being saved from the video it dressed", () => {
    const dressed = put(template);
    const again = collectTemplate(dressed, { id: "again", name: "Again", now: 2, known: template });
    expect(BrandTemplateSchema.safeParse(again).error).toBeUndefined();
    expect(again.intro!.durationInFrames).toBe(template.intro!.durationInFrames);
    expect(again.outro!.durationInFrames).toBe(template.outro!.durationInFrames);
    const kinds = (t: BrandTemplate) => t.lasting.map((o) => o.type === "motion" && o.props.kind).sort();
    expect(kinds(again)).toEqual(kinds(template));
    expect(JSON.stringify(again.intro)).toContain(template.intro!.overlays.some((o) => JSON.stringify(o).includes("{title}")) ? "{title}" : "{logo}");
    expect(JSON.stringify(again)).not.toContain(plain.title);
    const other = { ...plain, title: "Another talk" };
    const next = put(again, other);
    sound(next);
    expect(next.durationInFrames).toBe(dressed.durationInFrames);
  });
});

it("gives everyone who has a name a strap, away from other graphics", () => {
  const dressed = put(made[0], { ...plain, overlays: plain.overlays.filter((o) => o.type !== "lower_third") });
  const straps = dressed.overlays.filter((o) => o.type === "lower_third");
  expect(straps.map((o) => o.type === "lower_third" && o.props.heading).sort()).toEqual(["Jake", "Surma"]);
  for (const strap of straps) for (const o of dressed.overlays) if (o.id !== strap.id && !o.lasts) expect(o.startFrame + o.durationInFrames <= strap.startFrame || o.startFrame >= strap.startFrame + strap.durationInFrames).toBe(true);
});

it("saves a video made by hand as a template", () => {
  let project = put(made[0]);
  project = addOverlay(project, { type: "text", placement: "center", props: { text: `Now: ${project.title}`, size: 40, align: "center", font: "body", background: "none", shadow: false } }, 10, "mine", { durationInFrames: 60 })!;
  const saved = collectTemplate(project, { id: "x", name: "Mine", now: 3, known: made[0] });
  expect(JSON.stringify(saved.intro)).toContain("Now: {title}");
});
