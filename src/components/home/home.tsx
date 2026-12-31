"use client";

import { ArrowUpFromLine, BadgeCheck, Captions, Scissors, Settings, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/bench/icon-button";
import { readClip, sampleClip, type Clip } from "@/components/home/clip";
import { NewEditPanel, type EditSettings, type Job, type Stage } from "@/components/home/new-edit-panel";
import { EditPreview, StylePicker, type Style } from "@/components/home/preview";
import { RecentEdits } from "@/components/home/recent";
import { DemoShelf } from "@/components/home/demos";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { TopBar } from "@/components/shell/top-bar";
import { editTemplate } from "@/components/templates/actions";
import { TemplateDialog } from "@/components/templates/template-dialog";
import { TemplateButtons, TemplateList } from "@/components/templates/template-list";
import { engineFor } from "@/components/settings/speech-page";
import { Button } from "@/components/ui/button";
import { previewProject } from "@/data/preview-project";
import { SAMPLE_STILL_FRAME, sampleProject } from "@/data/sample-project";
import { captureThumb, requestEdit, requestHighlights, speechStatus, transcribe, uploadFile } from "@/lib/client/api";
import { setAspect, type AspectRatio } from "@/lib/edl/edit";
import { FPS } from "@/lib/edl/time";
import { RECIPES } from "@/lib/library/recipes";
import { nameParts } from "@/lib/highlights/cut";
import { isCloud } from "@/lib/speech";
import { applyTemplate, factsFor } from "@/lib/template/apply";
import { newId } from "@/lib/utils";
import { DEFAULT_PRESET_ID } from "@/remotion/presets";
import { listProjects, openProject, saveProject, type ProjectEntry } from "@/store/project-store";
import { directorRequest, hasKey, keyFor, useSettings } from "@/store/settings-store";
import { templateById, useTemplates } from "@/store/template-store";
import { setUi } from "@/store/ui-store";
import type { HighlightsResponse } from "@/types/highlights";

const shapeOf = ({ width, height }: Clip): AspectRatio => (height > width * 1.4 ? "9:16" : height > width ? "4:5" : height === width ? "1:1" : "16:9");
const recipeOf = (style: Style) => RECIPES.find((r) => r.id === style.recipe);
const blank: EditSettings = { title: "", aspect: "16:9", graphics: true, notes: "", length: null, template: null };
/** Past this many seconds nobody wants the whole of it as a first cut. */
const LONG = 45 * 60;

/** How far a speech model still on its way has got, or undefined when none is. */
async function modelArriving(): Promise<number | null | undefined> {
  const status = await speechStatus().catch(() => null);
  const busy = Object.values(status?.models ?? {}).find((model) => model.progress !== null);
  return busy && (busy.step === "unpack" ? null : busy.progress);
}

export function Home({ demos }: { demos: string[] }) {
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
    setSettings((s) => ({ ...s, title: next.title, aspect: shapeOf(next), length: next.durationInSeconds > LONG ? 600 : null, template: useTemplates.getState().standard }));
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
    const stages: Stage[] = [...(clip.kind === "upload" && !done ? ["upload" as const] : []), ...(awaited ? ["model" as const] : []), "transcribe", ...(settings.length !== null ? ["choose" as const] : []), "direct", "open"];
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
      const engine = clip.kind === "upload" ? engineFor(speech, await speechStatus(signal).catch(() => null), (id) => hasKey(id)) : null;
      const { transcript, source, loudness, subject } = await transcribe(
        { src, durationInSeconds: clip.durationInSeconds, engine: engine ?? undefined, apiKey: engine && isCloud(engine) ? keyFor(engine) : undefined },
        { signal, onProgress: (share) => patch({ share }) },
      );
      const director = directorRequest();
      const notes = [brief.notes, settings.notes].filter((n) => n.trim()).join("\n");
      let keep: Parameters<typeof requestEdit>[0]["keep"];
      let parts: HighlightsResponse | undefined;
      const about: string[] = [];
      if (settings.length !== null && transcript.length > 0) {
        patch({ stage: "choose", share: null });
        const found = await requestHighlights({ transcript, seconds: settings.length, loudness, director, notes }, signal);
        const stretches = found.moments.filter((m) => found.picked.includes(m.id)).map(({ start, end }) => ({ start, end }));
        // A line picked by built-in rules is a suggestion. "Shorten" shows it before it is used.
        if (stretches.length > 0) keep = { stretches, hook: found.by === "model" ? found.hook : null };
        parts = { ...found, hook: found.hook };
        about.push(...found.notes, `Kept ${stretches.length} of ${found.moments.length} parts. Open “Shorten” in the transcript to swap them.`);
      }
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
          keep,
          graphics: settings.graphics,
          director,
          brief: { density: brief.density, notes },
        },
        signal,
      );
      if (signal.aborted) return;
      patch({ stage: "open" });
      const named = parts ? nameParts(result.project, parts.moments.filter((m) => parts!.picked.includes(m.id)), parts.by === "model") : result.project;
      const styled = recipeOf(style)?.apply(named, newId) ?? named;
      const template = templateById(settings.template);
      const project = setAspect(template ? applyTemplate(styled, template, factsFor(template, styled, new Date()), newId) : styled, settings.aspect);
      openProject(project, { transcript: source, director: result.director, model: result.model, stats: result.stats, notes: [...about, ...result.notes], words: transcript, parts });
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
        <Setup clip={clip} style={style} onStyle={chooseStyle} aspect={settings.aspect} template={settings.template}>
          <NewEditPanel clip={clip} settings={settings} job={job} picker={<StylePicker value={style} onChange={chooseStyle} />} onSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))} onBack={() => setClip(null)} onCreate={() => void create()} onCancel={() => { abort.current?.abort(); setJob(null); }} />
        </Setup>
      ) : (
        <Start entries={entries} now={now} reading={reading} onChoose={() => input.current?.click()} onSample={() => take(sampleClip)} onChange={refresh} demos={demos} />
      )}
      {over ? <div className="pointer-events-none fixed inset-2 z-50 flex items-center justify-center rounded-2xl border-2 border-white bg-black/75 text-xl font-semibold text-white">Drop to start an edit</div> : null}
      <SettingsDialog />
      <TemplateDialog />
    </div>
  );
}

/** The first screen: bring a clip, see what comes out, or carry on with an earlier edit. */
function Start({ entries, now, reading, onChoose, onSample, onChange, demos }: { demos: string[]; entries: ProjectEntry[]; now: number; reading: boolean; onChoose: () => void; onSample: () => void; onChange: () => void }) {
  const templates = useTemplates((state) => state.templates.length);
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
            <p className="mt-3 text-xs text-pretty text-muted-foreground">Or drop a file anywhere. MP4, MOV or WebM, up to five hours. Edith can cut a long one down to its best parts.</p>
          </section>
          <DemoShelf here={demos} />
        </div>
        <section aria-labelledby="brand-templates">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="brand-templates" className="text-[0.9375rem] font-semibold text-white">Brand templates</h2>
            {templates > 0 ? <TemplateButtons /> : null}
          </div>
          {templates > 0 ? <TemplateList use="Change it" onUse={editTemplate} className="grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]" /> : (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl bg-panel p-5">
              <BadgeCheck className="size-7 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
              <p className="min-w-52 flex-1 text-pretty text-muted-foreground"><span className="font-medium text-white">Make every video look like your show.</span> A template keeps the logo and its place, the intro and outro, colours, captions and name straps, and puts them on in one go.</p>
              <TemplateButtons />
            </div>
          )}
        </section>
        {entries.length > 0 ? <RecentEdits entries={entries} now={now} onChange={onChange} /> : null}
      </div>
    </main>
  );
}

/** A clip has been chosen: try styles on it and set the few things that matter before the first cut. */
function Setup({ clip, style, aspect, template: templateId, onStyle, children }: { clip: Clip; style: Style; aspect: AspectRatio; template: string | null; onStyle: (style: Style) => void; children: React.ReactNode }) {
  const own = clip.kind === "upload";
  const template = useTemplates((state) => state.templates.find((t) => t.id === templateId));
  const project = useMemo(() => {
    let n = 0;
    const id = (prefix: string) => `${prefix}-preview-${n++}`;
    const base = own ? previewProject(clip.previewUrl, clip.durationInSeconds, style.look, "16:9") : sampleProject(style.look);
    const styled = recipeOf(style)?.apply(base, id) ?? base;
    return setAspect(template ? applyTemplate(styled, template, factsFor(template, styled, new Date()), id) : styled, aspect);
  }, [own, clip.previewUrl, clip.durationInSeconds, style, aspect, template]);
  return (
    <main className="grid min-h-0 flex-1 gap-2 px-2 pb-2 max-md:grid-rows-[minmax(0,2fr)_minmax(0,3fr)] md:grid-cols-[minmax(0,1fr)_340px]">
      <section aria-label="Preview" className="flex min-h-0 min-w-0 flex-col gap-3 rounded-2xl bg-panel p-3">
        <EditPreview key={`${clip.previewUrl}-${aspect}-${templateId}`} project={project} still={template ? (template.intro ? Math.floor(template.intro.durationInFrames * 0.6) : 60) : own ? 60 : SAMPLE_STILL_FRAME} label={own ? "a preview on your clip" : "the sample edit"} className="flex-1" />
        <div className="max-md:hidden"><StylePicker value={style} onChange={onStyle} /></div>
      </section>
      {children}
    </main>
  );
}
