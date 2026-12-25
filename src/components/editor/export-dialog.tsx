"use client";

import { Braces, Download, Film } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { formatClock } from "@/lib/edl/time";
import { getPreset } from "@/remotion/presets";
import { pausePlayback } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";
import type { TimelineProject } from "@/types/timeline";

const StatusSchema = z.object({
  status: z.enum(["preparing", "rendering", "done", "error", "cancelled"]),
  progress: z.number(),
  error: z.string().nullish(),
});

interface Render {
  id: string;
  /** The exact project being rendered, to tell when the file has fallen behind the edit. */
  project: TimelineProject;
  status: z.infer<typeof StatusSchema>["status"];
  progress: number;
}

const POLL_MS = 600;
const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "edith-export";

function downloadJson(project: TimelineProject) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slug(project.title)}.edl.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function ExportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const project = useProjectStore((state) => state.project)!;
  const [render, setRender] = useState<Render | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const active = render?.status === "preparing" || render?.status === "rendering";
  const id = render?.id;

  useEffect(() => {
    if (!id || !active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await fetch(`/api/render/${id}`);
        if (stopped) return;
        if (!response.ok) throw new Error("The server lost track of this export. Start it again.");
        const status = StatusSchema.parse(await response.json());
        if (stopped) return;
        if (status.status === "error") throw new Error(status.error ?? "The render failed.");
        setRender((current) => (current?.id === id ? { ...current, ...status } : current));
        timer = setTimeout(poll, POLL_MS);
      } catch (cause) {
        if (stopped) return;
        setRender(null);
        setError(cause instanceof Error ? cause.message : "The export stopped.");
      }
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id, active]);

  const start = async () => {
    pausePlayback();
    setError(null);
    setRender(null);
    setStarting(true);
    try {
      const response = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(typeof body?.error === "string" ? body.error : "The export could not start.");
      setRender({ id: z.string().parse(body.id), project, status: "preparing", progress: 0 });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The export could not start.");
    } finally {
      setStarting(false);
    }
  };

  const cancel = () => {
    if (render) void fetch(`/api/render/${render.id}`, { method: "DELETE" });
    setRender(null);
  };

  const done = render?.status === "done";
  const stale = done && render.project !== project;
  const percent = Math.round((render?.progress ?? 0) * 100);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-md">
        <div className="p-5">
          <DialogTitle className="text-lg">Export</DialogTitle>
          <DialogDescription className="mt-1">
            {project.title}, {formatClock(project.durationInFrames / project.fps)} in {getPreset(project.activePresetId).name}.
          </DialogDescription>
        </div>

        <section className="border-t p-5">
          <div className="flex items-start gap-3">
            <Film className="mt-0.5 size-4 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-medium">MP4 video</h3>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {project.width} × {project.height}, {project.fps} fps. Rendered on this computer.
              </p>
            </div>
            {!active && !done ? (
              <Button size="sm" onClick={() => void start()} disabled={starting}>Render</Button>
            ) : null}
            {active ? <Button size="sm" variant="ghost" onClick={cancel}>Cancel</Button> : null}
            {done && !stale ? (
              <Button size="sm" asChild>
                <a href={`/api/render/${render.id}/file?name=${encodeURIComponent(project.title)}`} download>
                  <Download aria-hidden="true" />
                  Download
                </a>
              </Button>
            ) : null}
            {stale ? <Button size="sm" onClick={() => void start()}>Render again</Button> : null}
          </div>
          {active ? (
            <div className="mt-4" aria-live="polite">
              <Progress value={percent} aria-label="Render progress" />
              <p className="mt-2 text-xs text-muted-foreground tabular">
                {render?.status === "preparing" ? "Preparing the renderer" : `Rendering, ${percent}%`}. You can close this and keep editing.
              </p>
            </div>
          ) : null}
          {stale ? (
            <p className="mt-3 text-sm text-muted-foreground">
              You changed the edit since this render.{" "}
              <a className="text-foreground underline underline-offset-4" href={`/api/render/${render.id}/file?name=${encodeURIComponent(project.title)}`} download>
                Download the earlier version
              </a>
            </p>
          ) : null}
          {error ? <p role="alert" className="mt-3 rounded-md bg-destructive/10 p-2.5 text-sm text-destructive">{error}</p> : null}
        </section>

        <section className="flex items-start gap-3 border-t p-5">
          <Braces className="mt-0.5 size-4 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-medium">Edit decision list</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">Every clip, graphic, caption and transition as JSON.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => downloadJson(project)}>Download JSON</Button>
        </section>
      </DialogContent>
    </Dialog>
  );
}
