"use client";

import { Camera, ChevronLeft, ChevronRight, ImagePlus, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/bench/icon-button";
import { Button } from "@/components/ui/button";
import { grabFrame, uploadFile } from "@/lib/client/api";
import { timelineToSource } from "@/lib/edl/segments";
import { isClip } from "@/remotion/graphics/material";
import { usePlaybackStore } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";

export const PICTURE_FILES = "image/png,image/jpeg,image/webp,image/svg+xml";
export const PICTURE_AND_CLIP_FILES = `${PICTURE_FILES},video/mp4,video/quicktime,video/webm`;

/** The moment of the recording under the playhead, stored as a picture like any other. */
async function pictureFromVideo(): Promise<string> {
  const { project } = useProjectStore.getState();
  if (!project?.aRollSrc) throw new Error("There is no recording to take a picture from.");
  const frame = timelineToSource(project.aRollSegments, usePlaybackStore.getState().currentFrame);
  return uploadFile(await grabFrame(project.aRollSrc, frame / project.fps));
}

/** Pictures and clips in the order they appear, added a handful at a time. */
export function PictureList({ label, value, max, onChange }: { label: string; value: string[]; max: number; onChange: (value: string[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const room = max - value.length;
  const run = async (what: string, work: () => Promise<string[]>) => {
    setBusy(what);
    try {
      onChange([...value, ...(await work())].slice(0, max));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be added.");
    } finally {
      setBusy(null);
    }
  };
  const move = (from: number, by: number) => onChange(value.map((_, i) => value[i === from ? from + by : i === from + by ? from : i]));
  return (
    <fieldset>
      <legend className="mb-1 flex w-full justify-between text-muted-foreground"><span>{label}</span><span className="tabular-nums">{value.length} of {max}</span></legend>
      {value.length > 0 ? (
        <ol className="mb-1.5 grid grid-cols-3 gap-1.5">
          {value.map((src, i) => (
            <li key={`${src}-${i}`} className="group relative aspect-video overflow-hidden rounded-md bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element -- served by this app, already the right size */}
              {isClip(src) ? <video src={src} muted preload="metadata" className="size-full object-cover" /> : <img src={src} alt={`${label} ${i + 1}`} className="size-full object-cover" />}
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/70 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                <IconButton label={`Move picture ${i + 1} earlier`} size="icon-xs" disabled={i === 0} onClick={() => move(i, -1)}><ChevronLeft /></IconButton>
                <IconButton label={`Remove picture ${i + 1}`} size="icon-xs" onClick={() => onChange(value.filter((_, j) => j !== i))}><X /></IconButton>
                <IconButton label={`Move picture ${i + 1} later`} size="icon-xs" disabled={i === value.length - 1} onClick={() => move(i, 1)}><ChevronRight /></IconButton>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      <input
        ref={input}
        type="file"
        multiple
        accept={PICTURE_AND_CLIP_FILES}
        className="sr-only"
        tabIndex={-1}
        aria-label={`Choose ${label.toLowerCase()}`}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])].slice(0, room);
          event.target.value = "";
          if (files.length > 0) void run("Adding", async () => {
            const added: string[] = [];
            for (const file of files) added.push(await uploadFile(file));
            return added;
          });
        }}
      />
      <div className="flex flex-wrap gap-1.5">
        <Button variant="secondary" size="sm" disabled={room <= 0 || busy !== null} onClick={() => input.current?.click()}><ImagePlus aria-hidden="true" />{busy ?? "Add pictures"}</Button>
        <Button variant="ghost" size="sm" disabled={room <= 0 || busy !== null} title="Takes a picture of the recording at the playhead" onClick={() => void run("Adding", async () => [await pictureFromVideo()])}><Camera aria-hidden="true" />From the video</Button>
      </div>
    </fieldset>
  );
}
