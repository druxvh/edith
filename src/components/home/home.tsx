"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { readClip, sampleClip, type Clip } from "@/components/home/clip";
import { NewEditPanel, type EditSettings, type Job, type Stage } from "@/components/home/new-edit-panel";
import { PreviewMonitor } from "@/components/home/preview-monitor";
import { RecentPanel } from "@/components/home/recent-panel";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { AppHeader } from "@/components/shell/app-header";
import { captureThumb, requestEdit, transcribe, uploadFile } from "@/lib/client/api";
import { setAspect, type AspectRatio } from "@/lib/edl/edit";
import { FPS } from "@/lib/edl/time";
import { cn } from "@/lib/utils";
import { DEFAULT_PRESET_ID } from "@/remotion/presets";
import { listProjects, openProject, saveProject, type ProjectEntry } from "@/store/project-store";
import { deepgramKey, directorRequest, useSettings } from "@/store/settings-store";
import { setUi } from "@/store/ui-store";
import type { PresetId } from "@/types/timeline";

const shapeOf = ({ width, height }: Clip): AspectRatio => (height > width * 1.4 ? "9:16" : height > width ? "4:5" : height === width ? "1:1" : "16:9");
const blank: EditSettings = { title: "", aspect: "16:9", graphics: true, notes: "" };

export function Home() {
  const router = useRouter();
  const [entries, setEntries] = useState<ProjectEntry[]>(listProjects);
  const [now, setNow] = useState(Date.now);
  const [clip, setClip] = useState<Clip | null>(null);
  const [presetId, setPresetId] = useState<PresetId>(DEFAULT_PRESET_ID);
  const [settings, setSettings] = useState<EditSettings>(blank);
  const [reading, setReading] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const uploaded = useRef<{ file: File; src: string } | null>(null);

  const refresh = useCallback(() => {
    setEntries(listProjects());
    setNow(Date.now());
  }, []);
  useEffect(() => {
    // Next keeps this page mounted but hidden while the studio is open. Showing it again runs
    // this effect, so the list is always current; leaving it stops whatever was under way.
    const timer = setTimeout(refresh, 0);
    return () => {
      clearTimeout(timer);
      abort.current?.abort();
      setJob(null);
    };
  }, [refresh]);

  const take = (next: Clip) => {
    setClip((previous) => {
      if (previous?.kind === "upload") URL.revokeObjectURL(previous.previewUrl);
      return next;
    });
    setSettings((s) => ({ ...s, title: next.title, aspect: shapeOf(next) }));
  };
  const addFile = async (file: File) => {
    setReading(true);
    try {
      take(await readClip(file));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That video could not be read.");
    } finally {
      setReading(false);
    }
  };

  const create = async () => {
    if (!clip) return;
    const controller = new AbortController();
    abort.current = controller;
    const { signal } = controller;
    const done = clip.file && uploaded.current?.file === clip.file ? uploaded.current.src : null;
    const stages: Stage[] = clip.kind === "upload" && !done ? ["upload", "transcribe", "direct", "open"] : ["transcribe", "direct", "open"];
    const patch = (change: Partial<Job>) => setJob((current) => (current && !signal.aborted ? { ...current, ...change } : current));
    setJob({ stages, stage: stages[0], uploaded: 0, error: null });

    try {
      let src: string = done ?? sampleClip.previewUrl;
      const thumb = clip.kind === "sample" ? "/sample/thumb-a.jpg" : ((await captureThumb(clip.previewUrl, 1.5)) ?? undefined);
      if (clip.file && !done) {
        src = await uploadFile(clip.file, { signal, onProgress: (fraction) => patch({ uploaded: fraction }) });
        uploaded.current = { file: clip.file, src };
      }
      patch({ stage: "transcribe" });
      const { transcript, source } = await transcribe(src, clip.durationInSeconds, deepgramKey(), signal);
      patch({ stage: "direct" });
      const { cut, brief } = useSettings.getState();
      const result = await requestEdit(
        {
          transcript,
          activePresetId: presetId,
          durationInFrames: Math.max(1, Math.floor(clip.durationInSeconds * FPS)),
          aRollSrc: src,
          title: settings.title.trim() || clip.title,
          trim: source !== "mock",
          cut,
          graphics: settings.graphics,
          director: directorRequest(),
          brief: { density: brief.density, notes: [brief.notes, settings.notes].filter((n) => n.trim()).join("\n") },
        },
        signal,
      );
      if (signal.aborted) return;
      patch({ stage: "open" });
      const project = setAspect(result.project, settings.aspect);
      openProject(project, { transcript: source, director: result.director, model: result.model, stats: result.stats, notes: result.notes, words: transcript });
      saveProject(thumb);
      router.push(`/editor#${project.id}`);
    } catch (error) {
      if (signal.aborted) return;
      patch({ error: error instanceof Error ? error.message : "Something went wrong. Try again." });
    }
  };

  const drag = (change: number) => (event: DragEvent) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    depth.current += change;
    setOver(depth.current > 0);
  };

  return (
    <div
      className="flex h-dvh flex-col overflow-hidden bg-app max-lg:h-auto max-lg:min-h-dvh max-lg:overflow-visible"
      onDragEnter={drag(1)}
      onDragLeave={drag(-1)}
      onDragOver={(event) => event.dataTransfer.types.includes("Files") && event.preventDefault()}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        depth.current = 0;
        setOver(false);
        const file = event.dataTransfer.files[0];
        if (file && !job) void addFile(file);
      }}
    >
      <AppHeader
        workspace="import"
        disabled={entries.length === 0 ? ["edit", "export"] : []}
        title={<h1 className="truncate font-semibold">{entries.length > 0 ? "Home" : "Start your first edit"}</h1>}
        onWorkspace={(next) => {
          if (next === "import") return;
          setUi({ mode: next });
          router.push(`/editor#${entries[0].id}`);
        }}
      />
      <main className={cn("grid min-h-0 flex-1 gap-1 px-1 pb-1 max-lg:grid-cols-[minmax(0,1fr)] max-lg:content-start", entries.length > 0 ? "lg:grid-cols-[290px_minmax(0,1fr)_330px]" : "lg:grid-cols-[minmax(0,1fr)_350px]")}>
        {entries.length > 0 ? <div className="min-h-0 min-w-0 max-lg:order-3 max-lg:max-h-96"><RecentPanel entries={entries} now={now} onChange={refresh} /></div> : null}
        <div className="min-h-0 min-w-0 max-lg:order-2 max-lg:h-[max(24rem,70vw)]"><PreviewMonitor clip={clip} presetId={presetId} aspect={settings.aspect} busy={job !== null} onPreset={setPresetId} /></div>
        <div className="min-h-0 min-w-0 max-lg:order-1">
          <NewEditPanel clip={clip} reading={reading} settings={settings} job={job} onSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))} onFile={(file) => void addFile(file)} onSample={() => take(sampleClip)} onCreate={() => void create()} onCancel={() => { abort.current?.abort(); setJob(null); }} />
        </div>
      </main>
      {over ? <div className="pointer-events-none fixed inset-2 z-50 flex items-center justify-center rounded-lg border-2 border-value bg-value/12 text-lg font-semibold text-white">Drop to add the clip</div> : null}
      <SettingsDialog />
    </div>
  );
}
