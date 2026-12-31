import { CHANGES, type Change, type ChangeLine, type ChangeName } from "../../types/chat";
import { readJson } from "../director/parse-plan";

/** Reads an answer while it is being written, and is patient with how models write. */

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Nulls stand for "left out", and numbers sometimes come as text. */
function tidy(value: unknown, key = ""): unknown {
  if (Array.isArray(value)) return value.map((item) => tidy(item));
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).filter(([k, v]) => v !== null || k === "track" || k === "template").map(([k, v]) => [k, k === "settings" ? v : tidy(v, k)]));
  if (typeof value === "string" && NUMERIC.has(key) && value.trim() !== "") {
    const number = Number(value.replace(/[,%\s×x]+$/g, ""));
    return Number.isFinite(number) ? number : value;
  }
  if (typeof value === "string" && (value === "true" || value === "false") && SWITCHES.has(key)) return value === "true";
  return value;
}
const NUMERIC = new Set(["seconds", "speed", "zoom", "amount", "exposure", "contrast", "saturation", "temperature", "tint", "vignette", "grain", "push", "x", "y", "size", "height", "words", "corners", "volume", "pauses"]);
const SWITCHES = new Set(["on", "fillers", "nothing", "pause_talk", "uppercase", "keep_others", "show_name", "full"]);
/** Other words for the same thing. */
const ALSO: Record<string, ChangeName> = { delete: "remove", color: "colour", colors: "colours", zoom: "camera", add_graphic: "add", update: "change", edit: "change", title_video: "title", rename: "title", aspect: "shape", grade: "colour", keep: "keep_only", trim: "cut", caption: "captions", chapter: "chapters", speaker: "person", freeze_frame: "freeze" };

/** A change as it can be carried out, or what is wrong with it. */
export function readChange(raw: unknown): { change: Change } | { problem: string } {
  const value = tidy(raw);
  if (!isRecord(value)) return { problem: "That was not a change." };
  const said = String(value.do ?? value.type ?? value.action ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const name = (Object.hasOwn(CHANGES, said) ? said : ALSO[said]) as ChangeName | undefined;
  if (!name) return { problem: `There is no change called “${said || "?"}”.` };
  // Some models put everything into an object of its own.
  const { do: _do, type: _type, action: _action, ...rest } = value;
  const inner = Object.keys(rest).length === 1 && isRecord(rest[name]) ? (rest[name] as Record<string, unknown>) : rest;
  const parsed = CHANGES[name].safeParse({ ...inner, do: name });
  if (parsed.success) return { change: parsed.data as Change };
  const issue = parsed.error.issues[0];
  return { problem: `“${name}” ${issue.path.length > 0 ? `has a problem with ${issue.path.join(".")}` : "is not complete"}: ${issue.message}.` };
}

const listOf = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "").map((v) => v.trim()) : typeof value === "string" && value.trim() ? [value.trim()] : []);

/** Everything one object of an answer says. It may be one line of many, or the whole answer at once. */
export function linesFrom(value: unknown): ChangeLine[] {
  if (Array.isArray(value)) return value.flatMap(linesFrom);
  if (!isRecord(value)) return [];
  const lines: ChangeLine[] = [];
  const text = value.say ?? value.reply ?? value.answer ?? value.message;
  if (typeof text === "string" && text.trim() && value.do === undefined) lines.push({ type: "text", text: text.trim() });
  if (value.do !== undefined || (value.type !== undefined && text === undefined)) lines.push({ type: "change", change: value });
  if (Array.isArray(value.changes)) lines.push(...value.changes.map((change): ChangeLine => ({ type: "change", change })));
  for (const wish of value.do === undefined ? listOf(value.remember) : []) lines.push({ type: "remember", text: wish.slice(0, 300) });
  for (const wish of value.do === undefined ? listOf(value.forget) : []) lines.push({ type: "forget", text: wish.slice(0, 300) });
  const ideas = listOf(value.ideas ?? value.suggestions);
  if (ideas.length > 0) lines.push({ type: "ideas", ideas: ideas.slice(0, 4).map((idea) => idea.slice(0, 80)) });
  return lines;
}

/** Splits text into whole JSON objects as they arrive, whether they stand on lines of their own or not. */
export class AnswerReader {
  private rest = "";
  private thinking = false;
  /** Everything that was written, for when none of it could be read. */
  all = "";

  add(text: string): ChangeLine[] {
    this.all += text;
    this.rest += text;
    const lines: ChangeLine[] = [];
    for (;;) {
      if (this.thinking) {
        const end = this.rest.indexOf("</think>");
        if (end === -1) { this.rest = this.rest.slice(-16); return lines; }
        this.rest = this.rest.slice(end + 8);
        this.thinking = false;
      }
      const think = this.rest.indexOf("<think>");
      const start = this.rest.search(/[{]/);
      if (think !== -1 && (start === -1 || think < start)) { this.rest = this.rest.slice(think + 7); this.thinking = true; continue; }
      if (start === -1) return lines;
      const end = endOfObject(this.rest, start);
      if (end === -1) return lines;
      const piece = this.rest.slice(start, end + 1);
      this.rest = this.rest.slice(end + 1);
      try {
        lines.push(...linesFrom(JSON.parse(piece)));
      } catch {
        lines.push(...linesFrom(readJson(piece.replace(/,\s*([}\]])/g, "$1"))));
      }
    }
  }

  /** The words of the first line as far as they are written, so that they can be read while the rest is on its way. */
  get saying(): string {
    const begun = /^\s*(?:```(?:json)?\s*)?\{\s*"(?:say|reply)"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(this.rest);
    if (!begun) return "";
    try {
      return JSON.parse(`"${begun[1].replace(/\\$/, "")}"`) as string;
    } catch {
      return "";
    }
  }
}

function endOfObject(text: string, start: number): number {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i += 1;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") depth += 1;
    else if (c === "}" && --depth === 0) return i;
  }
  return -1;
}
