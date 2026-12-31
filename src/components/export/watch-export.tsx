"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { shorten } from "@/lib/library/names";
import { setExport, setExportProblem, useExport, type Export } from "@/store/export-store";
import { useUiStore } from "@/store/ui-store";

const StatusSchema = z.object({
  status: z.enum(["preparing", "rendering", "done", "error", "cancelled"]),
  progress: z.number(),
  error: z.string().nullish(),
  note: z.string().nullish(),
});
const POLL_MS = 600;

export const fileOf = ({ id, title }: Pick<Export, "id" | "title">): string => `/api/render/${id}/file?name=${encodeURIComponent(title)}`;

/** Whether the page that shows the export is in front, so that nobody has to be told. */
const inSight = (edit: string) => location.pathname.startsWith("/editor") && location.hash === `#${edit}` && useUiStore.getState().mode === "export";

/**
 * Follows the export that is on its way, whatever is open meanwhile, and says when it is ready. An export takes
 * minutes, and nobody should have to sit and watch it.
 */
export function WatchExport() {
  const watched = useExport(({ render }) => (render?.id && (render.status === "preparing" || render.status === "rendering") ? render.id : undefined));
  useEffect(() => {
    if (!watched) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let missed = 0;
    const over = (message: string | null) => {
      const { render } = useExport.getState();
      if (render?.id !== watched) return;
      setExport(null);
      setExportProblem(message);
      if (message && !inSight(render.edit)) toast.error(`“${shorten(render.title, 30)}” could not be exported`, { description: message });
    };
    const poll = async () => {
      const response = await fetch(`/api/render/${watched}`).catch(() => null);
      if (stopped) return;
      // One that was started before this page was loaded may be long gone. Nobody has to hear about that.
      if (response?.status === 404) return over(useExport.getState().render?.found ? null : "The server lost track of this export. Start it again.");
      const status = response?.ok ? StatusSchema.safeParse(await response.json().catch(() => null)).data : undefined;
      if (stopped) return;
      if (!status) {
        // The export goes on without anyone asking, so a question that got lost is asked again.
        missed += 1;
        timer = setTimeout(poll, Math.min(8000, POLL_MS * 2 ** missed));
        return;
      }
      missed = 0;
      if (status.status === "error") return over(status.error ?? "The render failed.");
      const { render } = useExport.getState();
      if (render?.id !== watched) return;
      if (status.status === "done" && !render.found && !inSight(render.edit)) {
        toast.success(`“${shorten(render.title, 30)}” is exported`, { duration: 20_000, action: { label: "Download", onClick: () => { location.assign(fileOf(render)); } } });
      }
      setExport({ ...render, found: false, status: status.status, progress: status.progress, note: status.note, left: status.progress > 0.08 ? ((Date.now() - render.startedAt) / 1000 / status.progress) * (1 - status.progress) : null });
      timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [watched]);
  return null;
}
