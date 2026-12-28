import { describe, expect, it } from "vitest";
import { partsOf } from "./render-jobs";

describe("an export", () => {
  it("is made in one go when it is short", () => {
    expect(partsOf(900, 30)).toEqual([[0, 899]]);
    expect(partsOf(1350, 30)).toEqual([[0, 1349]]);
  });

  it("is made in parts of one length when it is long, without a gap or a frame twice", () => {
    for (const [frames, fps] of [[1351, 30], [1800, 30], [1801, 30], [8744, 30], [5000, 25], [2161, 24]]) {
      const parts = partsOf(frames, fps);
      expect(parts[0][0]).toBe(0);
      expect(parts.at(-1)![1]).toBe(frames - 1);
      parts.slice(1).forEach(([first], i) => expect(first).toBe(parts[i][1] + 1));
      // The sound only joins up when every part but the last is as long as the first.
      const lengths = parts.map(([first, last]) => last - first + 1);
      expect(new Set(lengths.slice(0, -1)).size).toBe(1);
      expect(lengths.at(-1)!).toBeLessThanOrEqual(lengths[0]);
      // Never a scrap of a few frames.
      expect(lengths.at(-1)!).toBeGreaterThan(lengths[0] * 0.9);
    }
  });
});
