"use client";

import { Building2, Globe, Loader2, Map as MapIcon, MapPin, Route, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { findPlaces } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import type { Place } from "@/types/map";

const ICONS = { country: Globe, region: MapIcon, city: MapPin, district: MapPin, street: Route, building: Building2 };

/** Finds places while someone types, and hands over the one they choose. */
export function PlaceSearch({ placeholder, onPick, className }: { placeholder: string; onPick: (place: Place) => void; className?: string }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; places: Place[]; error?: string } | null>(null);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const list = useId();
  const input = useRef<HTMLInputElement>(null);
  const wanted = query.trim();

  useEffect(() => {
    if (wanted.length < 2) return;
    const controller = new AbortController();
    // The search is run for everybody, so it is asked once the typing pauses.
    const timer = setTimeout(() => {
      findPlaces(wanted, controller.signal).then((places) => { setFound({ query: wanted, places }); setActive(0); }).catch((error: unknown) => { if (!controller.signal.aborted) setFound({ query: wanted, places: [], error: error instanceof Error ? error.message : "The search did not work." }); });
    }, 260);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [wanted]);

  const places = wanted.length >= 2 && found ? found.places : [];
  const waiting = wanted.length >= 2 && found?.query !== wanted;
  const pick = (place: Place | undefined) => {
    if (!place) return;
    onPick(place);
    setQuery("");
    setFound(null);
    setOpen(false);
    input.current?.blur();
  };
  return (
    <div className={cn("relative", className)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
      <Search className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        ref={input}
        role="combobox"
        aria-expanded={open && wanted.length >= 2}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={places[active] ? `${list}-${active}` : undefined}
        aria-label={placeholder}
        value={query}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); if (places.length > 0) setActive((active + (event.key === "ArrowDown" ? 1 : -1) + places.length) % places.length); }
          else if (event.key === "Enter") { event.preventDefault(); if (!waiting) pick(places[active]); }
          else if (event.key === "Escape") { if (query) setQuery(""); else event.currentTarget.blur(); }
        }}
        className="h-9 w-full rounded-lg bg-[#101012]/92 pr-9 pl-9 shadow-lg ring-1 ring-white/16 backdrop-blur outline-none placeholder:text-muted-foreground focus-visible:ring-ring"
      />
      {waiting ? <Loader2 className="absolute top-1/2 right-3 z-10 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
      {open && wanted.length >= 2 && found && !(waiting && places.length === 0) ? (
        <ul id={list} role="listbox" aria-label="Places" className="thin-scroll absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg bg-popover p-1 shadow-2xl ring-1 ring-white/14">
          {places.length === 0 ? <li className="px-2.5 py-2 text-xs text-pretty text-muted-foreground">{found.error ?? "No place is called that. Try the city as well."}</li> : places.map((place, i) => {
            const Icon = ICONS[place.kind];
            return (
              <li key={place.id} id={`${list}-${i}`} role="option" aria-selected={i === active} onPointerMove={() => setActive(i)} onPointerDown={(event) => { event.preventDefault(); pick(place); }} className={cn("flex cursor-default items-center gap-2.5 rounded-md px-2.5 py-1.5", i === active && "bg-white/12")}>
                <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0"><span className="block truncate text-white">{place.name}</span>{place.detail ? <span className="block truncate text-xs text-muted-foreground">{place.detail}</span> : null}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
