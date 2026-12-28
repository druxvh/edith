import { describe, expect, it } from "vitest";
import { sampleProject } from "../../data/sample-project";
import { TimelineProjectSchema } from "../../types/timeline";
import { chapterList, chaptersOf, setChapters } from "./chapters";
import { deleteSegment, insertStill, toggleMarker, updateMarker } from "./edit";

const base = sampleProject("editorial-dark");
const named = setChapters(toggleMarker(base, 40, "note"), [{ id: "b", frame: 1500, title: "The mistake" }, { id: "a", frame: 0, title: "How it began" }, { id: "c", frame: 2700, title: "What to do now" }]);

describe("chapters", () => {
  it("are markers with a title, and other markers stay what they are", () => {
    expect(TimelineProjectSchema.safeParse(named).error).toBeUndefined();
    expect(named.markers!.map((m) => [m.id, m.frame])).toEqual([["a", 0], ["note", 40], ["b", 1500], ["c", 2700]]);
    expect(chaptersOf(named).map((c) => [c.number, c.title, c.from, c.to])).toEqual([[1, "How it began", 0, 1500], [2, "The mistake", 1500, 2700], [3, "What to do now", 2700, base.durationInFrames]]);
    expect(setChapters(named, []).markers!.map((m) => m.id)).toEqual(["note"]);
  });

  it("do not count while they have no title", () => {
    expect(chaptersOf(updateMarker(named, "b", { label: "  " })).map((c) => c.title)).toEqual(["How it began", "What to do now"]);
  });

  it("stay with the words they were put on", () => {
    const clip = named.aRollSegments[1];
    const cut = deleteSegment(named, clip.id);
    expect(chaptersOf(cut)[1].from).toBe(1500 - clip.durationInFrames);
  });

  it("begin at the card in front of them", () => {
    const cut = named.aRollSegments.find((s) => s.startFrame > 1000)!;
    const marked = setChapters(base, [{ id: "x", frame: cut.startFrame, title: "Later" }]);
    const carded = insertStill(marked, cut.startFrame, { id: "card", seconds: 2, name: "Chapter" });
    expect(carded.markers![0].frame).toBe(cut.startFrame + 60);
    expect(chaptersOf(carded)[0].from).toBe(cut.startFrame);
    // Any other blank clip is part of what came before.
    expect(chaptersOf(insertStill(marked, cut.startFrame, { id: "blank", seconds: 2 }))[0].from).toBe(cut.startFrame + 60);
  });

  it("make a list for the description that starts at zero", () => {
    expect(chapterList(named)).toBe("0:00 How it began\n0:50 The mistake\n1:30 What to do now");
    expect(chapterList(setChapters(base, [{ id: "x", frame: 600, title: "Later" }]))).toBe("0:00 Intro\n0:20 Later");
    expect(chapterList(base)).toBe("");
  });
});
