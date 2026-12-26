"use client";

import { Minus, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Segmented } from "@/components/bench/fields";
import { IconButton } from "@/components/bench/icon-button";
import { newLayers } from "@/components/studio/actions";
import { DRAWN_ROLES, HEARD_ROLES, ROLE_HINTS, ROLE_ICONS } from "@/components/timeline/layer-meta";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ROLE_NAMES, type LayerPlace } from "@/lib/edl/layers";
import { blockLabel } from "@/lib/library/names";
import { setPreference, useLayout } from "@/store/layout-store";
import { useProjectStore } from "@/store/project-store";
import { useUiStore } from "@/store/ui-store";
import type { LayerRole } from "@/types/timeline";

const MOST_AT_ONCE = 12;

/** Choose what a new layer is for, where it goes and how many to add. */
export function AddLayer({ children, side = "bottom", align = "start" }: { children: ReactNode; side?: "top" | "bottom"; align?: "start" | "center" | "end" }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent side={side} align={align} className="w-[19rem]" aria-label="Add layers"
        // The first kind is ready to be added with Enter.
        onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-role]")?.focus(); }}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <Picker onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

function Picker({ onDone }: { onDone: () => void }) {
  const [count, setCount] = useState(1);
  const place = useLayout((state) => state.layerPlace);
  const selection = useUiStore((state) => state.selection);
  const chosen = useProjectStore(({ project }) => (!project || !selection ? null : selection.track === "layer" ? (project.layers.find((l) => l.id === selection.id)?.name ?? null) : blockLabel(project, selection)));
  const add = (role: LayerRole) => {
    onDone();
    newLayers(role, { count, place: place === "above" && !chosen ? "front" : place });
  };
  const tiles = (roles: LayerRole[]) => (
    <div className="grid grid-cols-2 gap-1.5">
      {roles.map((role) => {
        const Icon = ROLE_ICONS[role];
        return (
          <button key={role} type="button" data-role={role} onClick={() => add(role)} className="flex min-h-13 items-start gap-2 rounded-lg bg-white/5 p-2 text-left outline-none hover:bg-white/12 focus-visible:ring-2 focus-visible:ring-ring">
            <Icon className="mt-0.5 size-3.5 shrink-0 text-foreground" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-[0.8125rem] leading-4.5 font-medium text-white">{ROLE_NAMES[role]}</span>
              <span className="block text-[0.6875rem] leading-3.5 text-pretty text-muted-foreground">{ROLE_HINTS[role]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-sm font-semibold text-white">{count === 1 ? "Add a layer" : `Add ${count} layers`}</h3>
        <span className="text-xs text-muted-foreground" id="layer-count">How many</span>
        <span role="group" aria-labelledby="layer-count" className="flex items-center rounded-md bg-field ring-1 ring-line">
          <IconButton label="One fewer" size="icon-xs" disabled={count === 1} onClick={() => setCount(count - 1)}><Minus /></IconButton>
          <span aria-live="polite" className="w-5 text-center text-[0.8125rem] text-value tabular">{count}</span>
          <IconButton label="One more" size="icon-xs" disabled={count === MOST_AT_ONCE} onClick={() => setCount(count + 1)}><Plus /></IconButton>
        </span>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">Seen</p>
        {tiles(DRAWN_ROLES)}
        <Segmented<LayerPlace>
          label="Where they go"
          value={place}
          onChange={(layerPlace) => setPreference({ layerPlace })}
          options={[{ value: "front", label: "In front" }, { value: "above", label: "Above selected" }, { value: "behind", label: "Behind video" }]}
        />
        {place === "above" ? <p className="truncate text-[0.6875rem] text-muted-foreground">{chosen ? `Right above ${chosen}` : "Nothing is selected, so in front of the other graphics"}</p> : null}
      </div>
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">Heard</p>
        {tiles(HEARD_ROLES)}
      </div>
    </div>
  );
}
