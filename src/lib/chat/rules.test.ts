import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { talkProject } from "../../test/talk-project";
import { TALK } from "../../test/talk";
import { calmCuts } from "../edl/edit";
import { removeTemplate } from "../template/apply";
import { applyChange } from "./apply";
import { heard, namesOf } from "./moments";
import { readChange } from "./read";
import { EXAMPLES, understand, type Pointed } from "./rules";

const project = talkProject("editorial-dark");
const words = heard(project).slice(30, 34).map((w) => w.text).join(" ");
const ask = (text: string, pointed: Partial<Pointed> = {}) => understand(text, project, { now: 12, items: [], ...pointed });
const does = (text: string, pointed: Partial<Pointed> = {}) => ask(text, pointed)?.changes[0];

describe("plain requests, without a model", () => {
  it("understands what people really write", () => {
    expect(does("cut 0:20 to 0:31")).toEqual({ do: "cut", from: "0:20", to: "0:31" });
    expect(does("Remove from 0:20 to 0:31.5 please")).toMatchObject({ do: "cut", to: "0:31.5" });
    expect(does("cut this", { range: [3, 9] })).toEqual({ do: "cut", from: "3", to: "9" });
    expect(does(`cut "${words}"`)).toEqual({ do: "cut", from: `"${words}"`, to: `"${words}"` });
    expect(does("cut the first 5 seconds")).toEqual({ do: "cut", from: "start", to: "5" });
    expect(does("get rid of all the ums")).toEqual({ do: "tighten", fillers: true });
    expect(does("the pauses are too long")).toMatchObject({ do: "tighten", pauses: 0.6 });
    expect(does("it feels choppy")).toEqual({ do: "calm" });
    expect(does("make me a 60 second version")).toEqual({ do: "best_parts", seconds: 60 });
    expect(does("make a 2 minute highlight")).toEqual({ do: "best_parts", seconds: 120 });
    expect(does("make it vertical for tiktok")).toEqual({ do: "shape", shape: "9:16" });
    expect(does("bigger yellow captions")).toEqual({ do: "captions", highlight: "#FFE600", size: 1.25 });
    expect(does("karaoke captions")).toMatchObject({ do: "captions", style: "karaoke" });
    expect(does("hide the subtitles")).toEqual({ do: "captions", on: false });
    expect(does("add some calm music")).toEqual({ do: "music", track: "soft-light" });
    expect(does("no music")).toEqual({ do: "music", track: null });
    expect(does('put the title "Why it matters" at 0:14')).toMatchObject({ do: "add", what: "keynote_headline", at: "0:14", settings: { text: "Why it matters" } });
    expect(does('add a chapter "The start" at 0:05')).toMatchObject({ do: "chapters", keep_others: true });
    expect(does("zoom in on 0:10 to 0:15")).toEqual({ do: "camera", from: "0:10", to: "0:15", zoom: 1.22 });
    expect(does("play 0:10 - 0:20 at 1.5x speed")).toMatchObject({ do: "speed", speed: 1.5 });
    expect(does("remove all transitions")).toEqual({ do: "clear", what: "transitions" });
    expect(does("black and white look")).toMatchObject({ do: "colour", look: "noir" });
    expect(does("dress it like the documentary recipe")).toMatchObject({ do: "recipe", recipe: "documentary" });
    expect(does('fix "Edit" to "Edith"')).toEqual({ do: "fix_words", heard: "Edit", right: "Edith" });
    expect(does("delete this", { items: ["g2"] })).toEqual({ do: "remove", ids: ["g2"] });
    expect(ask("undo that")).toMatchObject({ undo: true });
  });

  it("flies over maps", () => {
    const map = (text: string, pointed: Partial<Pointed> = {}) => { const change = does(text, pointed); expect(change).toMatchObject({ do: "add", what: "map_journey" }); return change as { at: string; settings: Record<string, unknown> }; };
    expect(map("Fly from Mumbai to Dubai.").settings).toEqual({ stops: ["Mumbai", "Dubai"], ride: "plane", ending: "whole" });
    expect(map("show a map from Berlin to Prague, then Vienna by train at 0:40")).toMatchObject({ at: "0:40", settings: { stops: ["Berlin", "Prague", "Vienna"], ride: "train" } });
    expect(map("go from space down to Tokyo").settings).toMatchObject({ stops: ["Tokyo"], ride: "none" });
    expect(map("show London on a globe").settings).toMatchObject({ stops: ["London"], map: "brand" });
    expect(map("put New Delhi on the map", { range: [20, 26] })).toMatchObject({ at: "20", settings: { stops: ["New Delhi"] } });
    expect(does("cut the flight from 0:20 to 0:31")).toMatchObject({ do: "cut", from: "0:20", to: "0:31" });
  });

  it("finds where something is said", () => {
    const line = heard(project).find((w) => w.text.length > 6)!;
    const answer = ask(`where do they talk about ${line.text}?`)!;
    expect(answer.changes).toEqual([]);
    expect(answer.say).toMatch(/\[\d+:\d{2}\.\d\]/);
    expect(ask("where do they mention giraffes?")!.say).toContain("do not hear");
  });

  it("only suggests what it can do itself", () => {
    // Every idea the rules offer, whatever leads to it. Some speak of "it", which is what was just made or pointed at.
    const ideas = [...readFileSync(path.join(import.meta.dirname, "rules.ts"), "utf8").matchAll(/\], (\["[^\]]*"\])\)/g)].flatMap((m) => JSON.parse(m[1]) as string[]);
    expect(ideas.length).toBeGreaterThan(10);
    const graphic = [...namesOf(project)].find(([, ref]) => ref.track === "overlay")![0];
    expect(ideas.filter((idea) => ask(idea) === null && ask(idea, { last: [graphic] }) === null && ask(idea, { range: [10, 20] }) === null)).toEqual([]);
  });

  it("knows what “it” is: what was pointed at, or what was just made", () => {
    const [name, { id }] = [...namesOf(project)].find(([, ref]) => ref.track === "overlay")!;
    const overlay = project.overlays.find((o) => o.id === id)!;
    expect(does("make it bigger", { last: [name] })).toMatchObject({ do: "change", id: name, size: expect.closeTo((overlay.transform?.scale ?? 1) * 1.25, 1) });
    expect(does("move this a bit up", { items: [name] })).toMatchObject({ do: "change", id: name, y: (overlay.transform?.y ?? 0) - 110 });
    expect(does("keep it on longer", { last: [name] })).toMatchObject({ do: "change", id: name });
    expect(does("delete that", { last: [name] })).toEqual({ do: "remove", ids: [name] });
    expect(does("add a ding sound to it", { last: [name] })).toMatchObject({ do: "sound", sound: "Ding" });
    expect(does("make it vertical", { last: [name] })).toMatchObject({ do: "shape" });
    expect(does("make it a 60 second version", { last: [name] })).toMatchObject({ do: "best_parts" });
    expect(does("make it bigger")).toBeUndefined();
  });

  it("does not guess", () => {
    for (const text of ["hello", "what do you think of the ending?", "make it feel like a memory of summer", "is it any good"]) expect(ask(text), text).toBeNull();
  });

  it("only ever asks for changes that can be carried out", () => {
    // Nothing has been cut out of this one yet, so that there is something left to cut.
    const loose = { ...calmCuts(project, TALK, { saves: 2, least: 1 }), flow: undefined };
    const env = { base: loose, words: TALK, now: 360, names: namesOf(loose), newId: (p: string) => `${p}-${Math.round(performance.now() * 1000)}`, templates: [], directions: [], removeTemplate };
    for (const text of [...EXAMPLES, "cut 0:20 to 0:31", `cut "${words}"`, "zoom in on 0:10 to 0:15", "open with the best line", "highlight the key words", "add a pop sound at 0:12", "fly from Mumbai to Dubai", "from space to Tokyo at 0:15", "hold the picture for 3 seconds", "make the picture warmer", 'title "Hello you" at 0:09', "speed up 0:10 to 0:20", "square", "louder voices", "remove the graphics", "soft wipe transition on every cut"]) {
      const understood = ask(text)!;
      expect(understood, text).not.toBeNull();
      for (const raw of understood.changes) { const read = readChange(raw); expect("change" in read, `${text}: ${JSON.stringify(read)}`).toBe(true); if ("change" in read) expect(applyChange(loose, read.change, env).project, text).not.toBe(loose); }
    }
  });
});
