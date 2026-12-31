import { describe, expect, it } from "vitest";
import { talkProject } from "../../test/talk-project";
import { TALK } from "../../test/talk";
import type { ARollSegment, Flow, TimelineProject } from "../../types/timeline";
import { arriving, cameraSwitches, DEFAULT_FLOW, joinsOf, leaving, pushOf, takeAt } from "./flow";
import { calmCuts, insertStill, needlessCuts } from "./segment-edit";
import { packSegments, segmentEnd, sourceEnd, sourceToTimelineExact, tightenTranscript } from "./segments";
import { stageCues } from "./stage";
import { subjectAt } from "./subject";

const FPS = 30;
const clip = (id: string, sourceStartFrame: number, durationInFrames: number, extra: Partial<ARollSegment> = {}): ARollSegment => ({ id, startFrame: 0, durationInFrames, sourceStartFrame, zoom: 1, focusX: 0.5, focusY: 0.4, ...extra });
const make = (clips: ARollSegment[], subject: [seconds: number, angle: number][] = [], flow: Flow | null = DEFAULT_FLOW, transitions: TimelineProject["transitions"] = []) =>
  joinsOf({ aRollSegments: packSegments(clips), transitions, sourceDurationInFrames: 3000, subject: subject.map(([at, angle]) => ({ at, x: 0.5, angle })), flow: flow ?? undefined }, FPS);

/** How visible each frame of a cover is, to be sure nothing starts or ends with a jump. */
const fade = (cover: Parameters<typeof leaving>[0]) => Array.from({ length: cover.to - cover.from }, (_, i) => leaving(cover, cover.from + i).opacity);

describe("soft joins", () => {
  it("does nothing until someone asks for it", () => {
    const joins = make([clip("a", 0, 100), clip("b", 130, 100)], [], null);
    expect(joins.covers).toHaveLength(0);
    expect(joins.arrivals).toHaveLength(0);
  });

  it("lets a cut inside a shot melt with footage that was really filmed", () => {
    const { covers, counts } = make([clip("a", 0, 100), clip("b", 130, 100)]);
    expect(counts).toEqual({ jumps: 1, changes: 0, hidden: 0 });
    expect(covers).toHaveLength(1);
    expect(covers[0]).toMatchObject({ clip: 0, from: 100, to: 108, fades: 100, style: "dissolve" });
    // It may go on well past the cut, because the same camera kept running.
    expect(covers[0].last).toBeGreaterThan(107);
    const shares = fade(covers[0]);
    expect(shares[0]).toBeGreaterThan(0.9);
    expect(shares.at(-1)!).toBeLessThan(0.1);
    shares.slice(1).forEach((share, i) => expect(share).toBeLessThan(shares[i]));
  });

  it("softens the switches that were already in the recording, holding the last picture of the old camera", () => {
    const { covers, counts } = make([clip("a", 0, 300)], [[0, 0], [5, 1]]);
    expect(counts.changes).toBe(1);
    expect(covers[0]).toMatchObject({ clip: 0, from: 150, fades: 150, first: 0, last: 149, style: "settle" });
  });

  it("finds the frame on which a switch is first seen", () => {
    // Filmed at 25 pictures a second: the picture at 10.04 s is first up on frame 302 of a 30 fps video.
    expect(cameraSwitches([{ at: 0, x: 0.5, angle: 0 }, { at: 10.04, x: 0.5, angle: 1 }, { at: 12, x: 0.2, angle: 1 }], FPS)).toEqual([{ frame: 0, angle: 0 }, { frame: 302, angle: 1 }]);
  });

  it("moves the crop on the very frame on which the camera changes, whatever the footage was filmed at", () => {
    // Pictures of film, of European and of American television, and of a phone, each with its time rounded as it is stored.
    for (const rate of [24000 / 1001, 24, 25, 30000 / 1001, 30, 50, 60]) {
      for (let picture = 1; picture < 900; picture += 7) {
        const at = Math.round((picture / rate) * 1000) / 1000;
        const subject = [{ at: 0, x: 0.2, angle: 0 }, { at, x: 0.8, angle: 1 }];
        const [, { frame }] = cameraSwitches(subject, FPS);
        expect([subjectAt(subject, (frame - 1) / FPS), subjectAt(subject, frame / FPS)], `${rate}, picture ${picture}`).toEqual([0.2, 0.8]);
        // The picture is on screen from its own time on. Only where that is within a thousandth of a second of a frame can nobody tell.
        const exact = (picture / rate) * FPS - 1e-6;
        if (exact - Math.floor(exact) > 0.0012 * FPS) expect(frame).toBe(Math.ceil(exact));
      }
    }
  });

  it("never lets a fade run into the next camera", () => {
    // Four frames after the cut the recording switches away.
    const { covers } = make([clip("a", 0, 100), clip("b", 300, 100)], [[0, 0], [104 / FPS, 1], [10, 0]]);
    expect(covers[0].last).toBe(103);
  });

  it("shows no flashes", () => {
    // The second clip begins with five frames of another camera.
    const { covers, counts } = make([clip("a", 0, 100), clip("b", 145, 100)], [[0, 0], [130 / FPS, 1], [150 / FPS, 2]]);
    expect(counts).toEqual({ jumps: 0, changes: 1, hidden: 1 });
    const [cover] = covers;
    expect(cover).toMatchObject({ clip: 0, from: 100, fades: 105 });
    expect(leaving(cover, 104).opacity).toBe(1);
    expect(leaving(cover, cover.to - 1).opacity).toBeLessThan(0.1);
  });

  it("starts the next shot early when that is what was filmed", () => {
    // Ten frames of camera 1 at the end of the first clip. Camera 2 was running long before the second one.
    const { covers, counts } = make([clip("a", 0, 100), clip("b", 400, 100)], [[0, 0], [90 / FPS, 1], [200 / FPS, 2]]);
    expect(counts.hidden).toBe(1);
    const early = covers.find((c) => c.key.startsWith("early"))!;
    expect(early).toMatchObject({ clip: 1, from: 90, to: 100 });
    expect(early.first).toBeLessThanOrEqual(-10);
    expect(leaving(early, 99).opacity).toBe(1);
    expect(covers.find((c) => c.key.startsWith("join"))).toMatchObject({ clip: 0, from: 90 });
  });

  it("leaves a cut alone where someone put a transition or asked for a hard cut", () => {
    const dressed = make([clip("a", 0, 100), clip("b", 130, 100)], [], DEFAULT_FLOW, [{ id: "t", toSegmentId: "b", durationInFrames: 16, kind: "fade" }]);
    expect(dressed.covers).toHaveLength(0);
    expect(make([clip("a", 0, 100), clip("b", 130, 100, { join: "cut" })]).covers).toHaveLength(0);
    // The other way round: one soft cut in a video of hard ones.
    const one = make([clip("a", 0, 100), clip("b", 130, 100, { join: "blur" }), clip("c", 260, 100)], [], null);
    expect(one.covers.map((c) => c.style)).toEqual(["blur"]);
  });

  it("keeps the handles of a transition on the camera of their own clip", () => {
    const { reach } = make([clip("a", 0, 100), clip("b", 130, 100)], [[0, 0], [104 / FPS, 1], [126 / FPS, 2]], DEFAULT_FLOW, [{ id: "t", toSegmentId: "b", durationInFrames: 16, kind: "fade" }]);
    expect(reach.get(0)).toMatchObject({ last: 103 });
    expect(reach.get(1)).toMatchObject({ first: -4 });
  });

  it("goes through a split that took nothing out", () => {
    const joins = make([clip("a", 0, 100), clip("b", 100, 100, { zoom: 1.2 })]);
    expect(joins.covers).toHaveLength(0);
    expect(joins.takes).toEqual([{ from: 0, to: 200 }]);
  });

  it("moves the camera on through the cuts of a shot and starts again on a new one", () => {
    const { takes } = make([clip("a", 0, 100), clip("b", 130, 100), clip("c", 600, 100)], [[0, 0], [15, 1]]);
    expect(takes).toEqual([{ from: 0, to: 200 }, { from: 200, to: 300 }]);
    const push = (frame: number) => pushOf(takeAt(takes, frame), frame, 0.05, FPS);
    for (let f = 1; f < 200; f++) expect(Math.abs(push(f) - push(f - 1))).toBeLessThan(0.0004);
    expect(push(199)).toBeGreaterThan(push(0));
    expect(push(200)).toBeCloseTo(push(0), 5);
  });

  it("comes to rest", () => {
    for (const style of ["settle", "blur", "glide"] as const) {
      const arrivals = [{ from: 50, frames: 12, style }];
      expect(arriving(arrivals, 49)).toEqual({ opacity: 1, scale: 1, blur: 0, x: 0 });
      expect(arriving(arrivals, 50).scale).toBeGreaterThan(1);
      expect(arriving(arrivals, 90)).toEqual({ opacity: 1, scale: 1, blur: 0, x: 0 });
      // Moved sideways, the picture must be large enough to leave no gap at its edge.
      for (let f = 50; f < 90; f++) { const { scale, x } = arriving(arrivals, f); expect((scale - 1) / 2).toBeGreaterThanOrEqual(Math.abs(x) - 1e-9); }
    }
  });
});

describe("a calmer cut", () => {
  const seconds = 122;
  const cut = (pace: "calm" | "natural" | "tight") => tightenTranscript(TALK, { fps: FPS, durationInFrames: seconds * FPS, cut: { pauses: true, fillers: true, pace } });

  it("makes fewer and longer pieces, and never loses a word", () => {
    const [calm, natural, tight] = [cut("calm"), cut("natural"), cut("tight")];
    expect(calm.segments.length).toBeLessThan(natural.segments.length);
    expect(natural.segments.length).toBeLessThan(tight.segments.length);
    for (const { segments } of [calm, natural, tight]) {
      segments.forEach((s, i) => expect(s.startFrame).toBe(i === 0 ? 0 : segmentEnd(segments[i - 1])));
      for (const word of TALK) if (!word.isFiller) expect(sourceToTimelineExact(segments, Math.round(((word.start + word.end) / 2) * FPS)), word.word).not.toBeNull();
    }
    expect(natural.stats.fillersRemoved).toBeLessThanOrEqual(tight.stats.fillersRemoved);
  });

  it("can put short pauses back into an edit, with everything still on its word", () => {
    const project = talkProject("editorial-dark");
    const rhythm = { saves: 0.6, least: 2 };
    const found = needlessCuts(project, rhythm);
    expect(found.length).toBeGreaterThan(0);
    const calm = calmCuts(project, TALK, rhythm);
    expect(calm.aRollSegments.length).toBeLessThan(project.aRollSegments.length);
    expect(calm.durationInFrames).toBe(project.durationInFrames + found.reduce((sum, g) => sum + g.to - g.from, 0));
    expect(needlessCuts(calm, rhythm)).toHaveLength(0);
    // Each graphic still begins on the picture it began on.
    const source = (p: TimelineProject, frame: number) => { const s = p.aRollSegments.find((c) => frame >= c.startFrame && frame < segmentEnd(c))!; return s.sourceStartFrame + frame - s.startFrame; };
    for (const o of project.overlays) expect(source(calm, calm.overlays.find((x) => x.id === o.id)!.startFrame)).toBe(source(project, o.startFrame));
    calm.aRollSegments.slice(1).forEach((s, i) => expect(s.sourceStartFrame).toBeGreaterThanOrEqual(sourceEnd(calm.aRollSegments[i])));
  });
});

describe("restless layouts", () => {
  const base = talkProject("editorial-dark");
  const card = (id: string, startFrame: number, durationInFrames: number) => ({ ...base.overlays[0], id, startFrame, durationInFrames, stage: "left" }) as TimelineProject["overlays"][number];
  const project: TimelineProject = { ...base, flow: { ...DEFAULT_FLOW, settle: 60 }, overlays: [card("a", 100, 100), card("b", 230, 100), card("c", 500, 100)] };

  it("keeps the speaker aside between two graphics that follow each other closely", () => {
    expect(stageCues(project)).toEqual([{ startFrame: 0, stage: "full" }, { startFrame: 100, stage: "left" }, { startFrame: 330, stage: "full" }, { startFrame: 500, stage: "left" }, { startFrame: 600, stage: "full" }]);
    expect(stageCues({ ...project, flow: undefined })).toHaveLength(7);
  });

  it("but not across a card of its own", () => {
    const at = 210;
    const opened = insertStill(project, at, { id: "card", seconds: 0.5 });
    const inside = opened.aRollSegments.find((s) => s.id === "card")!;
    expect(stageCues(opened).findLast((c) => c.startFrame <= inside.startFrame)?.stage).toBe("full");
  });
});
