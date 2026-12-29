import { FIRST_CUT } from "./demos";
import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isLayerOn, layerById } from "../lib/edl/layers";
import { timelineLevels } from "../lib/edl/loudness";
import { visibilityOf, bestFrame } from "../lib/edl/visibility";
import { buildClips } from "../remotion/clips";
import { PRESETS } from "../remotion/presets";
import { TALK_PLAN } from "../test/talk-plan";
import { talkProject } from "../test/talk-project";
import { TimelineProjectSchema } from "../types/timeline";
import { SAMPLE_CLIP, SAMPLE_LOUDNESS, SAMPLE_TRANSCRIPT } from "./sample";
import { SAMPLE_PLAN } from "./sample-plan";
import { SAMPLE_STILL_FRAME, sampleProject } from "./sample-project";

const graphicsIn = (plan: typeof SAMPLE_PLAN) => plan.beats.filter((b) => b.type !== "punch_zoom" && b.type !== "transition");

describe.each([["the scripted talk", talkProject], ["the podcast sample", sampleProject]] as const)("%s", (_name, make) => {
  const project = make("editorial-dark");

  it("re-skins without changing a single beat", () => {
    const [first, ...others] = PRESETS.map((preset) => ({ ...make(preset.id), activePresetId: null }));
    for (const other of others) expect(other).toEqual(first);
  });

  it("gives TransitionSeries clips that add up to the timeline exactly", () => {
    const clips = buildClips(project);
    const overlap = clips.reduce((sum, clip) => sum + (clip.transitionIn?.effectiveFrames ?? 0), 0);
    const mounted = clips.reduce((sum, clip) => sum + clip.head + clip.durationInFrames + clip.tail, 0);
    expect(mounted - overlap).toBe(project.durationInFrames);
    for (const clip of clips) expect(clip.sourceStartFrame - clip.head).toBeGreaterThanOrEqual(0);
  });

  it("is a valid project in which everything can be seen", () => {
    expect(TimelineProjectSchema.safeParse(project).error?.issues ?? []).toEqual([]);
    for (const overlay of project.overlays) {
      expect(isLayerOn(project, layerById(project, overlay.layer)!)).toBe(true);
      const ref = { track: "overlay" as const, id: overlay.id };
      expect([overlay.id, visibilityOf(project, ref, bestFrame(project, ref)!)]).toEqual([overlay.id, { seen: true }]);
    }
  });
});

describe("the scripted talk", () => {
  it("keeps every planned graphic after the pacing rules run", () => {
    const project = talkProject("editorial-dark");
    expect(project.overlays.map((o) => o.type)).toEqual(graphicsIn(TALK_PLAN).map((b) => b.type));
    expect(project.transitions).toHaveLength(TALK_PLAN.beats.filter((b) => b.type === "transition").length);
  });
});

describe("the podcast sample", () => {
  const project = sampleProject("editorial-dark");

  it("keeps every planned graphic and transition, plus the ones placed by hand", () => {
    expect(project.overlays.filter((o) => o.layer === "director")).toHaveLength(graphicsIn(SAMPLE_PLAN).length);
    expect(project.overlays.flatMap((o) => o.name ?? [])).toEqual(["Rewind", "Back to 1993", "Jake’s name", "Confidence", "Surma’s name", "Well, actually", "Night hills", "Stateless", "Old browser"]);
    expect(project.transitions).toHaveLength(SAMPLE_PLAN.beats.filter((b) => b.type === "transition").length);
    expect(project.audio!.filter((a) => a.id.startsWith("whoosh"))).toHaveLength(project.transitions.length);
  });

  it("says who is talking in every caption, and never mixes two people in one", () => {
    expect(project.speakers?.map((s) => s.name)).toEqual(["Jake", "Surma"]);
    expect(project.captions.every((c) => c.speaker === "speaker-1" || c.speaker === "speaker-2")).toBe(true);
  });

  it("has words, loudness and a still that match the clip", () => {
    expect(SAMPLE_TRANSCRIPT.at(-1)!.end).toBeLessThan(SAMPLE_CLIP.durationInSeconds);
    SAMPLE_TRANSCRIPT.slice(1).forEach((word, i) => expect(word.start).toBeGreaterThanOrEqual(SAMPLE_TRANSCRIPT[i].start));
    const level = timelineLevels(SAMPLE_LOUDNESS, project.aRollSegments, project.fps);
    const heard = Array.from({ length: project.durationInFrames }, (_, f) => level(f));
    expect(Math.max(...heard)).toBeGreaterThan(0.8);
    expect(heard.filter((l) => l > 0.1).length / heard.length).toBeGreaterThan(0.6);
    expect(SAMPLE_STILL_FRAME).toBeGreaterThan(0);
  });

  it("uses only files that ship with the app", () => {
    expect(existsSync(`public${SAMPLE_CLIP.src}`)).toBe(true);
    for (const sound of project.audio ?? []) expect(readdirSync("public/sfx")).toContain(sound.src.split("/").pop());
  });
});

it("is as long as Home says it is", () => {
  expect(Math.round(sampleProject("editorial-dark").durationInFrames / 30)).toBe(FIRST_CUT.seconds);
});
