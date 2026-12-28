import type { TranscriptWord } from "../types/timeline";

/**
 * Writes spoken numbers as digits: "sixty eight percent" becomes "68%", "nineteen ninety
 * three" becomes "1993". Charts and stats are found by their digits, and captions read better.
 * Words that are already digits pass through untouched.
 */
const UNITS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };

const bare = (word: string) => word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
const tail = (word: string) => /[.,?!;:]+$/.exec(word)?.[0] ?? "";
const isNumber = (word: string) => word in UNITS || word in TENS || word in SCALES || word === "hundred";

/** Value of a run of number words, or null when they do not add up to one number. */
function valueOf(words: string[]): number | null {
  const pair = (list: string[]): number | null => {
    if (list.length === 1) return UNITS[list[0]] ?? TENS[list[0]] ?? null;
    if (list.length === 2 && list[0] in TENS && UNITS[list[1]] > 0 && UNITS[list[1]] < 10) return TENS[list[0]] + UNITS[list[1]];
    return null;
  };
  // Years are said as two pairs: nineteen | ninety three, twenty | twenty six.
  if (words.length >= 2 && words.length <= 4 && words.every((w) => w in UNITS || w in TENS)) {
    for (let cut = 1; cut < words.length; cut++) {
      const [century, rest] = [pair(words.slice(0, cut)), pair(words.slice(cut))];
      if (century !== null && rest !== null && century >= 13 && century <= 20 && rest >= 10) return century * 100 + rest;
    }
  }
  let total = 0;
  let group = 0;
  let last = Infinity;
  for (const word of words) {
    if (word in SCALES) {
      if (group === 0 || SCALES[word] >= last) return null;
      total += group * SCALES[word];
      last = SCALES[word];
      group = 0;
    } else if (word === "hundred") {
      if (group < 1 || group > 9) return null;
      group *= 100;
    } else if (word in TENS) {
      if (group % 100 !== 0) return null;
      group += TENS[word];
    } else {
      const unit = UNITS[word];
      if (group % 10 !== 0 || (group % 100 !== 0 && unit > 9) || (group > 0 && unit === 0)) return null;
      group += unit;
    }
  }
  return total + group;
}

/** Nobody reads "15,000,000" at a glance. Round millions keep their name: "15 million", "1.2 billion". */
function named(value: number): [digits: string, scale: string] | null {
  const scale = (["trillion", "billion", "million"] as const).find((name) => value >= SCALES[name]);
  if (!scale) return null;
  const share = value / SCALES[scale];
  return Number.isInteger(Math.round(share * 1e6) / 1e5) ? [String(share), scale] : null;
}

export function spokenNumbers(words: TranscriptWord[]): TranscriptWord[] {
  const result: TranscriptWord[] = [];
  for (let i = 0; i < words.length; ) {
    // "twenty-three" arrives as one word but is said as two.
    const parts = (word: string) => bare(word).split("-");
    if (!parts(words[i].word).every(isNumber)) {
      result.push(words[i++]);
      continue;
    }
    let end = i;
    const run: string[] = [];
    while (end < words.length) {
      const next = parts(words[end].word);
      const joined = next.length === 1 && next[0] === "and" && run.some((w) => w === "hundred" || w in SCALES) && end + 1 < words.length && parts(words[end + 1].word).every(isNumber);
      if (!joined && !next.every(isNumber)) break;
      if (!joined) run.push(...next);
      end += 1;
      if (tail(words[end - 1].word)) break;
    }
    // Longest start that makes a number. "one two three" is a count, and stays as words.
    let taken = 0;
    let value: number | null = null;
    for (let stop = end; stop > i && value === null; stop--) {
      value = valueOf(words.slice(i, stop).flatMap((w) => parts(w.word)).filter((w) => w !== "and"));
      taken = stop - i;
    }
    // Small numbers on their own read better as words: "one of them", "two people".
    if (value === null || (value < 10 && !/^(percent|dollars?|euros?|pounds?|%)/.test(bare(words[i + taken]?.word ?? "")))) {
      result.push(words[i++]);
      continue;
    }
    const last = words[i + taken - 1];
    const unit = bare(words[i + taken]?.word ?? "");
    const year = value >= 1300 && value <= 2099 && taken >= 2 && !words.slice(i, i + taken).some((w) => /thousand|hundred/i.test(w.word));
    const round = named(value);
    if (round && unit !== "percent") {
      // Two words again, each on screen while its part is said.
      const middle = words.slice(i + 1, i + taken).find((w) => bare(w.word) in SCALES)?.start ?? (words[i].start + last.end) / 2;
      result.push({ ...words[i], word: round[0], end: middle }, { ...last, word: round[1] + tail(last.word), start: middle });
      i += taken;
      continue;
    }
    const digits = year ? String(value) : value.toLocaleString("en-US");
    if (unit === "percent") {
      const after = words[i + taken];
      result.push({ ...words[i], word: `${digits}%${tail(after.word)}`, end: after.end });
      i += taken + 1;
      continue;
    }
    result.push({ ...words[i], word: digits + tail(last.word), end: last.end });
    i += taken;
  }
  return result;
}
