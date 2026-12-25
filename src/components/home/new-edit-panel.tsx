"use client";

import { Check, ChevronRight, Cpu, Film, Loader2, TriangleAlert, Upload } from "lucide-react";
import { useId, useRef } from "react";
import { Field, Segmented, Switch } from "@/components/bench/fields";
import { Panel, PanelTitle } from "@/components/bench/panel";
import type { Clip } from "@/components/home/clip";
import { useDirector, useServerStatus } from "@/components/settings/model-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ASPECTS, type AspectRatio } from "@/lib/edl/edit";
import { formatClock } from "@/lib/edl/time";
import { cn } from "@/lib/utils";
import { updateSettings, useSettings } from "@/store/settings-store";
import { setUi } from "@/store/ui-store";

export type Stage = "upload" | "transcribe" | "direct" | "open";
export interface Job {
  stages: Stage[];
  stage: Stage;
  uploaded: number;
  error: string | null;
}
export interface EditSettings {
  title: string;
  aspect: AspectRatio;
  graphics: boolean;
  notes: string;
}

const STAGE_NAMES: Record<Stage, string> = {
  upload: "Uploading the clip",
  transcribe: "Timing every word",
  direct: "Cutting and placing graphics",
  open: "Opening the studio",
};

export function NewEditPanel({
  clip,
  reading,
  settings,
  job,
  onSettings,
  onFile,
  onSample,
  onCreate,
  onCancel,
}: {
  clip: Clip | null;
  reading: boolean;
  settings: EditSettings;
  job: Job | null;
  onSettings: (patch: Partial<EditSettings>) => void;
  onFile: (file: File) => void;
  onSample: () => void;
  onCreate: () => void;
  onCancel: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const cut = useSettings((s) => s.cut);
  const brief = useSettings((s) => s.brief);
  const deepgram = useSettings((s) => s.keys.deepgram);
  const status = useServerStatus();
  const director = useDirector();
  const ids = { title: useId(), notes: useId() };
  const demoWords = clip?.kind === "upload" && status !== null && !status.deepgram && !deepgram;
  const picker = (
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
  );

  return (
    <Panel label="New edit">
      <PanelTitle>New edit</PanelTitle>
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-4 p-4">
          {picker}
          {clip ? (
            <div className="flex items-center gap-3 rounded-md bg-white/5 p-2.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-clip-video"><Film className="size-5" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{clip.kind === "sample" ? "Sample clip" : clip.title}</span>
                <span className="block text-xs text-muted-foreground tabular">{formatClock(clip.durationInSeconds)}, {clip.width} × {clip.height}</span>
              </span>
              <Button variant="secondary" size="sm" disabled={job !== null || reading} onClick={() => input.current?.click()}>Replace</Button>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-[#5a5a5a] px-4 py-6 text-center">
              <Upload className="mx-auto size-6 text-value" strokeWidth={1.6} aria-hidden="true" />
              <p className="mt-3 text-[0.9375rem] font-semibold">Drop a video of someone talking</p>
              <p className="mt-1 text-xs text-pretty text-muted-foreground">MP4, MOV or WebM. One to two minutes works best.</p>
              <div className="mt-4 flex flex-col items-center gap-2">
                <Button disabled={reading} onClick={() => input.current?.click()}>{reading ? "Reading the file" : "Choose a file"}</Button>
                <Button variant="ghost" size="sm" disabled={reading} onClick={onSample}>Try sample 2-min clip</Button>
              </div>
            </div>
          )}
          {demoWords ? (
            <button type="button" onClick={() => setUi({ dialog: "settings" })} className="flex w-full gap-2.5 rounded-md bg-[#ffb84d]/12 p-3 text-left ring-1 ring-[#ffb84d]/35 outline-none hover:bg-[#ffb84d]/18 focus-visible:ring-2 focus-visible:ring-ring">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[#ffb84d]" aria-hidden="true" />
              <span className="text-xs leading-relaxed text-pretty"><span className="block text-sm font-semibold">Edith can’t hear this clip yet</span>Without a Deepgram key the captions use demo words and nothing is trimmed. Add a key in Settings.</span>
            </button>
          ) : null}

          <fieldset disabled={job !== null} className="space-y-4 disabled:opacity-50">
            <Field label="Name" htmlFor={ids.title}><Input id={ids.title} value={settings.title} maxLength={80} placeholder="Untitled edit" onChange={(event) => onSettings({ title: event.target.value })} /></Field>
            <Field label="Frame">
              <Segmented label="Frame shape" value={settings.aspect} onChange={(aspect) => onSettings({ aspect })} options={(Object.keys(ASPECTS) as AspectRatio[]).map((value) => ({ value, label: value }))} />
            </Field>
          </fieldset>
        </div>

        <div className="space-y-4 border-t p-4">
          <h3 className="font-semibold">First cut</h3>
          <fieldset disabled={job !== null} className="space-y-3.5 disabled:opacity-50">
            <Switch label="Cut long pauses" checked={cut.pauses} onChange={(pauses) => updateSettings({ cut: { ...cut, pauses } })} />
            <Switch label="Cut filler words" checked={cut.fillers} onChange={(fillers) => updateSettings({ cut: { ...cut, fillers } })} />
            <Field label="Graphics">
              <Segmented
                label="Graphics"
                value={settings.graphics ? brief.density : "none"}
                onChange={(value) => {
                  onSettings({ graphics: value !== "none" });
                  if (value !== "none") updateSettings({ brief: { ...brief, density: value } });
                }}
                options={[{ value: "none", label: "None" }, { value: "light", label: "A few" }, { value: "balanced", label: "Balanced" }, { value: "rich", label: "Many" }]}
              />
            </Field>
            {settings.graphics ? (
              <>
                <button type="button" onClick={() => setUi({ dialog: "settings" })} className="flex w-full items-center gap-2.5 rounded-md bg-white/5 p-2.5 text-left outline-none hover:bg-white/9 focus-visible:ring-2 focus-visible:ring-ring">
                  <Cpu className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1"><span className="block truncate">{director.name}</span><span className="block truncate text-xs text-muted-foreground">{director.connected ? director.detail : "Use Claude, GPT, Gemini, Ollama and more"}</span></span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
                {director.connected ? <Field label="Notes for the director" htmlFor={ids.notes}><Textarea id={ids.notes} rows={2} maxLength={1500} value={settings.notes} placeholder="Optional. What matters in this one?" onChange={(event) => onSettings({ notes: event.target.value })} /></Field> : null}
              </>
            ) : null}
          </fieldset>
        </div>
      </div>

      <div className="shrink-0 border-t p-4">
        {job ? (
          <div aria-live="polite">
            <ol className="space-y-2">
              {job.stages.map((stage, i) => {
                const now = job.stages.indexOf(job.stage);
                const state = i < now ? "done" : i > now ? "waiting" : job.error ? "failed" : "active";
                return (
                  <li key={stage} className={cn("flex items-center gap-2.5", state === "waiting" && "text-muted-foreground")}>
                    <span className="flex size-4 items-center justify-center" aria-hidden="true">
                      {state === "done" ? <Check className="size-4 text-[#5fd38d]" /> : state === "active" ? <Loader2 className="size-4 animate-spin text-value" /> : state === "failed" ? <TriangleAlert className="size-4 text-destructive" /> : <span className="size-1.5 rounded-full bg-[#5a5a5a]" />}
                    </span>
                    <span className="flex-1">{STAGE_NAMES[stage]}</span>
                    {stage === "upload" && state === "active" ? <span className="text-xs text-muted-foreground tabular">{Math.round(job.uploaded * 100)}%</span> : null}
                  </li>
                );
              })}
            </ol>
            {job.error ? <p role="alert" className="mt-3 rounded-md bg-destructive/12 p-2.5 text-pretty text-destructive">{job.error}</p> : null}
            <div className="mt-3 flex gap-2">
              {job.error ? <Button className="flex-1" onClick={onCreate}>Try again</Button> : null}
              <Button variant="outline" className={job.error ? undefined : "w-full"} onClick={onCancel}>{job.error ? "Close" : "Cancel"}</Button>
            </div>
          </div>
        ) : (
          <Button size="lg" className="w-full" disabled={!clip || reading} onClick={onCreate}>Create edit</Button>
        )}
      </div>
    </Panel>
  );
}
