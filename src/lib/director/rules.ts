import type { AiBeat, AiEditPlan, TranscriptWord } from "../../types/timeline";
import type { Brief } from "../ai/providers";

/**
 * The director used when no model is connected. It looks for what an editor listens for: a name,
 * a number, a claim, a question, two things set against each other. Everything it shows is lifted
 * from what was said, never added to, and spaced out so that the talk stays in charge.
 */
type Graphic = Exclude<AiBeat, { type: "punch_zoom" | "transition" }>;
interface Token {
  text: string;
  /** Lower case, without punctuation around it. */
  bare: string;
  index: number;
}
interface Idea {
  beat: Graphic;
  /** How strongly the words ask for it. */
  score: number;
  sentence: number;
}

const set = (words: string) => new Set(words.split(" "));
export const STOP_WORDS = set("a about after all also am an and any are as at be been being but by can could did do does doing don't for from get go going gonna got had has have he her here him his how i i'm i've if in into is isn't it it's its just kind know let like look make me mean more my no not now of off okay on one or our out over really right said say see she so some something still than that that's the their them then there there's these they they're thing things think this those to too up us very was wasn't we we're well were what what's when where which who why will with would yeah yes you you're your");
/** Words that make a line worth reading, and by how much. */
export const STRONG: Record<string, number> = Object.fromEntries([
  ...[..."never always nobody nothing everything everyone only first best worst biggest hardest fastest greatest secret truth mistake impossible".split(" ")].map((w) => [w, 3]),
  ...[..."most every must stop important importantly key changed changes wrong perfect problem reason huge love hate free need exactly crucial powerful simple finally ever".split(" ")].map((w) => [w, 2]),
]);
/** How people start a sentence before they start the thought. Left out of what is shown. */
const LEAD_INS = [["i", "mean"], ["you", "know"], ["and"], ["but"], ["so"], ["because"], ["like"], ["well"], ["now"], ["then"], ["okay"], ["ok"], ["right"], ["yeah"], ["yes"], ["oh"], ["anyway"], ["actually"], ["basically"], ["look"], ["see"], ["also"], ["plus"], ["honestly"]];
export const HEDGES = /\b(i think|i guess|i mean|sort of|kind of|whatever|i don't know)\b/;
const ORDINALS = [["first", "one", "1"], ["second", "two", "2"], ["third", "three", "3"], ["fourth", "four", "4"], ["fifth", "five", "5"]];
const SCALE: Record<string, string> = { thousand: "K", million: "M", billion: "B", k: "K", m: "M", b: "B" };
const UNITS: Record<string, string> = { minutes: " min", minute: " min", hours: " hrs", hour: " hr", days: " days", weeks: " wks", months: " mo", years: " yrs", percent: "%", x: "x", times: "x" };

/** Seconds from one graphic to the next, and seconds of talk for each full-screen quote. */
const PACE: Record<Brief["density"], { every: number; quote: number }> = {
  light: { every: 19, quote: 80 },
  balanced: { every: 9.5, quote: 38 },
  rich: { every: 6.5, quote: 26 },
};

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const clean = (text: string) => text.replace(/^["“”'‘(]+|[.,;:!?"“”)]+$/g, "");
const isContent = (word: Token) => word.bare.length > 1 && !STOP_WORDS.has(word.bare);
/** Words as they would be written on screen. A line a little over `max` is shown whole, and a cut one never ends on "of the". */
function say(words: Token[], max = Infinity): string {
  let shown = words;
  if (words.length > max + 3) {
    shown = words.slice(0, max);
    while (shown.length > 2 && !isContent(shown.at(-1)!)) shown = shown.slice(0, -1);
  }
  return capitalise(clean(shown.map((w) => w.text).join(" ")));
}
const ends = (word: Token, marks: RegExp) => marks.test(word.text.replace(/["”’)]+$/, ""));

function toSentences(transcript: TranscriptWord[]): Token[][] {
  const sentences: Token[][] = [];
  let open = false;
  transcript.forEach((word, index) => {
    if (word.isFiller) return;
    // Someone else talking is a new sentence, whatever the punctuation says.
    const before = sentences.at(-1)?.at(-1);
    if (!open || (before && transcript[before.index].speaker !== word.speaker)) sentences.push([]);
    const token = { text: word.word, bare: word.word.toLowerCase().replace(/^[^\p{L}\p{N}$€£]+|[^\p{L}\p{N}%]+$/gu, ""), index };
    sentences.at(-1)!.push(token);
    open = !ends(token, /[.?!]$/);
  });
  return sentences;
}

function withoutLeadIn(words: Token[]): Token[] {
  const lead = LEAD_INS.find((lead) => words.length > lead.length + 2 && lead.every((w, i) => words[i].bare === w));
  return lead ? withoutLeadIn(words.slice(lead.length)) : words;
}

/** The parts of a sentence that can stand alone: split where a new thought starts. */
function clausesOf(sentence: Token[]): Token[][] {
  const clauses: Token[][] = [[]];
  sentence.forEach((word, i) => {
    const current = clauses.at(-1)!;
    const joins = ["but", "because", "so", "and"].includes(word.bare) && current.length >= 4 && sentence.length - i >= 5;
    if (joins) clauses.push([word]);
    else current.push(word);
    if (ends(word, /[,;:]$/) && clauses.at(-1)!.length >= 4 && sentence.length - i - 1 >= 4) clauses.push([]);
  });
  return clauses.filter((c) => c.length > 0).map(withoutLeadIn);
}

/* ------------------------------------------------------------------ */
/* Numbers                                                             */
/* ------------------------------------------------------------------ */

interface Figure {
  value: number;
  prefix?: string;
  suffix?: string;
  /** Position in the sentence and how many words the figure takes. */
  at: number;
  length: number;
  index: number;
}
const isYear = (value: number) => Number.isInteger(value) && value >= 1800 && value <= 2100;

function figuresIn(sentence: Token[]): Figure[] {
  return sentence.flatMap(({ bare, index }, at): Figure[] => {
    const match = bare.match(/^([$€£]?)(\d[\d,]*(?:\.\d+)?)([kmbx%]?)$/);
    const value = match ? Number(match[2].replaceAll(",", "")) : NaN;
    if (!match || !Number.isFinite(value)) return [];
    const next = sentence[at + 1]?.bare ?? "";
    const unit = match[3] === "%" || match[3] === "x" ? match[3] : UNITS[next];
    const figure = { value, prefix: match[1] || undefined, suffix: SCALE[match[3]] ?? SCALE[next] ?? unit, at, length: !match[3] && (SCALE[next] || UNITS[next]) ? 2 : 1, index };
    // A lone "2" is rarely the point of a sentence.
    return figure.prefix || figure.suffix || value >= 10 ? [figure] : [];
  });
}

/** Words after a figure usually say what it measures; otherwise use the ones before it. */
function labelFor(sentence: Token[], figure: Figure): string {
  const after = sentence.slice(figure.at + figure.length);
  const before = withoutLeadIn(sentence.slice(0, figure.at));
  const words = after.length >= 2 ? after.slice(["of", "in"].includes(after[0].bare) ? 1 : 0) : before;
  return say(words.length > 0 ? words : sentence, 8);
}

/** Names a bar with the word that follows its figure ("41% in February"), or its order. */
function barLabel(sentence: Token[], figure: Figure, order: number): string {
  const word = sentence.slice(figure.at + figure.length, figure.at + figure.length + 2).find((w) => isContent(w) && !/\d/.test(w.text));
  return word ? capitalise(clean(word.text)) : `#${order + 1}`;
}

function numbers(sentence: Token[]): Omit<Idea, "sentence"> | null {
  const figures = figuresIn(sentence);
  const [lead] = figures;
  if (!lead) return null;
  const alike = figures.filter((f) => f.suffix === lead.suffix && f.prefix === lead.prefix);
  const base = { anchorWord: lead.index, placement: "right" as const };
  const plain = !lead.prefix && !lead.suffix;
  if (plain && isYear(lead.value)) {
    // A year said in a few words is a chapter of its own. Deep inside a sentence it is a detail.
    return sentence.length <= 7 ? { score: 6, beat: { ...base, type: "stat_counter", placement: "center", durationSeconds: 3, props: { value: lead.value, label: "" } } } : null;
  }
  if (alike.length >= 3) {
    return { score: 10, beat: { ...base, type: "bar_chart", durationSeconds: 6.5, props: { title: say(withoutLeadIn(sentence.slice(0, lead.at)), 5) || "By the numbers", suffix: lead.suffix?.trim(), items: alike.slice(0, 6).map((f, i) => ({ label: barLabel(sentence, f, i), value: f.value })) } } };
  }
  if (lead.suffix === "%" && lead.value <= 100) return { score: 9, beat: { ...base, type: "donut_chart", durationSeconds: 4.5, props: { title: "By the numbers", percentage: lead.value, label: labelFor(sentence, lead) } } };
  return { score: plain ? 6 : 9, beat: { ...base, type: "stat_counter", durationSeconds: 4.2, props: { value: lead.value, prefix: lead.prefix, suffix: lead.suffix, label: labelFor(sentence, lead) } } };
}

/* ------------------------------------------------------------------ */
/* People, lists, terms and opposites                                   */
/* ------------------------------------------------------------------ */

const NAME = "(\\p{Lu}[\\p{L}'’-]+(?:\\s+\\p{Lu}[\\p{L}'’-]+)?)";
const OWN_NAME = new RegExp(`\\b(?:I'm|I am|[Mm]y name is|[Mm]y name's)\\s+${NAME}`, "u");
const HELLO_NAME = new RegExp(`\\b(?:[Hh]i|[Hh]ey|[Hh]ello)\\b[^.?!]*?\\b[Tt]his is\\s+${NAME}`, "u");
const GUEST_NAME = new RegExp(`\\b(?:joined (?:today )?by|[Pp]lease welcome|with me (?:today )?is|[Mm]y guest(?: today)? is)\\s+${NAME}`, "u");

function introduction(sentence: Token[]): Omit<Idea, "sentence"> | null {
  const text = sentence.map((w) => w.text).join(" ");
  const own = OWN_NAME.exec(text) ?? HELLO_NAME.exec(text);
  const match = own ?? GUEST_NAME.exec(text);
  if (!match) return null;
  const rest = text.slice(match.index + match[0].length).replace(/^[\s,]*(?:and\s+)?(?:(?:I'm|I am|I)\b)?\s*/, "").replace(/[.?!]+$/, "");
  const from = sentence.findIndex((w) => w.text.startsWith(match[1].split(/\s/)[0]));
  const role = capitalise(clean(rest.split(/\s+/).slice(0, 7).join(" ")));
  return { score: 12, beat: { type: "lower_third", anchorWord: sentence[Math.max(0, from)].index, durationSeconds: 4, placement: "left", props: { heading: match[1], subheading: role || (own ? "Speaker" : "Guest") } } };
}

/** "First, … Second, … Third, …", told over several sentences. */
function steps(sentences: Token[][], from: number): { idea: Omit<Idea, "sentence">; length: number } | null {
  const found: { text: string; index: number }[] = [];
  for (let k = 0; k < ORDINALS.length && from + k < sentences.length; k++) {
    const words = sentences[from + k];
    const marker = words.slice(0, 4).findIndex((w) => w.bare === "step" || w.bare === ORDINALS[k][0]);
    if (marker === -1) break;
    const isStep = words[marker].bare === "step";
    if (isStep && !ORDINALS[k].includes(words[marker + 1]?.bare ?? "")) break;
    const body = words.slice(marker + (isStep ? 2 : 1));
    if (body.length === 0) break;
    found.push({ text: say(body, 6), index: words[marker].index });
  }
  if (found.length < 2) return null;
  const before = sentences[from - 1];
  return {
    length: found.length,
    idea: { score: 11, beat: { type: "progress_steps", anchorWord: found[0].index, durationSeconds: Math.min(8, 2.5 + found.length * 1.7), placement: "right", props: { title: before && before.length <= 9 ? say(before, 9) : `${found.length} steps`, steps: found.map((s) => s.text), activeIndex: found.length - 1 } } },
  };
}

/** "You need a camera, a light, and a microphone." */
function list(sentence: Token[]): Omit<Idea, "sentence"> | null {
  const last = sentence.findLastIndex((w, i) => i >= 4 && (w.bare === "and" || w.bare === "or") && ends(sentence[i - 1], /,$/));
  if (last === -1 || sentence.length - last - 1 > 5 || sentence.length - last - 1 < 1) return null;
  const items: Token[][] = [sentence.slice(last + 1)];
  let end = last;
  for (let i = last - 1; i > 0; i--) {
    if (!ends(sentence[i - 1], /,$/)) continue;
    if (end - i > 4) break;
    items.unshift(sentence.slice(i, end));
    end = i;
  }
  // The first item is still joined to the words that lead up to it.
  const lead = sentence.slice(0, end);
  const split = lead.findLastIndex((w) => ["a", "an", "the", "some", "your", "my", "our"].includes(w.bare));
  const from = split > 0 && lead.length - split <= 4 ? split : lead.length - 1;
  if (from < 1 || !lead.slice(from).some(isContent)) return null;
  items.unshift(lead.slice(from));
  if (items.length < 3 || items.some((item) => !item.some(isContent))) return null;
  return { score: 8, beat: { type: "checklist", anchorWord: items[0][0].index, durationSeconds: Math.min(7, 2.6 + items.length * 0.9), placement: "right", props: { title: say(withoutLeadIn(lead.slice(0, from)).slice(-5)), items: items.slice(0, 6).map((item) => say(item)), mark: "dot" } } };
}

/** "It's a frame, not an iframe." */
function opposites(sentence: Token[]): Omit<Idea, "sentence"> | null {
  const article = (word?: Token) => word && ["a", "an", "the"].includes(word.bare);
  for (let i = 1; i < sentence.length - 1; i++) {
    const versus = sentence[i].bare === "versus" || sentence[i].bare === "vs";
    const against = sentence[i].bare === "not" && (ends(sentence[i - 1], /,$/) || sentence[i - 1].bare === "and");
    if (!versus && !against) continue;
    const left = sentence[sentence[i - 1].bare === "and" ? i - 2 : i - 1];
    const right = sentence[article(sentence[i + 1]) ? i + 2 : i + 1];
    if (!left || !right || !isContent(left) || !isContent(right) || left.bare === right.bare) continue;
    return { score: 7, beat: { type: "versus", anchorWord: left.index, durationSeconds: 3.6, placement: "center", props: { left: clean(left.text), right: clean(right.text) } } };
  }
  return null;
}

/** "A cookie is a small piece of data…", for a term the talk keeps coming back to. */
function meaning(sentence: Token[], common: (word: string) => boolean): Omit<Idea, "sentence"> | null {
  const words = withoutLeadIn(sentence);
  const start = ["a", "an", "the"].includes(words[0]?.bare) ? 1 : 0;
  const verb = words.findIndex((w, i) => i > start && i <= start + 3 && (w.bare === "means" || (["is", "are"].includes(w.bare) && ["a", "an", "the", "when", "where", "how"].includes(words[i + 1]?.bare))));
  if (verb === -1) return null;
  const term = words.slice(start, verb);
  const rest = words.slice(verb + 1);
  if (!term.every(isContent) || !common(term.at(-1)!.bare) || rest.length < 4 || rest.length > 18) return null;
  return { score: 7, beat: { type: "definition", anchorWord: term[0].index, durationSeconds: Math.min(6.5, 3 + rest.length * 0.22), placement: "right", props: { term: say(term), meaning: `${say(rest)}.` } } };
}

/* ------------------------------------------------------------------ */
/* Lines worth reading                                                  */
/* ------------------------------------------------------------------ */

const strength = (words: Token[]) => words.map((w) => STRONG[w.bare] ?? 0).sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b, 0);
/** The word that carries a line: the strongest one, or the longest that means something. */
function accentOf(words: Token[]): string | undefined {
  const best = words.filter(isContent).concat(words.filter((w) => STRONG[w.bare])).sort((a, b) => (STRONG[b.bare] ?? 0) * 4 + b.bare.length - ((STRONG[a.bare] ?? 0) * 4 + a.bare.length))[0];
  return best ? clean(best.text) : undefined;
}

function lines(sentence: Token[]): Omit<Idea, "sentence">[] {
  const question = ends(sentence.at(-1)!, /\?$/);
  const parts = sentence.length <= 13 ? [withoutLeadIn(sentence)] : clausesOf(sentence);
  return parts.flatMap((words): Omit<Idea, "sentence">[] => {
    const spoken = words.map((w) => w.bare).join(" ");
    const content = words.filter(isContent).length;
    if (words.length < 3 || words.length > 13 || content < 1 || HEDGES.test(spoken)) return [];
    // "It" and "they" need the sentence before to mean anything.
    const dangling = ["it", "it's", "that", "that's", "they", "he", "she", "this", "these", "which", "and", "or", "to", "of"].includes(words[0].bare) ? 1.5 : 0;
    const asks = question && words === parts.at(-1) && ["what", "why", "how", "who", "when", "where", "do", "did", "is", "are", "can", "would", "was"].includes(words[0].bare);
    const score = strength(words) + (asks ? 3.5 : 0) + Math.min(2, content * 0.5) - dangling;
    const accent = accentOf(words);
    const long = Math.max(3, 1.4 + words.length * 0.28);
    // A few words float over the picture. A whole sentence gets the frame, if it earns it.
    if (words.length <= 6) return [{ score, beat: { type: "key_phrase", anchorWord: words[0].index, durationSeconds: long, placement: "center", props: { text: say(words) + (asks ? "?" : ""), highlight: accent } } }];
    return score < 3 ? [] : [{ score: score + 0.5, beat: { type: "kinetic_quote", anchorWord: words[0].index, durationSeconds: Math.min(4.6, long), placement: "center", props: { quote: say(words) + (asks ? "?" : ""), accentWord: accent } } }];
  });
}

/* ------------------------------------------------------------------ */
/* Choosing                                                             */
/* ------------------------------------------------------------------ */

export function directWithRules(transcript: TranscriptWord[], title = "Untitled edit", density: Brief["density"] = "balanced"): AiEditPlan {
  const sentences = toSentences(transcript);
  if (sentences.length === 0) return { title, beats: [] };
  const counts = new Map<string, number>();
  for (const word of sentences.flat()) counts.set(word.bare, (counts.get(word.bare) ?? 0) + 1);
  const common = (word: string) => [word, `${word}s`, word.replace(/s$/, "")].some((form) => (counts.get(form) ?? 0) >= 2);
  const at = (index: number) => transcript[index].start;
  const seconds = transcript.at(-1)!.end - transcript[0].start;

  const ideas: Idea[] = [];
  const named = new Set<string>();
  for (let s = 0; s < sentences.length; s++) {
    const told = steps(sentences, s);
    if (told) {
      ideas.push({ ...told.idea, sentence: s });
      s += told.length - 1;
      continue;
    }
    const sentence = sentences[s];
    const person = introduction(sentence);
    if (person && person.beat.type === "lower_third" && !named.has(person.beat.props.heading)) {
      named.add(person.beat.props.heading);
      ideas.push({ ...person, sentence: s });
    }
    for (const idea of [numbers(sentence), list(sentence), opposites(sentence), meaning(sentence, common), ...lines(sentence)]) if (idea) ideas.push({ ...idea, sentence: s });
  }

  // Strongest first, each with room around it. Weak lines only fill a stretch where nothing else happens.
  const pace = PACE[density];
  const chosen: Idea[] = [];
  const limits: Partial<Record<Graphic["type"], number>> = { kinetic_quote: Math.max(1, Math.round(seconds / pace.quote)), versus: Math.max(1, Math.round(seconds / 60)), key_phrase: Math.max(1, Math.round(seconds / (pace.every * 1.6))) };
  for (const idea of ideas.toSorted((a, b) => b.score - a.score || a.beat.anchorWord - b.beat.anchorWord)) {
    const { type, anchorWord, durationSeconds } = idea.beat;
    if (chosen.filter((c) => c.beat.type === type).length >= (limits[type] ?? Infinity)) continue;
    const room = idea.score >= 3 ? pace.every : pace.every * 1.5;
    const clear = chosen.every(({ beat }) => {
      const apart = at(anchorWord) - at(beat.anchorWord);
      return apart > 0 ? apart >= Math.max(room, beat.durationSeconds + 4.4) : -apart >= Math.max(room, durationSeconds + 4.4);
    });
    if (clear && idea.score >= 1) chosen.push(idea);
  }
  chosen.sort((a, b) => a.beat.anchorWord - b.beat.anchorWord);
  let left = false;
  const graphics = chosen.map(({ beat }): Graphic => {
    if (beat.placement !== "right") return beat;
    left = !left;
    return { ...beat, placement: left ? "right" : "left" };
  });

  // The camera leans in on numbers, strong lines and one-word answers.
  const covered = new Set(chosen.filter((c) => c.beat.type === "kinetic_quote").map((c) => c.sentence));
  const withNumbers = new Set(chosen.filter((c) => c.score >= 6).map((c) => c.sentence));
  let lastZoom = -Infinity;
  const zooms = sentences.flatMap((sentence, s): AiBeat[] => {
    const short = sentence.length <= 3 && s > 0 && !ends(sentence.at(-1)!, /\?$/);
    const strong = strength(sentence) >= 3;
    if (covered.has(s) || !(short || strong || withNumbers.has(s)) || at(sentence[0].index) - lastZoom < pace.every * 0.8) return [];
    lastZoom = at(sentence[0].index);
    return [{ type: "punch_zoom", anchorWord: sentence[0].index, endWord: sentence.at(-1)!.index, scale: short ? 1.2 : 1.1 }];
  });

  // A new chapter starts after the longest pauses.
  const pauses = sentences
    .slice(1)
    .map((sentence, i) => ({ index: sentence[0].index, start: at(sentence[0].index), gap: at(sentence[0].index) - transcript[sentences[i].at(-1)!.index].end }))
    .filter((pause) => pause.gap > 0.45)
    .sort((a, b) => b.gap - a.gap);
  const chapters: typeof pauses = [];
  const most = Math.min(8, Math.max(1, Math.round(seconds / 24)));
  for (const pause of pauses) if (chapters.length < most && chapters.every((c) => Math.abs(c.start - pause.start) > 12)) chapters.push(pause);

  const beats: AiBeat[] = [...graphics, ...zooms, ...chapters.map((c): AiBeat => ({ type: "transition", anchorWord: c.index }))];
  return { title, beats: beats.sort((a, b) => a.anchorWord - b.anchorWord) };
}
