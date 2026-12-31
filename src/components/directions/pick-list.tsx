"use client";

import { Check, Plus, Search, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** Several things chosen from a long list, in an order that matters. */
export function PickList<T extends string>({ label, options, value, max, empty, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: readonly T[]; max: number; /** What it means when nothing is chosen. */ empty: string; onChange: (value: T[]) => void }) {
  const [query, setQuery] = useState("");
  const name = (id: T) => options.find((o) => o.value === id)?.label ?? id;
  const found = options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id: T) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id].slice(-max));
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-center gap-1">
        {value.map((id) => (
          <span key={id} className="flex h-6.5 items-center gap-0.5 rounded-full bg-white/10 pr-1 pl-2.5 text-xs">
            {name(id)}
            <button type="button" aria-label={`Take “${name(id)}” out`} onClick={() => toggle(id)} className="flex size-5 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-white/15 hover:text-white focus-visible:ring-1 focus-visible:ring-ring"><X className="size-3" aria-hidden="true" /></button>
          </span>
        ))}
        {value.length === 0 ? <span className="mr-1 text-xs text-muted-foreground">{empty}</span> : null}
        <Popover onOpenChange={() => setQuery("")}>
          <PopoverTrigger asChild><Button variant="ghost" size="xs" aria-label={`Add to ${label.toLowerCase()}`}><Plus aria-hidden="true" />Add</Button></PopoverTrigger>
          <PopoverContent align="start" className="w-60 p-1.5">
            {options.length > 9 ? (
              <div className="relative mb-1">
                <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <input type="search" autoFocus value={query} aria-label={`Search ${label.toLowerCase()}`} placeholder="Search" onChange={(event) => setQuery(event.target.value)} className="h-7.5 w-full rounded-md bg-field pr-2 pl-8 ring-1 ring-line outline-none placeholder:text-muted-foreground focus-visible:ring-ring" />
              </div>
            ) : null}
            <ul className="thin-scroll max-h-56 overflow-y-auto" aria-label={label}>
              {found.length === 0 ? <li className="px-2.5 py-2 text-xs text-muted-foreground">Nothing is called that.</li> : found.map((o) => {
                const on = value.includes(o.value);
                return <li key={o.value}><button type="button" aria-pressed={on} onClick={() => toggle(o.value)} className={cn("flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-left outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-ring", on && "text-white")}><span className="min-w-0 flex-1 truncate">{o.label}</span>{on ? <Check className="size-3.5 text-value" aria-hidden="true" /> : null}</button></li>;
              })}
            </ul>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

/** Sentences that can be written, changed and thrown away. */
export function LineList({ label, hint, value, max, placeholder, onChange }: { label: string; hint?: string; value: readonly string[]; max: number; placeholder: string; onChange: (value: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => { const line = draft.trim(); if (line) onChange([...value, line]); setDraft(""); };
  return (
    <div className="min-w-0">
      <p className="text-muted-foreground">{label}</p>
      {hint ? <p className="mt-0.5 text-xs text-pretty text-muted-foreground">{hint}</p> : null}
      <ul className="mt-1.5 space-y-1">
        {value.map((line, i) => (
          <li key={i} className="flex items-start gap-1 rounded-md bg-white/5 pr-1 focus-within:ring-1 focus-within:ring-ring">
            <textarea value={line} maxLength={240} rows={Math.max(1, Math.ceil(line.length / 40))} aria-label={`${label}, line ${i + 1}`} onChange={(event) => onChange(value.map((v, k) => (k === i ? event.target.value.replace(/\n/g, " ") : v)))} onBlur={(event) => { if (!event.target.value.trim()) onChange(value.filter((_, k) => k !== i)); }} className="min-w-0 flex-1 resize-none bg-transparent px-2.5 py-1.5 leading-snug outline-none" />
            <button type="button" aria-label={`Take out “${line}”`} onClick={() => onChange(value.filter((_, k) => k !== i))} className="mt-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-ring"><X className="size-3.5" aria-hidden="true" /></button>
          </li>
        ))}
        {value.length < max ? (
          <li className="flex gap-1">
            <input value={draft} maxLength={240} placeholder={placeholder} aria-label={`Add to ${label.toLowerCase()}`} onChange={(event) => setDraft(event.target.value)} onBlur={add} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }} className="h-7.5 min-w-0 flex-1 rounded-md bg-transparent px-2.5 ring-1 ring-line outline-none ring-inset placeholder:text-muted-foreground focus-visible:ring-ring" />
          </li>
        ) : null}
      </ul>
    </div>
  );
}
