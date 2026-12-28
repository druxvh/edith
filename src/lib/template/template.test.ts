import { describe, expect, it } from "vitest";
import { sampleProject } from "../../data/sample-project";
import { BrandTemplateSchema, type BrandTemplate } from "../../types/template";
import { TimelineProjectSchema, type TimelineProject } from "../../types/timeline";
import { setChapters } from "../edl/chapters";
import { addOverlay, deleteSegment, NEUTRAL_GRADE, withSegments } from "../edl/edit";
import { isStill, packSegments, talkSpan, totalDuration } from "../edl/segments";
import { applyTemplate, factsFor, filled, putChapterCards, removeTemplate } from "./apply";
import { collectTemplate, templateParts } from "./collect";
import { chapterCard, fromStarter, STARTERS } from "./starters";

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

it("gives a video its own look back, but not what was changed since", () => {
  const graded = made.find((t) => t.grade)!;
  const first = plain.aRollSegments[0].id;
  const start = { ...plain, theme: { accent: "#123456" }, captionStyle: { mode: "pop" as const }, aRollSegments: plain.aRollSegments.map((s) => (s.id === first ? { ...s, grade: { ...NEUTRAL_GRADE, exposure: 0.2 } } : s)) };
  const dressed = put(graded, start);
  expect(dressed.activePresetId).toBe(graded.look);
  expect(dressed.aRollSegments.find((s) => s.id === first)!.grade).toMatchObject({ exposure: 0.2, look: "none" });
  expect(removeTemplate(dressed)).toEqual(removeTemplate(put(made[0], dressed)));
  const off = removeTemplate(TimelineProjectSchema.parse(JSON.parse(JSON.stringify(dressed))));
  expect(off).toMatchObject({ activePresetId: plain.activePresetId, theme: { accent: "#123456" }, captionStyle: { mode: "pop" } });
  expect(off.aRollSegments.map((s) => s.grade?.exposure ?? null)).toEqual(start.aRollSegments.map((s) => s.grade?.exposure ?? null));
  expect(off).not.toHaveProperty("dressed");
  expect(removeTemplate({ ...dressed, captionStyle: { mode: "box" } })).toMatchObject({ activePresetId: plain.activePresetId, captionStyle: { mode: "box" } });
});

describe("chapter cards", () => {
  const story = setChapters(plain, [{ id: "a", frame: 0, title: "How it began" }, { id: "b", frame: 1500, title: "The mistake" }]);
  const carded = made.filter((t) => t.chapter);
  it.each(carded.map((t, i) => [STARTERS[made.indexOf(t)].name, i] as const))("“%s” puts one in front of every chapter", (_, i) => {
    const template = carded[i];
    const dressed = put(template, story);
    sound(dressed);
    const cards = dressed.aRollSegments.filter((s) => s.name === "Chapter");
    // A title straight after an intro says nothing new, unless it is counted.
    expect(cards).toHaveLength(JSON.stringify(template.chapter).includes("{number}") ? 2 : 1);
    expect(JSON.stringify(dressed.overlays)).toContain("The mistake");
    expect(JSON.stringify(dressed)).not.toMatch(/\{(chapter|number)\}/);
    const twice = put(template, dressed);
    expect(twice.aRollSegments.filter((s) => s.name === "Chapter")).toHaveLength(cards.length);
    const bare = removeTemplate(dressed);
    expect(bare.aRollSegments.map((s) => s.id)).toEqual(plain.aRollSegments.flatMap((s) => (s.startFrame < 1500 && s.startFrame + s.durationInFrames > 1500 && !bare.aRollSegments.some((b) => b.id === s.id && b.durationInFrames === s.durationInFrames) ? bare.aRollSegments.filter((b) => b.sourceStartFrame >= s.sourceStartFrame && b.sourceStartFrame < s.sourceStartFrame + s.durationInFrames).map((b) => b.id) : [s.id])));
    expect(bare.durationInFrames).toBe(plain.durationInFrames);
    const again = collectTemplate(dressed, { id: "again", name: "Again", now: 2, known: { show: template.show, logo: template.logo, host: template.host } });
    expect(JSON.stringify(again.chapter)).toContain("{chapter}");
    expect(again.chapter!.durationInFrames).toBe(template.chapter!.durationInFrames);
  });

  it("leave a graphic alone that begins on the end of a card", () => {
    const dressed = put(carded[0], story);
    const card = dressed.aRollSegments.findLast((s) => s.name === "Chapter")!;
    const mine = addOverlay(dressed, { type: "text", placement: "center", props: { text: "By hand", size: 40, align: "center", font: "body", background: "none", shadow: false } }, card.startFrame + card.durationInFrames - 3, "mine", { durationInFrames: 60, newLayer: "own" })!;
    const again = put(carded[0], mine);
    sound(again);
    const kept = again.overlays.find((o) => o.id === "mine");
    expect(kept).toMatchObject({ durationInFrames: 57 });
    const after = again.aRollSegments.findLast((s) => s.name === "Chapter")!;
    expect(kept!.startFrame).toBe(after.startFrame + after.durationInFrames);
  });

  it("keep their layers to themselves when something is added by hand", () => {
    const dressed = put(made[0], story);
    const text = { type: "text" as const, placement: "center" as const, props: { text: "By hand", size: 40, align: "center" as const, font: "body" as const, background: "none" as const, shadow: false } };
    // A moment in the talk with nothing on but what the template keeps on.
    const talk = talkSpan(dressed.aRollSegments);
    const quiet = (frame: number) => dressed.overlays.every((o) => o.lasts || o.startFrame >= frame + 150 || o.startFrame + o.durationInFrames <= frame);
    const free = Array.from({ length: talk.to - talk.from - 150 }, (_, i) => talk.from + i).find(quiet)!;
    expect(free).toBeDefined();
    const one = addOverlay(dressed, text, free, "one", { durationInFrames: 60, newLayer: "x1" })!;
    const two = addOverlay(one, text, free, "two", { durationInFrames: 60, newLayer: "x2" })!;
    const filling = { type: "motion" as const, placement: "center" as const, props: { kind: "versus", params: {} } };
    const three = addOverlay(two, filling, free, "three", { durationInFrames: 60, newLayer: "x3" })!;
    const four = addOverlay(three, filling, free + 90, "four", { durationInFrames: 60, newLayer: "x4" })!;
    sound(four);
    const depth = (id: string) => four.layers.findIndex((l) => l.id === four.overlays.find((o) => o.id === id)!.layer);
    const logo = four.layers.findIndex((l) => l.id === "tpl-brand-logo");
    for (const id of ["one", "two", "three", "four"]) expect(four.overlays.find((o) => o.id === id)!.layer).not.toMatch(/^tpl-/);
    // The logo stays in front of what is beside the speaker, and out of the way of what fills the picture.
    expect(depth("two")).toBeLessThan(depth("one"));
    expect(logo).toBeLessThan(depth("two"));
    expect(depth("three")).toBeLessThan(logo);
    expect(four.overlays.find((o) => o.id === "four")!.layer).toBe(four.overlays.find((o) => o.id === "three")!.layer);
  });

  it("go on a video without a template as ordinary clips", () => {
    const dressed = putChapterCards(story, chapterCard("giant_title", {}, 2.4), ids());
    sound(dressed);
    expect(dressed.aRollSegments.filter((s) => s.name === "Chapter")).toHaveLength(2);
    expect(removeTemplate(dressed).aRollSegments).toHaveLength(dressed.aRollSegments.length);
  });

  it("come after a line that is heard first, and after the intro", () => {
    const [head, ...rest] = plain.aRollSegments;
    const taste = { ...rest[3], id: "hook", teaser: true };
    const opened = withSegments(story, [taste, head, ...rest]);
    const dressed = put(made[0], opened);
    sound(dressed);
    expect(dressed.aRollSegments.slice(0, 2).map((s) => [s.id, isStill(s)])).toEqual([["hook", false], [dressed.aRollSegments[1].id, true]]);
    expect(dressed.aRollSegments[1].name).toBe("Intro");
    expect(talkSpan(dressed.aRollSegments).from).toBe(taste.durationInFrames + made[0].intro!.durationInFrames);
    for (const o of dressed.overlays.filter((b) => b.lasts === "talk")) expect(o.startFrame).toBe(talkSpan(dressed.aRollSegments).from);
  });
});
