"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { ClipPicker, type Clip } from "@/components/landing/clip-picker";
import { ProgressDialog, type Job, type Stage } from "@/components/landing/progress-dialog";
import { SAMPLE_CLIP } from "@/data/sample";
import { readVideoInfo, requestEdit, transcribe, uploadFile } from "@/lib/client/api";
import { setAspect } from "@/lib/edl/edit";
import { FPS } from "@/lib/edl/time";
import { PRESETS } from "@/remotion/presets";
import { openProject, readSavedProject, saveProject } from "@/store/project-store";
import type { PresetTheme } from "@/types/timeline";

/** The players measure themselves in the browser, so they are never rendered on the server. */
const PresetCard = dynamic(() => import("@/components/landing/preset-card").then((m) => m.PresetCard), {
  ssr: false,
  loading: () => <div className="aspect-[4/5] rounded-xl bg-card ring-1 ring-border" />,
});

const MAX_SECONDS = 5 * 60;
const MIN_SECONDS = 3;

const sampleClip: Clip = {
  kind: "sample",
  title: SAMPLE_CLIP.title,
  previewUrl: SAMPLE_CLIP.src,
  poster: "/sample/poster.jpg",
  durationInSeconds: SAMPLE_CLIP.durationInSeconds,
  width: 1920,
  height: 1080,
};

let savedTitle: string | null | undefined;
const readSavedTitle = () => (savedTitle === undefined ? (savedTitle = readSavedProject()?.project.title ?? null) : savedTitle);

export function Landing() {
  const router = useRouter();
  const [clip, setClip] = useState<Clip | null>(null);
  const [pending, setPending] = useState<PresetTheme | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [reading, setReading] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const uploaded = useRef<{ file: File; src: string } | null>(null);
  const picker = useRef<HTMLDivElement>(null);
  const resumable = useSyncExternalStore(() => () => {}, readSavedTitle, () => null);

  useEffect(() => {
    // Next keeps this page mounted but hidden while the studio is open, so leaving it has to
    // reset what should not be waiting on return. The chosen clip stays, ready for another look.
    return () => {
      savedTitle = undefined;
      abort.current?.abort();
      setJob(null);
      setPending(null);
    };
  }, []);

  const direct = useCallback(
    async (source: Clip, preset: PresetTheme) => {
      const controller = new AbortController();
      abort.current = controller;
      const { signal } = controller;
      const alreadyUploaded = source.file && uploaded.current?.file === source.file ? uploaded.current.src : null;
      const stages: Stage[] =
        source.kind === "upload" && !alreadyUploaded ? ["upload", "transcribe", "direct", "open"] : ["transcribe", "direct", "open"];
      const patch = (change: Partial<Job>) => setJob((current) => (current && !signal.aborted ? { ...current, ...change } : current));
      setPending(preset);
      setJob({ presetName: preset.name, stages, stage: stages[0], uploadProgress: 0, error: null });

      try {
        let src: string = alreadyUploaded ?? SAMPLE_CLIP.src;
        if (source.file && !alreadyUploaded) {
          src = await uploadFile(source.file, { signal, onProgress: (uploadProgress) => patch({ uploadProgress }) });
          uploaded.current = { file: source.file, src };
        }
        patch({ stage: "transcribe" });
        const { transcript, source: transcriptSource } = await transcribe(src, source.durationInSeconds, signal);
        patch({ stage: "direct" });
        const result = await requestEdit(
          {
            transcript,
            activePresetId: preset.id,
            durationInFrames: Math.max(1, Math.floor(source.durationInSeconds * FPS)),
            aRollSrc: src,
            title: source.title,
            trim: transcriptSource !== "mock",
          },
          signal,
        );
        if (signal.aborted) return;
        patch({ stage: "open" });
        const project = source.height > source.width ? setAspect(result.project, "9:16") : result.project;
        openProject(project, {
          transcript: transcriptSource,
          director: result.director,
          stats: result.stats,
          notes: result.notes,
        });
        saveProject();
        router.push("/editor");
      } catch (error) {
        if (signal.aborted) return;
        patch({ error: error instanceof Error ? error.message : "Something went wrong. Try again." });
      }
    },
    [router],
  );

  const takeClip = (next: Clip) => {
    setClip(next);
    if (pending) void direct(next, pending);
  };

  const addFile = async (file: File) => {
    if (!/\.(mp4|mov|webm)$/i.test(file.name) && !file.type.startsWith("video/")) {
      toast.error("That is not a video. Use an MP4, MOV or WebM file.");
      return;
    }
    setReading(true);
    const previewUrl = URL.createObjectURL(file);
    try {
      const info = await readVideoInfo(previewUrl);
      if (info.durationInSeconds > MAX_SECONDS) throw new Error("Clips can be up to 5 minutes long. Trim this one and try again.");
      if (info.durationInSeconds < MIN_SECONDS) throw new Error("That clip is too short to edit. Use at least 3 seconds.");
      if (clip?.kind === "upload") URL.revokeObjectURL(clip.previewUrl);
      takeClip({ kind: "upload", title: file.name.replace(/\.[^.]+$/, ""), previewUrl, file, ...info });
    } catch (error) {
      URL.revokeObjectURL(previewUrl);
      toast.error(error instanceof Error ? error.message : "That video could not be read.");
    } finally {
      setReading(false);
    }
  };

  const choose = (preset: PresetTheme) => {
    if (clip) {
      void direct(clip, preset);
      return;
    }
    setPending(preset);
    picker.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const cancel = () => {
    abort.current?.abort();
    setJob(null);
    setPending(null);
  };

  return (
    <main className="mx-auto w-full max-w-7xl px-5 pb-24 sm:px-8">
      <header className="flex h-16 items-center justify-between">
        <span className="font-display text-2xl tracking-tight">Edith</span>
        {resumable ? (
          <Link href="/editor" className="rounded-md px-2 py-1 text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring">
            Continue “{resumable}”
          </Link>
        ) : null}
      </header>

      <section className="grid items-center gap-10 pt-8 pb-16 lg:grid-cols-[1fr_1.15fr] lg:gap-16 lg:pt-14 lg:pb-24">
        <div>
          <h1 className="font-display text-5xl leading-[1.02] tracking-[-0.025em] text-balance sm:text-6xl xl:text-7xl">
            Talk for two minutes. Get back an edited video.
          </h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-pretty text-muted-foreground">
            Edith cuts the pauses, then puts charts, stats and titles on the words they belong to. You can still change every one.
          </p>
        </div>
        <div ref={picker}>
          <ClipPicker clip={clip} busy={reading || job !== null} prompting={pending !== null && !clip} onFile={(file) => void addFile(file)} onSample={() => takeClip(sampleClip)} />
        </div>
      </section>

      <section aria-labelledby="looks">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <h2 id="looks" className="font-display text-3xl tracking-[-0.02em]">
            {clip ? "Now pick a look to start the edit" : "Pick a look"}
          </h2>
          <p className="text-sm text-muted-foreground">Switch any time in the studio. Your numbers and timing stay put.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {PRESETS.map((preset) => (
            <PresetCard key={preset.id} preset={preset} selected={pending?.id === preset.id} ready={clip !== null} onChoose={() => choose(preset)} />
          ))}
        </div>
      </section>

      <ProgressDialog job={job} onCancel={cancel} onRetry={() => clip && pending && void direct(clip, pending)} />
    </main>
  );
}
