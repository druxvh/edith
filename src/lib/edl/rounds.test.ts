import { describe, expect, it } from "vitest";
import type { TimelineProject } from "../../types/timeline";
import { roundsOf, turnsOf } from "./rounds";
import { splitAudio } from "./sound-edit";

const track = (name: string, frames: number, level?: number) => ({ name, src: `/music/${name}.wav`, sourceDurationInFrames: frames, ...(level !== undefined && { level }) });
const bed = { name: "a", src: "/music/a.wav", startFrame: 0, durationInFrames: 1000, sourceStartFrame: 0, sourceDurationInFrames: 200, repeat: true };

describe("music that starts over", () => {
  it("plays its file from the beginning again until the block ends", () => {
    expect(roundsOf({ ...bed, durationInFrames: 500 }, []).map(({ from, length, trim }) => [from, length, trim])).toEqual([[0, 200, 0], [200, 200, 0], [400, 100, 0]]);
    expect(roundsOf({ ...bed, durationInFrames: 300, sourceStartFrame: 150 }, []).map(({ from, length, trim }) => [from, length, trim])).toEqual([[0, 50, 150], [50, 200, 0], [250, 50, 0]]);
  });

  it("is played once when it is not to repeat, whatever chapters there are", () => {
    expect(roundsOf({ ...bed, repeat: undefined, durationInFrames: 180 }, [60, 120])).toHaveLength(1);
  });
});

describe("music that changes with the chapters", () => {
  const changing = { ...bed, turns: [track("b", 300), track("c", 100, 0.5)] };

  it("gives every chapter the next track and goes round", () => {
    expect(turnsOf(changing, [200, 400, 600, 800]).map((t) => [t.name, t.from, t.to])).toEqual([["a", 0, 200], ["b", 200, 400], ["c", 400, 600], ["a", 600, 800], ["b", 800, 1000]]);
  });

  it("counts chapters from where the block is, and leaves out what would be too short", () => {
    expect(turnsOf({ ...changing, startFrame: 100, durationInFrames: 500 }, [0, 110, 300, 320, 590]).map((t) => [t.name, t.from, t.to])).toEqual([["a", 0, 200], ["b", 200, 500]]);
  });

  it("lets the old track fade while the new one comes in, without a hole", () => {
    const rounds = roundsOf(changing, [400]);
    const loud = (frame: number) => rounds.filter((r) => frame >= r.from && frame < r.from + r.length).map((r) => [r.src, Math.round(r.gain(frame) * 100) / 100]);
    expect(loud(100)).toEqual([["/music/a.wav", 1]]);
    expect(loud(400)).toEqual([["/music/a.wav", 0.33], ["/music/b.wav", 0.33]]);
    expect(loud(405)).toEqual([["/music/a.wav", 0.17], ["/music/b.wav", 1]]);
    expect(loud(411)).toEqual([["/music/b.wav", 1]]);
    expect(loud(999)).toEqual([["/music/b.wav", 1]]);
  });

  it("plays each track at its own level", () => {
    expect(roundsOf(changing, [200, 400]).at(-1)!.gain(700)).toBe(0.5);
  });

  it("goes on with the same track after a split", () => {
    const project = { fps: 30, durationInFrames: 1000, markers: [{ id: "m1", frame: 200, label: "One", chapter: true }, { id: "m2", frame: 400, label: "Two", chapter: true }, { id: "m3", frame: 700, label: "Three", chapter: true }], aRollSegments: [{ id: "s", startFrame: 0, durationInFrames: 1000, sourceStartFrame: 0 }], audio: [{ ...changing, id: "bed", layer: "music", volume: 0.4, fadeInFrames: 0, fadeOutFrames: 0 }] } as unknown as TimelineProject;
    const [first, second] = splitAudio(project, "bed", 450, "two").audio!;
    expect(first).toMatchObject({ name: "a", durationInFrames: 450 });
    expect(second).toMatchObject({ name: "c", src: "/music/c.wav", sourceStartFrame: 50, volume: 0.2 });
    expect(turnsOf(second, [200, 400, 700]).map((t) => [t.name, Math.round(t.level * second.volume * 100) / 100])).toEqual([["c", 0.2], ["a", 0.4]]);
    expect(turnsOf(changing, [200, 400, 700]).map((t) => t.name)).toEqual(["a", "b", "c", "a"]);
  });
});
