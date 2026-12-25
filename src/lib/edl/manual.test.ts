import { describe, expect, it } from "vitest";
import { SAMPLE_TRANSCRIPT } from "../../data/sample";
import { SAMPLE_PLAN } from "../../data/sample-plan";
import { sampleProject } from "../../data/sample-project";
import { buildClips } from "../../remotion/clips";
import { EASES, OVERLAY_TYPES, TimelineProjectSchema, type OverlayBlock, type TimelineProject } from "../../types/timeline";
import { clipKeys, ease, setKey, shiftKeys, valueAt } from "./animate";
import { redirectProject } from "./applyPlan";
import * as edit from "./edit";
import { sourceEnd, sourceToTimelineExact, timelineToSource } from "./segments";

const base = sampleProject("editorial-dark");
const wordsOf = (p: TimelineProject) => p.captions.flatMap((c) => c.words.map((w) => w.text));

function expectValid(project: TimelineProject) {
  const parsed = TimelineProjectSchema.safeParse(project);
  expect(parsed.error?.issues ?? []).toEqual([]);
  const lanes = [
    project.aRollSegments,
    project.captions,
    ...[0, 1, 2].map((t) => project.overlays.filter((o) => edit.trackOf(o) === t)),
    ...[0, 1].map((t) => (project.audio ?? []).filter((a) => a.track === t)),
  ];
  for (const lane of lanes) {
    lane.forEach((block, i) => {
      if (i > 0) expect(block.startFrame).toBeGreaterThanOrEqual(lane[i - 1].startFrame + lane[i - 1].durationInFrames);
      expect(block.startFrame + block.durationInFrames).toBeLessThanOrEqual(project.durationInFrames);
    });
  }
  for (const caption of project.captions) {
    // Every word must be on screen while its caption is, or it would silently vanish.
    for (const word of caption.words) expect(word.to).toBeLessThanOrEqual(caption.durationInFrames);
  }
  expect(new Set(project.captions.map((c) => c.id)).size).toBe(project.captions.length);
  expect(new Set(project.aRollSegments.map((s) => s.id)).size).toBe(project.aRollSegments.length);
  // No two clips may play the same source frame.
  const bySource = [...project.aRollSegments].sort((a, b) => a.sourceStartFrame - b.sourceStartFrame);
  bySource.slice(1).forEach((s, i) => expect(s.sourceStartFrame).toBeGreaterThanOrEqual(sourceEnd(bySource[i])));
  expect(sourceEnd(bySource.at(-1)!)).toBeLessThanOrEqual(project.sourceDurationInFrames);
}

describe("easing and keyframes", () => {
  it("starts at 0 and lands on 1 for every ease", () => {
    for (const kind of EASES) {
      expect(ease(kind, 0)).toBeCloseTo(0, 2);
      expect(ease(kind, 1)).toBeCloseTo(1, 5);
    }
  });

  it("holds outside its keys and travels between them", () => {
    const keys = [
      { frame: 10, value: 0, ease: "linear" as const },
      { frame: 20, value: 100, ease: "linear" as const },
    ];
    expect([0, 10, 15, 20, 99].map((f) => valueAt(7, keys, f))).toEqual([0, 0, 50, 100, 100]);
    expect(valueAt(7, undefined, 5)).toBe(7);
  });

  it("keeps the picture unchanged when a block is trimmed from the left or right", () => {
    const map = { x: setKey(setKey(undefined, 0, 0), 60, 120).map((k) => ({ ...k, ease: "linear" as const })) };
    const shifted = shiftKeys(map, 20)!;
    for (const f of [0, 10, 40]) expect(valueAt(0, shifted.x, f)).toBeCloseTo(valueAt(0, map.x, f + 20), 5);
    const clipped = clipKeys(map, 31)!;
    expect(clipped.x!.at(-1)).toMatchObject({ frame: 30, value: 60 });
  });

  it("changes a plain value, but adds a key once a property is animated", () => {
    const { id } = base.overlays[0];
    const get = (p: TimelineProject) => p.overlays.find((o) => o.id === id)!;
    const plain = edit.setTransform(base, id, { x: 40, scale: 1.5 }, 12);
    expect(get(plain).transform).toMatchObject({ x: 40, scale: 1.5, opacity: 1 });
    expect(get(plain).keyframes).toBeUndefined();

    const on = edit.toggleTransformKeys(plain, id, "x", 12);
    const moved = edit.setTransform(on, id, { x: 200 }, 40);
    expect(get(moved).keyframes?.x).toMatchObject([{ frame: 12, value: 40 }, { frame: 40, value: 200 }]);
    expect(edit.transformAt(get(moved), 26).x).toBeGreaterThan(40);
    const off = edit.toggleTransformKeys(moved, id, "x", 40);
    expect(get(off).keyframes).toBeUndefined();
    expect(get(off).transform?.x).toBe(200);
    expectValid(moved);
  });
});

describe("graphic tracks", () => {
  it("adds every type at the playhead, going up a track when the first is busy", () => {
    const busy = base.overlays[0].startFrame + 5;
    for (const type of OVERLAY_TYPES) {
      const next = edit.addOverlay(base, type, busy, "new")!;
      expectValid(next);
      expect(next.overlays.find((o) => o.id === "new")).toMatchObject({ type, startFrame: busy, track: 1 });
    }
  });

  it("moves between tracks and duplicates with its settings", () => {
    const { id, startFrame } = base.overlays[1];
    const up = edit.moveOverlay(base, id, startFrame, 2);
    expect(up.overlays.find((o) => o.id === id)).toMatchObject({ track: 2, startFrame });
    const styled = edit.updateOverlay(up, id, (o) => ({ ...o, style: { accent: "#ff0000" } }) as OverlayBlock);
    const copy = edit.duplicateOverlay(styled, styled.overlays.find((o) => o.id === id)!, 1000, "copy")!;
    expect(copy.overlays.find((o) => o.id === "copy")).toMatchObject({ style: { accent: "#ff0000" }, startFrame: 1000 });
    expectValid(copy);
  });
});

describe("splitting and keyframe dots", () => {
  it("splits a graphic without replaying its entrance", () => {
    const overlay = base.overlays[1];
    const keyed = edit.toggleTransformKeys(edit.setTransform(edit.toggleTransformKeys(base, overlay.id, "x", 0), overlay.id, { x: 100 }, 60), overlay.id, "scale", 10);
    const next = edit.splitOverlay(keyed, overlay.id, overlay.startFrame + 40, "tail");
    expectValid(next);
    const tail = next.overlays.find((o) => o.id === "tail")!;
    expect(tail).toMatchObject({ startFrame: overlay.startFrame + 40, motion: { in: { kind: "none" } } });
    const whole = keyed.overlays.find((o) => o.id === overlay.id)!;
    expect(edit.transformAt(tail, 0).x).toBeCloseTo(edit.transformAt(whole, 40).x, 5);
  });

  it("slides keyframes up to, but never over, their neighbours", () => {
    const { id } = base.overlays[1];
    let next = edit.toggleTransformKeys(base, id, "x", 10);
    next = edit.setTransform(next, id, { x: 50 }, 40);
    const moved = edit.moveKeyframes(next, "overlay", id, 10, 999);
    expect(edit.keyframeFrames(moved.overlays.find((o) => o.id === id)!)).toEqual([39, 40]);
    expect(edit.deleteKeyframes(edit.deleteKeyframes(moved, "overlay", id, 39), "overlay", id, 40).overlays.find((o) => o.id === id)!.keyframes).toBeUndefined();
  });
});

describe("clips", () => {
  it("speeds a clip up and slows it down without losing words or their order", () => {
    const target = base.aRollSegments.find((s) => s.durationInFrames > 90)!;
    for (const speed of [0.5, 1.5, 2, 4]) {
      const next = edit.setSpeed(base, target.id, speed);
      expectValid(next);
      const clip = next.aRollSegments.find((s) => s.id === target.id)!;
      expect(clip.durationInFrames).toBeCloseTo(target.durationInFrames / speed, -0.5);
      expect(sourceEnd(clip)).toBeLessThanOrEqual(sourceEnd(target));
      expect(next.durationInFrames - base.durationInFrames).toBe(clip.durationInFrames - target.durationInFrames);
      expect(new Set(wordsOf(next)).size).toBeGreaterThan(new Set(wordsOf(base)).size * 0.97);
      const back = edit.setSpeed(next, target.id, 1);
      expect(Math.abs(back.durationInFrames - base.durationInFrames)).toBeLessThanOrEqual(4);
      const clips = buildClips(next);
      const overlap = clips.reduce((sum, c) => sum + (c.transitionIn?.effectiveFrames ?? 0), 0);
      expect(clips.reduce((sum, c) => sum + c.head + c.durationInFrames + c.tail, 0) - overlap).toBe(next.durationInFrames);
    }
  });

  it("splits, trims and ripples a sped-up clip safely", () => {
    const target = base.aRollSegments.find((s) => s.durationInFrames > 120)!;
    const fast = edit.setSpeed(base, target.id, 1.7);
    const clip = fast.aRollSegments.find((s) => s.id === target.id)!;
    const split = edit.splitAt(fast, clip.startFrame + 30);
    expectValid(split);
    expect(split.durationInFrames).toBe(fast.durationInFrames);
    expectValid(edit.trimSegment(split, target.id, "end", 500));
    expectValid(edit.trimSegment(split, target.id, "start", 9));
    const before = edit.rippleTrim(fast, "previous", clip.startFrame + 20);
    expect(fast.durationInFrames - before.durationInFrames).toBeGreaterThanOrEqual(19);
    expectValid(before);
    expectValid(edit.rippleTrim(fast, "next", clip.startFrame + 20));
  });

  it("reorders clips and takes captions and graphics along", () => {
    const graphic = base.overlays[1];
    const spoken = timelineToSource(base.aRollSegments, graphic.startFrame);
    const index = base.aRollSegments.findIndex((s) => spoken >= s.sourceStartFrame && spoken < sourceEnd(s));
    const next = edit.moveSegment(base, base.aRollSegments[index].id, 0);
    expectValid(next);
    expect(next.durationInFrames).toBe(base.durationInFrames);
    expect(sourceToTimelineExact(next.aRollSegments, spoken)).toBe(next.overlays.find((o) => o.id === graphic.id)!.startFrame);
    expect(wordsOf(next).length).toBeGreaterThan(wordsOf(base).length * 0.98);
  });

  it("splits a caption when a clip inside it moves away, leaving no hole", () => {
    for (const [from, to] of [[0, 2], [3, 0], [5, 12]]) {
      const next = edit.moveSegment(base, base.aRollSegments[from].id, to);
      expectValid(next);
      expect(wordsOf(next).length).toBeGreaterThanOrEqual(wordsOf(base).length - 2);
      // Speech is never left without words for longer than it already was.
      const longest = (p: TimelineProject) => Math.max(...p.captions.slice(1).map((c, i) => c.startFrame - p.captions[i].startFrame - p.captions[i].durationInFrames));
      expect(longest(next)).toBeLessThanOrEqual(longest(base) + 20);
    }
  });
});

describe("editing by transcript", () => {
  const word = SAMPLE_TRANSCRIPT.findIndex((w) => w.word.startsWith("embarrassing"));
  const from = Math.round(SAMPLE_TRANSCRIPT[word - 2].start * 30);
  const to = Math.round(SAMPLE_TRANSCRIPT[word].end * 30);

  it("cuts words out and brings them back", () => {
    const cut = edit.cutSource(base, from, to);
    expectValid(cut);
    expect(cut.durationInFrames).toBeLessThan(base.durationInFrames);
    expect(wordsOf(cut)).not.toContain("embarrassing.");
    const restored = edit.restoreSource(cut, SAMPLE_TRANSCRIPT, from, to);
    expectValid(restored);
    expect(wordsOf(restored)).toContain("embarrassing.");
    expect(Math.abs(restored.durationInFrames - base.durationInFrames)).toBeLessThanOrEqual(6);
    expect(wordsOf(restored)).toHaveLength(wordsOf(base).length);
  });

  it("leaves no extra cut behind after bringing words back", () => {
    const middle = base.aRollSegments.find((s) => s.durationInFrames > 100)!;
    const [a, b] = [middle.sourceStartFrame + 40, middle.sourceStartFrame + 60];
    const restored = edit.restoreSource(edit.cutSource(base, a, b), SAMPLE_TRANSCRIPT, a, b);
    expect(restored.aRollSegments).toEqual(base.aRollSegments);
  });

  it("refuses to cut the whole video", () => {
    expect(edit.cutSource(base, 0, base.sourceDurationInFrames)).toBe(base);
  });
});

describe("sound, markers and lanes", () => {
  const music = { name: "Bed", src: "/api/media/x.mp3", track: 0, sourceDurationInFrames: 900 };

  it("adds, moves and trims sound inside its file and the video", () => {
    let next = edit.addAudio(base, music, 100, "m")!;
    next = edit.addAudio(next, { ...music, name: "Pop", track: 1, sourceDurationInFrames: 12 }, 500, "s")!;
    expectValid(next);
    next = edit.trimAudio(next, "m", "start", 160);
    expect(next.audio!.find((a) => a.id === "m")).toMatchObject({ startFrame: 160, sourceStartFrame: 60, durationInFrames: 840 });
    next = edit.trimAudio(next, "m", "end", 99999);
    expect(next.audio!.find((a) => a.id === "m")!.durationInFrames).toBe(840);
    expectValid(edit.moveAudio(next, "m", 99999));
    const cut = edit.deleteSegment(next, next.aRollSegments[1].id);
    expect(cut.audio!.find((a) => a.id === "m")!.startFrame).toBe(160);
    expect(cut.audio!.find((a) => a.id === "s")!.startFrame).toBeLessThan(500);
    expectValid(cut);
  });

  it("toggles markers and lanes", () => {
    const marked = edit.toggleMarker(edit.toggleMarker(base, 300, "a"), 90, "b");
    expect(marked.markers!.map((m) => m.frame)).toEqual([90, 300]);
    expect(edit.toggleMarker(marked, 300, "c").markers).toHaveLength(1);
    expect(edit.isHidden(edit.toggleHidden(base, "captions"), "captions")).toBe(true);
    expect(edit.isHidden(edit.toggleHidden(edit.toggleHidden(base, "captions"), "captions"), "captions")).toBe(false);
  });
});

describe("directing an existing edit", () => {
  it("replaces the first track and keeps cuts, captions and hand-placed graphics", () => {
    const mine = edit.addOverlay(base, "text", 700, "mine", { track: 1 })!;
    const { project } = redirectProject(mine, { ...SAMPLE_PLAN, beats: SAMPLE_PLAN.beats.slice(0, 5) }, SAMPLE_TRANSCRIPT, { transitions: false, idPrefix: "r1" });
    expect(project.overlays.some((o) => o.id === "mine")).toBe(true);
    expect(project.overlays.filter((o) => edit.trackOf(o) === 0).length).toBeLessThan(base.overlays.length);
    expect(project.aRollSegments).toBe(mine.aRollSegments);
    expect(project.captions).toBe(mine.captions);
    expect(project.transitions).toBe(mine.transitions);
    expectValid(project);
  });
});

describe("captions", () => {
  it("splits and merges back to the same words", () => {
    const caption = base.captions.find((c) => c.words.length > 4)!;
    const split = edit.splitCaption(base, caption.id, caption.startFrame + caption.words[2].from, "second");
    expectValid(split);
    expect(split.captions).toHaveLength(base.captions.length + 1);
    const merged = edit.mergeCaption(split, caption.id);
    expect(wordsOf(merged)).toEqual(wordsOf(base));
    expectValid(merged);
  });
});
