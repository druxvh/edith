import { describe, expect, it } from "vitest";
import { SAMPLE_CLIP, SAMPLE_LOUDNESS, SAMPLE_TRANSCRIPT } from "../../data/sample";
import { sampleProject } from "../../data/sample-project";
import { TimelineProjectSchema, type TranscriptWord } from "../../types/timeline";
import { unpackLoudness } from "../edl/loudness";
import { chaptersOf } from "../edl/chapters";
import { packSegments, totalDuration } from "../edl/segments";
import { clipsFor, keepStretches, nameParts } from "./cut";
import { findHighlights, sentencesOf } from "./find";

const words = SAMPLE_TRANSCRIPT;
const levels = Array.from(unpackLoudness(SAMPLE_LOUDNESS), (v) => v / 255);
/** Someone talking, two and a half words a second, from plain sentences. */
const speak = (sentences: string[], pause = 0.5): TranscriptWord[] => {
  let at = 0;
  return sentences.flatMap((sentence) => {
    const said = sentence.split(" ").map((word): TranscriptWord => ({ word, start: (at += 0.4) - 0.4, end: at - 0.05, confidence: 1, isFiller: false }));
    at += pause;
    return said;
  });
};

describe("finding the best parts of a talk", () => {
  it("reads sentences the way they are said", () => {
    const sentences = sentencesOf(words);
    expect(sentences.length).toBeGreaterThan(20);
    for (const [i, s] of sentences.entries()) {
      expect(s.to).toBeGreaterThanOrEqual(s.from);
      if (i > 0) expect(s.from).toBeGreaterThan(sentences[i - 1].to);
      expect(new Set(words.slice(s.from, s.to + 1).filter((w) => !w.isFiller).map((w) => w.speaker)).size).toBe(1);
    }
  });

  it("covers the whole talk with thoughts of a sensible length", () => {
    const { moments } = findHighlights(words, { seconds: 60, levels });
    expect(moments.length).toBeGreaterThan(2);
    for (const [i, m] of moments.entries()) {
      expect(m.end - m.start).toBeLessThan(90);
      expect(m.score).toBeGreaterThanOrEqual(0);
      expect(m.score).toBeLessThanOrEqual(1);
      expect(m.title.length).toBeGreaterThan(2);
      if (i > 0) expect(m.start).toBeGreaterThanOrEqual(moments[i - 1].end - 0.01);
    }
  });

  it.each([30, 60, 90])("comes close to %s seconds without going over", (seconds) => {
    const { moments, picked } = findHighlights(words, { seconds, levels });
    const total = moments.filter((m) => picked.includes(m.id)).reduce((sum, m) => sum + m.seconds, 0);
    expect(total).toBeLessThanOrEqual(seconds * 1.06);
    expect(total).toBeGreaterThan(seconds * 0.45);
  });

  it("keeps what is particular and leaves the housekeeping out", () => {
    const talk = speak([
      "Welcome back to the show.", "Please subscribe and leave a comment before we start.", "This episode is sponsored by a mattress.",
      "In 2009 we had 14 dollars left in the bank and two weeks of rent.", "Nobody wanted to invest in the bakery.", "The biggest mistake was hiring 30 people before the oven worked.", "We learned to bake at night and sell everything by nine.",
      "Yeah.", "Right.", "Sure.", "I mean, whatever, you know.", "It is what it is.", "Yeah, totally.",
      "Why does bread go stale?", "Because the starch in the crumb turns back into crystals.", "Freezing stops it, and the fridge makes it worse, six times faster in fact.", "So never keep bread in the fridge.",
      "Thanks for listening.", "The link is in the description below.", "Do subscribe.",
    ]);
    const { moments, picked } = findHighlights(talk, { seconds: 42 });
    const said = moments.filter((m) => picked.includes(m.id)).map((m) => m.text).join(" ");
    expect(said).toMatch(/oven|starch/);
    expect(said).not.toMatch(/mattress|Do subscribe/);
  });

  it("opens with a line that stands on its own, or with none", () => {
    const { hook } = findHighlights(words, { seconds: 80, levels });
    if (!hook) return;
    expect(hook.end - hook.start).toBeLessThan(11.5);
    expect(hook.text).not.toMatch(/^(And|But|Because|It|That)\b/);
  });

  it("copes with nothing, and with next to nothing", () => {
    expect(findHighlights([], { seconds: 60 })).toEqual({ moments: [], picked: [], hook: null });
    expect(findHighlights(speak(["Hello there."]), { seconds: 60 }).moments).toHaveLength(1);
  });
});

describe("cutting down to them", () => {
  const { moments, picked, hook } = findHighlights(words, { seconds: 60, levels });
  const chosen = moments.filter((m) => picked.includes(m.id));
  const length = Math.floor(SAMPLE_CLIP.durationInSeconds * 30);

  it("makes clips that only play what was chosen", () => {
    const clips = clipsFor(words, chosen, { fps: 30, durationInFrames: length, cut: { pauses: true, fillers: true } });
    expect(clips).toEqual(packSegments(clips));
    expect(new Set(clips.map((c) => c.id)).size).toBe(clips.length);
    for (const c of clips) expect(chosen.some((m) => c.sourceStartFrame / 30 >= m.start - 0.2 && (c.sourceStartFrame + c.durationInFrames) / 30 <= m.end + 0.4)).toBe(true);
  });

  it("cuts an open edit down, with its graphics and captions, and lets the best line be heard first", () => {
    const project = sampleProject("editorial-dark");
    const taste = hook ?? { start: chosen.at(-1)!.start, end: chosen.at(-1)!.start + 4 };
    const next = keepStretches(project, words, chosen, taste);
    expect(TimelineProjectSchema.safeParse(next).error).toBeUndefined();
    expect(next.durationInFrames).toBe(totalDuration(next.aRollSegments));
    expect(next.durationInFrames).toBeLessThan(project.durationInFrames);
    expect(next.aRollSegments[0].id).toMatch(/^hook-/);
    const opening = next.aRollSegments.filter((s) => s.id.startsWith("hook-")).reduce((sum, s) => sum + s.durationInFrames, 0);
    expect(next.captions.some((c) => c.startFrame < opening)).toBe(true);
    next.captions.forEach((c, i) => i > 0 && expect(c.startFrame).toBeGreaterThanOrEqual(next.captions[i - 1].startFrame));
    for (const o of next.overlays) expect(o.startFrame + o.durationInFrames).toBeLessThanOrEqual(next.durationInFrames);
  });

  it("brings parts back from the recording that an earlier cut left out", () => {
    const project = sampleProject("editorial-dark");
    const [first, second] = [moments[0], moments.at(-1)!];
    const one = keepStretches(project, words, [first], null);
    const other = keepStretches(one, words, [second], null);
    expect(TimelineProjectSchema.safeParse(other).error).toBeUndefined();
    const played = other.aRollSegments.map((s) => [s.sourceStartFrame / 30, (s.sourceStartFrame + s.durationInFrames) / 30]);
    for (const [from, to] of played) expect(from >= second.start - 0.2 && to <= second.end + 0.4).toBe(true);
    expect(other.captions.length).toBeGreaterThan(2);
    expect(other.captions.map((c) => c.words.map((w) => w.text).join(" ")).join(" ")).toContain(second.text.split(" ")[3]);
    // And back again, with both.
    const both = keepStretches(other, words, [first, second], null);
    expect(both.durationInFrames).toBeGreaterThan(other.durationInFrames);
    expect(new Set(both.aRollSegments.map((s) => s.id)).size).toBe(both.aRollSegments.length);
    expect(new Set(both.captions.map((c) => c.id)).size).toBe(both.captions.length);
  });

  it("changes the opening line without piling them up", () => {
    const line = (m: { start: number }) => ({ start: m.start, end: m.start + 3 });
    const once = keepStretches(sampleProject("editorial-dark"), words, chosen, line(chosen[0]));
    const twice = keepStretches(once, words, chosen, line(chosen.at(-1)!));
    const without = keepStretches(twice, words, chosen, null);
    expect(twice.aRollSegments.filter((s) => s.teaser).every((s) => s.sourceStartFrame / 30 >= chosen.at(-1)!.start - 0.2)).toBe(true);
    expect(without.aRollSegments.some((s) => s.teaser)).toBe(false);
    expect(without.durationInFrames).toBe(totalDuration(once.aRollSegments.filter((s) => !s.teaser)));
  });

  it("names the parts, where there is a name worth showing", () => {
    const project = keepStretches(sampleProject("editorial-dark"), words, chosen, null);
    const titled = chosen.map((m, i) => ({ ...m, title: i === 0 ? "Word" : `Title number ${i}` }));
    expect(chaptersOf(nameParts(project, titled, true))).toHaveLength(chosen.length);
    expect(chaptersOf(nameParts(project, titled, false)).map((c) => c.title)).toEqual(titled.slice(1).map((m) => m.title));
    const starts = chaptersOf(nameParts(project, titled, true)).map((c) => c.from);
    expect(starts[0]).toBe(0);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });
});
