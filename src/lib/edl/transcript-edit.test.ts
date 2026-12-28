import { describe, expect, it } from "vitest";
import { SAMPLE_TRANSCRIPT } from "../../data/sample";
import { sampleProject } from "../../data/sample-project";
import { TimelineProjectSchema, type TimelineProject } from "../../types/timeline";
import { openWith } from "../highlights/cut";
import { captionsBySpeaker, correctWords, cutSource, joinScraps, looseEnds, tidyLooseEnds } from "./edit";

const words = SAMPLE_TRANSCRIPT;
const base = sampleProject("editorial-dark");
const said = (project: TimelineProject) => project.captions.flatMap((c) => c.words.map((w) => w.text)).join(" ");
const place = (text: string) => { const wanted = text.split(" "); return words.findIndex((_, i) => wanted.every((w, k) => words[i + k]?.word === w)); };
const sound = (project: TimelineProject) => {
  expect(TimelineProjectSchema.safeParse(project).error).toBeUndefined();
  for (const c of project.captions) c.words.forEach((w, i) => { expect(w.to).toBeGreaterThan(w.from); expect(w.to).toBeLessThanOrEqual(c.durationInFrames); if (i > 0) expect(w.from).toBeGreaterThanOrEqual(c.words[i - 1].from); });
};

describe("correcting what was heard", () => {
  const first = place("back in time.");
  it("puts other words in, in the transcript and in the captions", () => {
    const done = correctWords(base, words, first, first + 2, "far back in time.")!;
    sound(done.project);
    expect(said(done.project)).toContain("far back in time.");
    expect(done.words.slice(first, first + 4).map((w) => w.word)).toEqual(["far", "back", "in", "time."]);
    expect(done.words[first].start).toBe(words[first].start);
    expect(done.words[first + 3].end).toBeCloseTo(words[first + 2].end);
    expect(done.words).toHaveLength(words.length + 1);
    // Nothing else has changed.
    expect(said(done.project).replace("far back in time.", "back in time.")).toBe(said(base));
  });

  it("keeps the timing when only the spelling changes", () => {
    const done = correctWords(base, words, first, first + 2, "Back IN time!")!;
    expect(done.words.slice(first, first + 3).map((w) => [w.start, w.end])).toEqual(words.slice(first, first + 3).map((w) => [w.start, w.end]));
    expect(done.project.captions.map((c) => c.words.length)).toEqual(base.captions.map((c) => c.words.length));
  });

  it("does both places when a line is heard twice", () => {
    const opened = openWith(base, words, { start: words[first].start, end: words[first + 2].end });
    const done = correctWords(opened, words, first, first + 2, "to the start.")!;
    sound(done.project);
    expect(said(done.project).split("to the start.")).toHaveLength(3);
  });

  it("does nothing with nothing", () => {
    expect(correctWords(base, words, first, first + 1, "   ")).toBeNull();
  });
});

describe("loose ends after a cut", () => {
  it("gives a sentence its capital or its full stop back, and nothing where there was no cut", () => {
    expect(looseEnds(base).filter((f) => f.word > 0 || f.caption !== base.captions[0].id).length).toBeLessThan(6);
    const from = place("gonna go back in time.");
    const cut = cutSource(base, 0, Math.round(words[from].start * 30));
    const fixed = tidyLooseEnds(cut);
    sound(fixed);
    expect(fixed.captions[0].words[0].text).toBe("Gonna");
    expect(looseEnds(fixed).some((f) => f.caption === fixed.captions[0].id && f.word === 0)).toBe(false);
  });
});

describe("the opening line", () => {
  it("does not catch the beginning of the word after it", () => {
    const at = words.findIndex((w, i) => i > 5 && words[i + 1] && words[i + 1].start - w.end < 0.05 && !w.isFiller);
    const opened = openWith(base, words, { start: words[at - 2].start, end: words[at].end });
    const taste = opened.aRollSegments.filter((s) => s.teaser).at(-1)!;
    expect((taste.sourceStartFrame + taste.durationInFrames) / 30).toBeLessThanOrEqual(words[at + 1].start + 0.02);
  });

  it("is heard first, and again where it was", () => {
    const [a, b] = [place("back in time."), place("back in time.") + 2];
    const opened = openWith(base, words, { start: words[a].start, end: words[b].end });
    sound(opened);
    expect(opened.aRollSegments[0].teaser).toBe(true);
    expect(said(opened).split("back in time.").length - 1).toBe(2);
    expect(openWith(opened, words, null)).toMatchObject({ durationInFrames: base.durationInFrames, captions: base.captions });
  });
});

describe("captions by speaker", () => {
  it("splits a caption that two people share", () => {
    const caption = base.captions.find((c) => c.words.length > 4)!;
    const at = words.findIndex((w) => w.word === caption.words[2].text && Math.abs(w.start * 30 - (caption.startFrame + caption.words[2].from)) < 400);
    const who = words.map((_, i) => (i < at ? "speaker-1" : "speaker-2"));
    const next = captionsBySpeaker(base, words, who);
    sound(next);
    expect(said(next)).toBe(said(base));
    expect(new Set(next.captions.map((c) => c.speaker))).toEqual(new Set(["speaker-1", "speaker-2"]));
    next.captions.forEach((c, i) => i > 0 && expect(c.startFrame).toBeGreaterThanOrEqual(next.captions[i - 1].startFrame + next.captions[i - 1].durationInFrames));
  });

  it("puts a lone first word back to its sentence, and leaves whole short lines alone", () => {
    const i = base.captions.findIndex((c) => c.words.length > 4 && c.words.length < 11);
    const line = base.captions[i];
    const [first, second] = line.words;
    const torn = { ...base, captions: base.captions.toSpliced(i, 1, { ...line, id: "torn", durationInFrames: second.from, words: [first] }, { ...line, startFrame: line.startFrame + second.from, durationInFrames: line.durationInFrames - second.from, words: line.words.slice(1).map((w) => ({ ...w, from: w.from - second.from, to: w.to - second.from })) }) };
    const joined = joinScraps(torn);
    sound(joined);
    expect(joined.captions.find((c) => c.id === "torn")).toMatchObject({ startFrame: line.startFrame, durationInFrames: line.durationInFrames, words: line.words });
    const other = { ...torn, captions: torn.captions.map((c) => (c.id === "torn" ? { ...c, speaker: "speaker-9" } : c)) };
    expect(joinScraps(other).captions.find((c) => c.id === "torn")!.words).toHaveLength(1);
    const ended = { ...torn, captions: torn.captions.map((c) => (c.id === "torn" ? { ...c, words: [{ ...first, text: "Yes." }] } : c)) };
    expect(joinScraps(ended).captions.find((c) => c.id === "torn")!.words).toHaveLength(1);
  });
});
