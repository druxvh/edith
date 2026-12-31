import type { z } from "zod";
import { NOT_A_COLOUR } from "../types/timeline";

/** One repair can bring the next problem to light, but not for ever. */
const ROUNDS = 6;
type Step = string | number;

const inside = (value: unknown, path: Step[]): unknown => path.reduce<unknown>((now, step) => (typeof now === "object" && now !== null ? (now as Record<Step, unknown>)[step] : undefined), value);

/** What a number should have been, or undefined when that is not what is wrong. */
function better(issue: z.core.$ZodIssue, now: unknown): unknown {
  if (issue.code === "custom" && issue.message === NOT_A_COLOUR && typeof now === "string") return "#FFFFFF";
  if (typeof now !== "number" || !Number.isFinite(now)) return undefined;
  if (issue.code === "invalid_type" && (issue.expected as string) === "int") return Math.round(now);
  const nudge = Number.isInteger(now) ? 1 : 1e-6;
  if (issue.code === "too_small") return Number(issue.minimum) + (issue.inclusive === false ? nudge : 0);
  if (issue.code === "too_big") return Number(issue.maximum) - (issue.inclusive === false ? nudge : 0);
  return undefined;
}

/**
 * Checks something that was saved, and puts right what is only a number out of place: a fraction where a whole number
 * belongs, or one beyond its limits. Nobody should lose their work over that. Null when it does not fit even so.
 */
export function mended<S extends z.ZodType>(schema: S, value: unknown): z.output<S> | null {
  let now = value;
  for (let round = 0; round < ROUNDS; round++) {
    const parsed = schema.safeParse(now);
    if (parsed.success) return parsed.data;
    if (round === 0) now = structuredClone(now);
    let changed = false;
    for (const issue of parsed.error.issues as z.core.$ZodIssue[]) {
      const path = issue.path as Step[];
      const next = path.length > 0 ? better(issue, inside(now, path)) : undefined;
      if (next === undefined) return null;
      (inside(now, path.slice(0, -1)) as Record<Step, unknown>)[path.at(-1)!] = next;
      changed = true;
    }
    if (!changed) return null;
  }
  return null;
}
