import { describe, expect, it } from "vitest";
import { buildClips } from "../remotion/clips";
import { PRESETS } from "../remotion/presets";
import { sampleProject } from "./sample-project";
import { SAMPLE_PLAN } from "./sample-plan";

describe("sample project", () => {
  const project = sampleProject("editorial-dark");

  it("keeps every planned graphic after the pacing rules run", () => {
    const planned = SAMPLE_PLAN.beats.filter((b) => b.type !== "punch_zoom" && b.type !== "transition");
    expect(project.overlays.map((o) => o.type)).toEqual(planned.map((b) => b.type));
    expect(project.transitions).toHaveLength(SAMPLE_PLAN.beats.filter((b) => b.type === "transition").length);
  });

  it("re-skins without changing a single beat", () => {
    const [first, ...others] = PRESETS.map((preset) => ({ ...sampleProject(preset.id), activePresetId: null }));
    for (const other of others) expect(other).toEqual(first);
  });

  it("gives TransitionSeries clips that add up to the timeline exactly", () => {
    const clips = buildClips(project);
    const overlap = clips.reduce((sum, clip) => sum + (clip.transitionIn?.durationInFrames ?? 0), 0);
    const mounted = clips.reduce((sum, clip) => sum + clip.head + clip.durationInFrames + clip.tail, 0);
    expect(mounted - overlap).toBe(project.durationInFrames);
    for (const clip of clips) expect(clip.sourceStartFrame - clip.head).toBeGreaterThanOrEqual(0);
  });
});
