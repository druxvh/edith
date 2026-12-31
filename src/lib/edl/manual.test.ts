import { describe, expect, it } from "vitest";
import { TALK } from "../../test/talk";
import { TALK_PLAN } from "../../test/talk-plan";
import { talkProject } from "../../test/talk-project";
import { buildClips } from "../../remotion/clips";
import { lengthOf } from "../../remotion/maps/camera";
import { EASES, OVERLAY_TYPES, TimelineProjectSchema, type MapStop, type OverlayBlock, type TimelineProject } from "../../types/timeline";
import { clipKeys, ease, setKey, shiftKeys, valueAt } from "./animate";
import { describeChange } from "../library/describe";
import { redirectProject } from "./applyPlan";
import { buildCaptions } from "./captions";
import * as edit from "./edit";
import * as layers from "./layers";
import { sourceEnd, sourceToTimelineExact, timelineToSource } from "./segments";
import { upgradeProject } from "./upgrade";
import { visibilityOf } from "./visibility";

const base = talkProject("editorial-dark");
const wordsOf = (p: TimelineProject) => p.captions.flatMap((c) => c.words.map((w) => w.text));

function expectValid(project: TimelineProject) {
  const parsed = TimelineProjectSchema.safeParse(project);
  expect(parsed.error?.issues ?? []).toEqual([]);
  const lanes = [
    project.aRollSegments,
    project.captions,
    ...project.layers.filter((l) => l.kind === "graphics").map((l) => project.overlays.filter((o) => o.layer === l.id)),
    ...project.layers.filter((l) => l.kind === "sound").map((l) => (project.audio ?? []).filter((a) => a.layer === l.id)),
  ];
  for (const lane of lanes) {
    lane.forEach((block, i) => {
      if (i > 0) expect(block.startFrame).toBeGreaterThanOrEqual(lane[i - 1].startFrame + lane[i - 1].durationInFrames);
      expect(block.startFrame + block.durationInFrames).toBeLessThanOrEqual(project.durationInFrames);
    });
  }
  // Nothing may sit on a layer that does not exist, and sound always comes last.
  const ids = new Set(project.layers.map((l) => l.id));
  for (const block of [...project.overlays, ...(project.audio ?? [])]) expect(ids).toContain(block.layer);
  expect(layers.normalizeLayers(project)).toBe(project);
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

describe("graphics on layers", () => {
  it("adds every type at the playhead, in front of what is already there", () => {
    const busy = base.overlays[0].startFrame + 5;
    for (const type of OVERLAY_TYPES) {
      const next = edit.addOverlay(base, type, busy, "new")!;
      expectValid(next);
      expect(next.overlays.find((o) => o.id === "new")).toMatchObject({ type, startFrame: busy, layer: layers.GRAPHICS_LAYER });
    }
  });

  it("makes a new layer in front when nothing in front is free", () => {
    const at = base.overlays[0].startFrame + 5;
    const one = edit.addOverlay(base, "text", at, "one")!;
    const two = edit.addOverlay(one, "text", at, "two", { newLayer: "extra" })!;
    expectValid(two);
    expect(two.layers.length).toBe(base.layers.length + 1);
    expect(two.overlays.find((o) => o.id === "two")).toMatchObject({ layer: "extra", startFrame: at });
    expect(layers.depthOf(two, "extra")).toBeLessThan(layers.depthOf(two, layers.GRAPHICS_LAYER));
    // Later on, the first layer is free again and gets used.
    expect(edit.addOverlay(two, "text", at + 400, "three")!.overlays.find((o) => o.id === "three")!.layer).not.toBe(layers.DIRECTOR_LAYER);
  });

  it("never adds to a hidden or locked layer unless asked", () => {
    const hidden = layers.updateLayer(base, layers.GRAPHICS_LAYER, { hidden: true });
    const next = edit.addOverlay(hidden, "text", 500, "new", { newLayer: "extra" })!;
    expect(next.overlays.find((o) => o.id === "new")!.layer).toBe("extra");
  });

  it("moves between layers and duplicates with its settings", () => {
    const { id, startFrame } = base.overlays[1];
    const up = edit.moveOverlay(base, id, startFrame, layers.GRAPHICS_LAYER);
    expect(up.overlays.find((o) => o.id === id)).toMatchObject({ layer: layers.GRAPHICS_LAYER, startFrame });
    expect(edit.moveOverlay(base, id, startFrame, layers.MUSIC_LAYER)).toBe(base);
    const styled = edit.updateOverlay(up, id, (o) => ({ ...o, name: "Mine", style: { accent: "#ff0000" } }) as OverlayBlock);
    const copy = edit.duplicateOverlay(styled, styled.overlays.find((o) => o.id === id)!, 1000, "copy")!;
    expect(copy.overlays.find((o) => o.id === "copy")).toMatchObject({ name: "Mine", style: { accent: "#ff0000" }, startFrame: 1000, layer: layers.GRAPHICS_LAYER });
    expectValid(copy);
  });

  it("moves a group as one and stops before the first thing in the way", () => {
    const [a, b, c] = base.overlays;
    const refs = [a, b].map((o) => ({ track: "overlay" as const, id: o.id }));
    const next = edit.moveBlocks(base, refs, 99999);
    expectValid(next);
    const [a2, b2] = [a, b].map((o) => next.overlays.find((n) => n.id === o.id)!);
    expect(b2.startFrame - a2.startFrame).toBe(b.startFrame - a.startFrame);
    expect(b2.startFrame + b2.durationInFrames).toBe(c.startFrame);
    expectValid(edit.moveBlocks(base, refs, -99999));
    expectValid(edit.removeBlocks(base, [...refs, { track: "aroll", id: base.aRollSegments[2].id }]));
  });
});

describe("layers", () => {
  it("adds, renames, reorders, duplicates and deletes", () => {
    let next = layers.addLayer(base, "graphics", "a");
    expect(layers.layerById(next, "a")!.name).toBe("Graphics 2");
    next = layers.renameLayer(next, "a", "  Logo   stings ");
    expect(layers.layerById(next, "a")!.name).toBe("Logo stings");
    expect(layers.renameLayer(next, "a", "   ")).toBe(next);
    next = edit.addOverlay(next, "text", 900, "t", { layer: "a" })!;
    const behind = layers.moveLayer(next, "a", layers.depthOf(next, layers.VIDEO_LAYER));
    expect(layers.depthOf(behind, "a")).toBeGreaterThan(layers.depthOf(behind, layers.VIDEO_LAYER));
    expectValid(behind);
    let n = 0;
    const doubled = layers.duplicateLayer(next, "a", "b", () => `copy-${++n}`);
    expectValid(doubled);
    expect(doubled.overlays.filter((o) => o.layer === "b")).toHaveLength(1);
    const gone = layers.deleteLayer(doubled, "a");
    expectValid(gone);
    expect(gone.overlays.some((o) => o.id === "t")).toBe(false);
    expect(layers.deleteLayer(base, layers.VIDEO_LAYER)).toBe(base);
  });

  it("keeps sound layers under the picture wherever they are dragged", () => {
    const up = layers.moveLayer(base, layers.MUSIC_LAYER, 0);
    expectValid(up);
    const down = layers.moveLayer(base, layers.GRAPHICS_LAYER, 99);
    expectValid(down);
    expect(layers.depthOf(down, layers.GRAPHICS_LAYER)).toBeLessThan(layers.depthOf(down, layers.MUSIC_LAYER));
  });

  it("applies solo to picture and sound separately, and never hides the footage", () => {
    const solo = layers.updateLayer(base, layers.GRAPHICS_LAYER, { solo: true });
    const on = (p: TimelineProject, id: string) => layers.isLayerOn(p, layers.layerById(p, id)!);
    expect([layers.GRAPHICS_LAYER, layers.DIRECTOR_LAYER, layers.CAPTIONS_LAYER, layers.VIDEO_LAYER, layers.MUSIC_LAYER].map((id) => on(solo, id))).toEqual([true, false, false, true, true]);
    expect(layers.isVoiceOn(layers.updateLayer(base, layers.MUSIC_LAYER, { solo: true }))).toBe(false);
  });
});

describe("older projects", () => {
  it("turns numbered tracks and lane flags into layers without losing anything", () => {
    const { layers: _layers, ...bare } = base;
    const old = {
      ...bare,
      overlays: base.overlays.map(({ layer: _layer, ...o }, i) => (i === 0 ? { ...o, track: 2 } : i === 1 ? { ...o, track: 1 } : o)),
      audio: [{ id: "m", name: "Bed", src: "/x.mp3", track: 0, startFrame: 0, durationInFrames: 90, sourceStartFrame: 0, sourceDurationInFrames: 900, volume: 1, fadeInFrames: 0, fadeOutFrames: 0 }],
      hiddenLanes: ["captions", "voice", "audio-1"],
      lockedLanes: ["overlay-0"],
    };
    const project = TimelineProjectSchema.parse(upgradeProject(old));
    expectValid(project);
    expect(project.overlays.slice(0, 3).map((o) => o.layer)).toEqual(["graphics-2", layers.GRAPHICS_LAYER, layers.DIRECTOR_LAYER]);
    expect(layers.depthOf(project, "graphics-2")).toBeLessThan(layers.depthOf(project, layers.GRAPHICS_LAYER));
    expect(project.audio![0].layer).toBe(layers.MUSIC_LAYER);
    expect(layers.layerById(project, layers.CAPTIONS_LAYER)!.hidden).toBe(true);
    expect(layers.layerById(project, layers.DIRECTOR_LAYER)!.locked).toBe(true);
    expect(layers.videoLayer(project)).toMatchObject({ muted: true });
    expect(layers.videoLayer(project).hidden).toBeUndefined();
    expect(upgradeProject(project)).toBe(project);
  });
});

describe("can I see it?", () => {
  const refOf = (id: string) => ({ track: "overlay" as const, id });
  const reason = (p: TimelineProject, id: string, frame: number) => {
    const answer = visibilityOf(p, refOf(id), frame);
    return answer.seen ? "seen" : (answer.fix?.kind ?? "stuck");
  };

  it("gives the reason something is not on screen, and a fix that works", () => {
    const { id, startFrame, layer } = base.overlays[0];
    const now = startFrame + 20;
    expect(reason(base, id, now)).toBe("seen");
    expect(reason(base, id, startFrame - 1)).toBe("seek");
    expect(reason(layers.updateLayer(base, layer, { hidden: true }), id, now)).toBe("showLayer");
    expect(reason(layers.updateLayer(base, layers.GRAPHICS_LAYER, { solo: true }), id, now)).toBe("unsolo");
    expect(reason(layers.updateLayer(base, layer, { opacity: 0 }), id, now)).toBe("layerOpacity");
    expect(reason(edit.setTransform(base, id, { opacity: 0 }, 0), id, now)).toBe("opacity");
    expect(reason(edit.setTransform(base, id, { x: 4000 }, 0), id, now)).toBe("recenter");
    const behind = layers.moveLayer(base, layer, layers.depthOf(base, layers.VIDEO_LAYER));
    expect(reason(behind, id, now)).toBe("front");
    expect(reason(edit.updateOverlay(behind, id, (o) => ({ ...o, stage: "frame" })), id, now)).toBe("seen");
    const covered = edit.addOverlay(base, { type: "title_card", props: { title: "Cover", design: "block" } }, now - 5, "cover")!;
    expect(reason(covered, id, now)).toBe("front");
  });
});

describe("naming each step", () => {
  const said = (after: TimelineProject, before = base) => describeChange(before, after).label;

  it("describes what changed in plain words", () => {
    const graphic = base.overlays[0];
    const clip = base.aRollSegments[1];
    expect(said(edit.addOverlay(base, "text", 900, "n")!)).toBe("Added text “Your text”");
    expect(said(edit.removeBlock(base, "overlay", graphic.id))).toMatch(/^Deleted “/);
    expect(said(edit.moveOverlay(base, graphic.id, graphic.startFrame + 10))).toMatch(/^Moved “/);
    expect(said(edit.setTransform(base, graphic.id, { x: 10 }, 0))).toMatch(/^Placed “/);
    expect(said(edit.renameBlock(base, { track: "overlay", id: graphic.id }, "Opening tag"))).toBe("Renamed a graphic to “Opening tag”");
    expect(said(layers.renameLayer(base, layers.GRAPHICS_LAYER, "Logos"))).toBe("Renamed layer “Graphics” to “Logos”");
    expect(said(layers.addLayer(base, "sound", "s"))).toBe("Added layer “Sound”");
    expect(said(layers.moveLayer(base, layers.GRAPHICS_LAYER, 0))).toMatch(/^Moved layer/);
    expect(said(edit.splitAt(base, clip.startFrame + 20))).toBe("Split a clip");
    expect(said(edit.deleteSegment(base, clip.id))).toMatch(/^Deleted “Clip 2”/);
    expect(said(edit.setSpeed(base, clip.id, 1.5))).toMatch(/^Changed the speed of/);
    expect(said(edit.updateTransition(base, base.transitions[0].id, { kind: "whip" }))).toBe("Changed a transition to “Whip pan”");
    expect(said(edit.setAspect(base, "9:16"))).toBe("Changed the shape to 9:16");
    expect(said({ ...base, activePresetId: "broadcast" })).toContain("Switched the look");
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

describe("maps", () => {
  const map = { type: "motion", placement: "center", props: { kind: "map_journey", params: {} } } as unknown as edit.NewOverlay;
  it("lie under the captions, because the talk goes on, and over whatever else is there", () => {
    const busy = edit.addOverlay(base, "stat_counter", 300, "number", { newLayer: "numbers" })!;
    // With the captions at the back of the graphics, as in a project that keeps a logo and full pictures in front.
    const deep = { ...busy, layers: [...busy.layers.filter((l) => l.kind === "graphics"), ...busy.layers.filter((l) => l.kind !== "graphics")] };
    for (const project of [base, busy, deep]) {
      const next = edit.addOverlay(project, map, 300, "map", { newLayer: "ground" })!;
      expectValid(next);
      const depth = (id: string) => next.layers.findIndex((l) => l.id === id);
      const on = next.overlays.find((o) => o.id === "map")!;
      expect(depth(on.layer)).toBeGreaterThan(depth("captions"));
      expect(depth(on.layer)).toBeLessThan(depth("video"));
      for (const o of next.overlays) if (o.id !== "map" && depth(o.layer) > depth("captions") && o.startFrame < on.startFrame + on.durationInFrames && o.startFrame + o.durationInFrames > on.startFrame && o.type !== "adjustment") expect(depth(o.layer)).toBeGreaterThan(depth(on.layer));
      const word = next.captions.find((c) => c.startFrame > on.startFrame && c.startFrame < on.startFrame + on.durationInFrames)!;
      expect(visibilityOf(next, { track: "caption", id: word.id }, word.startFrame + 2)).toEqual({ seen: true });
    }
  });
});

describe("editing by transcript", () => {
  const word = TALK.findIndex((w) => w.word.startsWith("embarrassing"));
  const from = Math.round(TALK[word - 2].start * 30);
  const to = Math.round(TALK[word].end * 30);

  it("cuts words out and brings them back", () => {
    const cut = edit.cutSource(base, from, to);
    expectValid(cut);
    expect(cut.durationInFrames).toBeLessThan(base.durationInFrames);
    expect(wordsOf(cut)).not.toContain("embarrassing.");
    const restored = edit.restoreSource(cut, TALK, from, to);
    expectValid(restored);
    expect(wordsOf(restored)).toContain("embarrassing.");
    expect(Math.abs(restored.durationInFrames - base.durationInFrames)).toBeLessThanOrEqual(6);
    expect(wordsOf(restored)).toHaveLength(wordsOf(base).length);
  });

  it("loses no word when something comes back in the middle of a caption, wherever that is", () => {
    // Two people, so that it can be seen whether a word comes back with whoever said it.
    const words = TALK.map((w, i) => ({ ...w, speaker: Math.floor(i / 40) % 2 }));
    const whole = { ...base, captions: buildCaptions(words, base.aRollSegments, base.fps) };
    const said = (p: TimelineProject) => p.captions.flatMap((c) => c.words.map((w) => ({ text: w.text, at: c.startFrame + w.from, who: c.speaker })));
    const all = said(whole);
    let checked = 0;
    for (let i = 3; i < words.length - 6; i += 7) for (const count of [1, 2, 4]) {
      const [from, to] = [Math.round(words[i].start * 30), Math.round(words[i + count].start * 30)];
      const restored = edit.restoreSource(edit.cutSource(whole, from, to), words, from, to);
      // Next to an older cut the stretch may have been out already.
      if (restored.durationInFrames !== whole.durationInFrames) continue;
      checked += 1;
      expectValid(restored);
      const now = said(restored);
      expect(now.map((w) => w.text), `word ${i}`).toEqual(all.map((w) => w.text));
      expect(now.map((w) => w.who)).toEqual(all.map((w) => w.who));
      for (const c of restored.captions) for (const w of c.words) expect(w.from).toBeLessThan(c.durationInFrames);
      expect(Math.max(...now.map((w, k) => Math.abs(w.at - all[k].at)))).toBeLessThanOrEqual(3);
    }
    expect(checked).toBeGreaterThan(60);
  });

  it("leaves no extra cut behind after bringing words back", () => {
    const middle = base.aRollSegments.find((s) => s.durationInFrames > 100)!;
    const [a, b] = [middle.sourceStartFrame + 40, middle.sourceStartFrame + 60];
    const restored = edit.restoreSource(edit.cutSource(base, a, b), TALK, a, b);
    expect(restored.aRollSegments).toEqual(base.aRollSegments);
  });

  it("refuses to cut the whole video", () => {
    expect(edit.cutSource(base, 0, base.sourceDurationInFrames)).toBe(base);
  });
});

describe("sound and markers", () => {
  const music = { name: "Bed", src: "/api/media/x.mp3", duck: true, sourceDurationInFrames: 900 };

  it("adds, moves and trims sound inside its file and the video", () => {
    let next = edit.addAudio(base, music, 100, "m")!;
    next = edit.addAudio(next, { name: "Pop", src: "/sfx/pop.wav", sourceDurationInFrames: 12 }, 500, "s")!;
    expect(next.audio!.map((a) => a.layer)).toEqual([layers.MUSIC_LAYER, layers.EFFECTS_LAYER]);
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

  it("puts a sound on a new layer when the usual one is busy, and splits it in time", () => {
    const pop = { name: "Pop", src: "/sfx/pop.wav", sourceDurationInFrames: 60 };
    const one = edit.addAudio(base, pop, 500, "one")!;
    const two = edit.addAudio(one, pop, 510, "two", { newLayer: "more" })!;
    expectValid(two);
    expect(two.audio!.find((a) => a.id === "two")).toMatchObject({ layer: "more", startFrame: 510 });
    const split = edit.splitAudio(two, "two", 530, "tail");
    expectValid(split);
    expect(split.audio!.find((a) => a.id === "tail")).toMatchObject({ startFrame: 530, sourceStartFrame: 20, durationInFrames: 40 });
  });

  it("toggles markers", () => {
    const marked = edit.toggleMarker(edit.toggleMarker(base, 300, "a"), 90, "b");
    expect(marked.markers!.map((m) => m.frame)).toEqual([90, 300]);
    expect(edit.toggleMarker(marked, 300, "c").markers).toHaveLength(1);
  });
});

describe("directing an existing edit", () => {
  it("draws the maps of the director, with places that exist", () => {
    const place = (name: string, lng: number, lat: number, close?: "country" | "city") => ({ name, lng, lat, ...(close && { close }) });
    const map = (share: number, places: ReturnType<typeof place>[]) => ({ type: "map" as const, anchorWord: Math.round(TALK.length * share), durationSeconds: 3, placement: "center" as const, props: { places } });
    const { project } = redirectProject(talkProject("editorial-dark"), { ...TALK_PLAN, beats: [map(0.1, [place("India", 78, 22, "country")]), map(0.45, [place("Mumbai", 72.8, 18.9), place("Nowhere", 500, 91), place("London", -0.1, 51.5)]), map(0.8, [place("Lost", 0, 99)])] }, TALK, { transitions: false, idPrefix: "m" });
    const maps = project.overlays.filter((o) => o.type === "motion" && o.props.kind === "map_journey");
    expect(maps.map((o) => (o.props as unknown as { params: { stops: { name: string }[] } }).params.stops.map((s) => s.name))).toEqual([["India"], ["Mumbai", "London"]]);
    // Not cut off after the three seconds that were asked for, because the way there takes longer.
    expect(maps[1].durationInFrames).toBeGreaterThan(maps[0].durationInFrames);
    expect(maps[0].durationInFrames).toBeGreaterThan(project.fps * 5);
    // Nor squeezed into the few seconds that other graphics get, or the camera would race.
    const needs = (o: OverlayBlock) => { const { stops } = (o.props as unknown as { params: { stops: MapStop[] } }).params; return lengthOf({ stops, opening: "space", ending: stops.length > 1 ? "whole" : "stay" }); };
    for (const o of maps) expect(o.durationInFrames / project.fps).toBeGreaterThan(needs(o) * 0.7);
    expect(needs(maps[1])).toBeGreaterThan(10);
  });

  it("replaces the director’s layer and keeps cuts, captions and hand-placed graphics", () => {
    const mine = edit.addOverlay(base, "text", 700, "mine")!;
    const { project } = redirectProject(mine, { ...TALK_PLAN, beats: TALK_PLAN.beats.slice(0, 5) }, TALK, { transitions: false, idPrefix: "r1" });
    expect(project.overlays.some((o) => o.id === "mine")).toBe(true);
    expect(project.overlays.filter((o) => o.layer === layers.DIRECTOR_LAYER).length).toBeLessThan(base.overlays.length);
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

describe("layers as people like them", () => {
  const p = base;
  const kinds = (q: TimelineProject) => q.layers.map((l) => l.kind);

  it("adds several of a sort, in front, above the selected one or behind the video", () => {
    const front = layers.addLayers(p, "text", ["a", "b"]);
    const video = front.layers.findIndex((l) => l.kind === "video");
    expect(front.layers.findIndex((l) => l.id === "b")).toBeLessThan(front.layers.findIndex((l) => l.id === "a"));
    expect(front.layers.findIndex((l) => l.id === "a")).toBeLessThan(video);
    expect(front.layers.filter((l) => l.role === "text").map((l) => l.name).sort()).toEqual(["Text", "Text 2"]);
    const behind = layers.addLayers(p, "graphics", ["a", "b"], "behind");
    expect(behind.layers.findIndex((l) => l.id === "a")).toBeGreaterThan(behind.layers.findIndex((l) => l.kind === "video"));
    const chosen = p.layers.findLast((l) => l.kind === "graphics")!.id;
    const above = layers.addLayers(p, "media", ["a"], "above", chosen);
    expect(above.layers.findIndex((l) => l.id === "a")).toBe(above.layers.findIndex((l) => l.id === chosen) - 1);
    const sound = layers.addLayers(p, "voice", ["a"], "behind");
    expect(sound.layers.at(-1)?.id).toBe("a");
    for (const q of [front, behind, above, sound]) expect(kinds(q).lastIndexOf("graphics")).toBeLessThan(kinds(q).indexOf("sound") === -1 ? Infinity : kinds(q).indexOf("sound"));
  });

  it("keeps new graphics behind the effects, and new effects in front", () => {
    const fx = layers.addLayers(p, "effects", ["fx"]);
    const next = layers.addLayers(fx, "graphics", ["g"]);
    expect(next.layers.findIndex((l) => l.id === "fx")).toBeLessThan(next.layers.findIndex((l) => l.id === "g"));
  });

  it("merges what fits and says what is left", () => {
    let q = layers.addLayers(p, "graphics", ["one", "two"]);
    q = edit.addOverlay(q, "text", 0, "x", { layer: "one", durationInFrames: 60 })!;
    q = edit.addOverlay(q, "text", 100, "y", { layer: "one", durationInFrames: 60 })!;
    q = edit.addOverlay(q, "text", 30, "z", { layer: "two", durationInFrames: 40 })!;
    const partly = layers.mergeLayers(q, "one", "two");
    expect(partly.overlays.find((o) => o.id === "y")!.layer).toBe("two");
    expect(partly.overlays.find((o) => o.id === "x")!.layer).toBe("one");
    expect(partly.layers.some((l) => l.id === "one")).toBe(true);
    const whole = layers.mergeLayers(q, "two", layers.addLayers(q, "text", ["three"]).layers[0].id);
    expect(whole).toBe(q);
    const empty = layers.addLayers(q, "text", ["three"]);
    const moved = layers.mergeLayers(empty, "one", "three");
    expect(moved.layers.some((l) => l.id === "one")).toBe(false);
    expect(moved.overlays.filter((o) => o.layer === "three").map((o) => o.id).sort()).toEqual(["x", "y"]);
    expect(layers.mergeLayers(layers.updateLayer(empty, "three", { locked: true }), "one", "three").overlays.some((o) => o.layer === "three")).toBe(false);
  });

  it("removes only the empty ones, and never the video or the captions", () => {
    const q = layers.removeEmptyLayers({ ...layers.addLayers(p, "sound", ["a", "b", "c"]), captions: [] });
    expect(q.layers.some((l) => ["a", "b", "c"].includes(l.id))).toBe(false);
    expect(q.layers.some((l) => l.kind === "captions") && q.layers.some((l) => l.kind === "video")).toBe(true);
    expect(layers.removeEmptyLayers(q)).toBe(q);
  });

  it("sends a layer across the video and back", () => {
    const q = layers.addLayers(p, "graphics", ["a"]);
    const video = (r: TimelineProject) => r.layers.findIndex((l) => l.kind === "video");
    const at = (r: TimelineProject) => r.layers.findIndex((l) => l.id === "a");
    const behind = layers.sendLayer(q, "a", "behind");
    expect(at(behind)).toBe(video(behind) + 1);
    const ahead = layers.sendLayer(behind, "a", "ahead");
    expect(at(ahead)).toBe(video(ahead) - 1);
    expect(at(layers.sendLayer(q, "a", "front"))).toBe(0);
  });

  it("puts a recording exactly at the playhead, on a voice-over layer", () => {
    const sound = { name: "Voice-over 1", src: "/x.wav", sourceDurationInFrames: 90 };
    const one = edit.addVoice(p, sound, 40, { block: "v1", layer: "l1" })!;
    expect(one.audio!.find((a) => a.id === "v1")).toMatchObject({ startFrame: 40, layer: "l1" });
    const two = edit.addVoice(one, sound, 60, { block: "v2", layer: "l2" })!;
    expect(two.audio!.find((a) => a.id === "v2")).toMatchObject({ startFrame: 60, layer: "l2" });
    const three = edit.addVoice(two, sound, 200, { block: "v3", layer: "l3" })!;
    expect(["l1", "l2"]).toContain(three.audio!.find((a) => a.id === "v3")!.layer);
    expect(() => TimelineProjectSchema.parse(three)).not.toThrow();
  });
});
