import type { AiEditPlan, TranscriptWord } from "../types/timeline";
import { SAMPLE_TRANSCRIPT } from "./sample";

const normalise = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}$%.-]/gu, "").replace(/\.$/, "");

/** Index of the first word of `phrase`, so beats read like a script instead of magic numbers. */
export function at(phrase: string, words: TranscriptWord[] = SAMPLE_TRANSCRIPT): number {
  const target = phrase.split(" ").map(normalise);
  const index = words.findIndex((_, i) => target.every((token, k) => words[i + k] && normalise(words[i + k].word) === token));
  if (index === -1) throw new Error(`Sample plan phrase not found: "${phrase}"`);
  return index;
}
const endOf = (phrase: string) => at(phrase) + phrase.split(" ").length - 1;

const EVENTS = [
  { when: "1993", what: "Images arrive in Mosaic" },
  { when: "1994", what: "Cookies, in Netscape 0.9 beta" },
  { when: "1995", what: "Scripts and frames" },
];

/** What the AI Director returns for the sample clip when no model is connected. Only what is said in it. */
export const SAMPLE_PLAN: AiEditPlan = {
  title: "How the web went cross-origin",
  beats: [
    { type: "transition", anchorWord: at("This happened.") },
    { type: "transition", anchorWord: at("I've done so much") },
    { type: "punch_zoom", anchorWord: at("But I'm gonna say"), endWord: endOf("just gonna go full confidence."), scale: 1.14 },
    { type: "kinetic_quote", anchorWord: at("This was the first"), durationSeconds: 3.2, placement: "center", props: { quote: "The first sub-resource the web ever had", accentWord: "first" } },
    { type: "transition", anchorWord: at("Like as if") },
    { type: "definition", anchorWord: at("It can be cross-origin."), durationSeconds: 5.6, placement: "right", props: { term: "Cross-origin", meaning: "When a page on one site loads something that lives on another." } },
    { type: "transition", anchorWord: at("but so at the time") },
    { type: "punch_zoom", anchorWord: at("If Facebook existed,"), endWord: endOf("they would be leaking."), scale: 1.16 },
    { type: "timeline", anchorWord: at("cookies hadn't been invented"), durationSeconds: 6, placement: "center", props: { title: "The web, year by year", events: EVENTS, active: 2 } },
    { type: "transition", anchorWord: at("Do you know what") },
    { type: "flow", anchorWord: at("cookies are sent every"), durationSeconds: 6, placement: "center", props: { title: "Sent with every request", steps: ["Browser", "Cookie", "Server"] } },
    { type: "punch_zoom", anchorWord: at("Shut up."), endWord: endOf("Shut up. Right."), scale: 1.24 },
    { type: "timeline", anchorWord: at("1995, look what"), durationSeconds: 6.4, placement: "center", props: { title: "The web, year by year", events: EVENTS, active: 3 } },
    { type: "transition", anchorWord: at("Look at all these") },
    { type: "versus", anchorWord: at("this is frame and"), durationSeconds: 3.6, placement: "center", props: { left: "frame", right: "iframe" } },
    { type: "punch_zoom", anchorWord: at("loved it,"), endWord: endOf("loved it, always had the sidebar,"), scale: 1.12 },
    { type: "transition", anchorWord: at("It was perfect.") },
  ],
};
