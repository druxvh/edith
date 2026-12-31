"use client";

import { Compass, Copy, Download, FileUp, SlidersHorizontal } from "lucide-react";
import { useRef } from "react";
import { copyDirection, exportDirection, importDirection, openDirection, removeDirectionById, studyFiles } from "@/components/directions/actions";
import { DirectionFace } from "@/components/directions/direction-face";
import { CardList } from "@/components/shell/card-list";
import { Button } from "@/components/ui/button";
import { useDirections } from "@/store/direction-store";
import type { EditDirection } from "@/types/direction";

/** Someone's directions as cards. */
export function DirectionList({ onUse, use, following, className }: { onUse: (direction: EditDirection) => void; use: string; /** The one the open video follows. */ following?: string; className?: string }) {
  const directions = useDirections((state) => state.directions);
  return (
    <CardList
      items={directions}
      face={(direction, look) => <DirectionFace direction={direction} className={look} />}
      detail={(direction) => direction.summary}
      use={use}
      onUse={onUse}
      current={following}
      actions={(direction) => [
        { label: "Open the board", icon: SlidersHorizontal, run: () => openDirection(direction) },
        { label: "Duplicate", icon: Copy, run: () => copyDirection(direction) },
        { label: "Save to a file", icon: Download, run: () => void exportDirection(direction) },
      ]}
      onRemove={removeDirectionById}
      removal="Videos that follow it stay as they are and remember what it says. The preset itself cannot be brought back, unless you saved it to a file."
      className={className}
    />
  );
}

/** Ways to get a direction: from references, or from a file. */
export function DirectionButtons() {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button variant="secondary" size="sm" onClick={() => studyFiles()}><Compass aria-hidden="true" />Study a reference</Button>
      <Button variant="ghost" size="sm" onClick={() => input.current?.click()}><FileUp aria-hidden="true" />From a file</Button>
      <input ref={input} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="Choose a direction file" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void importDirection(file); }} />
    </div>
  );
}
