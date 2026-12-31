import type { TranscriptWord } from "../../types/timeline";
import { HEDGES, STOP_WORDS, STRONG } from "../director/rules";

/**
 * Finds the parts of a long talk that are worth keeping when it has to become a short one. It
 * reads the way an editor listens: where one thought ends and the next begins, which of them
 * say something particular, which can stand alone, and which are only the way people talk.
 *
 * Nothing here cuts anything. It returns stretches of the recording with a score and a reason,
 * and the ones that together come closest to the length that was asked for.
 */

export interface Sentence {
  /** First and last word, as indexes into the transcript. */
  from: number;
  to: number;
  /** Seconds. */
  start: number;
  end: number;
  text: string;
  speaker?: number;
  /** Words that carry meaning, without endings. */
  terms: string[];
}
export interface Moment {
  id: string;
  from: number;
  to: number;
  start: number;
  end: number;
  /** Seconds it takes in the finished cut, without the long pauses. */
  seconds: number;
  /** From 0 to 1, against the best one of this talk. */
  score: number;
  /** A few words for what it is about. */
  title: string;
  /** Why it was picked, in plain words. */
  why: string;
  /** What is said, to read before deciding. */
  text: string;
}
export interface Selection {
  moments: Moment[];
  /** Ids of the ones that make the cut. */
  picked: string[];
  /** The line to open with, if one is strong enough to stand alone. */
  hook: { from: number; to: number; start: number; end: number; text: string } | null;
}

const bare = (word: string) => word.toLowerCase().replace(/^[^\p{L}\p{N}$€£₹]+|[^\p{L}\p{N}%]+$/gu, "");
/** Close enough to a word's stem to see that "payments" and "payment" are the same thing. */
const stem = (word: string) => (word.length > 4 ? word.replace(/(?:ies)$/, "y").replace(/(?:'s|’s|ing|ed|es|s|ly)$/, "") : word);
const isTerm = (word: string) => word.length > 2 && !STOP_WORDS.has(word) && !/^\d+$/.test(word);

const PAUSE_ENDS_SENTENCE = 1.6;
export function sentencesOf(words: TranscriptWord[]): Sentence[] {
  const sentences: Sentence[] = [];
  let open: number[] = [];
  const close = () => {
    if (open.length === 0) return;
    const spoken = open.map((i) => words[i]);
    sentences.push({ from: open[0], to: open.at(-1)!, start: spoken[0].start, end: spoken.at(-1)!.end, text: spoken.map((w) => w.word).join(" "), speaker: spoken[0].speaker, terms: spoken.map((w) => bare(w.word)).filter(isTerm).map(stem) });
    open = [];
  };
  words.forEach((word, i) => {
    if (word.isFiller) return;
    const before = open.length > 0 ? words[open.at(-1)!] : undefined;
    if (before && (before.speaker !== word.speaker || word.start - before.end > PAUSE_ENDS_SENTENCE)) close();
    open.push(i);
    if (/[.?!…]["”’)]*$/.test(word.word) && !/^(mr|mrs|ms|dr|vs|e\.g|i\.e)\.$/i.test(word.word)) close();
  });
  close();
  return sentences;
}

/* ------------------------------------------------------------------ */
/* Thoughts                                                            */
/* ------------------------------------------------------------------ */

const NEW_THOUGHT = /^(so|now|okay|ok|alright|anyway|next|then again|another|the other|the second|the third|finally|let's|let’s|here's|here’s|what about|speaking of|imagine|for example|one thing|you know what)\b/i;
const QUESTION = /\?["”’)]*$/;
/** A question put in full, which makes a good title. "You did that, right?" does not. */
const ASKS = /^((so|and|but|well|okay|now),?\s+)?(how|what|why|when|where|who|which|is|are|was|were|do|does|did|can|could|should|would|will|has|have)\b/i;
/** Leans on something said before, so it cannot be the first thing anyone hears. */
const LEANS = /^(and|but|because|which|that|that's|that’s|it|it's|it’s|he|she|they|they're|they’re|this|these|those|also|or|like|yeah|yes|no|right|exactly|sure|totally|absolutely|mm|mhm|uh|oh)\b/i;
const HOUSEKEEPING = /\b(subscribe|sponsor(ed|s)?|this episode|welcome (back )?to|thanks? (you )?(so much )?for (watching|listening|joining|having|coming)|link in|description below|like and|leave a comment|patreon|promo code|quick break|before we (start|begin)|my name is)\b/i;
const PARTICULAR = /[$€£₹]\s?\d|\b\d[\d,.]*\s?(%|percent|million|billion|thousand|crore|lakh|years?|months?|days?|hours?|minutes?|people|times|x)\b|\b(19|20)\d\d\b/gi;

type Vector = Map<string, number>;
const cosine = (a: Vector, b: Vector): number => {
  let [dot, na, nb] = [0, 0, 0];
  for (const [term, x] of a) { na += x * x; dot += x * (b.get(term) ?? 0); }
  for (const x of b.values()) nb += x * x;
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
};
function weigh(groups: string[][]): { vectors: Vector[]; rarity: Map<string, number> } {
  const seen = new Map<string, number>();
  for (const terms of groups) for (const term of new Set(terms)) seen.set(term, (seen.get(term) ?? 0) + 1);
  const rarity = new Map([...seen].map(([term, n]) => [term, Math.log(1 + groups.length / n)]));
  const vectors = groups.map((terms) => {
    const vector: Vector = new Map();
    for (const term of terms) vector.set(term, (vector.get(term) ?? 0) + 1);
    for (const [term, n] of vector) vector.set(term, (1 + Math.log(n)) * rarity.get(term)!);
    return vector;
  });
  return { vectors, rarity };
}
const sum = (vectors: Vector[]): Vector => {
  const total: Vector = new Map();
  for (const vector of vectors) for (const [term, x] of vector) total.set(term, (total.get(term) ?? 0) + x);
  return total;
};

/** How far a thought reaches, in seconds. Shorter is a remark, longer is two thoughts. */
const USUAL = 30;
const MOST = 85;
const AROUND = 5;

/** "Yeah. Right. Sure." says that someone is listening, and nothing else. */
const isNod = (s: Sentence) => s.terms.length === 0 || (s.to - s.from < 3 && LEANS.test(s.text));
/** A thought without the nods around it, as long as most of it is left. */
function withoutNods(sentences: Sentence[], [a, b]: [number, number]): [number, number] {
  let [from, to] = [a, b];
  while (from < to && isNod(sentences[from])) from += 1;
  while (to > from && isNod(sentences[to])) to -= 1;
  return sentences[to].end - sentences[from].start > (sentences[b].end - sentences[a].start) * 0.5 ? [from, to] : [a, b];
}

/** Groups sentences into thoughts, by looking for the best places for one to end. */
function thoughts(sentences: Sentence[], vectors: Vector[]): [from: number, to: number][] {
  const n = sentences.length;
  // How much of a break there is before each sentence.
  const gap = sentences.map((s, i) => {
    if (i === 0) return 1;
    const before = sentences[i - 1];
    const kin = cosine(sum(vectors.slice(Math.max(0, i - AROUND), i)), sum(vectors.slice(i, i + AROUND)));
    const quiet = Math.min(1, Math.max(0, s.start - before.end - 0.25) / 1.4);
    const turn = s.speaker !== before.speaker ? 0.3 : 0;
    const asks = QUESTION.test(s.text) && s.terms.length > 1 ? 0.45 : 0;
    const answers = QUESTION.test(before.text) ? -0.9 : 0;
    return (1 - kin) * 0.9 + quiet * 0.55 + turn + asks + answers + (NEW_THOUGHT.test(s.text) ? 0.4 : 0) - (LEANS.test(s.text) ? 0.35 : 0);
  });
  // Thanks and sponsors never belong to the thought next to them, however short they are.
  const chore = sentences.map((s) => HOUSEKEEPING.test(s.text));
  const apart = chore.map((is, i) => i > 0 && is !== chore[i - 1]);
  /** The best way to divide the talk when every new thought has a price, worked out from the start. */
  const divide = (price: number): [number, number][] => {
    const best = [0];
    const from = [0];
    for (let end = 1; end <= n; end++) {
      best[end] = -Infinity;
      for (let start = end - 1; start >= 0; start--) {
        const seconds = Math.max(1, sentences[end - 1].end - sentences[start].start);
        if (seconds > MOST && start < end - 1) break;
        const value = best[start] + gap[start] - (apart[start] ? 0 : price) - Math.log(seconds / USUAL) ** 2 * 0.35;
        if (value > best[end]) [best[end], from[end]] = [value, start];
        if (apart[start]) break;
      }
    }
    const cuts: [number, number][] = [];
    for (let end = n; end > 0; end = from[end]) cuts.unshift([from[end], end - 1]);
    return cuts;
  };
  // Fast talkers and slow ones leave different marks, so the price is set until thoughts are as long as they usually are.
  const wanted = Math.max(1, (sentences[n - 1].end - sentences[0].start) / USUAL);
  let [low, high] = [-1, 4];
  let cuts = divide(low);
  for (let step = 0; step < 12; step++) {
    const middle = (low + high) / 2;
    cuts = divide(middle);
    if (cuts.length > wanted) low = middle;
    else high = middle;
  }
  return cuts.map((cut) => withoutNods(sentences, cut));
}

/* ------------------------------------------------------------------ */
/* Worth                                                               */
/* ------------------------------------------------------------------ */

const strength = (text: string) => text.toLowerCase().split(/\s+/).reduce((total, word) => total + (STRONG[bare(word)] ?? 0), 0);
const TELLING = /\b(the (real |big |whole |only )?(reason|problem|point|truth|trick|difference|mistake|lesson|rule)|(it )?turns out|i realis\w+|i realiz\w+|(i|we) learned|nobody|for the first time|the first time|what (most )?people|imagine|in fact|the biggest|the hardest|the worst|the best|the moment|changed everything|back then|that\W?s why|which means)\b/gi;
const STORY = /\b(i was|we were|i remember|one day|years ago|when i|when we|i had|we had|i told|he said|she said|they said|happened)\b/gi;
const count = (text: string, what: RegExp) => (text.match(what) ?? []).length;

/** Words that say nothing about a subject, however rare they are. */
const NO_TITLE = new Set("anyway never mind actually almost want sure change cool let's let’s even because didn didn't didn’t oh okay notes nice already different basically literally quite pretty lot whole bit stuff start started starting able mean happen happened happening might maybe probably always every everything anything something someone people person guess kind sort couple exactly absolutely interesting great good bad new old little big first second last next time times day days year years back away around again another without within across between before after while whether though although until since still though thank thanks please hello yo wow yep nope sorry hey well many much few several enough else ever yet too either neither both each such same own used using use call called tell told asked ask put came come take took given give gave seen saw found find felt feel left leave made makes making doing done being having got getting gone going keep kept try tried trying talk talking talked add adding added remove work works working point points way ways example case cases reason problem".split(" "));
/** Talkers start again in the middle of a line. "Was the was the idea" becomes "Was the idea". */
const withoutRestarts = (text: string): string => {
  const said = text.split(" ");
  for (let size = 3; size >= 1; size--) {
    for (let i = 0; i + size * 2 <= said.length; i++) {
      const same = said.slice(i, i + size).every((word, k) => bare(word) !== "" && bare(word) === bare(said[i + size + k]));
      if (same) said.splice(i--, size);
    }
  }
  return said.join(" ");
};
const upperFirst = (text: string) => text.replace(/^./, (c) => c.toUpperCase());

/** How often every pair and triple of words is said. What comes up again is a name for something. */
function phrasesOf(words: TranscriptWord[]): Map<string, number> {
  const keys = words.filter((w) => !w.isFiller).map((w) => stem(bare(w.word)));
  const seen = new Map<string, number>();
  for (let i = 0; i < keys.length; i++) for (const size of [2, 3]) if (i + size <= keys.length) seen.set(keys.slice(i, i + size).join(" "), (seen.get(keys.slice(i, i + size).join(" ")) ?? 0) + 1);
  return seen;
}

/** Two or three words that say what a thought is about: the ones it uses most that others use least. */
function titleOf(sentences: Sentence[], words: TranscriptWord[], rarity: Map<string, number>, repeated: Map<string, number>): string {
  const names = (key: string) => isTerm(key) && key.length > 3 && !NO_TITLE.has(key) && !/n['’]t$|['’](s|re|ve|ll|d)$/.test(key);
  const asked = sentences.slice(0, 3).find((s) => {
    const length = withoutRestarts(s.text).split(" ").length;
    return QUESTION.test(s.text) && s.terms.filter((t) => !NO_TITLE.has(t)).length > 1 && length >= 4 && length < 11 && ASKS.test(s.text);
  });
  if (asked) return upperFirst(withoutRestarts(asked.text).replace(/^(so|and|but|well|okay|now),?\s+/i, "").replace(/,\s*\p{Lu}\p{L}+\?$/u, "?"));
  const phrases = new Map<string, { score: number; times: number; text: string }>();
  for (const s of sentences) {
    const spoken = words.slice(s.from, s.to + 1).filter((w) => !w.isFiller).map((w) => ({ raw: w.word.replace(/^["“(]+|[.,;:!?"”)]+$/g, ""), ends: /[.,;:!?]$/.test(w.word), key: bare(w.word) }));
    for (let i = 0; i < spoken.length; i++) {
      for (let length = 1; length <= 3 && i + length <= spoken.length; length++) {
        const run = spoken.slice(i, i + length);
        if (run.slice(0, -1).some((w) => w.ends) || !run.every((w) => names(w.key)) || new Set(run.map((w) => w.key)).size < length) continue;
        const key = run.map((w) => stem(w.key)).join(" ");
        const rare = run.reduce((total, w) => total + (rarity.get(stem(w.key)) ?? 0), 0) / length;
        const isName = run.every((w, k) => /\p{Lu}/u.test(w.raw.slice(k + i > 0 ? 0 : 1)));
        // Two words that are said together again and again are a term. Two that met by chance are not.
        const together = length === 1 ? 1 : (repeated.get(key) ?? 0) > 1 ? 1.7 : 0.55;
        const known = phrases.get(key);
        const times = (known?.times ?? 0) + 1;
        phrases.set(key, { times, score: rare * times ** 0.8 * together * (isName ? 1.35 : 1), text: known?.text ?? run.map((w) => w.raw).join(" ") });
      }
    }
  }
  const best = [...phrases.values()].sort((x, y) => y.score - x.score)[0];
  return best ? upperFirst(best.text) : "Untitled part";
}

/** A pause longer than this is cut out of the video, a shorter one stays. */
const PAUSE_KEPT = 0.45;
/** Air left at both ends of a part. */
const AIR = 0.4;
/** How long some sentences in a row will be in the finished cut. */
export const lengthOf = (sentences: Sentence[]): number =>
  sentences.reduce((total, s, i) => total + s.end - s.start + (i > 0 ? Math.min(PAUSE_KEPT, Math.max(0, s.start - sentences[i - 1].end)) : 0), AIR);

export interface FindOptions {
  /** Length of the finished cut, in seconds. */
  seconds: number;
  /** Loudness of the recording, 30 values a second from 0 to 1. Someone who leans in is heard. */
  levels?: ArrayLike<number>;
}

export function findHighlights(words: TranscriptWord[], { seconds, levels }: FindOptions): Selection {
  const sentences = sentencesOf(words);
  if (sentences.length === 0) return { moments: [], picked: [], hook: null };
  const { vectors, rarity } = weigh(sentences.map((s) => s.terms));
  const groups = thoughts(sentences, vectors);
  const { vectors: wholes } = weigh(groups.map(([a, b]) => sentences.slice(a, b + 1).flatMap((s) => s.terms)));
  const middle = sum(wholes);
  const loud = (from: number, to: number) => {
    if (!levels || levels.length === 0) return 0;
    let total = 0;
    const [a, b] = [Math.floor(from * 30), Math.min(levels.length, Math.ceil(to * 30))];
    for (let i = a; i < b; i++) total += levels[i];
    return total / Math.max(1, b - a);
  };
  const typical = levels ? loud(0, words.at(-1)!.end) : 0;
  const repeated = phrasesOf(words);

  const rated = groups.map(([a, b], g) => {
    const own = sentences.slice(a, b + 1);
    const text = own.map((s) => s.text).join(" ");
    const spoken = own.reduce((total, s) => total + s.to - s.from + 1, 0);
    const length = lengthOf(own);
    const per = 100 / Math.max(60, spoken);
    const particular = Math.min(3, count(text, PARTICULAR)) + Math.min(3, count(text, /(?<=[a-z,] )\p{Lu}[\p{L}]+/gu) * 0.5);
    const telling = Math.min(4, count(text, TELLING));
    const story = Math.min(3, count(text, STORY));
    const asks = own.some((s, i) => QUESTION.test(s.text) && i < own.length - 1 && s.terms.length > 1);
    const empty = own.filter((s) => s.terms.length < 2).length / own.length;
    const energy = typical > 0 ? Math.min(0.5, Math.max(-0.5, loud(own[0].start, own.at(-1)!.end) / typical - 1)) : 0;
    const parts: [score: number, why: string][] = [
      [cosine(wholes[g], middle) * 2.6, "It is what the talk is about"],
      [particular * per * 0.42, "It has numbers and names"],
      [telling * per * 0.5 + strength(text) * per * 0.12, "It makes a clear claim"],
      [story * per * 0.36, "It tells what happened"],
      [asks ? 0.55 : 0, "It asks something and answers it"],
      [energy * 0.9, "It is said with energy"],
    ];
    const penalty = empty * 1.5 + (HOUSEKEEPING.test(text) ? 2.2 : 0) + (LEANS.test(own[0].text) ? 0.4 : 0) + (HEDGES.test(text.toLowerCase()) ? 0.2 : 0) + (length < 8 ? 0.8 : 0);
    const score = parts.reduce((total, [value]) => total + value, 0) - penalty;
    return { a, b, own, text, length, score, why: parts.reduce((best, part) => (part[0] > best[0] ? part : best))[1], vector: wholes[g] };
  });
  const [low, high] = [Math.min(...rated.map((r) => r.score)), Math.max(...rated.map((r) => r.score))];

  const moments = rated.map((r, i): Moment => ({
    id: `m${i + 1}`,
    from: r.own[0].from,
    to: r.own.at(-1)!.to,
    start: r.own[0].start,
    end: r.own.at(-1)!.end,
    seconds: r.length,
    score: high > low ? (r.score - low) / (high - low) : 1,
    title: titleOf(r.own, words, rarity, repeated),
    why: r.why,
    text: r.text,
  }));

  const picked = choose(moments, wholes, seconds);
  return { moments, picked: picked.map((i) => moments[i].id), hook: hookFrom(sentences, moments, picked) };
}

/** Takes the best thought again and again, and each time prefers one that says something the others do not. */
export function choose(moments: Pick<Moment, "seconds" | "score">[], vectors: Vector[], seconds: number): number[] {
  const picked: number[] = [];
  let left = seconds;
  const open = new Set(moments.map((_, i) => i));
  while (left > 6 && open.size > 0) {
    let best: { i: number; value: number } | null = null;
    for (const i of open) {
      const { seconds: length, score } = moments[i];
      if (length > left + seconds * 0.05) continue;
      const alike = Math.max(0, ...picked.map((k) => cosine(vectors[i], vectors[k])));
      // A thought right after one that is in already needs no jump.
      const flows = picked.includes(i - 1) || picked.includes(i + 1) ? 0.1 : 0;
      const value = score - alike * 0.4 + flows;
      if (!best || value > best.value) best = { i, value };
    }
    if (!best) break;
    picked.push(best.i);
    open.delete(best.i);
    left -= moments[best.i].seconds;
  }
  return picked.sort((a, b) => a - b);
}

const HOOK_LEAST = 2.4;
const HOOK_MOST = 11;
/** One line from what was picked that makes someone want to hear the rest, and does not need it to be understood. */
function strongest(sentences: Sentence[]): { line: NonNullable<Selection["hook"]>; value: number } | null {
  let best: { s: Sentence; value: number } | null = null;
  for (const s of sentences) {
    const seconds = s.end - s.start;
    const length = s.to - s.from + 1;
    if (seconds < HOOK_LEAST || seconds > HOOK_MOST || length < 7 || LEANS.test(s.text) || HOUSEKEEPING.test(s.text) || HEDGES.test(s.text.toLowerCase())) continue;
    const value = strength(s.text) * 0.5 + count(s.text, TELLING) * 1.1 + count(s.text, PARTICULAR) * 0.7 + (QUESTION.test(s.text) ? 0.6 : 0) + Math.min(5, s.terms.length) * 0.16 - Math.abs(seconds - 5.5) * 0.09;
    if (!best || value > best.value) best = { s, value };
  }
  return best && { line: { from: best.s.from, to: best.s.to, start: best.s.start, end: best.s.end, text: best.s.text }, value: best.value };
}
function hookFrom(sentences: Sentence[], moments: Moment[], picked: number[]): Selection["hook"] {
  if (picked.length < 2) return null;
  const best = strongest(sentences.filter((s) => picked.slice(1).some((i) => s.from >= moments[i].from && s.to <= moments[i].to)));
  return best && best.value > 1.4 ? best.line : null;
}
/** The line to open with when someone asks for one. The best there is, even in a talk where none would be chosen unasked. */
export const bestLine = (words: TranscriptWord[]): Selection["hook"] => strongest(sentencesOf(words).slice(1))?.line ?? null;
