"use client";

import { Copy, Ellipsis, FolderOpen, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatClock } from "@/lib/edl/time";
import { copyProject, deleteProject, type ProjectEntry } from "@/store/project-store";

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function ago(at: number, now: number): string {
  const minutes = Math.round((at - now) / 60_000);
  if (minutes > -1) return "just now";
  if (minutes > -60) return relative.format(minutes, "minute");
  if (minutes > -60 * 24) return relative.format(Math.round(minutes / 60), "hour");
  return relative.format(Math.round(minutes / 60 / 24), "day");
}

/** A frame of the clip, or a plain sign when there is none or its file has gone. */
function Picture({ src }: { src?: string }) {
  const [lost, setLost] = useState(false);
  if (!src || lost) return <FolderOpen className="size-5 text-muted-foreground" aria-hidden="true" />;
  // A small data URL from the clip itself, so there is nothing for an image service to do.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className="size-full object-cover" onError={() => setLost(true)} />;
}

/** Earlier edits as pictures. The whole card opens one; the menu holds the rest. */
export function RecentEdits({ entries, now, onChange }: { entries: ProjectEntry[]; now: number; onChange: () => void }) {
  const [removing, setRemoving] = useState<ProjectEntry | null>(null);
  return (
    <section aria-labelledby="recent-edits">
      <h2 id="recent-edits" className="mb-3 text-[0.9375rem] font-semibold text-white">Recent edits</h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] gap-x-3 gap-y-4">
        {entries.map((entry) => (
          <li key={entry.id} className="group/entry relative">
            <span className="flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-panel ring-1 ring-white/10 transition-shadow group-hover/entry:ring-white/50">
              <Picture src={entry.thumb} />
              <span className="absolute top-2 left-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[0.6875rem] text-white tabular">{formatClock(entry.seconds)}</span>
            </span>
            <div className="mt-2 flex items-start gap-1 pl-0.5">
              <span className="min-w-0 flex-1">
                <Link href={`/editor#${entry.id}`} className="block truncate font-medium text-white outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring">{entry.title}</Link>
                <span className="block text-xs text-muted-foreground">{entry.aspect}, {ago(entry.updatedAt, now)}</span>
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`More for ${entry.title}`} className="relative z-10 text-muted-foreground"><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-36">
                  <DropdownMenuItem onSelect={() => void copyProject(entry.id).then(onChange)}><Copy aria-hidden="true" />Duplicate</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(entry)}><Trash2 aria-hidden="true" />Delete</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent showCloseButton={false} className="gap-3 p-5 sm:max-w-sm">
          <DialogTitle>Delete “{removing?.title}”?</DialogTitle>
          <DialogDescription>The edit is removed from this browser and cannot be brought back. The uploaded clip stays on this computer.</DialogDescription>
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)}>Keep</Button>
            <Button variant="destructive" onClick={() => { if (removing) deleteProject(removing.id); setRemoving(null); onChange(); }}>Delete</Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
