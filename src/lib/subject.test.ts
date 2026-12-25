import { describe, expect, it } from "vitest";
import { sampleProject } from "../data/sample-project";
import { centreOn, focusXAt, followsSpeaker, subjectAt } from "./edl/subject";
import { findSubjects, IS_CUT, jump, SAMPLE_BYTES, SAMPLE_HEIGHT, SAMPLE_WIDTH } from "./subject";

type Pixel = [y: number, cb: number, cr: number];
const SKIN: Pixel = [150, 112, 150];
/** A room in one plain colour, with people as blocks of skin that sway, and optionally someone cut off by an edge. */
function picture(room: Pixel, blocks: { x: number; top?: number; width?: number; height?: number; sway: number; colour?: Pixel }[], time: number): Uint8Array {
  const out = new Uint8Array(SAMPLE_BYTES);
  const size = SAMPLE_WIDTH * SAMPLE_HEIGHT;
  for (let i = 0; i < size; i++) {
    const [x, y] = [(i % SAMPLE_WIDTH) / SAMPLE_WIDTH, Math.floor(i / SAMPLE_WIDTH) / SAMPLE_HEIGHT];
    // A little texture, so that rooms are told apart by more than one number.
    let [luma, cb, cr] = [room[0] + ((i * 7 + room[0]) % 23), room[1], room[2]];
    for (const { x: at, top = 0.15, width = 0.14, height = 0.4, sway, colour = SKIN } of blocks) {
      const centre = at + Math.sin(time * 2.1 + at * 9) * sway;
      if (Math.abs(x - centre) < width / 2 && y > top && y < top + height) [luma, cb, cr] = [colour[0] + ((i + time * 11) % 17), colour[1], colour[2]];
    }
    out[i] = luma;
    out[size + i] = cb;
    out[2 * size + i] = cr;
  }
  return out;
}
const film = (shots: { room: Pixel; blocks: Parameters<typeof picture>[1]; frames: number }[]) => {
  const pictures = shots.flatMap((shot, s) => Array.from({ length: shot.frames }, (_, f) => picture(shot.room, shot.blocks, s * 10 + f)));
  const all = new Uint8Array(pictures.length * SAMPLE_BYTES);
  pictures.forEach((p, i) => all.set(p, i * SAMPLE_BYTES));
  return findSubjects(all, pictures.map((_, i) => i * 2));
};

const GREEN: Pixel = [90, 120, 105];
const BLUE: Pixel = [60, 150, 110];

describe("findSubjects", () => {
  it("finds one person wherever they sit", () => {
    for (const x of [0.25, 0.7]) expect(film([{ room: GREEN, blocks: [{ x, sway: 0.03 }], frames: 6 }])[0].x).toBeCloseTo(x, 1);
  });

  it("knows a camera when it comes back, even for a single picture", () => {
    const left = { room: GREEN, blocks: [{ x: 0.28, sway: 0.03 }] };
    const right = { room: BLUE, blocks: [{ x: 0.74, sway: 0.03 }] };
    const track = film([{ ...left, frames: 5 }, { ...right, frames: 5 }, { ...left, frames: 1 }, { ...right, frames: 4 }]);
    expect(track.map((s) => s.at)).toEqual([0, 10, 20, 22]);
    expect(track.map((s) => Math.round(s.x * 4) / 4)).toEqual([0.25, 0.75, 0.25, 0.75]);
  });

  it("prefers the person faced over the shoulder in front", () => {
    const [found] = film([{ room: GREEN, blocks: [{ x: 0.3, sway: 0.03 }, { x: 0.9, top: 0, width: 0.3, height: 1, sway: 0.06 }], frames: 8 }]);
    expect(found.x).toBeLessThan(0.45);
  });

  it("tells a cut from a gesture", () => {
    const waving = [{ x: 0.4, sway: 0.12 }];
    expect(jump(picture(GREEN, waving, 0), picture(GREEN, waving, 1))).toBeLessThan(IS_CUT);
    expect(jump(picture(GREEN, waving, 0), picture(BLUE, waving, 0))).toBeGreaterThan(IS_CUT);
  });

  it("stays in the middle when nothing moves or nobody is there", () => {
    expect(film([{ room: GREEN, blocks: [], frames: 6 }])).toEqual([]);
    expect(film([{ room: GREEN, blocks: [{ x: 0.7, sway: 0.05, colour: [200, 128, 118] }], frames: 6 }])).toEqual([]);
    expect(findSubjects(new Uint8Array(0), [])).toEqual([]);
  });
});

describe("framing by the speaker", () => {
  const project = { ...sampleProject("editorial-dark"), width: 1080, height: 1920 };
  const [segment] = project.aRollSegments;

  it("puts a point in the middle of a narrower box, or as near as the edge allows", () => {
    const [box, source] = [9 / 16, 16 / 9];
    const shown = box / source;
    const middle = (x: number) => centreOn(x, box, source) * (1 - shown) + shown / 2;
    expect(middle(0.5)).toBeCloseTo(0.5);
    expect(middle(0.7)).toBeCloseTo(0.7);
    expect(middle(0.95)).toBeCloseTo(1 - shown / 2);
    expect(centreOn(0.7, source, source)).toBe(0.7);
  });

  it("uses the shot on screen", () => {
    const track = [{ at: 0, x: 0.2 }, { at: 5, x: 0.8 }];
    expect([subjectAt(track, 4.9), subjectAt(track, 5), subjectAt(undefined, 3)]).toEqual([0.2, 0.8, null]);
  });

  it("gives way to framing by hand and to the switch", () => {
    expect(followsSpeaker(project, segment)).toBe(true);
    expect(followsSpeaker({ ...project, follow: false }, segment)).toBe(false);
    expect(followsSpeaker(project, { ...segment, focusX: 0.3 })).toBe(false);
    expect(focusXAt(project, { ...segment, focusX: 0.3 }, 0, 0.3)).toBe(0.3);
  });

  it("frames the right host in the sample", () => {
    const at = (seconds: number) => subjectAt(project.subject, seconds)!;
    // Jake over Surma's shoulder, Surma answering, and the laptop.
    expect([at(18), at(54), at(8)].map((x) => (x > 0.6 ? "Jake" : x < 0.4 ? "Surma" : "middle"))).toEqual(["Jake", "Surma", "middle"]);
  });
});
