import { create } from "zustand";
import { z } from "zod";
import { RenderOptionsSchema, type TimelineProject } from "@/types/timeline";

/**
 * The export that is being made, or was made last. There is one at a time, it belongs to one edit, and it goes on
 * while other pages are open or this one is loaded again, so what is needed to find it is kept in the browser.
 */
const KnownSchema = z.object({
  id: z.string().min(1).max(80),
  /** The edit it is made from, by id and by name. */
  edit: z.string(),
  title: z.string(),
  /** Tells whether the edit has changed since. */
  mark: z.string(),
  options: RenderOptionsSchema,
  startedAt: z.number(),
});
export type ExportStatus = "preparing" | "rendering" | "done" | "error" | "cancelled";
export interface Export extends z.infer<typeof KnownSchema> {
  status: ExportStatus;
  progress: number;
  /** Seconds to go, once there is enough progress to guess from. */
  left: number | null;
  /** Something to know about the finished video. */
  note?: string | null;
  /** Found again after the page was loaded. The server may have forgotten it by now, and that is nobody's fault. */
  found?: boolean;
}

const KEY = "edith:export:v1";
function load(): Export | null {
  if (typeof window === "undefined") return null;
  try {
    const known = KnownSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    return known.success ? { ...known.data, status: "preparing", progress: 0, left: null, found: true } : null;
  } catch {
    return null;
  }
}
export const useExport = create<{ render: Export | null }>(() => ({ render: load() }));

export function setExport(change: Export | null | ((now: Export | null) => Export | null)): void {
  const { render: before } = useExport.getState();
  const render = typeof change === "function" ? change(before) : change;
  useExport.setState({ render });
  if (before?.id === render?.id) return;
  try {
    if (render?.id) localStorage.setItem(KEY, JSON.stringify(KnownSchema.parse(render)));
    else localStorage.removeItem(KEY);
  } catch {
    // Full or switched off. The export goes on all the same, only a reload would lose sight of it.
  }
}

/** A short name for exactly this state of an edit. */
export function markOf(project: TimelineProject): string {
  const text = JSON.stringify(project);
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${text.length.toString(36)}`;
}
