import { AiBeatSchema, type AiBeat, type AiEditPlan } from "../../types/timeline";

/** Small and local models drift from a schema in predictable ways. This accepts what is usable. */

const NUMERIC = new Set(["anchorWord", "endWord", "durationSeconds", "scale", "value", "percentage", "activeIndex", "active"]);
const CENTRED = new Set(["kinetic_quote", "key_phrase", "title_card", "timeline", "versus", "code", "flow"]);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** `"12"` becomes 12 where a number belongs, and nulls standing in for "left out" are removed. */
function tidy(value: unknown, key = ""): unknown {
  if (Array.isArray(value)) return value.map((item) => tidy(item));
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, tidy(v, k)]));
  }
  if (typeof value === "string" && NUMERIC.has(key)) {
    const number = Number(value.replace(/[,%$\s]/g, ""));
    return value.trim() !== "" && Number.isFinite(number) ? number : value;
  }
  return value;
}

function toBeat(raw: unknown): AiBeat | null {
  const value = tidy(raw);
  if (!isRecord(value)) return null;
  // Some models flatten the content next to the timing instead of nesting it.
  const { type, anchorWord, durationSeconds, placement, props, ...rest } = value;
  const graphic = type !== "punch_zoom" && type !== "transition";
  const candidate = graphic
    ? {
        type,
        anchorWord: typeof anchorWord === "number" ? Math.round(anchorWord) : anchorWord,
        durationSeconds: durationSeconds ?? 5,
        placement: placement ?? (CENTRED.has(String(type)) ? "center" : "right"),
        props: isRecord(props) ? props : rest,
      }
    : { ...value, ...(isRecord(props) ? props : {}), type };
  const parsed = AiBeatSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

export interface ParsedPlan {
  plan: AiEditPlan;
  dropped: number;
}

/** Keeps every beat that fits the schema. Null when there is nothing usable at all. */
export function toPlan(value: unknown): ParsedPlan | null {
  const root = isRecord(value) && !Array.isArray(value.beats) && isRecord(Object.values(value)[0]) ? Object.values(value)[0] : value;
  const list = Array.isArray(root) ? root : isRecord(root) && Array.isArray(root.beats) ? root.beats : null;
  if (!list) return null;
  const beats = list.map(toBeat).filter((beat): beat is AiBeat => beat !== null);
  if (beats.length === 0 && list.length > 0) return null;
  const title = isRecord(root) && typeof root.title === "string" && root.title.trim() ? root.title : "Untitled edit";
  return { plan: { title, beats }, dropped: list.length - beats.length };
}

/** Finds the JSON in a reply that may wrap it in prose, thinking or a code fence. */
export function readJson(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const start = cleaned.search(/[[{]/);
  const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
  if (start === -1 || end <= start) return undefined;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return undefined;
  }
}
