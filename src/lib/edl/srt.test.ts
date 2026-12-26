import { describe, expect, it } from "vitest";
import type { CaptionBlock } from "../../types/timeline";
import { toSrt, toTranscript, toVtt } from "./srt";

const caption = (id: string, startFrame: number, durationInFrames: number, text: string, speaker?: string): CaptionBlock => ({ id, startFrame, durationInFrames, words: text.split(" ").map((word, i) => ({ text: word, from: i, to: i + 1 })), ...(speaker && { speaker }) });
const project = {
  title: "A talk",
  fps: 30,
  captions: [caption("a", 0, 45, "Hello <there> & welcome.", "s1"), caption("b", 45, 30, "Thank you.", "s2"), caption("c", 75, 30, "Glad to be here.", "s2"), caption("d", 108_000, 30, "An hour later.", "s2")],
  speakers: [{ id: "s1", name: "Ada Obi", color: "#7CC4FF" }, { id: "s2", name: "Sam", color: "#FFD166" }],
};

describe("words in other files", () => {
  it("writes SubRip with a comma before the milliseconds", () => {
    expect(toSrt(project)).toContain("1\n00:00:00,000 --> 00:00:01,500\nHello <there> & welcome.\n");
    expect(toSrt(project)).toContain("01:00:00,000 --> 01:00:01,000");
  });
  it("writes WebVTT with voices, and nothing a player would take for a tag", () => {
    const vtt = toVtt(project);
    expect(vtt.startsWith("WEBVTT\n\n")).toBe(true);
    expect(vtt).toContain("00:00:00.000 --> 00:00:01.500\n<v Ada Obi>Hello &lt;there&gt; &amp; welcome.\n");
    expect(toVtt({ ...project, speakers: [project.speakers[0]] })).not.toContain("<v");
  });
  it("writes a transcript with a paragraph per speaker and after a pause", () => {
    expect(toTranscript(project)).toBe("A talk\n\n[0:00] Ada Obi: Hello <there> & welcome.\n\n[0:01] Sam: Thank you. Glad to be here.\n\n[60:00] Sam: An hour later.\n");
  });
});
