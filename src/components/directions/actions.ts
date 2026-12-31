import { toast } from "sonner";
import { downloadBlob, fileSlug } from "@/components/export/still";
import { send, useChat } from "@/components/chat/use-chat";
import { footageOf } from "@/lib/client/footage";
import { followDirection } from "@/lib/direction/apply";
import { rememberedOf } from "@/lib/direction/words";
import { newId } from "@/lib/utils";
import { editProject, updateChat, useProjectStore } from "@/store/project-store";
import { directionFile, readDirectionFile, removeDirectionById, saveDirection } from "@/store/direction-store";
import { setUi } from "@/store/ui-store";
import type { EditDirection } from "@/types/direction";

/** Commands for directions, shared by Home, the library, the chat and the board. */

export const openDirection = (direction: EditDirection) => setUi({ direction: { open: direction } });
/** Opens the study, with files that were dropped or chosen somewhere else. */
export const studyFiles = (files: File[] = []) => setUi({ direction: { study: files.filter((f) => /^(video|image)\//.test(f.type) || /\.(mov|mp4|webm|jpe?g|png|webp)$/i.test(f.name)) } });

export const forgetDirection = () => updateChat((chat) => ({ ...chat, direction: null }));

/** Edits the open video in a direction: everything a setting can do at once, and the rest by asking, when there is someone to ask. */
export async function followHere(direction: EditDirection, { ask }: { /** Whether to go on in the chat with what needs judgement. */ ask: boolean }): Promise<void> {
  const { project } = useProjectStore.getState();
  if (!project) return;
  const footage = direction.manual.colour.tone && direction.manual.colour.match > 0 ? await footageOf(project) : [];
  editProject((p) => followDirection(p, direction, { newId, footage }), { label: `In the direction of “${direction.name}”` });
  updateChat((chat) => ({ ...chat, direction: rememberedOf(direction) }));
  if (ask && !useChat.getState().busy) {
    setUi({ mode: "chat" });
    void send(`Edit this video in the direction of “${direction.name}”.`, [{ kind: "reference", id: direction.id, label: direction.name }]);
    return;
  }
  toast.success(`This video follows “${direction.name}”`, { description: project.dressed ? "Its brand template keeps its own colours and captions." : "Look, captions, colour, cuts and music are set. Undo brings the old ones back." });
}

export function copyDirection(direction: EditDirection): void {
  if (!saveDirection({ ...direction, id: newId("direction"), name: `${direction.name} copy`.slice(0, 60), updatedAt: Date.now() })) toast.error("The browser has no room left for another direction.");
}
export async function exportDirection(direction: EditDirection): Promise<void> {
  try {
    downloadBlob(await directionFile(direction), `${fileSlug(direction.name)}.edith-direction.json`);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "The direction could not be saved to a file.");
  }
}
export async function importDirection(file: File): Promise<void> {
  const waiting = toast.loading("Reading the direction");
  try {
    const direction = await readDirectionFile(file, newId("direction"));
    if (!saveDirection(direction)) throw new Error("The browser has no room left for another direction.");
    toast.success(`Added “${direction.name}”`, { id: waiting });
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "That direction could not be read.", { id: waiting });
  }
}
export { removeDirectionById };
