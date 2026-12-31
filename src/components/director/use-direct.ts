import { create } from "zustand";
import { toast } from "sonner";
import { newId } from "@/components/studio/actions";
import { requestPlan } from "@/lib/client/api";
import { notesFor } from "@/lib/direction/words";
import { redirectProject } from "@/lib/edl/applyPlan";
import { DIRECTOR_LAYER } from "@/lib/edl/layers";
import type { Brief } from "@/lib/ai/providers";
import { directionById } from "@/store/direction-store";
import { editProject, updateOrigin, useProjectStore } from "@/store/project-store";
import { directorRequest, useSettings } from "@/store/settings-store";
import { select } from "@/store/ui-store";
import type { AiEditPlan } from "@/types/timeline";

/**
 * What someone asks the director for, and how that is going. It is kept outside the panel, because another tab may
 * take the panel's place while a note is half written, or while the answer is still on its way.
 */
interface DirectState {
  notes: string;
  /** How many graphics, when it is not to be what the settings or the direction say. */
  amount: Brief["density"] | null;
  transitions: boolean;
  busy: boolean;
  error: string | null;
}
const START: DirectState = { notes: "", amount: null, transitions: true, busy: false, error: null };
export const useDirect = create<DirectState>()(() => START);

let running: AbortController | null = null;
export const cancelDirecting = (): void => running?.abort();
/** Leaves the open edit. An answer that is still on its way was meant for that one and for no other. */
export function leaveDirector(): void {
  running?.abort();
  running = null;
  useDirect.setState(START);
}

export function placePlan(plan: AiEditPlan, by: { director: "model" | "rules"; model?: string }, extra: string[] = []): void {
  const words = useProjectStore.getState().origin?.words ?? [];
  let result: string[] = [];
  let placed = 0;
  editProject((p) => {
    const { project, notes: pacing } = redirectProject(p, plan, words, { transitions: useDirect.getState().transitions, idPrefix: newId("ai") });
    result = pacing;
    placed = project.overlays.filter((o) => o.layer === DIRECTOR_LAYER).length;
    return project;
  }, { label: by.director === "model" ? "Directed again with AI" : "Directed again with the built-in rules" });
  updateOrigin({ director: by.director, model: by.model, notes: [...extra, ...result] });
  select(null);
  toast.success(`Placed ${placed} ${placed === 1 ? "graphic" : "graphics"}. Undo brings the old ones back.`);
}

export async function directAgain(density: Brief["density"]): Promise<void> {
  const { origin, chat } = useProjectStore.getState();
  if (useDirect.getState().busy || !origin) return;
  const controller = new AbortController();
  const { signal } = controller;
  running = controller;
  useDirect.setState({ busy: true, error: null });
  const direction = directionById(chat.direction?.id ?? null);
  const notes = [useSettings.getState().brief.notes, direction ? notesFor(direction) : "", useDirect.getState().notes].filter((n) => n.trim()).join("\n").slice(0, 2000);
  try {
    const { plan, model, notes: said } = await requestPlan({ transcript: origin.words ?? [], director: directorRequest(), brief: { notes, density } }, signal);
    signal.throwIfAborted();
    placePlan(plan, { director: "model", model }, said);
  } catch (cause) {
    if (signal.aborted) return;
    const error = cause instanceof Error ? cause.message : "The director could not finish. Try again.";
    useDirect.setState({ error });
    // The panel may be out of sight by now.
    toast.error("The director could not finish", { description: error });
  } finally {
    if (running === controller) { running = null; useDirect.setState({ busy: false }); }
  }
}
