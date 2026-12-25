import { beforeEach, describe, expect, it } from "vitest";
import { sampleProject } from "../../data/sample-project";
import { editProject, openProject, redo, travel, undo, useProjectStore } from "../../store/project-store";
import { TimelineProjectSchema, type TimelineProject } from "../../types/timeline";
import * as edit from "./edit";
import { timelineToSource } from "./segments";

const base = sampleProject("editorial-dark");

function expectValid(project: TimelineProject) {
  expect(TimelineProjectSchema.safeParse(project).success).toBe(true);
  const rows = project.layers.map((layer) => project.overlays.filter((o) => o.layer === layer.id));
  for (const track of [...rows, project.captions, project.aRollSegments]) {
    track.forEach((block, i) => {
      const previous = track[i - 1];
      if (previous) expect(block.startFrame).toBeGreaterThanOrEqual(previous.startFrame + previous.durationInFrames);
      expect(block.startFrame + block.durationInFrames).toBeLessThanOrEqual(project.durationInFrames);
    });
  }
}

describe("manual edits", () => {
  it("keeps graphics on the same spoken moment when earlier footage is cut", () => {
    const later = base.overlays.at(-1)!;
    const spokenAt = timelineToSource(base.aRollSegments, later.startFrame);
    const next = edit.deleteSegment(base, base.aRollSegments[4].id);
    expectValid(next);
    const moved = next.overlays.find((o) => o.id === later.id)!;
    expect(moved.startFrame).toBeLessThan(later.startFrame);
    expect(timelineToSource(next.aRollSegments, moved.startFrame)).toBe(spokenAt);
  });

  it("removes only the captions whose words were cut", () => {
    const segment = base.aRollSegments[4];
    const next = edit.deleteSegment(base, segment.id);
    const count = (p: TimelineProject) => p.captions.reduce((n, c) => n + c.words.length, 0);
    const lost = base.captions
      .flatMap((c) => c.words.map((w) => c.startFrame + w.from))
      .filter((f) => f >= segment.startFrame && f < segment.startFrame + segment.durationInFrames).length;
    expect(lost).toBeGreaterThan(0);
    expect(count(next)).toBe(count(base) - lost);
  });

  it("never trims into a neighbour's footage or past the minimum length", () => {
    const [first, second] = base.aRollSegments;
    const wide = edit.trimSegment(base, first.id, "end", 9999);
    expect(wide.aRollSegments[0].sourceStartFrame + wide.aRollSegments[0].durationInFrames).toBe(second.sourceStartFrame);
    expectValid(wide);
    const tiny = edit.trimSegment(base, first.id, "end", -9999);
    expect(tiny.aRollSegments[0].durationInFrames).toBe(edit.MIN_SEGMENT_FRAMES);
    expectValid(tiny);
  });

  it("splits without changing what plays", () => {
    const next = edit.splitAt(base, 60);
    expect(next.aRollSegments).toHaveLength(base.aRollSegments.length + 1);
    expect(next.durationInFrames).toBe(base.durationInFrames);
    expect(timelineToSource(next.aRollSegments, 75)).toBe(timelineToSource(base.aRollSegments, 75));
    expect(new Set(next.aRollSegments.map((s) => s.id)).size).toBe(next.aRollSegments.length);
  });

  it("moves a graphic to the nearest free spot instead of overlapping", () => {
    const [first, second] = base.overlays;
    const next = edit.moveOverlay(base, first.id, second.startFrame + 10);
    expectValid(next);
    expect(next.overlays.find((o) => o.id === second.id)).toEqual(second);
    expectValid(edit.moveOverlay(base, first.id, -500));
    expectValid(edit.moveOverlay(base, first.id, 99999));
  });

  it("adds every graphic type at the playhead", () => {
    for (const type of ["stat_counter", "bar_chart", "donut_chart", "lower_third", "progress_steps", "kinetic_quote", "broll_card"] as const) {
      const next = edit.addOverlay(base, type, 500, "new")!;
      expectValid(next);
      expect(next.overlays.find((o) => o.id === "new")).toMatchObject({ type, startFrame: 500 });
    }
  });

  it("keeps caption words inside a trimmed caption", () => {
    const caption = base.captions[3];
    const next = edit.trimCaption(base, caption.id, "start", caption.startFrame + 20);
    expectValid(next);
    for (const word of next.captions[3].words) expect(word.to).toBeLessThanOrEqual(next.captions[3].durationInFrames);
  });

  it("allows one transition per cut", () => {
    const { toSegmentId } = base.transitions[0];
    expect(edit.addTransition(base, toSegmentId, "x")).toBe(base);
    expect(edit.updateTransition(base, base.transitions[1].id, { toSegmentId })).toBe(base);
    expect(edit.addTransition(base, base.aRollSegments[0].id, "x")).toBe(base);
  });
});

describe("history", () => {
  beforeEach(() => openProject(base, null));
  const project = () => useProjectStore.getState().project!;
  const rename = (title: string) => (p: TimelineProject) => ({ ...p, title });

  it("merges a burst of edits to one field into a single undo step", () => {
    for (const title of ["a", "ab", "abc"]) editProject(rename(title), { mergeKey: "title" });
    editProject((p) => ({ ...p, activePresetId: "clean-saas-light" }));
    expect(project().title).toBe("abc");
    undo();
    expect(project()).toMatchObject({ title: "abc", activePresetId: "editorial-dark" });
    undo();
    expect(project()).toBe(base);
    redo();
    expect(project().title).toBe("abc");
  });

  it("starts a new step after an undo, even for the same field", () => {
    editProject(rename("one"), { mergeKey: "title" });
    undo();
    editProject(rename("two"), { mergeKey: "title" });
    undo();
    expect(project()).toBe(base);
  });

  it("names every step and jumps between them", () => {
    editProject(rename("one"));
    editProject((p) => ({ ...p, activePresetId: "clean-saas-light" }));
    editProject((p) => edit.addOverlay(p, "text", 500, "t")!);
    const history = () => useProjectStore.temporal.getState();
    expect([...history().pastStates.map((s) => s.action), useProjectStore.getState().action]).toEqual(["Opened", "Renamed the project", "Switched the look to Clean SaaS Light", "Added text “Your text”"]);
    expect(useProjectStore.getState().change).toMatchObject({ kind: "edit", refs: [{ track: "overlay", id: "t" }] });
    travel(-3);
    expect(project()).toBe(base);
    expect(useProjectStore.getState()).toMatchObject({ action: "Opened", change: { kind: "undo" } });
    travel(2);
    expect(useProjectStore.getState().action).toBe("Switched the look to Clean SaaS Light");
    expect(history().futureStates).toHaveLength(1);
  });

  it("ignores edits that change nothing", () => {
    editProject((p) => p);
    expect(useProjectStore.temporal.getState().pastStates).toHaveLength(0);
  });
});
