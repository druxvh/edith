import { TYPEFACES } from "../../remotion/typefaces";
import { graphicParams } from "../../remotion/graphics";
import { effectName } from "../../remotion/effects";
import { getPreset } from "../../remotion/presets";
import type { OverlayBlock, TimelineProject, TranscriptWord } from "../../types/timeline";
import type { Mention } from "../../types/chat";
import { chaptersOf } from "../edl/chapters";
import { aspectOf } from "../edl/edit";
import { isLayerOn, layerById, layersOf, videoLayer } from "../edl/layers";
import { isStill, sourceToTimelineExact } from "../edl/segments";
import { secondsToFrames } from "../edl/time";
import { resolveTransitions } from "../edl/transitions";
import { overlayLabel } from "../library/names";
import { nameOf, spanOfNamed, type Names } from "./moments";

/**
 * The video written out, for a model that cannot see it. Everything in it has a short name and a time,
 * so that an answer can point at it.
 */

/** "1:23.4" */
export function stamp(frame: number, fps: number): string {
  const tenths = Math.round((frame / fps) * 10);
  return `${Math.floor(tenths / 600)}:${String(Math.floor((tenths % 600) / 10)).padStart(2, "0")}.${tenths % 10}`;
}

interface Line { at: number; end: number; who?: string; text: string }

/** What is heard, a sentence or so to a line. */
export function spokenLines(project: TimelineProject): Line[] {
  const lines: Line[] = [];
  let open: Line | null = null;
  let count = 0;
  for (const caption of project.captions) {
    for (const word of caption.words) {
      const at = caption.startFrame + word.from;
      const end = caption.startFrame + word.to;
      if (!open || open.who !== caption.speaker || at - open.end > project.fps * 1.2 || count >= 34) {
        open = { at, end, who: caption.speaker, text: "" };
        lines.push(open);
        count = 0;
      }
      open.text += `${open.text ? " " : ""}${word.text}`;
      open.end = end;
      count += 1;
      if (/[.?!…]["”’)]*$/.test(word.text) && count >= 6) open = null;
    }
  }
  return lines;
}

/** What was said in the recording and is not in the video, in runs long enough to mean something. */
export function leftOut(project: TimelineProject, words: TranscriptWord[]): { at: number; text: string }[] {
  const runs: { at: number; text: string; count: number }[] = [];
  let open: (typeof runs)[number] | null = null;
  for (const word of words) {
    if (word.isFiller) continue;
    const gone = sourceToTimelineExact(project.aRollSegments, secondsToFrames((word.start + word.end) / 2, project.fps)) === null;
    if (!gone) { open = null; continue; }
    if (!open || open.count >= 40) { open = { at: word.start, text: "", count: 0 }; runs.push(open); }
    open.text += `${open.text ? " " : ""}${word.word}`;
    open.count += 1;
  }
  return runs.filter((r) => r.count >= 4);
}

const compact = (value: unknown): string => JSON.stringify(value);

/** What a graphic says and how it is set, without what only repeats its defaults. */
function settingsOf(overlay: OverlayBlock): string {
  if (overlay.type === "adjustment") return `effects ${(overlay.effects ?? []).map((e) => effectName(e.kind)).join(", ") || "none"}`;
  if (overlay.type !== "motion") return compact(overlay.props);
  const params = graphicParams(overlay.props.kind, overlay.props.params);
  const defaults = graphicParams(overlay.props.kind, {});
  return compact(Object.fromEntries(Object.entries(params).filter(([key, value]) => compact(value) !== compact(defaults[key]) || key in overlay.props.params)));
}

export interface Told {
  names: Names;
  /** Playhead, in frames. */
  now: number;
  mentions?: Mention[];
  remember?: string[];
  direction?: { name: string; brief: string } | null;
  /** A model at home has little room, and forgets the beginning of what is too long. */
  brief?: boolean;
}

export function describeProject(project: TimelineProject, words: TranscriptWord[], { names, now, mentions = [], remember = [], direction, brief = false }: Told): string {
  const { fps, theme, captionStyle, flow } = project;
  const t = (frame: number) => stamp(frame, fps);
  const look = getPreset(project.activePresetId);
  const say = (track: string, id: string) => nameOf(names, track, id) ?? id;
  const parts: string[] = [];
  const captions = layersOf(project, "captions")[0];
  const stills = project.aRollSegments.filter(isStill).length;
  const colours = [["accent", theme?.accent ?? look.palette.accent], ["background", theme?.background ?? look.palette.background], ["text", theme?.text ?? look.palette.text]].map(([k, v]) => `${k} ${v}`).join(", ");
  parts.push([
    "THE VIDEO",
    `“${project.title}”, ${t(project.durationInFrames)} long, ${aspectOf(project)}, look ${project.activePresetId}, ${colours}${theme?.heading ? `, headings in ${TYPEFACES[theme.heading].name}` : ""}.`,
    `${project.aRollSegments.length - stills} clips of the recording${stills > 0 ? ` and ${stills} cards of their own` : ""}. Cuts are ${flow ? `smooth (${flow.jump} within a shot, ${flow.change} between shots)` : "hard"}.`,
    `Captions are ${captions && isLayerOn(project, captions) ? "on" : "off"}, ${captionStyle ? compact(captionStyle) : "as the look has them"}.`,
    `Voices at ${Math.round((videoLayer(project).volume ?? 1) * 100)}%.`,
  ].join("\n"));

  const people = project.speakers ?? [];
  if (people.length > 0) {
    parts.push(["PEOPLE", ...people.map((p) => {
      const theirs = project.captions.filter((c) => c.speaker === p.id);
      const seconds = theirs.reduce((sum, c) => sum + c.durationInFrames, 0) / fps;
      return `${say("person", p.id)} ${p.name}${p.role ? ` (${p.role})` : ""}${theirs[0] ? `, first heard ${t(theirs[0].startFrame)}, talks for ${Math.round(seconds)} s` : ", not heard"}`;
    })].join("\n"));
  }
  const chapters = chaptersOf(project);
  if (chapters.length > 0) parts.push(["CHAPTERS", ...chapters.map((c) => `${say("chapter", c.id)} ${t(c.from)} ${c.title}`)].join("\n"));

  const drawn = [...project.overlays].sort((a, b) => a.startFrame - b.startFrame);
  const shown = brief ? drawn.slice(0, 40) : drawn;
  parts.push(["GRAPHICS", ...(shown.length === 0 ? ["none"] : shown.map((o) => {
    const layer = layerById(project, o.layer);
    const extra = [o.stage && `layout ${o.stage}`, o.lasts && `stays on for the whole ${o.lasts}`, o.template && "from the brand template", layer && !isLayerOn(project, layer) && "hidden", o.transform && `at x ${Math.round(o.transform.x)} y ${Math.round(o.transform.y)} size ${o.transform.scale}`].filter(Boolean).join(", ");
    return `${say("overlay", o.id)} ${t(o.startFrame)} to ${t(o.startFrame + o.durationInFrames)} ${o.type === "motion" ? o.props.kind : o.type}${o.name ? ` “${o.name}”` : ""} ${settingsOf(o)}${extra ? `, ${extra}` : ""}`;
  }))].join("\n"));

  const sounds = [...(project.audio ?? [])].sort((a, b) => a.startFrame - b.startFrame);
  if (sounds.length > 0) parts.push(["SOUNDS AND MUSIC", ...sounds.slice(0, brief ? 12 : 200).map((a) => `${say("audio", a.id)} ${t(a.startFrame)} to ${t(a.startFrame + a.durationInFrames)} ${a.name}, volume ${Math.round(a.volume * 100)}%${a.lasts ? ", under everything" : ""}`)].join("\n"));
  const transitions = resolveTransitions(project.aRollSegments, project.transitions, project.sourceDurationInFrames);
  if (transitions.length > 0) parts.push(["TRANSITIONS", ...transitions.slice(0, brief ? 12 : 200).map((x) => `${say("transition", x.id)} ${t(x.cutFrame)} ${x.kind === "preset" ? look.defaultTransition : x.kind}`)].join("\n"));

  const lines = spokenLines(project);
  const several = people.length > 1;
  // At home only what is near to what was pointed at, unless it is short anyway.
  const focus = focusOf(project, mentions, now);
  const room = 900;
  const near = brief && lines.reduce((sum, l) => sum + l.text.split(" ").length, 0) > room ? closest(lines, focus, room) : lines;
  parts.push([`WHAT IS HEARD${near.length < lines.length ? `, around ${t(focus)}` : ""}`, ...(near.length === 0 ? ["nothing, or it was not transcribed"] : near.map((l) => `[${t(l.at)}${several && l.who ? ` ${say("person", l.who)}` : ""}] ${l.text}`))].join("\n"));
  const cut = brief ? [] : leftOut(project, words).slice(0, 120);
  if (cut.length > 0) parts.push(["CUT OUT OF THE RECORDING, can be brought back", ...cut.map((r) => `(${stamp(r.at * fps, fps)} of the recording) ${r.text}`)].join("\n"));

  if (direction) parts.push(`DIRECTION THIS VIDEO FOLLOWS: ${direction.name}\n${direction.brief}`);
  if (remember.length > 0) parts.push(["WHAT THE PERSON WANTS IN GENERAL", ...remember.map((r) => `- ${r}`)].join("\n"));
  parts.push(["WHERE THE PERSON IS", `The playhead is at ${t(now)}.`, ...mentions.map((m) => `They point at ${pointedAt(project, m, names)}.`)].join("\n"));
  return parts.join("\n\n");
}

const focusOf = (project: TimelineProject, mentions: Mention[], now: number): number => {
  const range = mentions.find((m) => m.kind === "range");
  if (range) return Math.round(((range.from + range.to) / 2) * project.fps);
  const moment = mentions.find((m) => m.kind === "moment");
  return moment ? Math.round(moment.at * project.fps) : now;
};
function closest(lines: Line[], frame: number, room: number): Line[] {
  const order = [...lines].sort((a, b) => Math.abs(a.at - frame) - Math.abs(b.at - frame));
  const kept = new Set<Line>();
  let used = 0;
  for (const line of order) {
    used += line.text.split(" ").length;
    if (used > room) break;
    kept.add(line);
  }
  return lines.filter((l) => kept.has(l));
}

/** What a mention stands for, in words and with its short name. */
export function pointedAt(project: TimelineProject, mention: Mention, names: Names): string {
  const { fps } = project;
  switch (mention.kind) {
    case "range":
      return `the stretch from ${stamp(mention.from * fps, fps)} to ${stamp(mention.to * fps, fps)}`;
    case "moment":
      return `the moment ${stamp(mention.at * fps, fps)}`;
    case "reference":
      return `the reference “${mention.label}”`;
    case "item": {
      const name = nameOf(names, mention.track, mention.id);
      const span = spanOfNamed(project, { track: mention.track, id: mention.id });
      const overlay = mention.track === "overlay" ? project.overlays.find((o) => o.id === mention.id) : undefined;
      return `${name ? `${name}, ` : ""}“${overlay ? overlayLabel(overlay) : mention.label}”${span ? ` (${stamp(span[0], fps)} to ${stamp(span[1], fps)})` : ""}`;
    }
  }
}
