import { describe, expect, it } from "vitest";
import { sampleProject } from "../../data/sample-project";
import { EFFECTS, flashesPerSecond } from "../../remotion/effects";
import { TimelineProjectSchema, type Effect, type OverlayBlock, type TimelineProject, type TranscriptWord } from "../../types/timeline";
import { rebuildCaptions, setCaptionStyle } from "../edl/edit";
import { segmentAt, speedOf } from "../edl/segments";
import { calm, checkVideo, contrastOf, giveCaptionsTime, READABLE, readingTime, wordsOn, type CheckInput } from "./check";

const project = (): TimelineProject => TimelineProjectSchema.parse(sampleProject("editorial-dark"));
const ids = (p: TimelineProject, input?: CheckInput) => checkVideo(p, input).findings.map((f) => f.id.replace(/-[^-]*\d.*$/, ""));
const find = (p: TimelineProject, id: string, input?: CheckInput) => checkVideo(p, input).findings.find((f) => f.id.startsWith(id));
/** Every fix must take away what it says it fixes, and leave a project that can be saved. */
const fixes = (p: TimelineProject, id: string, input?: CheckInput) => {
  const found = find(p, id, input);
  expect(found, id).toBeDefined();
  expect(found!.fix, `${id} has a fix`).toBeDefined();
  const after = found!.fix!.apply(p);
  expect(TimelineProjectSchema.safeParse(after).success).toBe(true);
  expect(find(after, found!.id, input), `${id} is gone`).toBeUndefined();
  return after;
};

describe("contrast", () => {
  it("agrees with the published examples", () => {
    expect(contrastOf("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastOf("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
    expect(contrastOf("#fff", "rgb(0, 0, 255)")).toBeCloseTo(8.59, 2);
  });
  it("judges a see-through ground on the worst picture behind it", () => {
    expect(contrastOf("#ffffff", "rgba(0,0,0,0.1)")).toBeLessThan(2);
    expect(contrastOf("#ffffff", "rgba(8,9,12,0.86)")).toBeGreaterThan(4.5);
    expect(contrastOf("tomato", "#fff")).toBeNull();
  });
});

describe("the check of the video", () => {
  it("finds nothing seriously wrong with the sample", () => {
    expect(checkVideo(project()).findings.filter((f) => f.level === "problem").map((f) => f.title)).toEqual([]);
    expect(checkVideo(project()).passed.length).toBeGreaterThan(3);
  });

  it("notices captions that are missing, hidden or tiny, and puts them back", () => {
    // What was said, with the timings it has in the original clip.
    const p = project();
    const inSource = (frame: number) => { const clip = segmentAt(p.aRollSegments, frame) ?? p.aRollSegments.at(-1)!; return (clip.sourceStartFrame + (frame - clip.startFrame) * speedOf(clip)) / p.fps; };
    const words: TranscriptWord[] = p.captions.flatMap((c) => c.words.map((w) => ({ word: w.text, start: inSource(c.startFrame + w.from), end: inSource(c.startFrame + w.to), confidence: 1, isFiller: false })));
    const heard = { words };
    expect(find({ ...project(), captions: [] }, "captions-none")!.fix).toBeUndefined();
    const hidden = { ...project(), layers: project().layers.map((l) => (l.kind === "captions" ? { ...l, hidden: true } : l)) };
    fixes(hidden, "captions-hidden");
    fixes(setCaptionStyle(project(), { scale: 0.4 }), "captions-small");
    fixes({ ...project(), captions: [] }, "captions-none", heard);
    const full = rebuildCaptions(project(), words);
    expect(full.captions.length).toBeGreaterThan(20);
    const after = fixes({ ...full, captions: full.captions.filter((_, i) => i < 3 || i > 8) }, "captions-gaps", heard);
    expect(after.captions.length).toBeGreaterThanOrEqual(full.captions.length - 1);
    expect(new Set(after.captions.map((c) => c.id)).size).toBe(after.captions.length);
    after.captions.slice(1).forEach((c, i) => expect(c.startFrame).toBeGreaterThanOrEqual(after.captions[i].startFrame + after.captions[i].durationInFrames));
  });

  it("notices captions nobody can make out", () => {
    fixes(setCaptionStyle(project(), { backdrop: "box", backdropColor: "#FFF3C4", backdropOpacity: 1, color: "#FFFFFF" }), "captions-contrast");
    const plain = setCaptionStyle(project(), { mode: "plain", backdrop: "none" });
    fixes(plain, "captions-lost", { light: () => 0.95 });
    expect(ids(plain, { light: () => 0.12 })).not.toContain("captions-lost");
    fixes(setCaptionStyle(plain, { shadow: 0 }), "captions-bare");
  });

  it("gives hurried captions more time where there is room, and never lets them overlap", () => {
    const p = project();
    const rushed = { ...p, captions: p.captions.map((c) => ({ ...c, durationInFrames: Math.max(6, Math.floor(c.durationInFrames * 0.4)) })) };
    expect(find(rushed, "captions-fast")).toBeDefined();
    const after = giveCaptionsTime(rushed);
    const fast = (q: TimelineProject) => q.captions.filter((c) => c.words.map((w) => w.text).join(" ").length / (c.durationInFrames / q.fps) > READABLE).length;
    expect(fast(after)).toBeLessThan(fast(rushed));
    after.captions.slice(1).forEach((c, i) => expect(c.startFrame).toBeGreaterThanOrEqual(after.captions[i].startFrame + after.captions[i].durationInFrames));
    expect(giveCaptionsTime(after)).toBe(after);
  });

  it("slows every effect that can flash too fast", () => {
    for (const [kind, def] of Object.entries(EFFECTS)) {
      for (const pace of [undefined, "flicker"] as const) {
        const most = Object.fromEntries(Object.entries(def.fields).flatMap(([key, spec]) => (spec.type === "number" ? [[key, spec.max]] : [])));
        const wild: Effect = { id: "x", kind, amount: 1, params: most, pace, tempo: 5 };
        expect(flashesPerSecond(calm(wild)), `${kind} ${pace ?? ""}`).toBeLessThanOrEqual(3);
      }
    }
    const p = project();
    const strobe: Effect = { id: "s", kind: "strobe", amount: 1, params: { rate: 9 } };
    const after = fixes({ ...p, aRollSegments: p.aRollSegments.map((s, i) => (i === 0 ? { ...s, effects: [strobe] } : s)) }, "flash-");
    expect(after.aRollSegments[0].effects![0].off).toBeUndefined();
    fixes({ ...p, layers: p.layers.map((l) => (l.kind === "video" ? { ...l, effects: [strobe] } : l)) }, "flash-");
  });

  it("wants graphics to stay until they are read, in colours that can be read", () => {
    const p = project();
    const base = p.overlays[0];
    const quick = { ...base, id: "quick", startFrame: 0, durationInFrames: 20, type: "text", props: { text: "This is a sentence of eleven words that nobody could possibly read", size: 60, align: "center", font: "body", background: "solid", shadow: false } } as OverlayBlock;
    expect(wordsOn(quick)).toBe(12);
    expect(readingTime(12)).toBeGreaterThan(3);
    const alone = { ...p, overlays: [quick] };
    const after = fixes(alone, "hurry-");
    expect(after.overlays[0].durationInFrames / p.fps).toBeGreaterThan(3);
    const boxed: TimelineProject = { ...p, overlays: [quick, { ...quick, id: "next", startFrame: 21 }] };
    expect(find(boxed, "hurry-quick")!.fix).toBeUndefined();
    // The same words a second time need no reading, and another layer is no reason to run into the next graphic.
    expect(find(boxed, "hurry-next")).toBeUndefined();
    const elsewhere = { ...p, layers: [...p.layers, { id: "other", kind: "graphics" as const, name: "Other" }], overlays: [quick, { ...quick, id: "later", layer: "other", startFrame: 50, props: { ...quick.props, text: "Next" } } as OverlayBlock] };
    const longer = find(elsewhere, "hurry-quick")!.fix!.apply(elsewhere).overlays.find((o) => o.id === "quick")!;
    expect(longer.startFrame + longer.durationInFrames).toBe(50);
    fixes({ ...p, overlays: [{ ...base, style: { surface: "#FFFFFF", text: "#EFEFEF" } }] }, "faint-");
  });

  it("notices a 360° view that is still waiting for its photo", () => {
    const sample = project();
    const view = (photo: string) => ({ ...sample, overlays: [...sample.overlays, { id: "view", type: "motion", layer: sample.layers[0].id, startFrame: 0, durationInFrames: 200, placement: "center", props: { kind: "look_around", params: { photo } } } as OverlayBlock] });
    expect(checkVideo(view("")).findings.some((f) => f.id === "stand-in-view")).toBe(true);
    expect(checkVideo(view("/api/media/x.jpg")).findings.some((f) => f.id === "stand-in-view")).toBe(false);
  });

  it("asks loud music to make way for the voice", () => {
    const p = project();
    const layer = p.layers.find((l) => l.kind === "sound")?.id ?? "music";
    const layers = p.layers.some((l) => l.id === layer) ? p.layers : [...p.layers, { id: layer, kind: "sound" as const, name: "Music" }];
    const bed = { id: "bed", name: "Piano", src: "/x.mp3", layer, startFrame: 0, durationInFrames: 600, sourceStartFrame: 0, sourceDurationInFrames: 900, volume: 0.9, fadeInFrames: 0, fadeOutFrames: 0, duck: false };
    fixes({ ...p, layers, audio: [bed] } as TimelineProject, "bed-");
  });
});
