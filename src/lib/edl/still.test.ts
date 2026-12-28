import { describe, expect, it } from "vitest";
import { sampleProject } from "../../data/sample-project";
import { SAMPLE_TRANSCRIPT } from "../../data/sample";
import { buildClips } from "../../remotion/clips";
import { TimelineProjectSchema, type TimelineProject } from "../../types/timeline";
import { buildCaptions } from "./captions";
import { addAudio, addOverlay, deleteSegment, freezeAt, insertStill, moveSegment, setLasts, setRepeat, setStillLength, setTransition, splitAt, trimAudio, trimSegment } from "./edit";
import { isStill, packSegments, talkSpan, totalDuration } from "./segments";
import { resolveTransitions } from "./transitions";

const plain = sampleProject("editorial-dark");
const second = plain.fps;
const intro = (project: TimelineProject, seconds = 4) => insertStill(project, 0, { id: "intro", seconds, name: "Intro" });
/** Clips back to back, every block inside the video, and a document the schema accepts. */
const sound = (project: TimelineProject) => {
  expect(project.aRollSegments).toEqual(packSegments(project.aRollSegments));
  expect(project.durationInFrames).toBe(totalDuration(project.aRollSegments));
  for (const block of [...project.overlays, ...project.captions, ...(project.audio ?? [])]) expect(block.startFrame + block.durationInFrames).toBeLessThanOrEqual(project.durationInFrames);
  expect(TimelineProjectSchema.safeParse(project).success).toBe(true);
};

describe("clips that hold still", () => {
  it("make room at the start and carry everything along", () => {
    const next = intro(plain);
    sound(next);
    expect(next.durationInFrames).toBe(plain.durationInFrames + 4 * second);
    expect(isStill(next.aRollSegments[0])).toBe(true);
    expect(next.captions.map((c) => c.startFrame)).toEqual(plain.captions.map((c) => c.startFrame + 4 * second));
    expect(next.overlays.map((o) => o.startFrame)).toEqual(plain.overlays.map((o) => o.startFrame + 4 * second));
    expect(next.transitions).toHaveLength(plain.transitions.length);
  });

  it("open a clip in the middle, and a graphic that was showing makes way", () => {
    const shown = plain.overlays.find((o) => o.durationInFrames > 3 * second)!;
    const at = shown.startFrame + 2 * second;
    const next = insertStill(plain, at, { id: "card", seconds: 3 });
    sound(next);
    const now = next.overlays.find((o) => o.id === shown.id)!;
    expect(now.startFrame).toBe(shown.startFrame);
    expect(now.startFrame + now.durationInFrames).toBe(at);
    expect(next.aRollSegments.find((s) => s.id === "card")!.startFrame).toBe(at);
  });

  it("keep what is on them when they move, and take it with them when they go", () => {
    let next = intro(plain);
    next = addOverlay(next, "title_card", 0, "title", { durationInFrames: 4 * second })!;
    const moved = moveSegment(next, "intro", 2);
    sound(moved);
    const clip = moved.aRollSegments.find((s) => s.id === "intro")!;
    // A frame or two later is fine: the graphic before it on the layer may still be leaving.
    expect(moved.overlays.find((o) => o.id === "title")!.startFrame - clip.startFrame).toBeLessThan(3);
    const gone = deleteSegment(next, "intro");
    sound(gone);
    expect(gone.overlays.some((o) => o.id === "title")).toBe(false);
    expect(gone.durationInFrames).toBe(plain.durationInFrames);
    expect(gone.overlays).toHaveLength(plain.overlays.length);
  });

  it("can be made longer and shorter by hand, by an edge, and with what fills them", () => {
    let next = intro(plain);
    next = addOverlay(next, "title_card", 0, "title", { durationInFrames: 4 * second })!;
    const longer = setStillLength(next, "intro", 7 * second);
    sound(longer);
    expect(longer.overlays.find((o) => o.id === "title")!.durationInFrames).toBe(7 * second);
    const trimmed = trimSegment(next, "intro", "end", 5 * second);
    expect(trimmed.aRollSegments[0].durationInFrames).toBe(9 * second);
    expect(trimSegment(next, "intro", "start", second).aRollSegments[0].durationInFrames).toBe(3 * second);
    sound(splitAt(next, 2 * second));
  });

  it("take transitions on both sides, even where the recording has nothing left to give", () => {
    const first = plain.aRollSegments[0];
    let next = intro({ ...plain, aRollSegments: [{ ...first, sourceStartFrame: 0 }, ...plain.aRollSegments.slice(1)] });
    next = setTransition(next, first.id, "t", { kind: "push", durationInFrames: 30 });
    expect(resolveTransitions(next.aRollSegments, next.transitions, next.sourceDurationInFrames).find((t) => t.id === "t")!.effectiveFrames).toBe(30);
    const [, talk] = buildClips(next);
    expect(talk.head).toBe(15);
  });

  it("never share a clip with footage or with each other", () => {
    const next = splitAt(intro(plain), 2 * second);
    expect(buildClips(next).filter((c) => c.segments.some(isStill)).map((c) => c.segments.length)).toEqual([1, 1]);
  });

  it("hold a picture of the recording, framed as it was", () => {
    const next = freezeAt(plain, 10 * second, "held", 2);
    sound(next);
    const held = next.aRollSegments.find((s) => s.id === "held")!;
    expect(held.still!.frame).toBeGreaterThan(0);
    expect(held.startFrame).toBe(10 * second);
    expect(next.durationInFrames).toBe(plain.durationInFrames + 2 * second);
  });
});

describe("what lasts", () => {
  it("reaches from end to end, whatever happens to the video", () => {
    let next = addOverlay(plain, { type: "motion", placement: "center", props: { kind: "progress_bar", params: {} } }, 5 * second, "bar")!;
    next = setLasts(next, "overlay", "bar", "video", "own")!;
    const bar = () => next.overlays.find((o) => o.id === "bar")!;
    expect([bar().startFrame, bar().durationInFrames]).toEqual([0, next.durationInFrames]);
    next = deleteSegment(next, next.aRollSegments[1].id);
    sound(next);
    expect(bar().durationInFrames).toBe(next.durationInFrames);
    next = setLasts(next, "overlay", "bar", "talk", "own-2")!;
    next = insertStill(intro(next), next.durationInFrames + 4 * second, { id: "outro", seconds: 5 });
    sound(next);
    const { from, to } = talkSpan(next.aRollSegments);
    expect([bar().startFrame, bar().startFrame + bar().durationInFrames]).toEqual([from, to]);
    expect(from).toBe(4 * second);
    expect(to).toBe(next.durationInFrames - 5 * second);
  });

  it("gets a layer to itself when it needs one", () => {
    const [first] = plain.overlays;
    const next = setLasts(plain, "overlay", first.id, "video", "own");
    sound(next);
    expect(next.overlays).toHaveLength(plain.overlays.length);
    expect(next.overlays.filter((o) => o.layer === next.overlays.find((b) => b.id === first.id)!.layer)).toHaveLength(1);
  });

  it("lets a short piece of music play again and again", () => {
    let next = addAudio({ ...plain, audio: [] }, { name: "Bed", src: "/sfx/bed.wav", sourceDurationInFrames: 20 * second, duck: true }, 0, "bed")!;
    next = setLasts(next, "audio", "bed", "video", "own");
    const bed = () => next.audio!.find((a) => a.id === "bed")!;
    expect(bed()).toMatchObject({ repeat: true, startFrame: 0, durationInFrames: next.durationInFrames });
    next = trimAudio(next, "bed", "start", 25 * second);
    expect(bed()).toMatchObject({ startFrame: 25 * second, sourceStartFrame: 5 * second });
    next = setRepeat(next, "bed", false);
    expect(bed().durationInFrames).toBe(15 * second);
  });
});

it("captions the same words wherever they are heard", () => {
  const [first, ...rest] = plain.aRollSegments;
  const taste = { ...rest[3], id: "taste" };
  const segments = packSegments([taste, first, ...rest]);
  const captions = buildCaptions(SAMPLE_TRANSCRIPT, segments, plain.fps);
  const words = (from: number, length: number) => captions.flatMap((c) => c.words.filter((w) => c.startFrame + w.from >= from && c.startFrame + w.from < from + length).map((w) => w.text)).join(" ");
  const later = segments.find((s) => s.id === rest[3].id)!;
  expect(words(0, taste.durationInFrames)).toBe(words(later.startFrame, later.durationInFrames));
  expect(words(0, taste.durationInFrames).length).toBeGreaterThan(5);
});
