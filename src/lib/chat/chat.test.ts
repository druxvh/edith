import { describe, expect, it } from "vitest";
import { talkProject } from "../../test/talk-project";
import { TALK } from "../../test/talk";
import { MOTION_GRAPHICS } from "../../remotion/graphics";
import { TimelineProjectSchema, type TimelineProject, type TranscriptWord } from "../../types/timeline";
import { CHANGES, ChatRequestSchema, type Change, type ChangeName } from "../../types/chat";
import { segmentEnd, sourceToTimelineExact } from "../edl/segments";
import { buildCaptions } from "../edl/captions";
import { applyTemplate, factsFor, removeTemplate } from "../template/apply";
import { fromStarter, STARTERS } from "../template/starters";
import { applyChange, isRefusal, type Env } from "./apply";
import { describeProject, spokenLines, stamp } from "./context";
import { chatSystemPrompt } from "./guide";
import { heard, momentOf, namesOf, phraseIn, rangeOf, secondsOf } from "./moments";
import { AnswerReader, readChange } from "./read";
import { build } from "./settings";

let count = 0;
const newId = (prefix: string) => `${prefix}-${++count}`;
const base = talkProject("editorial-dark");
const envFor = (project: TimelineProject, extra: Partial<Env> = {}): Env => ({ base: project, words: TALK, now: 0, names: namesOf(project), newId, templates: [], directions: [], removeTemplate, ...extra });
/** Carries out changes the way the editor does, and checks that what comes out is still a video. */
function run(project: TimelineProject, changes: unknown[], extra: Partial<Env> = {}) {
  let env = envFor(project, extra);
  let now = project;
  const labels: string[] = [];
  for (const raw of changes) {
    const read = readChange(raw);
    if ("problem" in read) throw new Error(read.problem);
    const done = applyChange(now, read.change, env);
    now = done.project;
    if (done.words) env = { ...env, words: done.words };
    labels.push(done.label);
    valid(now);
    if (done.span) { expect(done.span[0]).toBeGreaterThanOrEqual(0); expect(done.span[1]).toBeLessThanOrEqual(now.durationInFrames + 1); expect(done.span[1]).toBeGreaterThan(done.span[0]); }
  }
  return { project: now, labels, words: env.words };
}
function valid(project: TimelineProject) {
  expect(TimelineProjectSchema.safeParse(project).error?.issues.slice(0, 2) ?? []).toEqual([]);
  project.aRollSegments.forEach((s, i) => expect(s.startFrame).toBe(i === 0 ? 0 : segmentEnd(project.aRollSegments[i - 1])));
  expect(project.durationInFrames).toBe(project.aRollSegments.reduce((sum, s) => sum + s.durationInFrames, 0));
  for (const layer of project.layers) {
    const on = project.overlays.filter((o) => o.layer === layer.id).sort((a, b) => a.startFrame - b.startFrame);
    on.slice(1).forEach((o, i) => expect(o.startFrame).toBeGreaterThanOrEqual(on[i].startFrame + on[i].durationInFrames));
  }
  for (const block of [...project.overlays, ...project.captions, ...(project.audio ?? [])]) {
    expect(block.startFrame).toBeGreaterThanOrEqual(0);
    expect(block.startFrame + block.durationInFrames).toBeLessThanOrEqual(project.durationInFrames);
  }
  expect(new Set(project.overlays.map((o) => o.id)).size).toBe(project.overlays.length);
}
const said = (project: TimelineProject) => heard(project).map((w) => w.text).join(" ");

describe("moments", () => {
  it("reads times the way people write them", () => {
    expect([secondsOf("1:23.4"), secondsOf("83.4"), secondsOf("83.4s"), secondsOf("1:02:03"), secondsOf("2 min 5 s"), secondsOf("at 0:05"), secondsOf("hello")]).toEqual([83.4, 83.4, 83.4, 3723, 125, 5, null]);
  });

  it("finds words, forgives a slip in a long phrase, and takes the nearest of several", () => {
    const words = heard(base);
    const [first] = words;
    const phrase = words.slice(10, 14).map((w) => w.text).join(" ");
    const ground = { project: base, words: TALK, now: 0, names: namesOf(base) };
    expect(momentOf(ground, `"${phrase}"`)).toBe(words[10].from);
    expect(momentOf(ground, phrase, "to")).toBe(words[13].to);
    expect(phraseIn([..."a b c d e f g h"].filter((c) => c !== " ").map((text, i) => ({ text, i })), "a b x d e f")?.map((w) => w.i)).toEqual([0, 5]);
    expect(phraseIn([{ text: "so", at: 1 }, { text: "well", at: 2 }, { text: "so", at: 9 }], "so", (w) => w.at - 8)?.[0].at).toBe(9);
    expect(() => momentOf(ground, '"purple elephants dancing"')).toThrow(/not said/);
    expect(() => momentOf(ground, "99:00")).toThrow(/only/);
    expect(momentOf(ground, "start")).toBe(0);
    expect(momentOf(ground, "end")).toBe(base.durationInFrames);
    expect(first.from).toBeGreaterThanOrEqual(0);
  });

  it("keeps times on the clock of the video that was described", () => {
    const at = Math.round(40 * base.fps);
    const { project } = run(base, [{ do: "cut", from: "10", to: "20" }]);
    const moved = momentOf({ project, base, words: TALK, now: 0, names: namesOf(base) }, "40");
    const source = (p: TimelineProject, f: number) => { const s = p.aRollSegments.find((c) => f >= c.startFrame && f < segmentEnd(c))!; return s.sourceStartFrame + f - s.startFrame; };
    expect(source(project, moved)).toBe(source(base, at));
  });
});

describe("stretches", () => {
  /** A talk in which people say the same words more than once. */
  const said_ = "right so we begin here . so anyway this went on right and then we sold it all right so anyway goodbye".split(" ").filter((w) => w !== ".");
  const words: TranscriptWord[] = said_.map((word, i) => ({ word, start: i, end: i + 0.6, confidence: 1, isFiller: false }));
  const segments = [{ ...base.aRollSegments[0], id: "one", startFrame: 0, sourceStartFrame: 0, durationInFrames: said_.length * 30 }];
  const project: TimelineProject = { ...base, aRollSegments: segments, durationInFrames: said_.length * 30, sourceDurationInFrames: said_.length * 30, overlays: [], transitions: [], markers: undefined, audio: undefined, captions: buildCaptions(words, segments, 30) };
  const range = (from: string, to: string, focus?: number) => rangeOf({ project, words, now: 0, names: namesOf(project), focus }, from, to).map((f) => Math.round(f / 3) / 10);
  const at = (word: string, nth = 0) => said_.map((w, i) => [w, i] as const).filter(([w]) => w === word)[nth][1];

  it("ends at the first of the words after its beginning, never at one before it", () => {
    expect(range('"so anyway"', '"right"')).toEqual([at("anyway") - 1, at("right", 1) + 0.6]);
    expect(range('"so anyway"', '"right"', 18 * 30)).toEqual([at("right", 2), at("anyway", 1) + 0.6]);
  });
  it("takes the ends that lie closest together, or the ones that are pointed at", () => {
    expect(range('"right"', '"goodbye"')).toEqual([at("right", 2), at("goodbye") + 0.6]);
    expect(range('"right"', '"goodbye"', 0)).toEqual([0, at("goodbye") + 0.6]);
    expect(range('"so"', '"so"')).toEqual([at("so"), at("so") + 0.6]);
    expect(range('"so"', '"so"', at("so", 1) * 30)).toEqual([at("so", 1), at("so", 1) + 0.6]);
  });
  it("puts ends that were given the wrong way round in order, and refuses a stretch without length", () => {
    expect(range('"goodbye"', '"begin"')).toEqual([at("begin"), at("goodbye") + 0.6]);
    expect(range("0:09", "0:04")).toEqual([4, 9]);
    expect(() => range("0:04", "4")).toThrow(/no length/);
  });
});

describe("changes", () => {
  it("cuts a stretch with what is on it, between words", () => {
    const before = said(base);
    const { project } = run(base, [{ do: "cut", from: "10", to: "20" }]);
    expect(base.durationInFrames - project.durationInFrames).toBeGreaterThan(9 * base.fps);
    expect(base.durationInFrames - project.durationInFrames).toBeLessThan(11 * base.fps);
    expect(before.split(" ").length).toBeGreaterThan(said(project).split(" ").length);
    // Each word that is left is a whole one.
    for (const word of heard(project)) expect(before).toContain(word.text);
  });

  it("cuts by words, brings them back, and says when they are gone", () => {
    const words = heard(base).slice(20, 26).map((w) => w.text).join(" ");
    const cut = run(base, [{ do: "cut", from: `"${words}"`, to: `"${words}"` }]).project;
    expect(said(cut)).not.toContain(words);
    expect(() => applyChange(cut, { do: "cut", from: words, to: words }, envFor(cut))).toThrow(/cut out/);
    const back = run(cut, [{ do: "bring_back", words }]).project;
    expect(said(back)).toContain(words);
  });

  it("keeps only the parts that were named", () => {
    const { project } = run(base, [{ do: "keep_only", parts: [{ from: "5", to: "15" }, { from: "30", to: "42" }] }]);
    expect(project.durationInFrames / base.fps).toBeGreaterThan(20);
    expect(project.durationInFrames / base.fps).toBeLessThan(24);
  });

  it("spares the intro and the outro when it keeps only a part, and what is on them", () => {
    const template = fromStarter(STARTERS[0], "brand", 1, { show: "The Long Table", logo: "/api/media/logo.png" });
    const dressed = applyTemplate(base, template, factsFor(template, base, new Date(2026, 0, 1)), newId);
    const cards = dressed.aRollSegments.filter((s) => s.still);
    expect(cards.length).toBeGreaterThan(1);
    const { project } = run(dressed, [{ do: "keep_only", parts: [{ from: "0:20", to: "0:50" }] }]);
    expect(project.aRollSegments.filter((s) => s.still).map((s) => s.id)).toEqual([cards[0].id, cards.at(-1)!.id]);
    const on = (p: TimelineProject) => p.overlays.filter((o) => o.template && !o.lasts && p.aRollSegments.some((s) => s.still && o.startFrame >= s.startFrame && o.startFrame < segmentEnd(s))).length;
    expect(on(project)).toBeGreaterThan(0);
    expect(project.durationInFrames).toBeGreaterThan(30 * project.fps + cards[0].durationInFrames);
  });

  it("does not pile the graphics of lost parts up on what is left", () => {
    const { project } = run(base, [{ do: "best_parts", seconds: 30 }]);
    // Each graphic that is left lies on the words it was put on.
    const source = (p: TimelineProject, frame: number) => { const clip = p.aRollSegments.find((s) => frame >= s.startFrame && frame < segmentEnd(s))!; return clip.sourceStartFrame + frame - clip.startFrame; };
    const left = project.overlays.filter((o) => !o.lasts);
    expect(left.length).toBeLessThan(base.overlays.length);
    for (const o of left) { const was = base.overlays.find((b) => b.id === o.id)!; expect(Math.abs(source(project, o.startFrame) - source(base, was.startFrame)), o.id).toBeLessThan(2.5 * base.fps); }
  });

  it("keeps a chapter whose first seconds are cut", () => {
    const { project } = run(base, [{ do: "chapters", chapters: [{ at: "0:00", title: "How it began" }, { at: "0:50", title: "The mistake" }] }]);
    const titles = (p: TimelineProject) => (p.markers ?? []).filter((m) => m.chapter).map((m) => m.label);
    expect(titles(run(project, [{ do: "cut", from: "0:00", to: "0:03" }]).project)).toEqual(["How it began", "The mistake"]);
    expect(titles(run(project, [{ do: "cut", from: "0:50", to: "0:53" }]).project)).toEqual(["How it began", "The mistake"]);
    expect(titles(run(project, [{ do: "cut", from: "0:00", to: "0:50" }]).project)).toEqual(["The mistake"]);
  });

  it("tells a voice from music, however long it is", () => {
    const say = (seconds: number) => run(base, [{ do: "music", track: "easy-walk" }, { do: "say", text: "Hello there", at: "0:10" }], { made: { src: "/api/uploads/x.wav", seconds } }).project;
    const project = say(20);
    const voice = project.audio!.find((a) => a.src.endsWith("x.wav"))!;
    const quiet = run(project, [{ do: "music", volume: 0.1 }]).project.audio!;
    expect(quiet.find((a) => a.id === voice.id)!.volume).toBe(1);
    expect(quiet.filter((a) => a.volume === 0.1)).toHaveLength(1);
    expect(run(project, [{ do: "clear", what: "music" }]).project.audio!.map((a) => a.id)).toEqual([voice.id]);
  });

  it("finds words across a hesitation and with a hyphen in them, and brings back nothing more", () => {
    const list: [string, number, number, boolean?][] = [["The", 0, 0.3], ["co-founder", 0.35, 1], ["said", 1.05, 1.4], ["so", 1.45, 1.7], ["um", 1.75, 2.1, true], ["we", 2.15, 2.3], ["sold", 2.35, 2.7], ["it", 2.72, 2.85], ["all", 2.9, 3.2], ["to", 3.25, 3.4], ["them", 3.45, 3.9]];
    const words: TranscriptWord[] = list.map(([word, start, end, isFiller = false]) => ({ word, start, end, confidence: 1, isFiller }));
    const segments = [{ ...base.aRollSegments[0], id: "one", startFrame: 0, sourceStartFrame: 0, durationInFrames: 120 }];
    const project: TimelineProject = { ...base, aRollSegments: segments, durationInFrames: 120, sourceDurationInFrames: 120, overlays: [], transitions: [], markers: undefined, audio: undefined, captions: buildCaptions(words, segments, 30) };
    const cut = run(project, [{ do: "cut", from: '"so"', to: '"all"' }], { words }).project;
    expect(said(cut)).toBe("the co founder said to them");
    const back = run(cut, [{ do: "bring_back", words: "so we sold it" }], { words }).project;
    expect(said(back)).toBe("the co founder said so we sold it to them");
    expect(sourceToTimelineExact(back.aRollSegments, Math.round(3 * 30))).toBeNull();
    const right = run(project, [{ do: "fix_words", heard: "co-founder", right: "founder" }], { words });
    expect(said(right.project)).toBe("the founder said so we sold it all to them");
    expect(right.words[1].word).toBe("founder");
    expect(() => applyChange(back, { do: "bring_back", words: "so we sold it" }, { ...envFor(back), words })).toThrow(/already/);
  });

  it("corrects a word everywhere it is said, also when that takes more words", () => {
    const words: TranscriptWord[] = "phone pay is here and phone pay is there and I like phone pay".split(" ").map((word, i) => ({ word, start: i * 0.4, end: i * 0.4 + 0.35, confidence: 1, isFiller: false }));
    const segments = [{ ...base.aRollSegments[0], id: "one", startFrame: 0, sourceStartFrame: 0, durationInFrames: 180 }];
    const project: TimelineProject = { ...base, aRollSegments: segments, durationInFrames: 180, sourceDurationInFrames: 180, overlays: [], transitions: [], markers: undefined, audio: undefined, captions: buildCaptions(words, segments, 30) };
    const right = run(project, [{ do: "fix_words", heard: "phone pay", right: "PhonePe" }], { words });
    expect(right.words.map((w) => w.word).join(" ")).toBe("PhonePe is here and PhonePe is there and I like PhonePe");
    expect(said(right.project)).toBe("phonepe is here and phonepe is there and i like phonepe");
    const long = run(right.project, [{ do: "fix_words", heard: "PhonePe", right: "the PhonePe app" }], { words: right.words });
    expect(said(long.project)).toBe("the phonepe app is here and the phonepe app is there and i like the phonepe app");
    expect(long.words.map((w) => w.start)).toEqual([...long.words.map((w) => w.start)].sort((a, b) => a - b));
  });

  it("moves a stretch and opens with a line", () => {
    const line = heard(base).slice(40, 46).map((w) => w.text).join(" ");
    const moved = run(base, [{ do: "move", from: `"${line}"`, to: `"${line}"`, before: "start" }]).project;
    expect(said(moved).startsWith(line)).toBe(true);
    expect(moved.durationInFrames).toBe(base.durationInFrames);
    const opened = run(base, [{ do: "open_with", from: `"${line}"`, to: `"${line}"` }]).project;
    expect(said(opened).startsWith(line)).toBe(true);
    expect(opened.durationInFrames).toBeGreaterThan(base.durationInFrames);
    expect(run(opened, [{ do: "open_with", nothing: true }]).project.durationInFrames).toBe(base.durationInFrames);
  });

  it("tightens pauses and leaves every word", () => {
    const loose = run(base, [{ do: "calm" }]).project;
    expect(loose.durationInFrames).toBeGreaterThan(base.durationInFrames);
    const tight = run(loose, [{ do: "tighten", pauses: 0.4, fillers: true }]).project;
    expect(tight.durationInFrames).toBeLessThan(loose.durationInFrames);
    for (const word of TALK) if (!word.isFiller && sourceToTimelineExact(loose.aRollSegments, Math.round(((word.start + word.end) / 2) * 30)) !== null) expect(sourceToTimelineExact(tight.aRollSegments, Math.round(((word.start + word.end) / 2) * 30)), word.word).not.toBeNull();
  });

  it("limits speed, camera, layout and colour to their stretch", () => {
    const { project } = run(base, [{ do: "speed", from: "10", to: "20", speed: 2 }]);
    expect(Math.abs(base.durationInFrames - project.durationInFrames - 5 * base.fps)).toBeLessThan(6);
    const styled = run(base, [{ do: "camera", from: "10", to: "20", zoom: 1.3, move: "push_in" }, { do: "layout", from: "10", to: "20", layout: "left" }, { do: "colour", from: "10", to: "20", look: "noir" }]).project;
    for (const s of styled.aRollSegments) {
      const inside = s.startFrame >= 10 * 30 - 4 && segmentEnd(s) <= 20 * 30 + 4;
      expect(s.stage === "left").toBe(inside);
      expect(s.grade?.look === "noir").toBe(inside);
      if (inside) expect(s.zoom).toBe(1.3);
    }
  });

  it("adds graphics on words, changes them and takes them away", () => {
    const words = heard(base);
    const phrase = words.slice(60, 63).map((w) => w.text).join(" ");
    const added = run(base, [{ do: "add", what: "word_reveal", at: `"${phrase}"`, seconds: 3, settings: { text: "Say it once" }, layout: "dim", name: "Once" }]).project;
    const mine = added.overlays.find((o) => o.name === "Once")!;
    expect(mine.startFrame).toBe(words[60].from);
    expect(mine).toMatchObject({ type: "motion", stage: "dim", durationInFrames: 90 });
    const env = envFor(added);
    const short = [...env.names].find(([, ref]) => ref.id === mine.id)![0];
    const changed = applyChange(added, { do: "change", id: short, settings: { text: "Say it twice" }, seconds: 5, x: 100 }, env).project;
    const now = changed.overlays.find((o) => o.id === mine.id)!;
    expect(now).toMatchObject({ durationInFrames: 150, transform: { x: 100 }, props: { params: { text: "Say it twice" } } });
    expect(applyChange(changed, { do: "remove", ids: [short] }, env).project.overlays.some((o) => o.id === mine.id)).toBe(false);
  });

  it("puts places on a map, for as long as the way takes", () => {
    const [mumbai, dubai] = [{ name: "Mumbai", lng: 72.83, lat: 18.93, zoom: 11.5 }, { name: "Dubai", lng: 55.27, lat: 25.2, zoom: 11.5, note: "Across the sea" }];
    const added = run(base, [{ do: "add", what: "map_journey", at: "10", settings: { stops: [mumbai, dubai], ride: "plane", ending: "whole" }, name: "Way" }]).project;
    const map = added.overlays.find((o) => o.name === "Way")!;
    expect(map.props).toMatchObject({ params: { stops: [{ ...mumbai, pitch: expect.any(Number), hold: expect.any(Number) }, dubai], ride: "plane" } });
    expect(map.durationInFrames / added.fps).toBeGreaterThan(11);
    expect(map.durationInFrames / added.fps).toBeLessThan(20);
    const env = envFor(added);
    const short = [...env.names].find(([, ref]) => ref.id === map.id)![0];
    const night = applyChange(added, { do: "change", id: short, settings: { map: "night" } }, env).project.overlays.find((o) => o.id === map.id)!;
    expect(night.props).toMatchObject({ params: { map: "night", stops: [{ name: "Mumbai" }, { name: "Dubai" }] } });
    // Without places of their own, nobody gets the ones of the sample.
    expect(() => build("map_journey", { areas: ["India"] })).toThrow("stops");
    expect(() => build("map_journey", { stops: [{ name: "Nowhere" }] })).toThrow();
  });

  it("gives a card time of its own", () => {
    const { project } = run(base, [{ do: "add", what: "title_card", at: "20", seconds: 2, settings: { title: "Part two" }, pause_talk: true }]);
    expect(project.durationInFrames).toBe(base.durationInFrames + 60);
    expect(project.aRollSegments.some((s) => s.still && s.durationInFrames === 60)).toBe(true);
  });

  it("never puts sample words on somebody’s video", () => {
    for (const [kind, def] of Object.entries(MOTION_GRAPHICS)) {
      const texts = Object.entries(def.fields).filter(([, f]) => f.type === "text" && f.value.replace(/\s/g, "").length > 3);
      const lists = Object.entries(def.fields).filter(([, f]) => f.type === "list" || f.type === "table" || f.type === "stops");
      if (texts.length === 0 && lists.length === 0) { expect(() => build(kind, {}), kind).not.toThrow(); continue; }
      expect(() => build(kind, {}), kind).toThrow();
      const settings = Object.fromEntries([...texts.slice(0, 1).map(([k]) => [k, "Mine"]), ...lists.map(([k, f]) => [k, f.type === "table" ? [{ label: "Mine", value: 1 }, { label: "Yours", value: 2 }] : f.type === "stops" ? [{ name: "Mine", lng: 1, lat: 2 }] : ["Mine", "Yours"]])]);
      const { block } = build(kind, settings);
      const params = (block.props as { params: Record<string, unknown> }).params;
      for (const [key] of texts) if (settings[key] === undefined) expect(params[key], `${kind}.${key}`).toBe("");
      for (const [key] of texts.slice(0, 1)) expect(params[key], `${kind}.${key}`).toBe("Mine");
    }
  });

  it("does not let an answer load anything from the internet", () => {
    const withPicture = Object.entries(MOTION_GRAPHICS).find(([, def]) => Object.values(def.fields).some((f) => f.type === "image") && Object.values(def.fields).some((f) => f.type === "text"))!;
    const [kind, def] = withPicture;
    const image = Object.entries(def.fields).find(([, f]) => f.type === "image")![0];
    const words = Object.fromEntries(Object.entries(def.fields).flatMap(([k, f]): [string, unknown][] => (f.type === "text" ? [[k, "Mine"]] : f.type === "list" ? [[k, ["Mine"]]] : [])));
    const { block } = build(kind, { ...words, [image]: "http://169.254.169.254/latest" });
    expect(JSON.stringify(block)).not.toContain("169.254");
  });

  it("sets captions, look, colours, music, sound, chapters, shape and people", () => {
    const { project, labels } = run(base, [
      { do: "captions", style: "karaoke", size: 1.2, highlight: "#FFE600" }, { do: "look", look: "Paper" }, { do: "colours", accent: "#FF3300", headings: "Playfair" },
      { do: "music", track: "soft-light", volume: 0.3 }, { do: "sound", sound: "whoosh", at: "12" }, { do: "chapters", chapters: [{ at: "0", title: "Start" }, { at: "40", title: "Middle" }] },
      { do: "title", title: "A new name" }, { do: "smooth", on: true, shots: "glide" }, { do: "voice", volume: 0.8 }, { do: "effect", effect: "Cinema", from: "10", to: "14" }, { do: "shape", shape: "9:16" },
    ]);
    expect(project).toMatchObject({ activePresetId: "paper", title: "A new name", width: 1080, height: 1920, theme: { accent: "#FF3300", heading: "playfair" }, captionStyle: { mode: "karaoke", scale: 1.2, highlight: "#FFE600" }, flow: { change: "glide" } });
    expect(project.audio!.some((a) => a.lasts === "video" && a.repeat && a.volume === 0.3)).toBe(true);
    expect(project.markers!.filter((m) => m.chapter)).toHaveLength(2);
    expect(labels).toHaveLength(11);
    const quiet = run(project, [{ do: "music", track: null }]).project;
    expect(quiet.audio!.some((a) => a.lasts)).toBe(false);
  });

  it("puts a transition on the cut nearest to a moment, and takes it off again", () => {
    const cut = base.aRollSegments[4].startFrame;
    const near = run(base, [{ do: "transition", at: String((cut + 5) / 30), kind: "Glide", seconds: 0.5 }]).project;
    const placed = near.transitions.find((t) => t.toSegmentId === base.aRollSegments[4].id);
    expect(placed).toMatchObject({ kind: "glide_blur" });
    expect(run(near, [{ do: "transition", at: String(cut / 30), kind: "none" }]).project.transitions.some((t) => t.toSegmentId === placed!.toSegmentId)).toBe(false);
  });

  it("corrects words in the transcript and in the captions", () => {
    const word = TALK.find((w) => !w.isFiller && w.word.length > 5)!.word.replace(/[^\p{L}]/gu, "");
    const { project, words } = run(base, [{ do: "fix_words", heard: word, right: "Corrected" }]);
    expect(said(project)).toContain("corrected");
    expect(words.some((w) => w.word.includes("Corrected"))).toBe(true);
  });

  it("explains what it cannot do instead of breaking", () => {
    const hopeless: Change[] = [
      { do: "cut", from: "5", to: "5.02" }, { do: "keep_only", parts: [{ from: "start", to: "end" }] }, { do: "remove", ids: ["g999"] }, { do: "change", id: "nobody", x: 4 },
      { do: "add", what: "hologram", at: "3", settings: {} }, { do: "add", what: "myth_and_fact", at: "3", settings: {} }, { do: "look", look: "zzz" }, { do: "sound", sound: "zzz", at: "3" }, { do: "person", id: "zzz" },
      { do: "music", track: null }, { do: "cut", from: "start", to: "end" }, { do: "camera" }, { do: "colour" }, { do: "picture", prompt: "A tree", at: "3" }, { do: "say", text: "Hello", at: "3" }, { do: "bring_back", words: "purple elephants" },
    ];
    for (const change of hopeless) {
      let error: unknown;
      try { applyChange(base, change, envFor(base)); } catch (e) { error = e; }
      expect(isRefusal(error), JSON.stringify(change)).toBe(true);
      expect((error as Error).message.length).toBeGreaterThan(10);
    }
  });

  it("clears each sort of thing, everywhere or in one stretch", () => {
    const full = run(base, [{ do: "sound", sound: "pop", at: "5" }, { do: "music", track: "forward" }, { do: "colour", look: "noir" }, { do: "camera", move: "drift" }, { do: "layout", layout: "frame" }, { do: "chapters", chapters: [{ at: "3", title: "One" }] }, { do: "effect", effect: "vignette", from: "2", to: "6" }, { do: "transition", at: "every", kind: "fade" }]).project;
    for (const what of ["graphics", "transitions", "effects", "music", "sounds", "camera", "colour", "chapters", "layouts"] as const) valid(run(full, [{ do: "clear", what }]).project);
    const some = run(full, [{ do: "clear", what: "graphics", from: "0", to: "30" }]).project;
    expect(some.overlays.filter((o) => o.type !== "adjustment").every((o) => o.startFrame >= 30 * 30)).toBe(true);
  });
});

describe("reading answers", () => {
  const answer = '{"say": "I cut the greeting and added a title at [0:04]."}\n{"do": "cut", "from": "0", "to": 3.2}\n{"do":"add","what":"title_card","at":"\\"so {yes}\\"","settings":{"title":"A {b}"}}\n{"remember":"No emoji"}\n{"ideas":["Add chapters","Make it vertical"]}\n';

  it("gives the same lines however the text arrives", () => {
    const whole = new AnswerReader().add(answer);
    expect(whole.map((l) => l.type)).toEqual(["text", "change", "change", "remember", "ideas"]);
    for (const size of [1, 7, 40]) {
      const reader = new AnswerReader();
      const lines = [];
      for (let i = 0; i < answer.length; i += size) lines.push(...reader.add(answer.slice(i, i + size)));
      expect(lines).toEqual(whole);
    }
  });

  it("shows the first sentence while it is being written", () => {
    const reader = new AnswerReader();
    reader.add('{"say": "I cut the gree');
    expect(reader.saying).toBe("I cut the gree");
    reader.add('ting \\"hello\\"');
    expect(reader.saying).toBe('I cut the greeting "hello"');
  });

  it("copes with fences, thinking, one big object and small slips", () => {
    expect(new AnswerReader().add('<think>{"do":"cut"}</think>```json\n{"reply":"Done","changes":[{"do":"calm"},{"do":"delete","ids":["g1"]}],"ideas":["More"]}\n```').map((l) => l.type)).toEqual(["text", "change", "change", "ideas"]);
    expect(new AnswerReader().add('{"do":"speed","from":"1","to":"2","speed":"1.5x",}')).toHaveLength(1);
    expect(readChange({ do: "speed", from: 1, to: "2", speed: "1.5x" })).toEqual({ change: { do: "speed", from: "1", to: "2", speed: 1.5 } });
    expect(readChange({ do: "delete", ids: ["g1"] })).toEqual({ change: { do: "remove", ids: ["g1"] } });
    expect(readChange({ do: "music", track: null })).toEqual({ change: { do: "music", track: null } });
    expect(readChange({ do: "explode" })).toEqual({ problem: expect.stringContaining("explode") });
    expect(readChange({ do: "camera", zoom: 9 })).toEqual({ problem: expect.stringContaining("zoom") });
  });
});

describe("what the model is told", () => {
  it("names everything that can be pointed at, once", () => {
    const names = namesOf(base);
    const text = describeProject(base, TALK, { names, now: 45, remember: ["No emoji"], mentions: [{ kind: "range", from: 3, to: 8.5 }], direction: { name: "Calm", brief: "Slow cuts." } });
    for (const [name, ref] of names) if (ref.track === "overlay") expect(text, name).toMatch(new RegExp(`^${name} `, "m"));
    expect(text).toContain("from 0:03.0 to 0:08.5");
    expect(text).toContain("- No emoji");
    expect(text).toContain("Slow cuts.");
    // Every word that is heard is in it, in order.
    expect(spokenLines(base).map((l) => l.text).join(" ")).toBe(base.captions.flatMap((c) => c.words.map((w) => w.text)).join(" "));
    expect(stamp(2501, 30)).toBe("1:23.4");
  });

  it("explains every change it may ask for, and fits into a request", () => {
    const prompt = chatSystemPrompt({ can: { picture: true, say: true }, templates: ["mine"], directions: ["calm"] });
    for (const name of Object.keys(CHANGES) as ChangeName[]) expect(prompt, name).toMatch(new RegExp(`^${name} \\{`, "m"));
    expect(chatSystemPrompt({ can: { picture: false, say: false } })).not.toMatch(/^(picture|say|template|direction) \{/m);
    expect(chatSystemPrompt({ can: { picture: false, say: false }, few: true }).length).toBeLessThan(prompt.length * 0.55);
    expect(ChatRequestSchema.safeParse({ context: "x", history: [], message: "hi" }).success).toBe(true);
  });
});
