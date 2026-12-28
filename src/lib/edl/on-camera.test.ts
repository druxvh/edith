import { describe, expect, it } from "vitest";
import type { CaptionBlock, Subject, TimelineProject } from "../../types/timeline";
import { cameraOf } from "./on-camera";

const clip = (id: string, startFrame: number, durationInFrames: number, sourceStartFrame: number) => ({ id, startFrame, durationInFrames, sourceStartFrame, zoom: 1, focusX: 0.5, focusY: 0.4 });
const says = (speaker: string, from: number, to: number): CaptionBlock => ({ id: `${speaker}-${from}`, startFrame: from * 30, durationInFrames: (to - from) * 30, speaker, words: Array.from({ length: (to - from) * 2 }, (_, i) => ({ text: "word", from: i * 15, to: i * 15 + 14 })) });
/** Camera 0 is on Ana, 1 on Ben, 2 shows both. Ben is seen listening from 14 to 16. */
const subject: Subject[] = [{ at: 0, x: 0.5, angle: 0 }, { at: 10, x: 0.5, angle: 1 }, { at: 20, x: 0.5, angle: 2 }, { at: 30, x: 0.5, angle: 0 }, { at: 34, x: 0.5, angle: 1 }, { at: 37, x: 0.5, angle: 0 }];
const project = { fps: 30, subject, aRollSegments: [clip("a", 0, 1200, 0)], captions: [says("ana", 0, 10), says("ben", 10, 20), says("ana", 20, 23), says("ben", 23, 28), says("ana", 30, 40)] } as Pick<TimelineProject, "fps" | "subject" | "aRollSegments" | "captions">;

describe("who is in the picture", () => {
  it("is learned from who talks in front of which camera", () => {
    const view = cameraOf(project)!;
    expect(view(60)).toEqual({ who: "ana", until: 300 });
    expect(view(400).who).toBe("ben");
    // While Ana talks the picture goes to Ben for a moment, and it knows that it is Ben.
    expect(view(35 * 30).who).toBe("ben");
    expect(view(33 * 30)).toEqual({ who: "ana", until: 34 * 30 });
  });

  it("stays the same person across a jump cut in one shot, and not across a change of camera", () => {
    const cut = { ...project, aRollSegments: [clip("a", 0, 90, 0), clip("b", 90, 100, 150), clip("c", 190, 100, 330)] };
    expect(cameraOf(cut)!(30).until).toBe(190);
  });

  it("does not guess when there is one camera, or nobody is told apart", () => {
    expect(cameraOf({ ...project, subject: [{ at: 0, x: 0.5, angle: 0 }] })).toBeNull();
    expect(cameraOf({ ...project, subject: subject.map(({ at, x }) => ({ at, x })) })).toBeNull();
    expect(cameraOf({ ...project, captions: project.captions.map((c) => ({ ...c, speaker: undefined })) })).toBeNull();
  });
});
