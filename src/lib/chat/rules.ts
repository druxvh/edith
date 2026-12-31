import { PRESETS } from "../../remotion/presets";
import type { TimelineProject } from "../../types/timeline";
import { chaptersOf } from "../edl/chapters";
import { CAPTION_TEMPLATES, MUSIC, SOUNDS } from "../library/animations";
import { RECIPES } from "../library/recipes";
import { TRANSITION_KINDS } from "../../types/timeline";
import { TRANSITION_NAMES } from "../library/transitions";
import { spokenLines, stamp } from "./context";
import { namesOf, wordsIn } from "./moments";

/**
 * Understands plain requests without any model, so that talking to Edith works offline and for free. It knows
 * a few dozen ways to ask for things and says so when it is out of its depth, instead of guessing.
 */
export interface Understood {
  say: string;
  /** Changes in the same form a model would write them. */
  changes: Record<string, unknown>[];
  ideas: string[];
  /** Asks to take the last step back, which is not a change of its own. */
  undo?: boolean;
}

const TIME = /\b(?:\d+:)?\d{1,3}:\d{2}(?:[.,]\d+)?\b/g;
const QUOTED = /["“”]([^"“”]{1,300})["“”]/g;
const COLOURS: Record<string, string> = { white: "#FFFFFF", yellow: "#FFE600", green: "#3DFF7C", blue: "#62A0FF", red: "#FF4D4D", orange: "#FF8A3D", pink: "#FF7BC8", purple: "#B388FF", black: "#111111", cyan: "#00E5FF" };
const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, half: 0.5, a: 1 };

const amountOf = (text: string): number | null => {
  const found = /\b(\d+(?:\.\d+)?|one|two|three|four|five|ten|half|a)[\s-]*(seconds?|secs?|s|minutes?|mins?|m)\b/.exec(text);
  if (!found) return null;
  const n = NUMBERS[found[1]] ?? Number(found[1]);
  return Number.isFinite(n) ? n * (found[2].startsWith("m") ? 60 : 1) : null;
};
const find = <T extends { id: string; name: string }>(list: readonly T[], text: string): T | undefined =>
  [...list].sort((a, b) => b.name.length - a.name.length).find((t) => text.includes(t.name.toLowerCase()) || text.includes(t.id.replace(/[-_]/g, " ")));

export interface Pointed {
  /** A stretch the person marked, in seconds. */
  range?: [number, number];
  /** Where the playhead is, in seconds. */
  now: number;
  /** Things they pointed at, by their short names. */
  items: string[];
  /** What the last answer made, for whoever speaks of "it". */
  last?: string[];
  /** Directions they have saved. */
  directions?: { id: string; name: string }[];
}

export function understand(request: string, project: TimelineProject, { range, now, items, last = [], directions = [] }: Pointed): Understood | null {
  const quotes = [...request.matchAll(QUOTED)].map((m) => m[1].trim());
  const text = ` ${request.toLowerCase().replace(QUOTED, " ").replace(/\s+/g, " ").trim()} `;
  const has = (pattern: RegExp) => pattern.test(text);
  const times = [...text.matchAll(TIME)].map((m) => m[0]);
  const spoken = (seconds: number) => stamp(seconds * project.fps, project.fps);
  const stretch = times.length >= 2 ? { from: times[0], to: times[1] } : range ? { from: String(range[0]), to: String(range[1]) } : null;
  const at = times[0] ?? (range ? String(range[0]) : quotes.length > 1 ? null : null) ?? String(now);
  const where = stretch ? `from ${times[0] ?? spoken(range![0])} to ${times[1] ?? spoken(range![1])}` : "";
  const answer = (say: string, changes: Record<string, unknown>[], ideas: string[] = []): Understood => ({ say, changes, ideas });
  const removes = has(/\b(remove|delete|cut|drop|lose|take (?:out|away|off)|get rid of|without|no more|no)\b/);

  const direction = directions.find((d) => d.name && request.toLowerCase().includes(d.name.toLowerCase()));
  if (direction && has(/\b(direction|style|like|follow|feel|look)\b/)) return answer(`This video follows “${direction.name}” now: look, captions, colour, cuts and music. Which graphics go where takes a model. Connect one in Settings.`, [{ do: "direction", direction: direction.id }], ["Undo that", "Find the best 60 seconds"]);
  if (has(/^\s*(?:please )?(?:undo|go back|take (?:that|it) back|revert)\b/)) return { say: "Taken back.", changes: [], ideas: [], undo: true };

  /* Maps */
  const plain = request.replace(/\s*\b(?:(?:at|from|around|to|until)\s+)?(?:\d+:)?\d{1,3}:\d{2}(?:[.,]\d+)?\b/gi, "").replace(/\s+/g, " ").trim().replace(/[.!?,]+$/, "");
  const cleaned = (name: string) => name.replace(/^(?:the city of|the)\s+/i, "").replace(/\s+(?:on|in|over|with|using|by)\s+(?:a|an|the|my)?\s*(?:map|globe|satellite|plane|car|road|train|ship).*$/i, "").replace(/["“”]/g, "").trim();
  const way = /\bfrom\s+(.+?)\s+to\s+(.+)$/i.exec(plain);
  const spot = /\bfrom space\s+(?:down\s+)?(?:to|into|onto)\s+(.+)$/i.exec(plain) ?? /\b(?:map|globe)\s+(?:of|with|showing|to)\s+(.+)$/i.exec(plain) ?? /\b(?:show|find|put)\s+(.+?)\s+on\s+(?:a|the)\s+(?:map|globe)/i.exec(plain) ?? /\b(?:fly|zoom)\s+(?:down\s+)?(?:to|into)\s+([A-Z].+)$/.exec(plain);
  const flies = !removes && has(/\b(map|globe|fly|flight|flies|journey|travel|route|drive|from space)\b/);
  if (flies && (spot || way)) {
    const stops = (spot && !way ? [spot[1]] : /\bspace\b/i.test(way![1]) ? [way![2]] : [way![1], ...way![2].split(/\s*(?:,|\bthen\b|\band then\b|\bto\b)\s*/i)]).map(cleaned).filter((name) => name.length > 1).slice(0, 8);
    const ride = has(/\b(drive|car|road)\b/) ? "car" : has(/\btrain\b/) ? "train" : has(/\b(ship|boat|sail)\b/) ? "ship" : has(/\b(fly|flight|flies|plane)\b/) && stops.length > 1 ? "plane" : "none";
    if (stops.length > 0) return answer(stops.length > 1 ? `A map goes from ${stops[0]} to ${stops.at(-1)}, starting at [${times[0] ?? spoken(range ? range[0] : now)}]. Open it in the map studio to move the camera.` : `A map goes down to ${stops[0]}, starting at [${times[0] ?? spoken(range ? range[0] : now)}]. Open it in the map studio to move the camera.`, [{ do: "add", what: "map_journey", at, settings: { stops, ride, ...(has(/\bglobe\b/) && { map: "brand" }), ...(has(/\bnight\b/) && { map: "night" }), ...(stops.length > 1 && { ending: "whole" }) } }], ["Make the cuts smooth", "Make the captions bigger"]);
  }

  /* Where is something said? */
  if (has(/\b(where|when|which part|find)\b/) && has(/\b(say|says|said|talk|talks|mention|mentions|speak|about|find)\b/)) {
    const wanted = quotes[0] ?? /(?:about|mentions?|says?|find)\s+(.+?)\s*\??\s*$/.exec(text)?.[1] ?? "";
    const words = wordsIn(wanted).filter((w) => w.length > 2 && !["the", "and", "that", "they", "part"].includes(w));
    const hits = words.length === 0 ? [] : spokenLines(project).filter((line) => { const own = wordsIn(line.text); return words.every((w) => own.some((o) => o === w || (w.length > 4 && o.startsWith(w.slice(0, -1))))); });
    if (hits.length === 0) return answer(words.length === 0 ? "Tell me which words to look for." : `I do not hear that anywhere in this video.`, []);
    return answer(`${hits.length === 1 ? "Once, at" : `${hits.length} times:`} ${hits.slice(0, 6).map((l) => `[${stamp(l.at, project.fps)}]`).join(", ")}${hits.length > 6 ? " and more" : ""}.`, [], ["Cut to that part"]);
  }

  /* Words that were misheard */
  if (quotes.length >= 2 && has(/\b(change|correct|fix|replace|should be|spell)\b/)) return answer(`Corrected everywhere it is said.`, [{ do: "fix_words", heard: quotes[0], right: quotes[1] }]);

  /* Things that were pointed at, or were just made */
  if (removes && items.length > 0 && !stretch) return answer("Gone.", [{ do: "remove", ids: items }]);
  const it = items.length > 0 ? items : has(/\b(it|that|this|them)\b/) ? last : [];
  const names = namesOf(project);
  const drawn = it.flatMap((id) => { const ref = names.get(id); const overlay = ref?.track === "overlay" ? project.overlays.find((o) => o.id === ref.id) : undefined; return overlay ? [{ id, overlay }] : []; });
  if (drawn.length > 0 && !stretch && !has(/\b(captions?|subtitles?|music|video|picture)\b/)) {
    if (has(/^\s*(?:please )?(?:remove|delete|lose|get rid of|take away)\s+(?:it|that|this|them)\s*$/)) return answer("Gone.", [{ do: "remove", ids: it }]);
    const by = has(/\b(bigger|larger)\b/) ? 1.25 : has(/\bsmaller\b/) ? 0.8 : null;
    if (by) return answer(by > 1 ? "It is bigger now." : "It is smaller now.", drawn.map(({ id, overlay }) => ({ do: "change", id, size: Math.min(4, Math.max(0.1, Math.round((overlay.transform?.scale ?? 1) * by * 100) / 100)) })), [by > 1 ? "Make it smaller" : "Make it bigger"]);
    const [dx, dy] = [has(/\bleft\b/) ? -160 : has(/\bright\b/) ? 160 : 0, has(/\b(up|higher)\b/) ? -110 : has(/\b(down|lower)\b/) ? 110 : 0];
    if ((dx || dy) && has(/\b(move|put|a bit|further|higher|lower)\b/)) return answer("Moved.", drawn.map(({ id, overlay }) => ({ do: "change", id, x: Math.max(-960, Math.min(960, (overlay.transform?.x ?? 0) + dx)), y: Math.max(-540, Math.min(540, (overlay.transform?.y ?? 0) + dy)) })), ["Make it bigger"]);
    const length = has(/\blonger\b/) ? 1.5 : has(/\bshorter\b/) ? 0.66 : null;
    if (length) return answer(length > 1 ? "It stays longer now." : "It leaves sooner now.", drawn.map(({ id, overlay }) => ({ do: "change", id, seconds: Math.max(0.5, Math.round((overlay.durationInFrames / project.fps) * length * 10) / 10) })));
  }
  if (has(/\b(sound|sound effect|sfx)\b/) && !removes && !has(/\b(music|background sound|voice|louder|quieter)\b/)) {
    const sound = find(SOUNDS, text) ?? SOUNDS.find((s) => s.id === "whoosh")!;
    const start = drawn[0] ? spoken(drawn[0].overlay.startFrame / project.fps) : (times[0] ?? spoken(range ? range[0] : now));
    return answer(`“${sound.name}” plays at [${start}].`, [{ do: "sound", sound: sound.name, at: start }]);
  }
  if (has(/\b(open|start|begin)s?\b.*\b(best|strong(?:est)?|good) (?:line|part|moment|hook)\b|\b(?:better|stronger|good) (?:hook|opening)\b/)) return answer("The strongest line comes first now, and the talk follows.", [{ do: "open_with" }], ["Make it vertical", "Bigger captions"]);

  /* Pace */
  if (has(/\b(ums?|uhs?|fillers?|filler words?|hesitations?)\b/)) return answer("I took the filler words out.", [{ do: "tighten", fillers: true, ...(stretch ?? {}) }], ["Shorten the pauses", "Make the cuts smooth"]);
  if (has(/\b(pauses?|silences?|gaps?|dead air)\b/) && !has(/\b(back|keep)\b/)) return answer("I shortened the long pauses.", [{ do: "tighten", pauses: has(/\b(all|every|tight)\b/) ? 0.35 : 0.6, ...(stretch ?? {}) }], ["Cut the filler words"]);
  if (has(/\b(choppy|jumpy|jarring|smooth|smoother|softer cuts?|calm(er)?)\b/) && !has(/\bmusic|track|song\b/)) return answer("I took tiny cuts back out, and shots now pass softly into each other.", [{ do: "calm" }], ["Add quiet music", "Shorten the pauses"]);
  const seconds = amountOf(text);
  if (seconds && seconds >= 10 && !stretch && has(/\b(short|shorter|version|down to|trim it|long|clip|highlights?|best|only|make it|under)\b/) && !has(/\b(add|title|hold|freeze|pause)\b/)) return answer(`I kept the parts that say the most, about ${seconds < 90 ? `${Math.round(seconds)} seconds` : `${Math.round(seconds / 6) / 10} minutes`}.`, [{ do: "best_parts", seconds }], ["Make it vertical", "Open with the best line", "Bigger captions"]);

  /* Chapters and titles */
  if (has(/\bchapters?\b/)) {
    if (removes && !quotes.length) return answer("The chapters are gone.", [{ do: "clear", what: "chapters" }]);
    if (quotes.length > 0) return answer(`A new chapter starts there.`, [{ do: "chapters", chapters: [{ at, title: quotes[0] }], keep_others: true }]);
  }
  if (quotes.length > 0 && has(/\b(title|headline|text|words?|caption|heading|say|write|add|put|show)\b/) && !has(/\bcut|remove\b/)) {
    const big = has(/\b(title|headline|heading|big)\b/);
    const chapter = chaptersOf(project).length === 0 && has(/\bcard\b/);
    return answer(`Placed at [${times[0] ?? spoken(range ? range[0] : now)}].`, [{ do: "add", what: chapter ? "title_card" : big ? "keynote_headline" : "highlighter", at, seconds: range ? Math.max(1.5, range[1] - range[0]) : 3.5, settings: chapter ? { title: quotes[0] } : big ? { text: quotes[0] } : { text: quotes[0], highlight: "" }, ...(big && { layout: "dim" }) }], ["Make it bigger", "Add a sound to it"]);
  }

  /* Taking stretches out */
  if (has(/\b(cut|remove|delete|take out|drop|lose|trim)\b/) && !has(/\b(graphics?|transitions?|music|captions?|effects?|sounds?|logo|titles?)\b/)) {
    if (quotes.length > 0) return answer("Cut those words.", [{ do: "cut", from: `"${quotes[0]}"`, to: `"${quotes[0]}"` }]);
    if (stretch) return answer(`Cut ${where}.`, [{ do: "cut", ...stretch }], ["Smooth the cut"]);
    if (seconds && has(/\bfirst\b/)) return answer(`The first ${seconds} seconds are gone.`, [{ do: "cut", from: "start", to: String(seconds) }]);
    if (seconds && has(/\blast\b/)) return answer(`The last ${seconds} seconds are gone.`, [{ do: "cut", from: String(Math.max(0, project.durationInFrames / project.fps - seconds)), to: "end" }]);
  }
  if (stretch && has(/\b(keep|only)\b/) && !has(/\bcaption/)) return answer(`Kept only ${where}.`, [{ do: "keep_only", parts: [stretch] }]);

  /* Speed and camera */
  const times_ = /(\d+(?:[.,]\d+)?)\s*(?:x|×|times)/.exec(text)?.[1];
  if (stretch && has(/\b(speed|faster|slower|slow|quick(er)?|timelapse)\b/)) return answer(`Changed the speed ${where}.`, [{ do: "speed", ...stretch, speed: times_ ? Number(times_.replace(",", ".")) : has(/\bslow/) ? 0.5 : 2 }]);
  if (has(/\bzoom|closer|close up|punch in\b/)) {
    const out = has(/\bout|back|wider\b/);
    return answer(out ? "Back to the full picture." : `Moved in${stretch ? ` ${where}` : ""}.`, [{ do: "camera", ...(stretch ?? {}), zoom: out ? 1 : has(/\b(a lot|very|really)\b/) ? 1.45 : 1.22 }]);
  }
  if (has(/\b(freeze|hold)\b/)) return answer("The picture holds there for a moment.", [{ do: "freeze", at, seconds: seconds && seconds < 15 ? seconds : 2 }]);

  /* Shape */
  if (has(/\b(vertical|portrait|9:16|tiktok|reels?|shorts?|stories|story)\b/)) return answer("It stands upright now, and the picture follows whoever talks.", [{ do: "shape", shape: "9:16" }], ["Bigger captions", "Make a 60 second version"]);
  if (has(/\b(square|1:1)\b/)) return answer("It is square now.", [{ do: "shape", shape: "1:1" }]);
  if (has(/\b(4:5)\b/)) return answer("It is 4:5 now.", [{ do: "shape", shape: "4:5" }]);
  if (has(/\b(landscape|widescreen|16:9|horizontal)\b/)) return answer("It is wide again.", [{ do: "shape", shape: "16:9" }]);

  /* Captions */
  if (has(/\b(key|important|main) ?words?\b/) && has(/\b(highlight|pick|picked|mark|emphasi[sz]e|bigger|big|stand out)\b/)) return answer("The words that matter stand out in the captions now.", [{ do: "captions", style: "key-words-big" }], ["Bigger captions"]);
  if (has(/\b(captions?|subtitles?|subs)\b/)) {
    if (removes || has(/\b(off|hide)\b/)) return answer("Captions are off.", [{ do: "captions", on: false }]);
    const style = find(CAPTION_TEMPLATES.filter((c) => c.id !== "look"), text);
    const [name, hex] = Object.entries(COLOURS).find(([word]) => new RegExp(`\\b${word}\\b`).test(text)) ?? [];
    const scale = project.captionStyle?.scale ?? 1;
    const height = project.captionStyle?.position ?? 0.9;
    const patch = {
      ...(style && !(name && style.name.toLowerCase().includes(name)) && { style: style.id }),
      ...(hex && { highlight: hex }),
      ...(has(/\b(bigger|larger|big|huge)\b/) && { size: Math.min(2.5, scale * 1.25) }),
      ...(has(/\b(smaller|small|tiny)\b/) && { size: Math.max(0.4, scale * 0.8) }),
      ...(has(/\b(higher|up|top)\b/) && { height: Math.max(0.1, height - 0.18) }),
      ...(has(/\b(lower|down|bottom)\b/) && { height: Math.min(0.95, height + 0.12) }),
      ...(has(/\b(capitals?|uppercase|all caps)\b/) && { uppercase: true }),
      ...(has(/\b(lowercase|lower case)\b/) && { uppercase: false }),
    };
    return answer(Object.keys(patch).length > 0 ? "The captions are changed." : "Captions are on.", [{ do: "captions", ...(Object.keys(patch).length > 0 ? patch : { on: true }) }], ["Highlight the key words"]);
  }

  /* Sound */
  if (has(/\b(music|soundtrack|song|track|background sound)\b/)) {
    if (removes || has(/\b(off|mute|stop)\b/)) return answer("The music is gone.", [{ do: "music", track: null }]);
    const bed = (project.audio ?? []).find((a) => a.repeat || a.lasts);
    if (bed && has(/\b(quieter|softer|lower|down)\b/)) return answer("The music is quieter.", [{ do: "music", volume: Math.round(bed.volume * 60) / 100 }]);
    if (bed && has(/\b(louder|up|higher)\b/)) return answer("The music is louder.", [{ do: "music", volume: Math.min(2, Math.round(bed.volume * 150) / 100) }]);
    const track = find(MUSIC, text) ?? MUSIC.find((m) => m.id === (has(/\b(upbeat|happy|fun|bright)\b/) ? "bright-side" : has(/\b(energetic|fast|driving|drive|motivat\w*)\b/) ? "forward" : has(/\b(dark|night|serious|moody)\b/) ? "late-hour" : has(/\b(calm|quiet|soft|gentle)\b/) ? "soft-light" : "easy-walk"))!;
    return answer(`“${track.name}” plays under the video, and makes room whenever somebody talks.`, [{ do: "music", track: track.id }], ["Make the music quieter"]);
  }
  if (has(/\b(voices?|volume|sound|speech|audio)\b/) && has(/\b(louder|quieter|up|down)\b/)) return answer("Changed how loud the voices are.", [{ do: "voice", volume: has(/\b(louder|up)\b/) ? 1.3 : 0.7, ...(stretch ?? {}) }]);

  /* What is on top */
  if (removes || has(/\bclear\b/)) for (const [pattern, what, said] of [[/\btransitions?\b/, "transitions", "Every cut is plain again."], [/\beffects?\b/, "effects", "The effects are gone."], [/\b(graphics?|titles?|text|overlays?|animations?)\b/, "graphics", "The graphics are gone."], [/\bsounds?( effects?)?\b/, "sounds", "The sound effects are gone."], [/\b(colou?r|grade|filter)\b/, "colour", "Back to the colours it was filmed in."]] as const) if (has(pattern)) return answer(stretch ? `Cleared ${where}.` : said, [{ do: "clear", what, ...(stretch ?? {}) }]);
  if (has(/\btransitions?\b/)) {
    const kind = TRANSITION_KINDS.find((k) => text.includes(TRANSITION_NAMES[k].toLowerCase()) || text.includes(` ${k.replace(/_/g, " ")} `)) ?? "blur_fade";
    return answer(`Placed “${TRANSITION_NAMES[kind]}”.`, [{ do: "transition", at: has(/\b(every|all)\b/) ? "every" : has(/\bchapters?\b/) ? "chapters" : at, kind }]);
  }

  /* Colour and style */
  const colour = ([[/\b(black and white|b&w|monochrome|noir)\b/, "noir"], [/\b(warm(er)?|cosy|golden)\b/, "warm_film"], [/\b(cool(er)?|cold|blue)\b/, "cool_steel"], [/\b(cinematic|film look|movie|teal)\b/, "teal_orange"], [/\b(vintage|retro|vhs|old tape)\b/, "vhs"], [/\b(faded|matte)\b/, "matte"], [/\b(vivid|punchy|pop)\b/, "punch"], [/\b(natural|clean) colou?rs?\b/, "clean"]] as const).find(([pattern]) => has(pattern));
  if (colour && has(/\b(colou?rs?|look|make|grade|picture|footage|video|it)\b/)) return answer("Changed the colour of the footage.", [{ do: "colour", look: colour[1], ...(stretch ?? {}) }]);
  const recipe = find(RECIPES, text);
  if (recipe && has(/\b(style|like|recipe|make|look|feel)\b/)) return answer(`Dressed as “${recipe.name}”.`, [{ do: "recipe", recipe: recipe.id }]);
  const preset = find(PRESETS, text);
  if (preset) return answer(`The look is “${preset.name}” now.`, [{ do: "look", look: preset.id }]);
  return null;
}

/** What to try when a request was not understood. */
export const EXAMPLES = ["Cut the filler words", "Make a 60 second version", "Make the cuts smooth", "Bigger yellow captions", "Add calm music", "Make it vertical"];
