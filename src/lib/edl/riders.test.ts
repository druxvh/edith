import { describe, expect, it } from "vitest";
import type { ARollSegment, OverlayBlock, TimelineProject } from "../../types/timeline";
import { defaultLayers, DIRECTOR_LAYER, GRAPHICS_LAYER, VIDEO_LAYER } from "./layers";
import { asideFor, ridersOf } from "./riders";

const talk = { id: "talk", startFrame: 0, durationInFrames: 60, sourceStartFrame: 0, zoom: 1, focusX: 0.5, focusY: 0.4 } as ARollSegment;
const card = { ...talk, id: "card", startFrame: 60, still: {} } as ARollSegment;
const graphic = (id: string, startFrame: number, more: object = {}) => ({ id, type: "motion", placement: "center", layer: DIRECTOR_LAYER, startFrame, durationInFrames: 60, props: { kind: "giant_title", params: {} }, ...more }) as OverlayBlock;
const riding = (overlays: OverlayBlock[], layers = defaultLayers()) => ridersOf({ aRollSegments: [talk, card], layers, overlays } as Pick<TimelineProject, "aRollSegments" | "layers" | "overlays">, overlays).get("card")?.map((o) => o.id);

describe("a graphic on a card of its own", () => {
  it("belongs to the card, and one over the talk does not", () => {
    expect(riding([graphic("title", 60)])).toEqual(["title"]);
    expect(riding([graphic("over", 0)])).toBeUndefined();
    expect(riding([graphic("across", 30)])).toBeUndefined();
  });

  it("stays above the video where moving it would change the picture", () => {
    const see = (id: string, change: object) => defaultLayers().map((l) => (l.id === id ? { ...l, ...change } : l));
    expect(riding([graphic("title", 60)], see(DIRECTOR_LAYER, { opacity: 0.5 }))).toBeUndefined();
    expect(riding([graphic("title", 60)], see(VIDEO_LAYER, { hidden: true }))).toBeUndefined();
    expect(riding([graphic("title", 60, { stage: "dim" })])).toBeUndefined();
    expect(riding([graphic("title", 60, { layer: GRAPHICS_LAYER }), graphic("effect", 70, { type: "adjustment", props: {} })])).toBeUndefined();
  });

  it("makes what was behind it step aside, and nothing in front of it", () => {
    const title = graphic("title", 60, { layer: DIRECTOR_LAYER });
    const layers = [...defaultLayers().slice(0, 3), { id: "logo", kind: "graphics" as const, name: "Logo" }, ...defaultLayers().slice(3)];
    const riders = new Map([["card", [title]]]);
    expect(riding([title, graphic("logo", 0, { layer: "logo", durationInFrames: 120, props: { kind: "corner_logo", params: {} } })], layers)).toEqual(["title"]);
    expect(asideFor({ layers }, riders, "logo")).toEqual([[60, 120]]);
    expect(asideFor({ layers }, riders, GRAPHICS_LAYER)).toEqual([]);
  });
});
