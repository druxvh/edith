import { temporal } from "zundo";
import { create, useStore } from "zustand";
import { z } from "zod";
import { AiEditResponseSchema, TimelineProjectSchema, TranscribeResponseSchema, type TimelineProject } from "@/types/timeline";

/** How the edit came to be. Shown to the user, never undoable, never rendered. */
export const EditOriginSchema = z.object({
  transcript: TranscribeResponseSchema.shape.source,
  director: AiEditResponseSchema.shape.director,
  stats: AiEditResponseSchema.shape.stats,
  notes: z.array(z.string()),
});
export type EditOrigin = z.infer<typeof EditOriginSchema>;

interface ProjectState {
  project: TimelineProject | null;
  origin: EditOrigin | null;
}

/**
 * The document. Only `project` is tracked by undo. The playhead lives in `playback-store`,
 * so scrubbing at 60fps never notifies anything subscribed here.
 */
export const useProjectStore = create<ProjectState>()(
  temporal((): ProjectState => ({ project: null, origin: null }), {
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
  const merges = mergeKey !== undefined && lastEdit?.key === mergeKey && now - lastEdit.at < mergeWindow;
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
  useProjectStore.setState({ project, origin });
  useProjectStore.temporal.getState().clear();
}

/* ------------------------------------------------------------------ */
/* Autosave                                                            */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = "edith:project:v1";
const SavedSchema = z.object({ project: TimelineProjectSchema, origin: EditOriginSchema.nullable() });

export function saveProject(): void {
  const { project, origin } = useProjectStore.getState();
  if (!project) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ project, origin }));
  } catch (error) {
    console.warn("Autosave failed", error);
  }
}

export function readSavedProject(): z.infer<typeof SavedSchema> | null {
  try {
    const saved = SavedSchema.safeParse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
    return saved.success ? saved.data : null;
  } catch {
    return null;
  }
}

/** Saves shortly after edits settle, and immediately when the page is hidden. */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    saveProject();
  };
  const unsubscribe = useProjectStore.subscribe((state, previous) => {
    if (state.project === previous.project) return;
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
