import { describe, expect, it } from "vitest";
import type { StageCue } from "../lib/edl/stage";
import { isScrap, placeAt } from "./caption-place";
import { stagePose } from "./stage";

const cues: StageCue[] = [{ startFrame: 0, stage: "full" }, { startFrame: 100, stage: "left" }, { startFrame: 200, stage: "full" }];
const at = (from: number, to: number, opens: [number, number][] = [], wide = true) => placeAt(cues, from, to, "#111111", opens, wide);

describe("where a line of captions belongs", () => {
  it("is beside the picture when most of the line is said there", () => {
    expect(at(120, 160)).toEqual({ beside: { from: 0.51, to: 0.98, ink: "#111111" }, clearFrom: 111, clearUntil: undefined });
    expect(at(90, 160).beside).toBeDefined();
    expect(at(20, 60)).toEqual({ clearFrom: undefined, clearUntil: undefined });
  });

  it("goes with the picture when that moves before the line is over", () => {
    expect(at(60, 110)).toMatchObject({ clearUntil: 100 });
    expect(at(60, 110).beside).toBeUndefined();
    expect(at(160, 210)).toMatchObject({ clearUntil: 200, beside: { from: 0.51 } });
  });

  it("stays in its place in a tall frame, where the picture never goes to a side", () => {
    expect(at(120, 160, [], false)).toEqual({ clearFrom: undefined, clearUntil: undefined });
  });

  it("turns dark where it stands on a pale ground, under a picture that has moved up", () => {
    const below = (stage: Parameters<typeof stagePose>[0]) => { const { y, h } = stagePose(stage, 1080, 1920); return 0.85 > y + h; };
    const tall = (from: number, to: number, ink?: string) => placeAt(cues, from, to, ink, [], false, below);
    expect(tall(120, 160, "#111111")).toEqual({ beside: { from: 0, to: 1, ink: "#111111" }, clearFrom: 111, clearUntil: undefined });
    expect(tall(60, 110, "#111111")).toMatchObject({ clearUntil: 100 });
    // On a dark ground nothing has to change.
    expect(tall(120, 160)).toEqual({ clearFrom: undefined, clearUntil: undefined });
  });

  it("waits for a transition that shows the ground, and leaves with one", () => {
    expect(at(20, 60, [[15, 32]]).clearFrom).toBe(32);
    expect(at(20, 60, [[50, 67]]).clearUntil).toBe(50);
    // A line that goes on across the cut can still be read afterwards.
    expect(at(20, 80, [[30, 47]])).toEqual({ clearFrom: undefined, clearUntil: undefined });
  });
});

describe("what a statement leaves over of a line", () => {
  const over = (startFrame: number, durationInFrames: number) => [{ startFrame, durationInFrames }];
  it("is not shown for a blink", () => {
    expect(isScrap(over(0, 90), 40, 100, 95, 30)).toBe(true);
    expect(isScrap(over(50, 60), 40, 110, 44, 30)).toBe(true);
  });
  it("is shown when there is enough of it, or when the line is short by itself", () => {
    expect(isScrap(over(0, 50), 40, 100, 60, 30)).toBe(false);
    expect(isScrap(over(0, 40), 40, 50, 45, 30)).toBe(false);
    expect(isScrap([], 40, 50, 45, 30)).toBe(false);
  });
});
