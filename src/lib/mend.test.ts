import { describe, expect, it } from "vitest";
import { sampleProject } from "../data/sample-project";
import { TimelineProjectSchema, type TimelineProject } from "../types/timeline";
import { mended } from "./mend";

const project = (): TimelineProject => TimelineProjectSchema.parse(sampleProject("editorial-dark"));

describe("an edit with a number out of place", () => {
  it("is put right instead of being lost", () => {
    const good = project();
    const map = { ...good.overlays[0], id: "map", type: "motion", props: { kind: "map_journey", params: { stops: [{ name: "Quito", lng: -78.5, lat: -0.2, zoom: -0.08, pitch: 0, bearing: 400, hold: 2 }] } } };
    const bad = {
      ...good,
      captionStyle: { maxWords: 4.4, scale: 9 },
      transitions: good.transitions.map((t) => ({ ...t, pieces: 7.6 })),
      overlays: [...good.overlays.map((o, i) => (i === 0 ? { ...o, startFrame: o.startFrame + 0.4 } : o)), map],
      speakers: [{ id: "speaker-1", name: "A", color: 'rgb(0,0,0)"/><script>' }],
    };
    expect(TimelineProjectSchema.safeParse(bad).success).toBe(false);
    const saved = mended(TimelineProjectSchema, bad)!;
    expect(saved).not.toBeNull();
    expect(saved.captionStyle?.maxWords).toBe(4);
    expect(saved.transitions.every((t) => t.pieces === 8)).toBe(true);
    expect(saved.overlays[0].startFrame).toBe(good.overlays[0].startFrame);
    expect((saved.overlays.at(-1)!.props as unknown as { params: { stops: { zoom: number; bearing: number }[] } }).params.stops[0]).toMatchObject({ zoom: 0, bearing: 360 });
    expect(saved.speakers![0].color).toBe("#FFFFFF");
    // Nothing else is touched, and what was handed in stays as it was.
    expect(saved.aRollSegments).toEqual(good.aRollSegments);
    expect(bad.captionStyle.maxWords).toBe(4.4);
  });
  it("is still refused when more than a number is wrong", () => {
    expect(mended(TimelineProjectSchema, { ...project(), aRollSegments: "none" })).toBeNull();
    expect(mended(TimelineProjectSchema, { ...project(), overlays: [{ type: "nobody knows" }] })).toBeNull();
    expect(mended(TimelineProjectSchema, null)).toBeNull();
  });
  it("comes back as it is when nothing is wrong", () => expect(mended(TimelineProjectSchema, project())).toEqual(project()));
});
