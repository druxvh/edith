import { describe, expect, it } from "vitest";
import { SAMPLE_TRANSCRIPT } from "../../data/sample";
import { TALK } from "../../test/talk";
import type { AiBeat, TranscriptWord } from "../../types/timeline";
import { directWithRules } from "./rules";

/** Two and a half words a second, with a breath after each sentence. */
function spoken(text: string, speaker?: number): TranscriptWord[] {
  let at = 0;
  return text.split(/\s+/).map((word) => {
    const start = at;
    at += 0.4;
    const end = at - 0.05;
    if (/[.?!]$/.test(word)) at += 0.3;
    return { word, start, end, confidence: 1, isFiller: false, ...(speaker !== undefined && { speaker }) };
  });
}
const graphics = (words: TranscriptWord[], density?: "light" | "balanced" | "rich") => directWithRules(words, "Test", density).beats.filter((b): b is Exclude<AiBeat, { type: "punch_zoom" | "transition" }> => b.type !== "punch_zoom" && b.type !== "transition");
const only = <T extends AiBeat["type"]>(words: TranscriptWord[], type: T) => graphics(words).filter((b) => b.type === type) as unknown as Extract<AiBeat, { type: T }>[];

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Text the rules may write themselves. Everything else has to come from the talk. */
const FIXED = /^(by the numbers|speaker|guest|\d steps|#\d)$/;
const texts = (value: unknown): string[] => (typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(texts) : typeof value === "object" && value !== null ? Object.entries(value).flatMap(([key, v]) => (["mark", "prefix", "suffix"].includes(key) ? [] : texts(v))) : []);

describe.each([["the podcast", SAMPLE_TRANSCRIPT], ["the scripted talk", TALK]])("rules on %s", (_name, words) => {
  it("shows only what was said", () => {
    const said = ` ${letters(words.filter((w) => !w.isFiller).map((w) => w.word).join(" "))} `;
    for (const beat of graphics(words, "rich")) for (const text of texts(beat.props)) if (text && !FIXED.test(letters(text)) && !FIXED.test(text)) expect(said).toContain(letters(text));
  });

  it("leaves room between graphics, and follows the pace asked for", () => {
    const [light, balanced, rich] = (["light", "balanced", "rich"] as const).map((density) => graphics(words, density));
    expect(light.length).toBeGreaterThan(1);
    expect(balanced.length).toBeGreaterThan(light.length);
    expect(rich.length).toBeGreaterThanOrEqual(balanced.length);
    rich.slice(1).forEach((beat, i) => expect(words[beat.anchorWord].start - words[rich[i].anchorWord].start).toBeGreaterThanOrEqual(rich[i].durationSeconds + 4));
  });
});

describe("what the rules listen for", () => {
  it("finds the year, the claim and the comparison in the podcast", () => {
    const found = graphics(SAMPLE_TRANSCRIPT);
    expect(found).toContainEqual(expect.objectContaining({ type: "stat_counter", props: expect.objectContaining({ value: 1993 }) }));
    expect(found).toContainEqual(expect.objectContaining({ type: "kinetic_quote", props: { quote: "This was the first sub-resource the web ever had", accentWord: "first" } }));
    expect(found).toContainEqual(expect.objectContaining({ type: "versus", props: { left: "frame", right: "iframe" } }));
  });

  it("introduces people, not products", () => {
    expect(only(spoken("Hi, I'm Ana Reyes and I run a small bakery. We open early."), "lower_third")[0].props).toEqual({ heading: "Ana Reyes", subheading: "Run a small bakery" });
    expect(only(spoken("I'm joined by Tom Baker today. Welcome to the show."), "lower_third")[0].props.heading).toBe("Tom Baker");
    expect(only(spoken("So this is Netscape Navigator 2. It was new."), "lower_third")).toEqual([]);
  });

  it("turns a spoken list into a checklist", () => {
    const [list] = only(spoken("Today is simple. You need a camera, a small light, and a microphone. That is all."), "checklist");
    expect(list.props).toMatchObject({ title: "You need", items: ["A camera", "A small light", "A microphone"] });
  });

  it("defines a term the talk keeps using, and nothing it mentions once", () => {
    const talk = "A cookie is a small piece of data the browser keeps. Every cookie belongs to one site.";
    expect(only(spoken(talk), "definition")[0].props).toEqual({ term: "Cookie", meaning: "A small piece of data the browser keeps." });
    expect(only(spoken("My uncle is a man who likes long walks. We talked for hours."), "definition")).toEqual([]);
  });

  it("does not run two people together", () => {
    const words = [...spoken("I never", 0), ...spoken("liked that idea much.", 1).map((w) => ({ ...w, start: w.start + 1, end: w.end + 1 }))];
    for (const beat of graphics(words)) expect(letters(JSON.stringify(beat.props))).not.toContain("never liked");
  });

  it("has nothing to show for silence", () => expect(directWithRules([]).beats).toEqual([]));
});
