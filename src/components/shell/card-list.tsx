"use client";

import { Ellipsis, Trash2, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface CardAction { label: string; icon: LucideIcon; run: () => void }

/** Things someone has saved, as cards. What a click does depends on where they are shown. */
export function CardList<T extends { id: string; name: string }>({ items, face, detail, use, onUse, current, actions, onRemove, removal, className }: {
  items: T[];
  face: (item: T, className: string) => ReactNode;
  detail: (item: T) => string;
  /** What a click does, in a word or two. */
  use: string;
  onUse: (item: T) => void;
  /** The one the open video has. */
  current?: string;
  actions: (item: T) => CardAction[];
  onRemove: (id: string) => void;
  /** What deleting one means. */
  removal: string;
  className?: string;
}) {
  const [removing, setRemoving] = useState<T | null>(null);
  return (
    <>
      <ul className={cn("grid gap-x-3 gap-y-4", className)}>
        {items.map((item) => (
          <li key={item.id} className="group/card relative min-w-0">
            {face(item, cn("aspect-video rounded-xl ring-1 ring-white/12 transition-shadow group-hover/card:ring-white/55", current === item.id && "ring-2 ring-white"))}
            <div className="mt-2 flex items-start gap-1 pl-0.5">
              <span className="min-w-0 flex-1">
                <button type="button" onClick={() => onUse(item)} className="block w-full truncate text-left font-medium text-white outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"><span className="sr-only">{use}: </span>{item.name}</button>
                <span className="line-clamp-2 text-xs text-pretty text-muted-foreground">{detail(item)}</span>
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`More for ${item.name}`} className="relative z-10 text-muted-foreground"><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {actions(item).map(({ label, icon: Icon, run }) => <DropdownMenuItem key={label} onSelect={run}><Icon aria-hidden="true" />{label}</DropdownMenuItem>)}
                  <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(item)}><Trash2 aria-hidden="true" />Delete</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent showCloseButton={false} className="gap-3 p-5 sm:max-w-sm">
          <DialogTitle>Delete “{removing?.name}”?</DialogTitle>
          <DialogDescription>{removal}</DialogDescription>
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)}>Keep</Button>
            <Button variant="destructive" onClick={() => { if (removing) onRemove(removing.id); setRemoving(null); }}>Delete</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
