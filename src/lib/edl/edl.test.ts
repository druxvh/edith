import { describe, expect, it } from "vitest";
import { SAMPLE_CLIP, SAMPLE_TRANSCRIPT } from "../../data/sample";
import type { OverlayBlock, TimelineProject, TranscriptWord } from "../../types/timeline";
import { defaultLayers, DIRECTOR_LAYER } from "./layers";
import { MAX_TRANSITION_FRAMES } from "./transitions";
import { buildCaptions, retimeCaptionText } from "./captions";
import { sanitizeTimeline } from "./sanitizeTimeline";
import { segmentEnd, sourceToTimelineExact, tightenTranscript, totalDuration } from "./segments";

const fps = 30;
const sourceFrames = Math.floor(SAMPLE_CLIP.durationInSeconds * fps);

const word = (text: string, start: number, end: number, isFiller = false): TranscriptWord => ({
  word: text,
  start,
  end,
  confidence: 1,
  isFiller,
});

const stat = (id: string, startFrame: number, durationInFrames = 120): OverlayBlock => ({
  id,
  type: "stat_counter",
  layer: DIRECTOR_LAYER,
  startFrame,
  durationInFrames,
  placement: "right",
  props: { value: 1, label: id },
});

const project = (overrides: Partial<TimelineProject> = {}): TimelineProject => ({
  id: "p",
  title: "Test",
  fps,
  width: 1920,
  height: 1080,
  durationInFrames: 1800,
  activePresetId: "editorial-dark",
  aRollSrc: "",
  sourceDurationInFrames: 1800,
  aRollSegments: [
    { id: "seg-1", startFrame: 0, durationInFrames: 1800, sourceStartFrame: 0, zoom: 1, focusX: 0.5, focusY: 0.4 },
  ],
  overlays: [],
  transitions: [],
  captions: [],
  layers: defaultLayers(),
  ...overrides,
});

describe("tightenTranscript", () => {
  it("cuts fillers and long pauses but keeps short ones", () => {
    const { segments, stats } = tightenTranscript(
      [
        word("So", 1, 1.2),
        word("um", 1.3, 1.6, true),
        word("hello", 1.7, 2),
        word("there", 2.2, 2.5),
        word("friend", 4.5, 5),
      ],
      { fps, durationInFrames: 180 },
    );
    expect(segments).toHaveLength(3);
    expect(stats.fillersRemoved).toBe(1);
    expect(stats.silencesRemoved).toBe(1);
    // No kept range may contain any part of the filler.
    for (const segment of segments) {
      const from = segment.sourceStartFrame / fps;
      const to = (segment.sourceStartFrame + segment.durationInFrames) / fps;
      expect(to <= 1.3 + 1 / fps || from >= 1.6 - 1 / fps).toBe(true);
    }
  });

  it("leaves the clip whole when trimming is off or nobody speaks", () => {
    const words = [word("a", 0, 0.2), word("b", 5, 5.2)];
    expect(tightenTranscript(words, { fps, durationInFrames: 300, trim: false }).segments).toHaveLength(1);
    expect(tightenTranscript([], { fps, durationInFrames: 300 }).segments[0].durationInFrames).toBe(300);
  });

  it("keeps every spoken word of the sample and no fillers", () => {
    const { segments } = tightenTranscript(SAMPLE_TRANSCRIPT, { fps, durationInFrames: sourceFrames });
    segments.forEach((segment, i) => {
      expect(segment.startFrame).toBe(i === 0 ? 0 : segmentEnd(segments[i - 1]));
    });
    for (const spoken of SAMPLE_TRANSCRIPT) {
      const middle = Math.round(((spoken.start + spoken.end) / 2) * fps);
      const placed = sourceToTimelineExact(segments, middle);
      if (spoken.isFiller) expect(placed, spoken.word).toBeNull();
      else expect(placed, spoken.word).not.toBeNull();
    }
  });
});

describe("captions", () => {
  const { segments } = tightenTranscript(SAMPLE_TRANSCRIPT, { fps, durationInFrames: sourceFrames });
  const captions = buildCaptions(SAMPLE_TRANSCRIPT, segments, fps);

  it("covers every kept word once, in order, without overlaps", () => {
    const spoken = SAMPLE_TRANSCRIPT.filter((w) => !w.isFiller).map((w) => w.word);
    const bare = (word: string) => word.replace(/,$/, "");
    expect(captions.flatMap((c) => c.words.map((w) => bare(w.text)))).toEqual(spoken.map(bare));
    captions.slice(1).forEach((caption, i) => {
      const previous = captions[i];
      expect(caption.startFrame).toBeGreaterThanOrEqual(previous.startFrame + previous.durationInFrames);
    });
    const last = captions.at(-1)!;
    expect(last.startFrame + last.durationInFrames).toBeLessThanOrEqual(totalDuration(segments));
  });

  it("drops the comma that only led into a cut filler, and keeps real ones", () => {
    const text = captions.flatMap((c) => c.words.map((w) => w.text)).join(" ");
    expect(text).toContain("41% in February, to 55% in March");
    expect(text).toContain("In fact, 68% of new users");
  });

  it("keeps timing for same-length edits and spreads new words across the caption", () => {
    const caption = captions[0];
    const same = retimeCaptionText(caption, caption.words.map(() => "x").join(" "));
    expect(same.words.map((w) => w.from)).toEqual(caption.words.map((w) => w.from));
    const longer = retimeCaptionText(caption, "one two three four five six");
    expect(longer.words).toHaveLength(6);
    expect(longer.words.at(-1)!.to).toBeLessThanOrEqual(caption.durationInFrames);
  });
});

describe("sanitizeTimeline", () => {
  it("keeps four seconds between graphics", () => {
    const result = sanitizeTimeline(
      project({ overlays: [stat("a", 0, 150), stat("b", 200), stat("c", 260), stat("d", 900)] }),
    );
    result.overlays.slice(1).forEach((overlay, i) => {
      const previous = result.overlays[i];
      expect(overlay.startFrame - (previous.startFrame + previous.durationInFrames)).toBeGreaterThanOrEqual(120);
    });
    expect(result.overlays.map((o) => o.id)).toEqual(["a", "b", "d"]);
  });

  it("clamps everything inside the video", () => {
    const result = sanitizeTimeline(
      project({
        overlays: [stat("late", 5000, 900)],
        captions: [{ id: "c", startFrame: 1790, durationInFrames: 90, words: [{ text: "hi", from: 0, to: 80 }] }],
      }),
    );
    const [overlay] = result.overlays;
    expect(overlay.startFrame + overlay.durationInFrames).toBeLessThanOrEqual(result.durationInFrames);
    expect(result.captions[0].durationInFrames).toBe(10);
    expect(result.captions[0].words[0].to).toBe(10);
  });

  it("repairs out-of-range props and drops empty charts", () => {
    const base = { startFrame: 300, durationInFrames: 120, placement: "left" as const, layer: DIRECTOR_LAYER };
    const result = sanitizeTimeline(
      project({
        overlays: [
          { ...base, id: "donut", type: "donut_chart", props: { title: "t", percentage: 480, label: "l" } },
          { ...base, id: "bars", startFrame: 900, type: "bar_chart", props: { title: "t", items: [{ label: "one", value: 1 }] } },
        ],
      }),
    );
    expect(result.overlays).toHaveLength(1);
    expect(result.overlays[0]).toMatchObject({ id: "donut", props: { percentage: 100 } });
  });

  it("only keeps transitions that sit on a real cut with footage to spare", () => {
    const segment = { zoom: 1, focusX: 0.5, focusY: 0.4 };
    const result = sanitizeTimeline(
      project({
        aRollSegments: [
          { ...segment, id: "s1", startFrame: 0, sourceStartFrame: 0, durationInFrames: 300 },
          { ...segment, id: "s2", startFrame: 300, sourceStartFrame: 400, durationInFrames: 300 },
          { ...segment, id: "s3", startFrame: 999, sourceStartFrame: 900, durationInFrames: 900 },
        ],
        transitions: [
          { id: "first", toSegmentId: "s1", durationInFrames: 20, kind: "preset" },
          { id: "ok", toSegmentId: "s2", durationInFrames: 500, kind: "fade" },
          { id: "dupe", toSegmentId: "s2", durationInFrames: 20, kind: "wipe" },
          { id: "ghost", toSegmentId: "nope", durationInFrames: 20, kind: "wipe" },
        ],
      }),
    );
    expect(result.transitions).toEqual([{ id: "ok", toSegmentId: "s2", durationInFrames: MAX_TRANSITION_FRAMES, kind: "fade" }]);
    expect(result.aRollSegments[2].startFrame).toBe(600);
    expect(result.durationInFrames).toBe(1500);
  });

  it("is pure and stable", () => {
    const input = project({ overlays: [stat("a", 0), stat("b", 130)] });
    const snapshot = structuredClone(input);
    const once = sanitizeTimeline(input);
    expect(input).toEqual(snapshot);
    expect(sanitizeTimeline(once)).toEqual(once);
  });
});
