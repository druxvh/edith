import { useState } from "react";
import { usePlayhead } from "@/hooks/use-playhead";
import type { BlockRef } from "@/lib/edl/edit";
import { visibilityOf, type Visibility } from "@/lib/edl/visibility";
import { useProjectStore } from "@/store/project-store";

const SEEN: Visibility = { seen: true };

/** Whether something can be seen where the playhead is, and if not, why. */
export function useSeen(ref: BlockRef | null): Visibility {
  const project = useProjectStore((state) => state.project)!;
  const [answer, setAnswer] = useState<Visibility>(SEEN);
  usePlayhead((frame) => {
    const next = ref ? visibilityOf(project, ref, frame) : SEEN;
    setAnswer((old) => (old.seen === next.seen && (old.seen || (!next.seen && old.reason === next.reason)) ? old : next));
  }, [project, ref?.id, ref?.track]);
  return ref ? answer : SEEN;
}
