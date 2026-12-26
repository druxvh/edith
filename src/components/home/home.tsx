"use client";

import { ArrowUpFromLine, Captions, Scissors, Settings, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/bench/icon-button";
import { readClip, sampleClip, type Clip } from "@/components/home/clip";
import { NewEditPanel, type EditSettings, type Job, type Stage } from "@/components/home/new-edit-panel";
import { EditPreview, StylePicker, type Style } from "@/components/home/preview";
import { RecentEdits } from "@/components/home/recent";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { TopBar } from "@/components/shell/top-bar";
import { Button } from "@/components/ui/button";
import { previewProject } from "@/data/preview-project";
import { SAMPLE_CREDIT } from "@/data/sample";
import { SAMPLE_STILL_FRAME, sampleProject } from "@/data/sample-project";
import { captureThumb, requestEdit, speechStatus, transcribe, uploadFile } from "@/lib/client/api";
import { setAspect, type AspectRatio } from "@/lib/edl/edit";
import { FPS } from "@/lib/edl/time";
import { RECIPES } from "@/lib/library/recipes";
import { newId } from "@/lib/utils";
import { DEFAULT_PRESET_ID } from "@/remotion/presets";
import { listProjects, openProject, saveProject, type ProjectEntry } from "@/store/project-store";
import { deepgramKey, directorRequest, useSettings } from "@/store/settings-store";
import { setUi } from "@/store/ui-store";

const shapeOf = ({ width, height }: Clip): AspectRatio => (height > width * 1.4 ? "9:16" : height > width ? "4:5" : height === width ? "1:1" : "16:9");
const recipeOf = (style: Style) => RECIPES.find((r) => r.id === style.recipe);
const blank: EditSettings = { title: "", aspect: "16:9", graphics: true, notes: "" };

/** How far a speech model still on its way has got, or undefined when none is. */
async function modelArriving(): Promise<number | null | undefined> {
  const status = await speechStatus().catch(() => null);
  const busy = Object.values(status?.models ?? {}).find((model) => model.progress !== null);
  return busy && (busy.step === "unpack" ? null : busy.progress);
}

export function Home() {
  const router = useRouter();
  const [entries, setEntries] = useState<ProjectEntry[]>(listProjects);
  const [now, setNow] = useState(Date.now);
  const [clip, setClip] = useState<Clip | null>(null);
  const [style, setStyle] = useState<Style>({ look: DEFAULT_PRESET_ID });
  const [settings, setSettings] = useState<EditSettings>(blank);
  const [reading, setReading] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const uploaded = useRef<{ file: File; src: string } | null>(null);

  const refresh = useCallback(() => {
    setEntries(listProjects());
    setNow(Date.now());
  }, []);
  useEffect(() => {
    // Next keeps this page mounted but hidden while the editor is open. Showing it again runs
    // this effect, so the list is always current; leaving it stops whatever was under way.
    const timer = setTimeout(refresh, 0);
    return () => {
      clearTimeout(timer);
      abort.current?.abort();
      setJob(null);
      setClip(null);
    };
  }, [refresh]);

  const take = (next: Clip) => {
    setClip((previous) => {
      if (previous?.kind === "upload") URL.revokeObjectURL(previous.previewUrl);
      return next;
    });
    setSettings((s) => ({ ...s, title: next.title, aspect: shapeOf(next) }));
  };
  const chooseStyle = (next: Style) => {
    const wanted = recipeOf(next)?.aspect;
    const before = recipeOf(style)?.aspect;
    // A style made for one shape brings it along, and hands the clip its own shape back afterwards.
    if (wanted) setSettings((s) => ({ ...s, aspect: wanted }));
    else if (before && clip) setSettings((s) => (s.aspect === before ? { ...s, aspect: shapeOf(clip) } : s));
    setStyle(next);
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
    // Pressing Create while a model is still downloading is no mistake: the edit waits for it.
    const awaited = clip.kind === "upload" && (await modelArriving()) !== undefined;
    const stages: Stage[] = [...(clip.kind === "upload" && !done ? ["upload" as const] : []), ...(awaited ? ["model" as const] : []), "transcribe", "direct", "open"];
    const patch = (change: Partial<Job>) => setJob((current) => (current && !signal.aborted ? { ...current, ...change } : current));
    setJob({ stages, stage: stages[0], share: stages[0] === "upload" ? 0 : null, error: null });

    try {
      let src: string = done ?? sampleClip.previewUrl;
      const thumb = clip.kind === "sample" ? "/sample/podcast-wide.jpg" : ((await captureThumb(clip.previewUrl, 1.5)) ?? undefined);
      if (clip.file && !done) {
        src = await uploadFile(clip.file, { signal, onProgress: (share) => patch({ share }) });
        uploaded.current = { file: clip.file, src };
      }
      if (awaited) {
        patch({ stage: "model", share: null });
        for (let share = await modelArriving(); share !== undefined; share = await modelArriving()) {
          if (signal.aborted) return;
          patch({ share });
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
      }
      patch({ stage: "transcribe", share: null });
      const { cut, brief, speech } = useSettings.getState();
      const { transcript, source, loudness, subject } = await transcribe(
        { src, durationInSeconds: clip.durationInSeconds, engine: clip.kind === "upload" ? (speech ?? undefined) : undefined, deepgramKey: deepgramKey() },
        { signal, onProgress: (share) => patch({ share }) },
      );
      patch({ stage: "direct", share: null });
      const result = await requestEdit(
        {
          transcript,
          activePresetId: style.look,
          durationInFrames: Math.max(1, Math.floor(clip.durationInSeconds * FPS)),
          aRollSrc: src,
          title: settings.title.trim() || clip.title,
          loudness,
          sourceAspect: clip.width / clip.height,
          subject,
          cut,
          graphics: settings.graphics,
          director: directorRequest(),
          brief: { density: brief.density, notes: [brief.notes, settings.notes].filter((n) => n.trim()).join("\n") },
        },
        signal,
      );
      if (signal.aborted) return;
      patch({ stage: "open" });
      const project = setAspect(recipeOf(style)?.apply(result.project, newId) ?? result.project, settings.aspect);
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
      className="flex h-dvh flex-col overflow-hidden bg-app"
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
      <TopBar right={<IconButton label="Settings" onClick={() => setUi({ dialog: "settings" })}><Settings /></IconButton>} />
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
          if (file) void addFile(file);
        }}
      />
      {clip ? (
        <Setup clip={clip} style={style} onStyle={chooseStyle} aspect={settings.aspect}>
          <NewEditPanel clip={clip} settings={settings} job={job} picker={<StylePicker value={style} onChange={chooseStyle} />} onSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))} onBack={() => setClip(null)} onCreate={() => void create()} onCancel={() => { abort.current?.abort(); setJob(null); }} />
        </Setup>
      ) : (
        <Start entries={entries} now={now} reading={reading} onChoose={() => input.current?.click()} onSample={() => take(sampleClip)} onChange={refresh} />
      )}
      {over ? <div className="pointer-events-none fixed inset-2 z-50 flex items-center justify-center rounded-2xl border-2 border-white bg-black/75 text-xl font-semibold text-white">Drop to start an edit</div> : null}
      <SettingsDialog />
    </div>
  );
}

/** The first screen: bring a clip, see what comes out, or carry on with an earlier edit. */
function Start({ entries, now, reading, onChoose, onSample, onChange }: { entries: ProjectEntry[]; now: number; reading: boolean; onChoose: () => void; onSample: () => void; onChange: () => void }) {
  const sample = useMemo(() => sampleProject(DEFAULT_PRESET_ID), []);
  return (
    <main className="thin-scroll min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-9 px-5 pt-4 pb-10 sm:px-8 sm:pt-7">
        <div className="grid items-stretch gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section aria-labelledby="new-edit" className="flex flex-col rounded-2xl bg-panel p-6">
            <h1 id="new-edit" className="text-[1.625rem] leading-[1.1] font-semibold tracking-[-0.02em] text-balance text-white">Start with someone talking</h1>
            <p className="mt-2.5 text-pretty text-muted-foreground">A podcast, an interview, a lesson. Edith makes the first cut and hands you every piece of it.</p>
            <ul className="mt-5 space-y-2 text-foreground/80 max-lg:hidden">
              <li className="flex items-center gap-2.5"><Scissors className="size-4 text-muted-foreground" aria-hidden="true" />Pauses and ums cut out</li>
              <li className="flex items-center gap-2.5"><Captions className="size-4 text-muted-foreground" aria-hidden="true" />Captions timed to every word</li>
              <li className="flex items-center gap-2.5"><Sparkles className="size-4 text-muted-foreground" aria-hidden="true" />Graphics where the facts are</li>
            </ul>
            <span className="min-h-5 flex-1" />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="lg" disabled={reading} onClick={onChoose}><ArrowUpFromLine aria-hidden="true" />{reading ? "Reading the file" : "Choose a video"}</Button>
              <Button size="lg" variant="outline" disabled={reading} onClick={onSample}>Use the sample</Button>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Or drop a file anywhere. MP4, MOV or WebM, up to 30 minutes.</p>
          </section>
          <section aria-label="Sample edit" className="flex min-w-0 flex-col">
            <EditPreview project={sample} still={SAMPLE_STILL_FRAME} label="the sample edit" className="aspect-video" />
            <p className="mt-2.5 text-xs text-pretty text-muted-foreground">A real podcast after one pass. {SAMPLE_CREDIT.short} <a href={SAMPLE_CREDIT.url} target="_blank" rel="noreferrer" className="underline decoration-white/30 underline-offset-2 hover:text-foreground">Source</a></p>
          </section>
        </div>
        {entries.length > 0 ? <RecentEdits entries={entries} now={now} onChange={onChange} /> : null}
      </div>
    </main>
  );
}

/** A clip has been chosen: try styles on it and set the few things that matter before the first cut. */
function Setup({ clip, style, aspect, onStyle, children }: { clip: Clip; style: Style; aspect: AspectRatio; onStyle: (style: Style) => void; children: React.ReactNode }) {
  const own = clip.kind === "upload";
  const project = useMemo(() => {
    let n = 0;
    const base = own ? previewProject(clip.previewUrl, clip.durationInSeconds, style.look, aspect) : sampleProject(style.look);
    return setAspect(recipeOf(style)?.apply(base, (prefix) => `${prefix}-preview-${n++}`) ?? base, aspect);
  }, [own, clip.previewUrl, clip.durationInSeconds, style, aspect]);
  return (
    <main className="grid min-h-0 flex-1 gap-2 px-2 pb-2 max-md:grid-rows-[minmax(0,2fr)_minmax(0,3fr)] md:grid-cols-[minmax(0,1fr)_340px]">
      <section aria-label="Preview" className="flex min-h-0 min-w-0 flex-col gap-3 rounded-2xl bg-panel p-3">
        <EditPreview key={`${clip.previewUrl}-${aspect}`} project={project} still={own ? 60 : SAMPLE_STILL_FRAME} label={own ? "a preview on your clip" : "the sample edit"} className="flex-1" />
        <div className="max-md:hidden"><StylePicker value={style} onChange={onStyle} /></div>
      </section>
      {children}
    </main>
  );
}
