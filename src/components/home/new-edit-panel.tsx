"use client";

import { ArrowLeft, Check, ChevronRight, CircleAlert, Cpu, Ear, Loader2 } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Field, Segmented, SelectRow, Switch } from "@/components/bench/fields";
import type { Clip } from "@/components/home/clip";
import { useDirector } from "@/components/settings/model-status";
import { SpeechChoices, useListener } from "@/components/settings/speech-page";
import { studyFiles } from "@/components/directions/actions";
import { newTemplate } from "@/components/templates/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ASPECTS, type AspectRatio } from "@/lib/edl/edit";
import { formatClock } from "@/lib/edl/time";
import { SPEECH_MODEL_IDS, SPEECH_MODELS } from "@/lib/speech";
import { cn } from "@/lib/utils";
import { updateSettings, useSettings } from "@/store/settings-store";
import { useDirections } from "@/store/direction-store";
import { useTemplates } from "@/store/template-store";
import { setUi } from "@/store/ui-store";
import type { Pace } from "@/types/timeline";
import type { DENSITIES } from "@/lib/ai/providers";

export type Stage = "upload" | "model" | "transcribe" | "choose" | "direct" | "open";
export interface Job {
  stages: Stage[];
  stage: Stage;
  /** How far the current stage has got, from 0 to 1, when that is known. */
  share: number | null;
  error: string | null;
}
export interface EditSettings {
  title: string;
  aspect: AspectRatio;
  graphics: boolean;
  notes: string;
  /** Seconds of the finished cut, or null to keep the whole talk. */
  length: number | null;
  /** The brand template it is dressed in, or null for none. */
  template: string | null;
  /** The direction it is edited in, or null for none. */
  direction: string | null;
  /** How many graphics, when that is to be something else than the direction asks for. */
  amount: "none" | (typeof DENSITIES)[number] | null;
}

/** Lengths worth offering for a recording: only ones that are clearly shorter. */
const LENGTHS = [[30, "30 seconds"], [60, "1 minute"], [180, "3 minutes"], [300, "5 minutes"], [600, "10 minutes"], [1200, "20 minutes"], [2700, "45 minutes"]] as const;
const lengthsFor = (seconds: number) => LENGTHS.filter(([length]) => length < seconds * 0.8);

const STAGE_NAMES: Record<Stage, string> = {
  upload: "Copying the clip",
  model: "Getting speech recognition ready",
  transcribe: "Listening to every word",
  choose: "Finding the best parts",
  direct: "Cutting and placing graphics",
  open: "Opening the editor",
};

/** Choices for a new edit, beside its preview. Every one of them can be changed later. */
export function NewEditPanel({ clip, settings, job, picker, onSettings, onBack, onCreate, onCancel }: { clip: Clip; settings: EditSettings; job: Job | null; /** The style picker, for screens too narrow to show it under the preview. */ picker: ReactNode; onSettings: (patch: Partial<EditSettings>) => void; onBack: () => void; onCreate: () => void; onCancel: () => void }) {
  const cut = useSettings((s) => s.cut);
  const brief = useSettings((s) => s.brief);
  const director = useDirector();
  const templates = useTemplates((s) => s.templates);
  const directions = useDirections((s) => s.directions);
  const direction = directions.find((d) => d.id === settings.direction);
  /** How many graphics the direction asks for, unless that part of it is switched off. */
  const asked = direction?.parts.includes("graphics") ? direction.manual.graphics.amount : null;
  const lengths = lengthsFor(clip.durationInSeconds);
  const ids = { title: useId(), notes: useId() };
  return (
    <section aria-label="New edit" className="flex min-h-0 flex-col overflow-hidden rounded-2xl bg-panel">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
        <Button variant="ghost" size="sm" disabled={job !== null} onClick={onBack}><ArrowLeft aria-hidden="true" />Back</Button>
        <p className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground tabular">{formatClock(clip.durationInSeconds)}, {clip.width} × {clip.height}</p>
        <span className="w-2" />
      </div>
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <fieldset disabled={job !== null} className="min-w-0 space-y-4 p-4 disabled:opacity-50">
          <div className="-mx-1 md:hidden">{picker}</div>
          <Field label="Name" htmlFor={ids.title}><Input id={ids.title} value={settings.title} maxLength={80} placeholder="Untitled edit" onChange={(event) => onSettings({ title: event.target.value })} /></Field>
          <SelectRow label="Template" value={settings.template ?? "none"} options={[{ value: "none", label: "None" }, ...templates.map((t) => ({ value: t.id, label: t.name })), { value: "new", label: "Make a new one…" }]} onChange={(value) => (value === "new" ? newTemplate() : onSettings({ template: value === "none" ? null : value }))} />
          <div>
            <SelectRow label="Direction" value={direction?.id ?? "none"} options={[{ value: "none", label: "None" }, ...directions.map((d) => ({ value: d.id, label: d.name })), { value: "new", label: "Study a reference…" }]} onChange={(value) => (value === "new" ? studyFiles() : onSettings({ direction: value === "none" ? null : value, amount: null }))} />
            {direction ? <p className="mt-1.5 line-clamp-3 text-xs text-pretty text-muted-foreground">{direction.summary}</p> : null}
          </div>
          {lengths.length > 0 ? (
            <div>
              <SelectRow label="Length" value={String(settings.length ?? "all")} options={[{ value: "all", label: `The whole talk, ${formatClock(clip.durationInSeconds)}` }, ...lengths.map(([value, label]) => ({ value: String(value), label: `The best ${label}` }))]} onChange={(value) => onSettings({ length: value === "all" ? null : Number(value) })} />
              {settings.length !== null ? <p className="mt-1.5 text-xs text-pretty text-muted-foreground">{director.connected ? `${director.name} reads` : "Edith reads"} the transcript and keeps the parts that say the most. You can swap them in the editor.</p> : null}
            </div>
          ) : null}
          <Field label="Shape">
            <Segmented label="Shape of the video" value={settings.aspect} onChange={(aspect) => onSettings({ aspect })} options={(Object.keys(ASPECTS) as AspectRatio[]).map((value) => ({ value, label: value }))} />
          </Field>
          {clip.kind === "upload" ? <Listener /> : null}
          <Field label="Graphics" hint={asked !== null && settings.amount === null ? "As many as the direction asks for." : undefined}>
            <Segmented
              label="Graphics"
              value={settings.amount ?? asked ?? (settings.graphics ? brief.density : "none")}
              onChange={(value) => {
                if (asked !== null) return onSettings({ amount: value });
                onSettings({ graphics: value !== "none" });
                if (value !== "none") updateSettings({ brief: { ...brief, density: value } });
              }}
              options={[{ value: "none", label: "None" }, { value: "light", label: "A few" }, { value: "balanced", label: "Balanced" }, { value: "rich", label: "Many" }]}
            />
          </Field>
          {settings.graphics ? (
            <>
              <ChoiceRow icon={<Cpu aria-hidden="true" />} title={director.name} detail={director.connected ? `Directs the edit, ${director.detail}` : "Directs the edit. Connect Claude, GPT, Gemini or Ollama"} onClick={() => setUi({ dialog: "settings", settingsPage: "Keys and models", settingsJob: "direct" })} />
              {director.connected ? <Field label="Notes for the director" htmlFor={ids.notes}><Textarea id={ids.notes} rows={2} maxLength={1500} value={settings.notes} placeholder="Optional. What matters in this one?" onChange={(event) => onSettings({ notes: event.target.value })} /></Field> : null}
            </>
          ) : null}
          <Switch label="Cut long pauses" checked={cut.pauses} onChange={(pauses) => updateSettings({ cut: { ...cut, pauses } })} />
          <Switch label="Cut filler words" checked={cut.fillers} onChange={(fillers) => updateSettings({ cut: { ...cut, fillers } })} />
          {(cut.pauses || cut.fillers) && !direction?.parts.includes("rhythm") ? <PaceField /> : null}
        </fieldset>
      </div>
      <div className="shrink-0 border-t p-4">
        {job ? <Progress job={job} onRetry={onCreate} onCancel={onCancel} /> : <Button size="lg" className="w-full" onClick={onCreate}>Create edit</Button>}
      </div>
    </section>
  );
}

const PACE_HINTS: Record<Pace, string> = {
  calm: "Only the longest pauses go. People get to breathe and think.",
  natural: "Pauses and most filler words go, but never so many that it feels chopped.",
  tight: "Everything goes that can. Quick, for short clips.",
};
/** How much the first cut leaves alone. */
export function PaceField() {
  const cut = useSettings((s) => s.cut);
  return (
    <Field label="Rhythm" hint={PACE_HINTS[cut.pace]}>
      <Segmented label="Rhythm" value={cut.pace} onChange={(pace) => updateSettings({ cut: { ...cut, pace } })} options={[{ value: "calm", label: "Calm" }, { value: "natural", label: "Natural" }, { value: "tight", label: "Tight" }]} />
    </Field>
  );
}

function ChoiceRow({ icon, title, detail, onClick }: { icon: ReactNode; title: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-xl bg-white/5 p-3 text-left outline-none hover:bg-white/9 focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground">
      {icon}
      <span className="min-w-0 flex-1"><span className="block truncate">{title}</span><span className="block text-xs text-pretty text-muted-foreground">{detail}</span></span>
      <ChevronRight aria-hidden="true" />
    </button>
  );
}

/** Who will hear the clip. Until something can, it says what that means and how to change it. */
function Listener() {
  const { engine, waiting, name, detail, status } = useListener();
  const [open, setOpen] = useState(false);
  const coming = status && !engine ? SPEECH_MODEL_IDS.find((id) => status.models[id].progress !== null) : undefined;
  return (
    <>
      {engine || waiting ? (
        <ChoiceRow icon={<Ear aria-hidden="true" />} title={waiting ? "Checking speech recognition" : name} detail={waiting ? "One moment" : detail} onClick={() => setOpen(true)} />
      ) : coming ? (
        <ChoiceRow icon={<Loader2 className="animate-spin" aria-hidden="true" />} title={`${SPEECH_MODELS[coming].name}, ${Math.round((status!.models[coming].progress ?? 0) * 100)}% here`} detail="Create the edit whenever you like. It starts listening once this has arrived" onClick={() => setOpen(true)} />
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="flex w-full items-start gap-3 rounded-xl bg-[#ffb84d]/12 p-3 text-left ring-1 ring-[#ffb84d]/35 outline-none hover:bg-[#ffb84d]/18 focus-visible:ring-2 focus-visible:ring-ring">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-[#ffb84d]" aria-hidden="true" />
          <span className="text-xs leading-relaxed text-pretty"><span className="block text-sm font-semibold">Edith can’t hear clips yet</span>Choose who should listen. Until then you get the plain clip, without captions, cuts or graphics.</span>
        </button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogTitle>Who should listen?</DialogTitle>
          <DialogDescription>Captions, cuts and graphics all start from the words in your clip.</DialogDescription>
          {open ? <div className="thin-scroll max-h-[60dvh] overflow-y-auto p-px"><SpeechChoices /></div> : null}
          <div className="flex justify-end"><Button onClick={() => setOpen(false)}>Done</Button></div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Progress({ job, onRetry, onCancel }: { job: Job; onRetry: () => void; onCancel: () => void }) {
  return (
    <div aria-live="polite">
      <ol className="space-y-2.5">
        {job.stages.map((stage, i) => {
          const now = job.stages.indexOf(job.stage);
          const state = i < now ? "done" : i > now ? "waiting" : job.error ? "failed" : "active";
          return (
            <li key={stage}>
              <div className={cn("flex items-center gap-2.5", state === "waiting" && "text-muted-foreground")}>
                <span className="flex size-4 items-center justify-center" aria-hidden="true">
                  {state === "done" ? <Check className="size-4 text-[#5fd38d]" /> : state === "active" ? <Loader2 className="size-4 animate-spin" /> : state === "failed" ? <CircleAlert className="size-4 text-destructive" /> : <span className="size-1.5 rounded-full bg-white/25" />}
                </span>
                <span className="flex-1">{STAGE_NAMES[stage]}</span>
                {state === "active" && job.share !== null ? <span className="font-mono text-xs text-muted-foreground tabular">{Math.round(job.share * 100)}%</span> : null}
              </div>
              {state === "active" && job.share !== null ? <span className="mt-2 ml-6.5 block h-1 overflow-hidden rounded-full bg-white/12"><span className="block h-full rounded-full bg-white transition-[width] duration-300" style={{ width: `${job.share * 100}%` }} /></span> : null}
            </li>
          );
        })}
      </ol>
      {job.error ? <p role="alert" className="mt-3 rounded-lg bg-destructive/12 p-2.5 text-pretty text-destructive">{job.error}</p> : null}
      <div className="mt-3.5 flex gap-2">
        {job.error ? <Button className="flex-1" onClick={onRetry}>Try again</Button> : null}
        <Button variant="outline" className={job.error ? undefined : "w-full"} onClick={onCancel}>{job.error ? "Close" : "Cancel"}</Button>
      </div>
    </div>
  );
}
