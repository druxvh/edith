import { temporal } from "zundo";
import { create, useStore } from "zustand";
import { z } from "zod";
import { aspectOf, blockById, type BlockRef } from "@/lib/edl/edit";
import { layerById } from "@/lib/edl/layers";
import { upgradeProject } from "@/lib/edl/upgrade";
import { describeChange } from "@/lib/library/describe";
import { getPreset } from "@/remotion/presets";
import { getLarge, putLarge, removeLarge } from "@/store/large-documents";
import { dropMissing } from "@/store/ui-store";
import { ConversationSchema, MAX_MESSAGES, type Conversation } from "@/types/chat";
import { HighlightsResponseSchema } from "@/types/highlights";
import { VoiceExampleSchema } from "@/types/voices";
import { AiEditResponseSchema, TimelineProjectSchema, TranscribeResponseSchema, TranscriptWordSchema, type TimelineProject } from "@/types/timeline";
import { mended } from "@/lib/mend";
import { onOtherTab } from "@/store/other-tabs";

/** How the edit came to be. Shown to the user, never undoable, never rendered. */
export const EditOriginSchema = z.object({
  transcript: TranscribeResponseSchema.shape.source,
  director: AiEditResponseSchema.shape.director,
  model: z.string().optional(),
  stats: AiEditResponseSchema.shape.stats,
  notes: z.array(z.string()),
  /** What was said, with source timings. Lets people edit by transcript and direct again. */
  words: z.array(TranscriptWordSchema).default([]),
  /** Moments someone has given to a speaker by hand. The other lines are found by these voices. */
  voices: z.array(VoiceExampleSchema).optional().catch(undefined),
  /** The parts a long talk was found to have, and which of them are in the edit. */
  parts: HighlightsResponseSchema.optional().catch(undefined),
});
export type EditOrigin = z.infer<typeof EditOriginSchema>;

/** The last thing that happened to the document. The editor says it out loud and points at it. */
export interface Change {
  kind: "edit" | "undo" | "redo";
  label: string;
  refs: BlockRef[];
  /** Counts up, so the same action twice in a row still reads as something new. */
  count: number;
}

interface ProjectState {
  project: TimelineProject | null;
  /** What led to this version. Kept in every undo step, which is what makes the history readable. */
  action: string;
  change: Change | null;
  origin: EditOrigin | null;
  /** What has been said about this video, and what is to be remembered. Not undone with the edits, because it is about them. */
  chat: Conversation;
  /** When this edit last reached storage, or null while there are changes that have not. */
  savedAt: number | null;
  /** While a large edit is on its way out of the database. */
  opening: boolean;
}
const OPENED = "Opened";
export const NO_CHAT: Conversation = { messages: [], remember: [], direction: null };

/**
 * The document. Only `project` and its label are tracked by undo. The playhead lives in
 * `playback-store`, so scrubbing at 60fps never notifies anything subscribed here.
 */
export const useProjectStore = create<ProjectState>()(
  temporal((): ProjectState => ({ project: null, action: OPENED, change: null, origin: null, chat: NO_CHAT, savedAt: null, opening: false }), {
    partialize: (state) => ({ project: state.project, action: state.action }),
    equality: (past, current) => past.project === current.project,
    limit: 200,
  }),
);

export const useHistory = <T>(selector: (state: ReturnType<typeof useProjectStore.temporal.getState>) => T) =>
  useStore(useProjectStore.temporal, selector);

useProjectStore.subscribe(({ project }, before) => {
  if (project && project !== before.project) dropMissing((selection) => (selection.track === "layer" ? layerById(project, selection.id) !== undefined : blockById(project, selection) !== undefined));
});

let changes = 0;
const announce = (kind: Change["kind"], label: string, refs: BlockRef[] = []): Change => ({ kind, label, refs, count: ++changes });

/* ------------------------------------------------------------------ */
/* Edits                                                               */
/* ------------------------------------------------------------------ */

/** Typing in one field merges into one undo step while keystrokes stay this close together. */
const MERGE_WINDOW_MS = 900;
let lastEdit: { key: string; at: number } | null = null;
/** While a slider or number is held down, everything it does is one undo step, however long it takes. */
let pointerHeld = false;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => { pointerHeld = true; }, true);
  for (const event of ["pointerup", "pointercancel", "blur"]) window.addEventListener(event, () => { pointerHeld = false; }, true);
}

/**
 * Applies a pure edit and works out what to call it. Edits sharing a `mergeKey` in quick
 * succession become one undo step: the first is recorded, the rest update the document while
 * history is paused.
 */
export function editProject(
  edit: (project: TimelineProject) => TimelineProject,
  options: { mergeKey?: string; mergeWindow?: number; label?: string } = {},
): void {
  const { project } = useProjectStore.getState();
  if (!project) return;
  const next = edit(project);
  if (next === project) return;

  const now = Date.now();
  const { mergeKey, mergeWindow = MERGE_WINDOW_MS } = options;
  const merges = mergeKey !== undefined && lastEdit?.key === mergeKey && (pointerHeld || now - lastEdit.at < mergeWindow);
  lastEdit = mergeKey === undefined ? null : { key: mergeKey, at: now };

  const history = useProjectStore.temporal.getState();
  // A merged step is described from where it began, so a drag reads "Moved", however it went.
  const from = merges ? (history.pastStates.at(-1)?.project ?? project) : project;
  const { label, refs } = describeChange(from, next, (id) => getPreset(id).name);
  const action = options.label ?? label;
  if (merges) history.pause();
  useProjectStore.setState({ project: next, action, change: announce("edit", action, refs) });
  if (merges) history.resume();
}

/** Changes how the timeline looks and nothing in the video. It is saved with the project, but there is nothing to undo. */
export function adjustView(edit: (project: TimelineProject) => TimelineProject): void {
  const { project } = useProjectStore.getState();
  const next = project && edit(project);
  if (!next || next === project) return;
  const history = useProjectStore.temporal.getState();
  history.pause();
  useProjectStore.setState({ project: next });
  history.resume();
}

/** Rows stay folded and sized as they are now, whatever step the video goes back to. */
const withViewOf = (project: TimelineProject, now: TimelineProject): TimelineProject => {
  const layers = project.layers.map((layer) => {
    const seen = now.layers.find((l) => l.id === layer.id);
    return !seen || (seen.folded === layer.folded && seen.height === layer.height) ? layer : { ...layer, folded: seen.folded, height: seen.height };
  });
  return layers.every((layer, i) => layer === project.layers[i]) ? project : { ...project, layers };
};

/** Steps back or forward through the history. Negative goes back. */
export function travel(steps: number): void {
  lastEdit = null;
  const history = useProjectStore.temporal.getState();
  const available = steps < 0 ? history.pastStates.length : history.futureStates.length;
  const count = Math.min(Math.abs(steps), available);
  if (count === 0) return;
  const { action, project } = useProjectStore.getState();
  if (steps < 0) history.undo(count);
  else history.redo(count);
  if (project) adjustView((restored) => withViewOf(restored, project));
  const now = useProjectStore.getState();
  const refs = project && now.project ? describeChange(project, now.project).refs : [];
  const label = steps < 0 ? (count === 1 ? action : `${count} steps`) : count === 1 ? now.action : `${count} steps`;
  useProjectStore.setState({ change: announce(steps < 0 ? "undo" : "redo", label, refs) });
}
export const undo = () => travel(-1);
export const redo = () => travel(1);

/** When the open edit was last read or written here, to notice that another tab has written it since. */
let ours = 0;

export function openProject(project: TimelineProject, origin: EditOrigin | null, chat: Conversation = NO_CHAT) {
  lastEdit = null;
  ours = Date.now();
  useProjectStore.setState({ project, action: OPENED, change: null, origin, chat, savedAt: null, opening: false });
  useProjectStore.temporal.getState().clear();
}

export const updateOrigin = (patch: Partial<EditOrigin>) =>
  useProjectStore.setState((state) => ({ origin: state.origin && { ...state.origin, ...patch } }));

export const updateChat = (change: (chat: Conversation) => Conversation) =>
  useProjectStore.setState((state) => { const chat = change(state.chat); return { chat: chat.messages.length > MAX_MESSAGES ? { ...chat, messages: chat.messages.slice(-MAX_MESSAGES) } : chat }; });

/* ------------------------------------------------------------------ */
/* Saved projects                                                      */
/* ------------------------------------------------------------------ */

const INDEX_KEY = "edith:index:v2";
const docKey = (id: string) => `edith:doc:${id}`;
const DocSchema = z.object({
  project: z.preprocess(upgradeProject, TimelineProjectSchema),
  origin: EditOriginSchema.nullable(),
  // A conversation that cannot be read any more is no reason to lose the video.
  chat: ConversationSchema.optional().catch(undefined),
});

const EntrySchema = z.object({
  id: z.string(),
  title: z.string(),
  updatedAt: z.number(),
  seconds: z.number(),
  aspect: z.string(),
  presetId: TimelineProjectSchema.shape.activePresetId,
  /** A small JPEG of the clip, as a data URL or a path. */
  thumb: z.string().optional(),
});
export type ProjectEntry = z.infer<typeof EntrySchema>;

const parseStored = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

/** The single save slot from the first version becomes an ordinary project. */
function migrate(): ProjectEntry[] {
  const old = DocSchema.safeParse(parseStored("edith:project:v1"));
  if (!old.success) return [];
  const { project } = old.data;
  localStorage.setItem(docKey(project.id), JSON.stringify(old.data));
  const entries = [entryFor(project, Date.now(), undefined)];
  localStorage.setItem(INDEX_KEY, JSON.stringify(entries));
  localStorage.removeItem("edith:project:v1");
  return entries;
}

export function listProjects(): ProjectEntry[] {
  const stored = z.array(EntrySchema).safeParse(parseStored(INDEX_KEY));
  if (stored.success) return stored.data.sort((a, b) => b.updatedAt - a.updatedAt);
  return migrate();
}

const entryFor = (project: TimelineProject, updatedAt: number, thumb?: string): ProjectEntry => ({
  id: project.id,
  title: project.title || "Untitled edit",
  updatedAt,
  seconds: project.durationInFrames / project.fps,
  aspect: aspectOf(project),
  presetId: project.activePresetId,
  ...(thumb && { thumb }),
});

const writeIndex = (entries: ProjectEntry[]) => localStorage.setItem(INDEX_KEY, JSON.stringify(entries));

/** Letters a document may have before it moves out of localStorage, which all edits share. */
const LARGE = 1_000_000;
/** Stands in localStorage for a document that is kept in the browser's database. */
const ELSEWHERE = JSON.stringify("large");
const isElsewhere = (id: string) => localStorage.getItem(docKey(id)) === ELSEWHERE;

/** Writes a document where it fits, and calls back once it is really there. */
function writeDoc(id: string, text: string, done: () => void): void {
  const elsewhere = () =>
    void putLarge(id, text).then(() => {
      localStorage.setItem(docKey(id), ELSEWHERE);
      done();
    }).catch((error: unknown) => console.warn("Autosave failed", error));
  if (text.length > LARGE) return elsewhere();
  const moved = isElsewhere(id);
  try {
    localStorage.setItem(docKey(id), text);
  } catch {
    // Full, because of other edits. The database has room.
    return elsewhere();
  }
  if (moved) void removeLarge(id).catch(() => undefined);
  done();
}

export function saveProject(thumb?: string): void {
  const { project, origin, chat } = useProjectStore.getState();
  if (!project) return;
  const now = Date.now();
  ours = now;
  try {
    writeDoc(project.id, JSON.stringify({ project, origin, ...(chat !== NO_CHAT && { chat }) }), () => {
      const entries = listProjects();
      const known = entries.find((entry) => entry.id === project.id);
      writeIndex([entryFor(project, now, thumb ?? known?.thumb), ...entries.filter((entry) => entry.id !== project.id)]);
      const state = useProjectStore.getState();
      // Another edit may have come in while this one was being written.
      if (state.project === project && state.origin === origin && state.chat === chat) useProjectStore.setState({ savedAt: now });
    });
  } catch (error) {
    // Left unsaved on purpose: the header shows it, and the next edit tries again.
    console.warn("Autosave failed", error);
  }
}

type Doc = z.infer<typeof DocSchema>;
/** What was saved, with a number that is out of place put right. An edit is never lost over one. */
const readDoc = (raw: unknown): Doc | null => mended(DocSchema, raw);
export const readProject = (id: string): Doc | null => readDoc(parseStored(docKey(id)));

/** The same for any edit, wherever it is kept. */
export async function loadProject(id: string): Promise<Doc | null> {
  if (!isElsewhere(id)) return readProject(id);
  const text = await getLarge(id).catch(() => undefined);
  return text === undefined ? null : readDoc(JSON.parse(text));
}
export const isKeptElsewhere = isElsewhere;

export function deleteProject(id: string): void {
  if (isElsewhere(id)) void removeLarge(id).catch(() => undefined);
  localStorage.removeItem(docKey(id));
  writeIndex(listProjects().filter((entry) => entry.id !== id));
}

/** Copies an edit, and says when the copy is there. */
export async function copyProject(id: string): Promise<void> {
  const saved = await loadProject(id);
  if (!saved) return;
  const project = { ...saved.project, id: crypto.randomUUID(), title: `${saved.project.title} copy` };
  await new Promise<void>((resolve) => writeDoc(project.id, JSON.stringify({ ...saved, project }), resolve));
  const entries = listProjects();
  writeIndex([entryFor(project, Date.now(), entries.find((entry) => entry.id === id)?.thumb), ...entries]);
}

/**
 * The same edit can be open in two tabs. The one that is not being worked in takes over what the other has saved, so
 * that it never writes an older version over it. What was changed here and not saved yet comes first.
 */
onOtherTab([INDEX_KEY], () => {
  const { project, savedAt } = useProjectStore.getState();
  if (!project) return;
  const entry = listProjects().find((e) => e.id === project.id);
  if (!entry || entry.updatedAt <= ours) return;
  const changed = savedAt === null && useProjectStore.temporal.getState().pastStates.length > 0;
  if (changed) return;
  void loadProject(project.id).then((saved) => {
    const now = useProjectStore.getState();
    if (!saved || now.project !== project) return;
    openProject(saved.project, saved.origin, saved.chat);
    useProjectStore.setState({ savedAt: entry.updatedAt });
  });
});

/** Saves shortly after edits settle, and immediately when the page is hidden. */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    if (useProjectStore.getState().savedAt === null) saveProject();
  };
  const unsubscribe = useProjectStore.subscribe((state, previous) => {
    if (state.project === previous.project && state.origin === previous.origin && state.chat === previous.chat) return;
    if (state.savedAt !== null) useProjectStore.setState({ savedAt: null });
    clearTimeout(timer);
    timer = setTimeout(saveProject, 400);
  });
  window.addEventListener("pagehide", flush);
  return () => {
    flush();
    unsubscribe();
    window.removeEventListener("pagehide", flush);
  };
}
