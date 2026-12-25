import type { AiBeat, AiEditPlan, Placement, TranscriptWord } from "../../types/timeline";

/**
 * Director used when no model is configured. It finds moments with patterns instead of
 * judgement, and like the model it only repeats figures and names that were spoken.
 */
interface Sentence {
  first: number;
  words: { text: string; index: number }[];
}

const bare = (text: string) => text.toLowerCase().replace(/^[^\p{L}\p{N}$€£]+|[^\p{L}\p{N}%]+$/gu, "");
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const STOP_WORDS = new Set("a an and are as at be but by for from had has have i in is it its of on or our so than that the their them they this to was we were which who will with you your".split(" "));
const ORDINALS = [["first", "one", "1"], ["second", "two", "2"], ["third", "three", "3"], ["fourth", "four", "4"], ["fifth", "five", "5"]];
const SCALE: Record<string, string> = { thousand: "K", million: "M", billion: "B", k: "K", m: "M", b: "B" };
const UNITS: Record<string, string> = { minutes: " min", minute: " min", hours: " hrs", hour: " hr", days: " days", weeks: " wks", months: " mo", years: " yrs", percent: "%", x: "x", times: "x" };

function toSentences(transcript: TranscriptWord[]): Sentence[] {
  const sentences: Sentence[] = [];
  let open = false;
  transcript.forEach((word, index) => {
    if (word.isFiller) return;
    if (!open) sentences.push({ first: index, words: [] });
    sentences.at(-1)!.words.push({ text: word.word, index });
    open = !/[.?!]$/.test(word.word);
  });
  return sentences;
}

interface Figure {
  value: number;
  prefix?: string;
  suffix?: string;
  /** Position inside the sentence and how many words the figure takes. */
  at: number;
  length: number;
  index: number;
}

function figuresIn(sentence: Sentence): Figure[] {
  const figures: Figure[] = [];
  sentence.words.forEach(({ text, index }, at) => {
    const match = bare(text).match(/^([$€£]?)(\d[\d,]*(?:\.\d+)?)([kmbx%]?)$/);
    if (!match) return;
    const value = Number(match[2].replaceAll(",", ""));
    if (!Number.isFinite(value)) return;
    const next = bare(sentence.words[at + 1]?.text ?? "");
    const scale = SCALE[match[3]] ?? SCALE[next];
    const unit = match[3] === "%" || match[3] === "x" ? match[3] : UNITS[next];
    figures.push({
      value,
      prefix: match[1] || undefined,
      suffix: scale ?? unit,
      at,
      length: !match[3] && (SCALE[next] || UNITS[next]) ? 2 : 1,
      index,
    });
  });
  // A lone "2" or a year is rarely the point of a sentence.
  return figures.filter((f) => f.prefix || f.suffix || (f.value >= 10 && !(f.value >= 1900 && f.value <= 2100)));
}

const phrase = (words: Sentence["words"], max: number) =>
  capitalise(words.slice(0, max).map((w) => w.text).join(" ").replace(/[.,;:!?]+$/, ""));

/** Words after a figure usually say what it measures; otherwise use the ones before it. */
function labelFor(sentence: Sentence, figure: Figure): string {
  const after = sentence.words.slice(figure.at + figure.length);
  const before = sentence.words.slice(0, figure.at);
  const cleaned = after.length >= 2 ? after.slice(["of", "in"].includes(bare(after[0].text)) ? 1 : 0) : before;
  return phrase(cleaned.length > 0 ? cleaned : sentence.words, 8);
}

function introduction(sentences: Sentence[]): AiBeat | null {
  for (const sentence of sentences.slice(0, 6)) {
    const text = sentence.words.map((w) => w.text).join(" ");
    const match = text.match(/\b(?:I'm|I am|my name is|My name is|this is)\s+(\p{Lu}[\p{L}'-]+(?:\s+\p{Lu}[\p{L}'-]+)?)/u);
    if (!match) continue;
    const rest = text.slice((match.index ?? 0) + match[0].length).replace(/^[\s,]*(?:and\s+)?(?:I'm|I am|I)?\s*/, "").replace(/[.?!]+$/, "");
    const from = sentence.words.findIndex((w) => w.text.startsWith(match[1].split(/\s/)[0]));
    return {
      type: "lower_third",
      anchorWord: sentence.words[Math.max(0, from - 1)].index,
      durationSeconds: 4,
      placement: "left",
      props: { heading: match[1], subheading: capitalise(rest.split(/\s+/).slice(0, 7).join(" ")) || "Speaker" },
    };
  }
  return null;
}

function stepLists(sentences: Sentence[]): { beat: AiBeat; covers: Set<number> }[] {
  const found: { beat: AiBeat; covers: Set<number> }[] = [];
  for (let s = 0; s < sentences.length; s++) {
    const steps: { text: string; index: number; sentence: number }[] = [];
    for (let k = 0; k < ORDINALS.length && s + k < sentences.length; k++) {
      const { words } = sentences[s + k];
      const head = words.slice(0, 4).map((w) => bare(w.text));
      const marker = head.findIndex((w) => w === "step" || ORDINALS[k][0] === w);
      if (marker === -1) break;
      const isStep = head[marker] === "step";
      if (isStep && !ORDINALS[k].includes(head[marker + 1] ?? "")) break;
      const body = words.slice(marker + (isStep ? 2 : 1));
      if (body.length === 0) break;
      steps.push({ text: phrase(body, 6), index: words[marker].index, sentence: s + k });
    }
    if (steps.length < 2) continue;
    const intro = sentences[s - 1];
    found.push({
      beat: {
        type: "progress_steps",
        anchorWord: steps[0].index,
        durationSeconds: Math.min(8, 2.5 + steps.length * 1.7),
        placement: "right",
        props: {
          title: intro && intro.words.length <= 9 ? phrase(intro.words, 9) : `${steps.length} steps`,
          steps: steps.map((step) => step.text),
          activeIndex: steps.length - 1,
        },
      },
      covers: new Set(steps.map((step) => step.sentence)),
    });
    s += steps.length - 1;
  }
  return found;
}

/** Names a bar with the word that follows its figure ("41% in February"), or its order. */
function barLabel(sentence: Sentence, figure: Figure, order: number): string {
  const next = sentence.words.slice(figure.at + figure.length, figure.at + figure.length + 2);
  const word = next.find((w) => !STOP_WORDS.has(bare(w.text)) && !/\d/.test(w.text));
  return word ? capitalise(word.text.replace(/[.,;:!?]+$/, "")) : `#${order + 1}`;
}

export function directWithRules(transcript: TranscriptWord[], title = "Untitled edit"): AiEditPlan {
  const sentences = toSentences(transcript);
  const beats: AiBeat[] = [];
  const intro = introduction(sentences);
  if (intro) beats.push(intro);

  const lists = stepLists(sentences);
  beats.push(...lists.map((list) => list.beat));
  const taken = new Set(lists.flatMap((list) => [...list.covers]));

  let side: Placement = "right";
  const nextSide = () => {
    const current = side;
    side = side === "right" ? "left" : "right";
    return current;
  };

  sentences.forEach((sentence, s) => {
    if (taken.has(s)) return;
    const figures = figuresIn(sentence);
    if (figures.length === 0) return;
    taken.add(s);
    const [lead] = figures;
    const sameUnit = figures.filter((f) => f.suffix === lead.suffix && f.prefix === lead.prefix);
    if (sameUnit.length >= 3) {
      beats.push({
        type: "bar_chart",
        anchorWord: lead.index,
        durationSeconds: 6.5,
        placement: nextSide(),
        props: {
          title: phrase(sentence.words.slice(0, lead.at), 5) || "By the numbers",
          suffix: lead.suffix?.trim(),
          items: sameUnit.slice(0, 6).map((f, i) => ({ label: barLabel(sentence, f, i), value: f.value })),
        },
      });
    } else if (lead.suffix === "%" && lead.value <= 100) {
      beats.push({
        type: "donut_chart",
        anchorWord: lead.index,
        durationSeconds: 4.5,
        placement: nextSide(),
        props: { title: "By the numbers", percentage: lead.value, label: labelFor(sentence, lead) },
      });
    } else {
      beats.push({
        type: "stat_counter",
        anchorWord: lead.index,
        durationSeconds: 4.2,
        placement: nextSide(),
        props: { value: lead.value, prefix: lead.prefix, suffix: lead.suffix, label: labelFor(sentence, lead) },
      });
    }
    beats.push({
      type: "punch_zoom",
      anchorWord: sentence.first,
      endWord: sentence.words.at(-1)!.index,
      scale: 1.1,
    });
  });

  // One quote: a short declarative line from the second half, away from any other graphic.
  const half = Math.floor(sentences.length / 2);
  const quote = sentences
    .map((sentence, s) => ({ sentence, s }))
    .filter(({ sentence, s }) => s >= half && !taken.has(s) && sentence.words.length >= 6 && sentence.words.length <= 14 && !/\?$/.test(sentence.words.at(-1)!.text))
    .map((entry) => {
      const words = entry.sentence.words.map((w) => bare(w.text));
      const score = (words.some((w) => ["never", "only", "always", "every", "best", "nothing", "everything"].includes(w)) ? 3 : 0) + (words.includes("your") ? 1 : 0);
      return { ...entry, score };
    })
    .sort((a, b) => b.score - a.score)[0];
  if (quote && quote.score > 0) {
    const accent = quote.sentence.words
      .map((w) => w.text.replace(/[.,;:!?]+$/, ""))
      .filter((w) => !STOP_WORDS.has(w.toLowerCase()))
      .sort((a, b) => b.length - a.length)[0];
    beats.push({
      type: "kinetic_quote",
      anchorWord: quote.sentence.first,
      durationSeconds: 4,
      placement: "center",
      props: { quote: quote.sentence.words.map((w) => w.text).join(" "), accentWord: accent },
    });
  }

  // Chapters: the longest pauses, at least 12 seconds apart.
  const pauses = sentences
    .slice(1)
    .map((sentence, i) => {
      const previous = transcript[sentences[i].words.at(-1)!.index];
      return { index: sentence.first, at: transcript[sentence.first].start, gap: transcript[sentence.first].start - previous.end };
    })
    .filter((pause) => pause.gap > 0.9)
    .sort((a, b) => b.gap - a.gap);
  const chapters: typeof pauses = [];
  for (const pause of pauses) {
    if (chapters.length < 5 && chapters.every((c) => Math.abs(c.at - pause.at) > 12)) chapters.push(pause);
  }
  beats.push(...chapters.map((c): AiBeat => ({ type: "transition", anchorWord: c.index })));

  return { title, beats };
}
