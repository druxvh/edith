import type { AiEditPlan, TranscriptWord } from "../types/timeline";
import { SAMPLE_TRANSCRIPT } from "./sample";

const normalise = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}$%.]/gu, "").replace(/\.$/, "");

/** Index of the first word of `phrase`, so beats read like a script instead of magic numbers. */
function at(phrase: string, words: TranscriptWord[] = SAMPLE_TRANSCRIPT): number {
  const target = phrase.split(" ").map(normalise);
  const index = words.findIndex((_, i) => target.every((token, k) => words[i + k] && normalise(words[i + k].word) === token));
  if (index === -1) throw new Error(`Sample plan phrase not found: "${phrase}"`);
  return index;
}
const endOf = (phrase: string) => at(phrase) + phrase.split(" ").length - 1;

/** What the AI Director returns for the sample clip when no model key is configured. */
export const SAMPLE_PLAN: AiEditPlan = {
  title: "Fixing week-one churn",
  beats: [
    {
      type: "lower_third",
      anchorWord: at("I'm Maya Torres"),
      durationSeconds: 4,
      placement: "left",
      props: { heading: "Maya Torres", subheading: "Head of Growth, Fieldnote" },
    },
    { type: "transition", anchorWord: at("Last year we were") },
    {
      type: "donut_chart",
      anchorWord: at("68% of new"),
      durationSeconds: 4.6,
      placement: "right",
      props: { title: "Gone after week one", percentage: 68, label: "of new users never came back" },
    },
    { type: "punch_zoom", anchorWord: at("what we found was"), endWord: endOf("kind of embarrassing"), scale: 1.12 },
    {
      type: "stat_counter",
      anchorWord: at("14 minutes to reach"),
      durationSeconds: 4.4,
      placement: "left",
      props: { value: 14, suffix: " min", label: "Time to first win", sublabel: "Nobody has that kind of patience" },
    },
    { type: "punch_zoom", anchorWord: at("14 minutes. Nobody"), endWord: endOf("that kind of patience"), scale: 1.2 },
    { type: "transition", anchorWord: at("So we rebuilt onboarding") },
    {
      type: "progress_steps",
      anchorWord: at("Step one"),
      durationSeconds: 8,
      placement: "right",
      props: {
        title: "Onboarding, rebuilt",
        steps: ["Remove unneeded fields", "Open on a real project", "Celebrate the first win"],
        activeIndex: 2,
      },
    },
    { type: "transition", anchorWord: at("Here's what happened next") },
    {
      type: "bar_chart",
      anchorWord: at("retention went from"),
      durationSeconds: 7.5,
      placement: "left",
      props: {
        title: "Week-one retention",
        suffix: "%",
        items: [
          { label: "Jan", value: 32 },
          { label: "Feb", value: 41 },
          { label: "Mar", value: 55 },
          { label: "Apr", value: 71 },
        ],
      },
    },
    { type: "punch_zoom", anchorWord: at("without a single new"), endWord: endOf("without a single new feature."), scale: 1.14 },
    {
      type: "stat_counter",
      anchorWord: at("$2.4 million"),
      durationSeconds: 4.2,
      placement: "right",
      props: { value: 2.4, prefix: "$", suffix: "M", label: "New annual recurring revenue", sublabel: "Support tickets down 38%" },
    },
    { type: "transition", anchorWord: at("Now people always ask") },
    {
      type: "donut_chart",
      anchorWord: at("84% of the"),
      durationSeconds: 4.6,
      placement: "left",
      props: { title: "Finished onboarding", percentage: 84, label: "of people who opened the sample project" },
    },
    {
      type: "kinetic_quote",
      anchorWord: at("Your product is only"),
      durationSeconds: 4,
      placement: "center",
      props: { quote: "Your product is only as good as its first five minutes.", accentWord: "first five minutes" },
    },
    { type: "transition", anchorWord: at("If you uh want") },
    {
      type: "progress_steps",
      anchorWord: at("Pick one screen"),
      durationSeconds: 6,
      placement: "right",
      props: { title: "Try it this week", steps: ["Pick one screen", "Watch five people use it", "Fix the first pause"], activeIndex: 2 },
    },
  ],
};
