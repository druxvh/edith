"use client";

import { create } from "zustand";
import { pictureMaker, voiceMaker } from "@/components/settings/makers";
import type { DirectorRequest } from "@/lib/ai/providers";
import { applyChange, isRefusal, type Done, type Env } from "@/lib/chat/apply";
import { Unusable } from "@/lib/chat/settings";
import { describeProject, stamp } from "@/lib/chat/context";
import { nameOf, namesOf } from "@/lib/chat/moments";
import { readChange } from "@/lib/chat/read";
import { EXAMPLES, understand } from "@/lib/chat/rules";
import { converse, findPlaces, makePicture, makeSound, serverStatus } from "@/lib/client/api";
import { footageOf } from "@/lib/client/footage";
import { followDirection } from "@/lib/direction/apply";
import type { Still } from "@/lib/direction/stills";
import { rememberedOf } from "@/lib/direction/words";
import { aspectOf } from "@/lib/edl/edit";
import { bestFrame } from "@/lib/edl/visibility";
import { shorten } from "@/lib/library/names";
import { stopFrom } from "@/lib/map/stops";
import { applyTemplate, factsFor, removeTemplate } from "@/lib/template/apply";
import { newId } from "@/lib/utils";
import { say } from "@/store/announcer";
import { currentFrame, pausePlayback, playRange, seekTo, usePlaybackStore } from "@/store/playback-store";
import { editProject, undo, updateChat, updateOrigin, useProjectStore } from "@/store/project-store";
import { directionById, useDirections } from "@/store/direction-store";
import { requestFor, useSettings } from "@/store/settings-store";
import { useTemplates } from "@/store/template-store";
import { setUi } from "@/store/ui-store";
import type { Change, Mention, Message, Step } from "@/types/chat";
import type { TimelineProject, TranscriptWord } from "@/types/timeline";

/**
 * The conversation about the open video: sends what was said together with the video as it is, carries out
 * the changes that come back while the rest is still being written, and asks once more about those that
 * could not be made.
 */
interface ChatState {
  /** Id of the answer that is being written, or null. */
  busy: string | null;
  /** What Edith is doing right now, in a few words. */
  doing: string;
  /** Stretches that were just changed, in frames, so that the strip can show where. */
  fresh: [number, number][];
  /** What the person points at, for the message they are writing. */
  pointing: Mention[];
  /** The text that is being written, kept here so that leaving the chat does not lose it. */
  draft: string;
  /** Think longer before answering. */
  careful: boolean;
}
export const useChat = create<ChatState>()(() => ({ busy: null, doing: "", fresh: [], pointing: [], draft: "", careful: false }));

/** The video as it was before each answer, for as long as the page is open. It is what "before" shows. */
const before = new Map<string, TimelineProject>();
export const versionBefore = (id: string): TimelineProject | undefined => before.get(id);

let running: AbortController | null = null;
export function stop(): void { running?.abort(); }

/**
 * Leaves the open edit. An answer that is still being written stops, because its changes would land in whichever edit
 * comes next, and what was being said or pointed at stays behind.
 */
export function leaveChat(): void {
  const { busy } = useChat.getState();
  if (busy) patch(busy, (m) => ({ ...m, text: m.text || "Stopped, because you left this edit." }));
  stop();
  running = null;
  before.clear();
  useChat.setState({ busy: null, doing: "", fresh: [], pointing: [], draft: "" });
}

/** Who answers, or null for the built-in rules. Right after the page has opened, the server has to be asked first what it can do by itself. */
async function answering(): Promise<DirectorRequest | null> {
  const known = requestFor("chat");
  if (known !== undefined) return known;
  const server = await serverStatus().catch(() => null);
  if (server) useSettings.setState({ server });
  return requestFor("chat") ?? null;
}

/* ------------------------------------------------------------------ */
/* Pointing                                                            */
/* ------------------------------------------------------------------ */

const same = (a: Mention, b: Mention) => a.kind === b.kind && (a.kind === "item" || a.kind === "reference" ? "id" in b && a.id === b.id : true);
/** Adds something to point at. There is only ever one stretch and one moment. */
export const pointAt = (mention: Mention) => useChat.setState((s) => ({ pointing: [...s.pointing.filter((m) => !same(m, mention) && !(m.kind !== "item" && m.kind !== "reference" && mention.kind !== "item" && mention.kind !== "reference")), mention] }));
export const unpoint = (mention: Mention) => useChat.setState((s) => ({ pointing: s.pointing.filter((m) => m !== mention) }));

const clock = (seconds: number) => stamp(Math.round(seconds * 30), 30).replace(/\.0$/, "");
export function mentionLabel(mention: Mention): string {
  switch (mention.kind) {
    case "range": return `${clock(mention.from)} to ${clock(mention.to)}`;
    case "moment": return clock(mention.at);
    default: return shorten(mention.label, 26);
  }
}

/* ------------------------------------------------------------------ */
/* The messages                                                        */
/* ------------------------------------------------------------------ */

const add = (message: Message) => updateChat((chat) => ({ ...chat, messages: [...chat.messages, message] }));
const patch = (id: string, change: (message: Message) => Message) => updateChat((chat) => ({ ...chat, messages: chat.messages.map((m) => (m.id === id ? change(m) : m)) }));
const step = (id: string, next: Step) => patch(id, (m) => ({ ...m, steps: [...(m.steps ?? []), next] }));

/** What was said so far, as a model reads it: its own answers in the form it writes them, and what came of them. */
function historyFor(messages: Message[]): { by: "person" | "edith"; text: string }[] {
  const turns: { by: "person" | "edith"; text: string }[] = [];
  let done = "";
  for (const m of messages.slice(-24)) {
    if (m.by === "person") {
      turns.push({ by: "person", text: `${done}${m.mentions?.length ? `(pointing at ${m.mentions.map(mentionLabel).join(", ")}) ` : ""}${m.text}` });
      done = "";
    } else {
      if (!m.text) continue;
      turns.push({ by: "edith", text: JSON.stringify({ say: m.text }) });
      const made = (m.steps ?? []).filter((s) => !s.problem).map((s) => s.label);
      done = made.length > 0 ? `(Done since: ${made.join("; ")}.) ` : "";
    }
  }
  // It has to begin with the person, and two of a kind in a row read as one.
  while (turns[0]?.by === "edith") turns.shift();
  return turns.reduce<typeof turns>((list, turn) => { const last = list.at(-1); if (last?.by === turn.by) last.text += `\n${turn.text}`; else list.push({ ...turn }); return list; }, []);
}

/* ------------------------------------------------------------------ */
/* Doing it                                                            */
/* ------------------------------------------------------------------ */

const words = (): TranscriptWord[] => useProjectStore.getState().origin?.words ?? [];

function envFor(base: TimelineProject, mentions: Mention[]): Env {
  const range = mentions.find((m) => m.kind === "range");
  const moment = mentions.find((m) => m.kind === "moment");
  return {
    base,
    words: words(),
    now: currentFrame(),
    ...(range ? { focus: Math.round(((range.from + range.to) / 2) * base.fps) } : moment ? { focus: Math.round(moment.at * base.fps) } : {}),
    names: namesOf(base),
    newId,
    templates: useTemplates.getState().templates.map((t) => ({ id: t.id, name: t.name, apply: (p) => applyTemplate(p, t, factsFor(t, p, new Date()), newId) })),
    directions: directionsFor(),
    removeTemplate,
  };
}
/** Pictures of the footage, for matching its colour to a reference. */
let footage: Still[] = [];
const directionsFor = (): Env["directions"] => useDirections.getState().directions.map((d) => ({ id: d.id, name: d.name, apply: (p) => followDirection(p, d, { newId, footage }) }));

const DOING: Partial<Record<Change["do"], string>> = { cut: "Cutting", keep_only: "Choosing parts", tighten: "Tightening", calm: "Calming the cuts", best_parts: "Finding the best parts", add: "Placing a graphic", change: "Changing a graphic", captions: "Styling the captions", music: "Laying the music", transition: "Placing a transition", picture: "Making a picture", say: "Recording a voice", direction: "Following the direction", chapters: "Marking chapters" };

/** Places on a map that came by name only are looked up first. */
async function located(change: Change, signal: AbortSignal): Promise<Change> {
  if ((change.do !== "add" && change.do !== "change") || !Array.isArray(change.settings?.stops)) return change;
  useChat.setState({ doing: "Finding places on the map" });
  const stops = await Promise.all(change.settings.stops.slice(0, 12).map(async (stop: unknown, i) => {
    if (stopFrom(stop, i)) return stop;
    const name = typeof stop === "string" ? stop : typeof stop === "object" && stop !== null && "name" in stop ? String(stop.name) : "";
    if (name.trim().length < 2) return stop;
    const [place] = await findPlaces(name, signal);
    if (!place) throw new Unusable(`“${shorten(name, 40)}” is not on the map. Try it with its city or its country.`);
    return { name: typeof stop === "string" ? place.name : name, lng: place.lng, lat: place.lat, zoom: place.zoom, ...(typeof stop === "object" && Object.fromEntries(Object.entries(stop as object).filter(([, v]) => v !== undefined && v !== null))) };
  }));
  signal.throwIfAborted();
  return { ...change, settings: { ...change.settings, stops } };
}

/** Makes one change, as part of the one undo step that belongs to this answer. */
async function carryOut(id: string, raw: unknown, env: Env, label: string, signal: AbortSignal): Promise<{ problem?: string; done?: Done }> {
  const read = readChange(raw);
  if ("problem" in read) return { problem: read.problem };
  let { change } = read;
  useChat.setState({ doing: DOING[change.do] ?? "Editing" });
  let made: Env["made"];
  try {
    change = await located(change, signal);
    if (change.do === "picture") {
      const maker = pictureMaker();
      if (!maker) return { problem: "Connect a model for pictures in Settings first." };
      made = await makePicture({ ...maker, prompt: change.prompt, shape: aspectOf(useProjectStore.getState().project!) }, signal);
    } else if (change.do === "say") {
      const maker = voiceMaker();
      if (!maker) return { problem: "Connect a voice in Settings first." };
      made = await makeSound({ ...maker, text: change.text }, signal);
    }
    if (change.do === "direction") footage = await footageOf(useProjectStore.getState().project!);
    signal.throwIfAborted();
    const now = useProjectStore.getState().project!;
    const done = applyChange(now, change, { ...env, words: words(), ...(made && { made }) });
    editProject(() => done.project, { mergeKey: `chat:${id}`, mergeWindow: Infinity, label });
    if (done.words) updateOrigin({ words: done.words });
    const follows = directionById(done.follows);
    if (follows) updateChat((c) => ({ ...c, direction: rememberedOf(follows) }));
    step(id, { label: done.label, ...(done.span && { at: done.span[0] / done.project.fps, until: done.span[1] / done.project.fps }) });
    if (done.span) useChat.setState((s) => ({ fresh: [...s.fresh, done.span!] }));
    return { done };
  } catch (error) {
    if (signal.aborted) throw error;
    if (!isRefusal(error) && !(error instanceof Error && (change.do === "picture" || change.do === "say" || change.do === "add"))) console.error("A change failed", error);
    return { problem: error instanceof Error ? error.message : "That could not be done." };
  }
}

const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => { const timer = setTimeout(resolve, ms); signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true }); });

/** Goes to the first place that changed, so that the result is in front of the person when they look up. */
function showResult(id: string): void {
  const message = useProjectStore.getState().chat.messages.find((m) => m.id === id);
  const first = message?.steps?.find((s) => !s.problem && s.at !== undefined);
  const project = useProjectStore.getState().project;
  if (!first || !project || usePlaybackStore.getState().playing) return;
  const [from, to] = [first.at! * project.fps, (first.until ?? first.at! + 2) * project.fps];
  // A new graphic is shown at its best moment, such as a map that has come down to its first place.
  const drawn = project.overlays.find((o) => Math.abs(o.startFrame - from) < 2 && Math.abs(o.startFrame + o.durationInFrames - to) < 2);
  seekTo(Math.min(project.durationInFrames - 1, (drawn && bestFrame(project, { track: "overlay", id: drawn.id })) ?? Math.round(from + Math.min(project.fps * 1.2, (to - from) / 2))));
}

export async function send(text: string, mentions: Mention[] = useChat.getState().pointing): Promise<void> {
  const request = text.trim();
  const { project: base, chat } = useProjectStore.getState();
  if (!request || !base || useChat.getState().busy) return;
  pausePlayback();
  // Whatever happens now happens to the newest version, so that is what has to be on screen.
  setUi({ peek: null });
  const controller = new AbortController();
  const { signal } = controller;
  running = controller;
  const [asked, id] = [newId("said"), newId("answer")];
  const label = `Asked Edith: “${shorten(request, 48)}”`;
  add({ id: asked, by: "person", text: request, ...(mentions.length > 0 && { mentions }), at: Date.now() });
  add({ id, by: "edith", text: "", at: Date.now() });
  before.set(id, base);
  // A suggestion that was clicked is no reason to throw away what is being written.
  useChat.setState((s) => ({ busy: id, doing: "Thinking", fresh: [], pointing: [], draft: s.draft.trim() === request ? "" : s.draft }));

  try {
    const director = await answering();
    signal.throwIfAborted();
    patch(id, (m) => ({ ...m, model: director?.model ?? null }));
    if (director) useChat.setState({ doing: "Reading the video" });
    if (!director) await byRules(id, request, mentions, label, signal);
    else await byModel(id, request, mentions, label, { history: historyFor(chat.messages), director }, signal);
    showResult(id);
    const steps = useProjectStore.getState().chat.messages.find((m) => m.id === id)?.steps?.filter((s) => !s.problem).length ?? 0;
    say(steps > 0 ? `Edith made ${steps} ${steps === 1 ? "change" : "changes"}` : "Edith has answered");
  } catch (error) {
    if (signal.aborted) patch(id, (m) => ({ ...m, text: m.text || "Stopped." }));
    else patch(id, (m) => ({ ...m, error: error instanceof Error ? error.message : "That did not work. Try again." }));
  } finally {
    // By now another edit may be open, with an answer of its own on the way.
    if (running === controller) running = null;
    if (useChat.getState().busy === id) useChat.setState({ busy: null, doing: "" });
    setTimeout(() => useChat.getState().busy === null && useChat.setState({ fresh: [] }), 6000);
  }
}

async function byRules(id: string, request: string, mentions: Mention[], label: string, signal: AbortSignal): Promise<void> {
  const base = useProjectStore.getState().project!;
  const env = envFor(base, mentions);
  const range = mentions.find((m) => m.kind === "range");
  const moment = mentions.find((m) => m.kind === "moment");
  const items = mentions.flatMap((m) => (m.kind === "item" ? [nameOf(env.names, m.track, m.id) ?? m.id] : []));
  // What the answer before this one put into the video, for requests that say "it".
  const { messages } = useProjectStore.getState().chat;
  const earlier = before.get(messages.filter((m) => m.by === "edith" && m.id !== id).at(-1)?.id ?? "");
  const known = new Set(earlier?.overlays.map((o) => o.id));
  const last = earlier ? base.overlays.filter((o) => !known.has(o.id)).flatMap((o) => nameOf(env.names, "overlay", o.id) ?? []) : [];
  await pause(260, signal);
  const understood = understand(request, base, { last, now: moment?.at ?? currentFrame() / base.fps, items, directions: useDirections.getState().directions, ...(range && { range: [range.from, range.to] }) });
  if (!understood) {
    patch(id, (m) => ({ ...m, text: "I only follow plain requests on my own. Connect a model in Settings and you can say it any way you like.", ideas: EXAMPLES.slice(0, 3) }));
    return;
  }
  if (understood.undo) {
    undo();
    patch(id, (m) => ({ ...m, text: understood.say }));
    return;
  }
  const problems: string[] = [];
  for (const change of understood.changes) {
    const { problem } = await carryOut(id, change, env, label, signal);
    if (problem) problems.push(problem);
    await pause(180, signal);
  }
  patch(id, (m) => ({ ...m, text: problems.length > 0 && !(m.steps?.length) ? problems[0] : understood.say, ideas: understood.ideas }));
}

async function byModel(id: string, request: string, mentions: Mention[], label: string, { history, director }: { history: { by: "person" | "edith"; text: string }[]; director: DirectorRequest }, signal: AbortSignal): Promise<void> {
  const { chat } = useProjectStore.getState();
  const can = { picture: pictureMaker() !== null, say: voiceMaker() !== null };
  const local = director.provider === "ollama" || director.provider === "custom";
  const failed: { change: unknown; problem: string }[] = [];

  /** One round of asking. The second one is only about what went wrong in the first. */
  const round = async (message: string, first: boolean): Promise<void> => {
    const now = useProjectStore.getState().project!;
    const env = envFor(now, mentions);
    const context = describeProject(now, words(), { names: env.names, now: env.now, mentions: first ? mentions : [], remember: chat.remember, direction: chat.direction, brief: local });
    /** Changes wait for each other, and leave a moment in between so that they can be followed. */
    let queue = Promise.resolve();
    let problem: unknown = null;
    const enqueue = (change: unknown) => {
      queue = queue.then(async () => {
        const result = await carryOut(id, change, env, label, signal);
        if (result.problem) failed.push({ change, problem: result.problem });
        await pause(220, signal);
      }).catch((error: unknown) => { problem ??= error; });
    };
    await converse({ context, history: first ? history : [...history, { by: "person", text: request }], message, can, templates: useTemplates.getState().templates.map((t) => t.name), directions: directionsFor().map((d) => d.name), careful: useChat.getState().careful, director }, (line) => {
      switch (line.type) {
        case "thinking": useChat.setState({ doing: "Thinking it through" }); break;
        case "saying": if (first) patch(id, (m) => ({ ...m, text: line.text })); break;
        case "text": if (first) patch(id, (m) => ({ ...m, text: line.text })); useChat.setState({ doing: "Planning the changes" }); break;
        case "change": enqueue(line.change); break;
        case "remember": updateChat((c) => (c.remember.some((r) => r.toLowerCase() === line.text.toLowerCase()) ? c : { ...c, remember: [...c.remember, line.text].slice(-40) })); step(id, { label: `Will remember: ${line.text}`, note: true }); break;
        case "forget": updateChat((c) => ({ ...c, remember: withoutWish(c.remember, line.text) })); step(id, { label: `Forgot: ${line.text}`, note: true }); break;
        case "ideas": if (first) patch(id, (m) => ({ ...m, ideas: line.ideas })); break;
      }
    }, signal);
    await queue;
    signal.throwIfAborted();
    if (problem) throw problem;
  };

  await round(request, true);
  if (failed.length > 0 && director.provider !== "ollama") {
    const wrong = failed.splice(0);
    const made = () => (useProjectStore.getState().chat.messages.find((m) => m.id === id)?.steps ?? []).filter((s) => !s.problem).length;
    const had = made();
    useChat.setState({ doing: "Putting something right" });
    await round(`These changes could not be made:\n${wrong.map(({ change, problem }) => `${JSON.stringify(change).slice(0, 500)}\nbecause: ${problem}`).join("\n")}\nThe others were made, and the video above shows them. Write only the lines that put this right, or a "say" on its own if it cannot be done.`, false).catch((error: unknown) => { if (signal.aborted) throw error; });
    // What was put right needs no apology. What was not is said plainly, also when the second try had nothing to offer.
    if (made() === had && failed.length === 0) failed.push(...wrong);
  }
  for (const { problem } of failed.slice(0, 6)) step(id, { label: "One change was not made", problem });
}

/** The wish that says the same in other words, taken out of the list. */
function withoutWish(wishes: string[], gone: string): string[] {
  const own = new Set(gone.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
  const score = (wish: string) => wish.toLowerCase().split(/\W+/).filter((w) => own.has(w)).length;
  const best = wishes.reduce((a, b) => (score(b) > score(a) ? b : a), wishes[0] ?? "");
  return score(best) > 0 ? wishes.filter((w) => w !== best) : wishes;
}

/* ------------------------------------------------------------------ */
/* Looking at it                                                       */
/* ------------------------------------------------------------------ */

/** Plays a stretch named in seconds, or goes to a moment. */
export function goTo(from: number, to?: number): void {
  const { project } = useProjectStore.getState();
  if (!project) return;
  setUi({ peek: null });
  const [a, b] = [from * project.fps, Math.min(project.durationInFrames - 1, (to ?? from) * project.fps)];
  if (to !== undefined && b - a > project.fps * 0.4) playRange(Math.max(0, a), b, Math.min(b, a + project.fps));
  else seekTo(a);
}

export function clearChat(): void {
  stop();
  before.clear();
  updateChat((chat) => ({ ...chat, messages: [] }));
}
