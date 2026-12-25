"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Canvas } from "@/components/editor/canvas";
import { Inspector } from "@/components/editor/inspector/inspector";
import { Timeline } from "@/components/editor/timeline/timeline";
import { TopBar } from "@/components/editor/top-bar";
import { useShortcuts } from "@/components/editor/use-shortcuts";
import { Button } from "@/components/ui/button";
import { sampleProject } from "@/data/sample-project";
import { DEFAULT_PRESET_ID } from "@/remotion/presets";
import { openProject, readSavedProject, startAutosave, useProjectStore } from "@/store/project-store";
import { select, setTimelineScale } from "@/store/ui-store";

/** Reopens the last edit after a reload. Called before the first render, in the browser only. */
export function restoreSession(): void {
  if (useProjectStore.getState().project) return;
  const saved = readSavedProject();
  if (saved) openProject(saved.project, saved.origin);
}

export function Studio() {
  const projectId = useProjectStore((state) => state.project?.id);
  return projectId ? <Editor key={projectId} /> : <Empty />;
}

function Editor() {
  useShortcuts();
  useEffect(() => {
    const stop = startAutosave();
    return () => {
      stop();
      select(null);
      setTimelineScale(null);
    };
  }, []);
  return (
    <div className="flex h-dvh flex-col overflow-hidden max-md:h-auto max-md:min-h-dvh max-md:overflow-visible">
      <TopBar />
      <main className="flex min-h-0 flex-1 flex-col max-md:flex-none">
        <div className="flex min-h-0 flex-1 max-md:contents">
          <div className="flex min-h-0 min-w-0 flex-1 max-md:h-[calc(56.25vw+4.5rem)] max-md:min-h-72 max-md:flex-none">
            <Canvas />
          </div>
          <div className="contents max-md:order-last max-md:block">
            <Inspector />
          </div>
        </div>
        <Timeline />
      </main>
    </div>
  );
}

function Empty() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <div>
        <h1 className="font-display text-4xl tracking-tight">Nothing open yet</h1>
        <p className="mt-3 text-muted-foreground">Add a clip to start an edit, or open the sample to look around.</p>
      </div>
      <div className="flex gap-2.5">
        <Button size="lg" className="px-4" asChild><Link href="/">Add a clip</Link></Button>
        <Button size="lg" variant="outline" className="px-4" onClick={() => openProject(sampleProject(DEFAULT_PRESET_ID), null)}>Open the sample</Button>
      </div>
    </main>
  );
}
