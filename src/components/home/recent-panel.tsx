"use client";

import { Copy, Ellipsis, FolderOpen, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Panel, PanelTitle } from "@/components/bench/panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatClock } from "@/lib/edl/time";
import { getPreset } from "@/remotion/presets";
import { copyProject, deleteProject, type ProjectEntry } from "@/store/project-store";

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function ago(at: number, now: number): string {
  const minutes = Math.round((at - now) / 60_000);
  if (minutes > -1) return "just now";
  if (minutes > -60) return relative.format(minutes, "minute");
  if (minutes > -60 * 24) return relative.format(Math.round(minutes / 60), "hour");
  return relative.format(Math.round(minutes / 60 / 24), "day");
}

export function RecentPanel({ entries, now, onChange }: { entries: ProjectEntry[]; now: number; onChange: () => void }) {
  const [removing, setRemoving] = useState<ProjectEntry | null>(null);
  return (
    <Panel label="Recent edits">
      <PanelTitle>Recent edits</PanelTitle>
      <ul className="thin-scroll min-h-0 flex-1 overflow-y-auto p-1.5">
        {entries.map((entry) => (
          <li key={entry.id} className="group/entry relative flex items-center gap-3 rounded-md p-1.5 hover:bg-white/7">
            <span className="flex h-12 w-[4.75rem] shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-black ring-1 ring-white/10">
              {/* A tiny data URL from the clip itself, so there is nothing for an image service to do. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {entry.thumb ? <img src={entry.thumb} alt="" className="size-full object-cover" /> : <FolderOpen className="size-4 text-muted-foreground" aria-hidden="true" />}
            </span>
            <span className="min-w-0 flex-1">
              <Link href={`/editor#${entry.id}`} className="block truncate outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring">{entry.title}</Link>
              <span className="block truncate text-xs text-muted-foreground tabular">{formatClock(entry.seconds)}, {entry.aspect}, {getPreset(entry.presetId).name}</span>
              <span className="block text-xs text-muted-foreground">{ago(entry.updatedAt, now)}</span>
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`More for ${entry.title}`} className="relative z-10 opacity-60 group-hover/entry:opacity-100"><Ellipsis /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuItem onSelect={() => { copyProject(entry.id); onChange(); }}><Copy aria-hidden="true" />Duplicate</DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(entry)}><Trash2 aria-hidden="true" />Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        ))}
      </ul>
      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent showCloseButton={false} className="gap-3 p-5 sm:max-w-sm">
          <DialogTitle>Delete “{removing?.title}”?</DialogTitle>
          <DialogDescription>The edit is removed from this browser and cannot be brought back. The uploaded clip stays on the server.</DialogDescription>
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)}>Keep</Button>
            <Button variant="destructive" onClick={() => { if (removing) deleteProject(removing.id); setRemoving(null); onChange(); }}>Delete</Button>
          </div>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
