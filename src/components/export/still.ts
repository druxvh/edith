import { toast } from "sonner";
import { mapKeys } from "@/remotion/maps/keys";
import { currentFrame } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";

export const fileSlug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "edith-export";

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Renders the frame under the playhead at full size, exactly as the export would draw it. */
export async function exportStill(): Promise<void> {
  const { project } = useProjectStore.getState();
  if (!project) return;
  const frame = currentFrame();
  const waiting = toast.loading("Rendering this frame");
  try {
    const response = await fetch("/api/render/still", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project, frame, maps: mapKeys() }) });
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "The frame could not be rendered.");
    downloadBlob(await response.blob(), `${fileSlug(project.title)}-${frame}.png`);
    toast.success("Saved the frame as a picture.", { id: waiting });
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "The frame could not be rendered.", { id: waiting });
  }
}
