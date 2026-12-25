"use client";

import { Clapperboard, Play, Upload } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { formatClock } from "@/lib/edl/time";
import { cn } from "@/lib/utils";

export interface Clip {
  kind: "sample" | "upload";
  title: string;
  previewUrl: string;
  poster?: string;
  durationInSeconds: number;
  width: number;
  height: number;
  file?: File;
}

export function ClipPicker({
  clip,
  busy,
  prompting,
  onFile,
  onSample,
}: {
  clip: Clip | null;
  busy: boolean;
  /** A look was chosen before a clip, so this is the only thing left to do. */
  prompting: boolean;
  onFile: (file: File) => void;
  onSample: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);

  const drag = (change: number) => (event: DragEvent) => {
    event.preventDefault();
    depth.current += change;
    setOver(depth.current > 0);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    depth.current = 0;
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file) onFile(file);
  };

  return (
    <div
      onDragEnter={drag(1)}
      onDragLeave={drag(-1)}
      onDragOver={(event) => event.preventDefault()}
      onDrop={drop}
      className={cn(
        "relative flex min-h-72 w-full flex-col items-center justify-center overflow-hidden rounded-xl py-8 sm:aspect-video sm:min-h-0 border border-dashed border-foreground/25 bg-card transition-colors",
        prompting && "border-solid border-foreground/80",
        over && "border-solid border-foreground bg-accent",
        clip && !over && "border-solid border-border",
      )}
    >
      <input
        ref={input}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,.mov"
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a video file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />

      {clip ? (
        <>
          <video
            key={clip.previewUrl}
            src={clip.kind === "upload" ? `${clip.previewUrl}#t=0.5` : undefined}
            poster={clip.poster}
            muted
            playsInline
            preload="metadata"
            className="absolute inset-0 size-full object-cover"
          />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-gradient-to-t from-black/85 to-transparent p-4 pt-14">
            <div className="min-w-0">
              <p className="truncate font-medium">{clip.title}</p>
              <p className="mt-0.5 text-sm text-white/75 tabular">
                {formatClock(clip.durationInSeconds)}
                {clip.kind === "sample" ? " sample clip" : ` at ${clip.width} × ${clip.height}`}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => input.current?.click()} disabled={busy}>
              Replace
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center px-6 text-center">
          <Clapperboard className="mb-4 size-7 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
          <p className="text-lg font-medium">{over ? "Drop to add it" : "Drop a talking-head video"}</p>
          <p className="mt-1 text-sm text-muted-foreground">MP4, MOV or WebM. One to two minutes works best.</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <Button size="lg" className="px-4" onClick={() => input.current?.click()} disabled={busy}>
              <Upload aria-hidden="true" />
              Choose a file
            </Button>
            <Button size="lg" variant="outline" className="px-4" onClick={onSample} disabled={busy}>
              <Play aria-hidden="true" />
              Try sample 2-min clip
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
