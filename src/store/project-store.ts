import { temporal } from "zundo";
import { create, useStore } from "zustand";
import { z } from "zod";
import { aspectOf } from "@/lib/edl/edit";
import { AiEditResponseSchema, TimelineProjectSchema, TranscribeResponseSchema, TranscriptWordSchema, type TimelineProject } from "@/types/timeline";

/** How the edit came to be. Shown to the user, never undoable, never rendered. */
export const EditOriginSchema = z.object({
  transcript: TranscribeResponseSchema.shape.source,
  director: AiEditResponseSchema.shape.director,
  model: z.string().optional(),
  stats: AiEditResponseSchema.shape.stats,
  notes: z.array(z.string()),
  /** What was said, with source timings. Lets people edit by transcript and direct again. */
  words: z.array(TranscriptWordSchema).default([]),
});
export type EditOrigin = z.infer<typeof EditOriginSchema>;

interface ProjectState {
  project: TimelineProject | null;
  origin: EditOrigin | null;
  /** When this edit last reached storage, or null while there are changes that have not. */
  savedAt: number | null;
}

/**
 * The document. Only `project` is tracked by undo. The playhead lives in `playback-store`,
 * so scrubbing at 60fps never notifies anything subscribed here.
 */
export const useProjectStore = create<ProjectState>()(
  temporal((): ProjectState => ({ project: null, origin: null, savedAt: null }), {
    partialize: (state) => ({ project: state.project }),
    equality: (past, current) => past.project === current.project,
    limit: 200,
  }),
);

export const useHistory = <T>(selector: (state: ReturnType<typeof useProjectStore.temporal.getState>) => T) =>
  useStore(useProjectStore.temporal, selector);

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
 * Applies a pure edit. Edits sharing a `mergeKey` in quick succession become one undo step:
 * the first is recorded, the rest update the document while history is paused.
 */
export function editProject(
  edit: (project: TimelineProject) => TimelineProject,
  options: { mergeKey?: string; mergeWindow?: number } = {},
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
  if (merges) history.pause();
  useProjectStore.setState({ project: next });
  if (merges) history.resume();
}

export function undo() {
  lastEdit = null;
  useProjectStore.temporal.getState().undo();
}

export function redo() {
  lastEdit = null;
  useProjectStore.temporal.getState().redo();
}

export function openProject(project: TimelineProject, origin: EditOrigin | null) {
  lastEdit = null;
  useProjectStore.setState({ project, origin, savedAt: null });
  useProjectStore.temporal.getState().clear();
}

export const updateOrigin = (patch: Partial<EditOrigin>) =>
  useProjectStore.setState((state) => ({ origin: state.origin && { ...state.origin, ...patch } }));

/* ------------------------------------------------------------------ */
/* Saved projects                                                      */
/* ------------------------------------------------------------------ */

const INDEX_KEY = "edith:index:v2";
const docKey = (id: string) => `edith:doc:${id}`;
const DocSchema = z.object({ project: TimelineProjectSchema, origin: EditOriginSchema.nullable() });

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
  const entries = [entryFor(project, Date.now(), project.aRollSrc.startsWith("/sample/") ? "/sample/poster.jpg" : undefined)];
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

export function saveProject(thumb?: string): void {
  const { project, origin } = useProjectStore.getState();
  if (!project) return;
  try {
    const now = Date.now();
    localStorage.setItem(docKey(project.id), JSON.stringify({ project, origin }));
    const entries = listProjects();
    const known = entries.find((entry) => entry.id === project.id);
    writeIndex([entryFor(project, now, thumb ?? known?.thumb), ...entries.filter((entry) => entry.id !== project.id)]);
    useProjectStore.setState({ savedAt: now });
  } catch (error) {
    // Left unsaved on purpose: the header shows it, and the next edit tries again.
    console.warn("Autosave failed", error);
  }
}

export function readProject(id: string): z.infer<typeof DocSchema> | null {
  const saved = DocSchema.safeParse(parseStored(docKey(id)));
  return saved.success ? saved.data : null;
}

export function deleteProject(id: string): void {
  localStorage.removeItem(docKey(id));
  writeIndex(listProjects().filter((entry) => entry.id !== id));
}

export function copyProject(id: string): void {
  const saved = readProject(id);
  if (!saved) return;
  const project = { ...saved.project, id: crypto.randomUUID(), title: `${saved.project.title} copy` };
  localStorage.setItem(docKey(project.id), JSON.stringify({ ...saved, project }));
  const entries = listProjects();
  writeIndex([entryFor(project, Date.now(), entries.find((entry) => entry.id === id)?.thumb), ...entries]);
}

/** Saves shortly after edits settle, and immediately when the page is hidden. */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    if (useProjectStore.getState().savedAt === null) saveProject();
  };
  const unsubscribe = useProjectStore.subscribe((state, previous) => {
    if (state.project === previous.project && state.origin === previous.origin) return;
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
