import { describe, expect, it } from "vitest";
import { spokenNumbers } from "./numbers";

const written = (text: string) => spokenNumbers(text.split(" ").map((word, i) => ({ word, start: i * 0.3, end: i * 0.3 + 0.25, confidence: 1, isFiller: false }))).map((w) => w.word).join(" ");

describe("spokenNumbers", () => {
  it.each([
    ["sixty eight percent of them", "68% of them"],
    ["about sixty-eight percent.", "about 68%."],
    ["in nineteen ninety three, and later", "in 1993, and later"],
    ["since twenty twenty six", "since 2026"],
    ["two hundred and fifty people", "250 people"],
    ["one million two hundred thousand views", "1.2 million views"],
    ["done by fifteen million users.", "done by 15 million users."],
    ["one million two hundred and thirty four thousand people", "1,234,000 people"],
    ["thirty trillion", "30 trillion"],
    ["it took twelve minutes", "it took 12 minutes"],
    ["five percent better", "5% better"],
  ])("writes %j as %j", (from, to) => expect(written(from)).toBe(to));

  it.each(["one of them left", "one two three go", "two people and a dog", "a hundred reasons", "It was 1993 and 68% agreed", "no one knows"])("leaves %j alone", (text) => expect(written(text)).toBe(text));

  it("covers the whole time the number took to say", () => {
    const [number] = spokenNumbers([{ word: "sixty", start: 1, end: 1.3, confidence: 1, isFiller: false }, { word: "eight", start: 1.3, end: 1.6, confidence: 1, isFiller: false }, { word: "percent", start: 1.6, end: 2.1, confidence: 1, isFiller: false }]);
    expect(number).toMatchObject({ word: "68%", start: 1, end: 2.1 });
  });
});
