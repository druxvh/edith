import { describe, expect, it } from "vitest";
import { TALK } from "../../test/talk";
import { talkProject } from "../../test/talk-project";
import type { TimelineProject, TranscriptWord } from "../../types/timeline";
import { buildCaptions } from "./captions";
import { chaptersOf, setChapters } from "./chapters";
import * as edit from "./edit";
import { isStill, packSegments, playsAt, segmentAt, segmentEnd, sourceEnd, sourceToTimelineAll } from "./segments";

/** What a cut, a move or a change of speed does to everything that lies on the footage. */
const talk = talkProject("editorial-dark");
const heardIn = (p: TimelineProject) => p.captions.flatMap((c) => c.words.map((w) => w.text));
const sorted = (list: string[]) => [...list].sort();

/** Captions lie one after the other, each word is on screen while its caption is, and nobody has somebody else's id. */
function tidy(p: TimelineProject) {
  p.captions.forEach((caption, i) => {
    if (i > 0) expect(caption.startFrame).toBeGreaterThanOrEqual(p.captions[i - 1].startFrame + p.captions[i - 1].durationInFrames);
    expect(caption.startFrame + caption.durationInFrames).toBeLessThanOrEqual(p.durationInFrames);
    expect(caption.words.length).toBeGreaterThan(0);
    caption.words.forEach((word, k) => {
      expect(word.from).toBeGreaterThanOrEqual(k === 0 ? 0 : caption.words[k - 1].from);
      expect(word.to).toBeGreaterThan(word.from);
      expect(word.to).toBeLessThanOrEqual(caption.durationInFrames);
    });
  });
  expect(new Set(p.captions.map((c) => c.id)).size).toBe(p.captions.length);
  expect(new Set(p.aRollSegments.map((s) => s.id)).size).toBe(p.aRollSegments.length);
  expect(p.durationInFrames).toBe(p.aRollSegments.reduce((sum, s) => sum + s.durationInFrames, 0));
}
const random = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

describe("finding clips", () => {
  it("finds the same as looking at every one of them", () => {
    const next = random(3);
    const clips = packSegments(Array.from({ length: 60 }, (_, i) => ({ ...talk.aRollSegments[0], id: `c${i}`, sourceStartFrame: Math.floor(next() * 2000), durationInFrames: 5 + Math.floor(next() * 90), ...(next() > 0.8 && { speed: 1 + Math.floor(next() * 3) }) })));
    const plays = playsAt(clips);
    for (let f = -5; f < 2400; f += 7) expect(plays(f)).toEqual(clips.filter((s) => f >= s.sourceStartFrame && f < sourceEnd(s)));
    for (let f = -3; f < segmentEnd(clips.at(-1)!) + 5; f += 3) expect(segmentAt(clips, f)).toBe(clips.find((s) => f >= s.startFrame && f < segmentEnd(s)));
    expect(sourceToTimelineAll(clips, 700)).toHaveLength(plays(700).length);
  });
});

describe("captions through edits", () => {
  it("loses no word when a clip moves, wherever it goes", () => {
    const all = sorted(heardIn(talk));
    for (let from = 0; from < talk.aRollSegments.length; from++) {
      for (let to = 0; to < talk.aRollSegments.length; to++) {
        const moved = edit.moveSegment(talk, talk.aRollSegments[from].id, to);
        expect(sorted(heardIn(moved))).toEqual(all);
        tidy(moved);
        const back = edit.moveSegment(moved, talk.aRollSegments[from].id, from);
        expect(heardIn(back)).toEqual(heardIn(talk));
      }
    }
  });

  it("loses no word at any speed, and finds them all again at the old one", () => {
    for (const speed of [0.25, 0.5, 1.5, 2, 3, 4]) {
      const fast = talk.aRollSegments.reduce((p, s) => edit.setSpeed(p, s.id, speed), talk);
      expect(heardIn(fast)).toEqual(heardIn(talk));
      tidy(fast);
      const slow = fast.aRollSegments.reduce((p, s) => edit.setSpeed(p, s.id, 1), fast);
      expect(heardIn(slow)).toEqual(heardIn(talk));
      tidy(slow);
    }
  });

  it("stays in order through hundreds of random edits, and everything can be put back", () => {
    const everything = sorted(TALK.filter((w) => !w.isFiller).map((w) => w.word.toLowerCase().replace(/[^a-z0-9]/g, "")));
    for (let seed = 1; seed <= 12; seed++) {
      const next = random(seed);
      let p = talk;
      for (let step = 0; step < 24; step++) {
        const clip = p.aRollSegments[Math.floor(next() * p.aRollSegments.length)];
        const [a, b] = [Math.floor(next() * p.sourceDurationInFrames), 6 + Math.floor(next() * 200)];
        const roll = next();
        if (roll < 0.35) p = edit.cutSource(p, a, a + b);
        else if (roll < 0.65) p = edit.restoreSource(p, TALK, a, a + b);
        else if (roll < 0.8) p = edit.moveSegment(p, clip.id, Math.floor(next() * p.aRollSegments.length));
        else if (roll < 0.9) p = edit.splitAt(p, Math.floor(next() * p.durationInFrames));
        else if (p.aRollSegments.length > 3) p = edit.deleteSegment(p, clip.id);
        tidy(p);
      }
      const whole = edit.restoreSource(p, TALK, 0, p.sourceDurationInFrames);
      tidy(whole);
      expect(sorted(heardIn(whole).map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, "")))).toEqual(everything);
    }
  });

  it("puts what comes back beside the words it was said next to, in whatever order the clips are", () => {
    const [first] = talk.aRollSegments;
    const moved = edit.moveSegment(talk, first.id, talk.aRollSegments.length - 1);
    const target = talk.aRollSegments[Math.floor(talk.aRollSegments.length / 2)];
    const [a, b] = [target.sourceStartFrame + 20, target.sourceStartFrame + 50];
    const cut = edit.cutSource(moved, a, b);
    const back = edit.restoreSource(cut, TALK, a, b);
    expect(back.aRollSegments.map((s) => [s.sourceStartFrame, s.durationInFrames])).toEqual(moved.aRollSegments.map((s) => [s.sourceStartFrame, s.durationInFrames]));
    expect(heardIn(back)).toEqual(heardIn(moved));
  });

  it("calms the cuts of a video whose clips were put in another order", () => {
    const rhythm = { saves: 0.6, least: 1.6 };
    const moved = edit.moveSegment(talk, talk.aRollSegments[0].id, talk.aRollSegments.length - 1);
    const calm = edit.calmCuts(moved, TALK, rhythm);
    expect(calm.aRollSegments.length).toBeLessThan(moved.aRollSegments.length);
    // The one that was moved stays at the end, and no crumbs lie behind it.
    expect(calm.aRollSegments.at(-1)!.sourceStartFrame).toBe(moved.aRollSegments.at(-1)!.sourceStartFrame);
    expect(edit.needlessCuts(calm, rhythm)).toEqual([]);
    tidy(calm);
  });

  it("calms the line a video opens with as well, without writing its words twice", () => {
    const clips = talk.aRollSegments.slice(0, 3);
    const taste = clips.map((s) => ({ ...s, id: `hook-${s.id}`, teaser: true }));
    const segments = packSegments([...taste, ...talk.aRollSegments]);
    const opened = { ...talk, aRollSegments: segments, durationInFrames: segmentEnd(segments.at(-1)!), captions: buildCaptions(TALK, segments, talk.fps), overlays: [], transitions: [], markers: undefined };
    const calm = edit.calmCuts(opened, TALK, { saves: 2, least: 1.6 });
    expect(calm.aRollSegments.filter((s) => s.teaser).length).toBeLessThan(3);
    tidy(calm);
    expect(heardIn(calm)).toEqual(buildCaptions(TALK, calm.aRollSegments, talk.fps).flatMap((c) => c.words.map((w) => w.text)));
  });

  it("does not put one person's words over another's", () => {
    // Two people, and a line of the second between two halves of what the first says.
    const words: TranscriptWord[] = Array.from({ length: 24 }, (_, i) => ({ word: `w${i}`, start: i * 0.4, end: i * 0.4 + 0.3, confidence: 1, isFiller: false, speaker: i === 12 || i === 13 ? 0 : 1 }));
    const segments = [{ ...talk.aRollSegments[0], id: "one", startFrame: 0, sourceStartFrame: 0, durationInFrames: 300 }];
    const p: TimelineProject = { ...talk, aRollSegments: segments, durationInFrames: 300, sourceDurationInFrames: 300, overlays: [], transitions: [], markers: undefined, audio: undefined, captions: buildCaptions(words, segments, 30) };
    for (let from = 60; from < 240; from += 6) {
      for (const length of [18, 48, 90]) {
        const cut = edit.cutSource(p, from, from + length);
        for (const late of [0, 9, 21]) {
          const back = edit.restoreSource(cut, words, from + late, from + length);
          tidy(back);
          expect(sorted(heardIn(edit.restoreSource(back, words, 0, 300)))).toEqual(sorted(words.map((w) => w.word)));
        }
      }
    }
  });

  it("keeps a caption on screen as early as it was drawn out to be", () => {
    const caption = talk.captions[4];
    const room = talk.captions[3].startFrame + talk.captions[3].words.at(-1)!.to;
    const drawn = { ...talk, captions: talk.captions.map((c, i) => (i === 3 ? { ...c, durationInFrames: room - c.startFrame } : c === caption ? { ...c, startFrame: room, durationInFrames: c.durationInFrames + c.startFrame - room, words: c.words.map((w) => ({ ...w, from: w.from + c.startFrame - room, to: w.to + c.startFrame - room })) } : c)) };
    const last = talk.aRollSegments.at(-1)!;
    const cut = edit.trimSegment(drawn, last.id, "end", -10);
    expect(cut.captions.find((c) => c.id === caption.id)?.startFrame).toBe(room);
  });
});

describe("what lies on footage that goes", () => {
  const chaptered = setChapters(talk, [{ id: "a", frame: 0, title: "How it began" }, { id: "b", frame: 900, title: "The mistake" }, { id: "c", frame: 1800, title: "The end of it" }]);

  it("goes with a long cut, and is carried on by a short one", () => {
    const graphic = talk.overlays.find((o) => !o.lasts && o.startFrame > 300)!;
    const [from, to] = [graphic.startFrame, graphic.startFrame + graphic.durationInFrames];
    const source = (frame: number) => { const clip = segmentAt(talk.aRollSegments, frame)!; return clip.sourceStartFrame + frame - clip.startFrame; };
    expect(edit.cutSource(talk, source(from) - 5, source(to - 1) + 5).overlays.some((o) => o.id === graphic.id)).toBe(false);
    expect(edit.cutSource(talk, source(from) - 3, source(from) + 5).overlays.some((o) => o.id === graphic.id)).toBe(true);
  });

  it("keeps a chapter whose first seconds are cut, and drops one that is cut whole", () => {
    const goes = (from: number, to: number) => chaptersOf(edit.withoutWhatGoes(chaptered, (f) => f >= from && f < to)).map((c) => c.title);
    expect(goes(0, 90)).toEqual(["How it began", "The mistake", "The end of it"]);
    expect(goes(900, 1000)).toEqual(["How it began", "The mistake", "The end of it"]);
    expect(goes(900, 1800)).toEqual(["How it began", "The end of it"]);
    expect(goes(890, 1795)).toEqual(["How it began", "The end of it"]);
  });

  it("leaves a chapter with the talk when the card it stood on goes", () => {
    const withCard = edit.insertStill(chaptered, 0, { id: "card", seconds: 3 });
    const onCard = { ...withCard, markers: withCard.markers!.map((m) => (m.id === "a" ? { ...m, frame: 0 } : m)) };
    const without = edit.deleteSegment(onCard, "card");
    expect(without.aRollSegments.some(isStill)).toBe(false);
    expect(chaptersOf(without).map((c) => c.from)).toEqual(chaptersOf(chaptered).map((c) => c.from));
  });
});

describe("sounds that last a while", () => {
  const sound = (role: "voice" | undefined) => {
    const layer = { id: "extra", kind: "sound" as const, name: "Extra", ...(role && { role }) };
    return { ...talk, layers: [...talk.layers, layer], audio: [...(talk.audio ?? []), { id: "long", name: "Long", src: "/x.wav", layer: "extra", startFrame: 1500, durationInFrames: 600, sourceStartFrame: 0, sourceDurationInFrames: 600, volume: 1, fadeInFrames: 0, fadeOutFrames: 0 }] } as TimelineProject;
  };
  it("takes a voice for a voice, however long it is", () => {
    const [voice, music] = [sound("voice"), sound(undefined)];
    expect([edit.isBed(voice, voice.audio!.at(-1)!), edit.isBed(music, music.audio!.at(-1)!)]).toEqual([false, true]);
    const [cutVoice, cutMusic] = [voice, music].map((p) => edit.cutSource(p, talk.aRollSegments[1].sourceStartFrame, talk.aRollSegments[1].sourceStartFrame + 30));
    // A voice was spoken to a moment and moves with it. Music lies under the whole.
    expect(cutVoice.audio!.find((a) => a.id === "long")!.startFrame).toBe(1500 - (talk.durationInFrames - cutVoice.durationInFrames));
    expect(cutMusic.audio!.find((a) => a.id === "long")!.startFrame).toBe(1500);
  });
});
