"use client";

import { Check, CircleAlert, Cpu, Download, ExternalLink, Globe, Loader2, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { speechAction, speechStatus } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { SPEECH_MODEL_IDS, SPEECH_MODELS, type SpeechEngine, type SpeechModelId, type SpeechStatus } from "@/lib/speech";
import { cn } from "@/lib/utils";
import { updateSettings, useSettings } from "@/store/settings-store";

/** Model state from the server, asked again once a second while something is on its way. */
export function useSpeech(): { status: SpeechStatus | null; act: (model: SpeechModelId, action: "download" | "cancel" | "remove") => Promise<void>; error: string | null } {
  const [status, setStatus] = useState<SpeechStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = status ? SPEECH_MODEL_IDS.some((id) => status.models[id].progress !== null) : false;
  const refresh = useCallback((signal?: AbortSignal) => speechStatus(signal).then((next) => { setStatus(next); setError(null); }).catch((cause: unknown) => { if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "The server did not answer."); }), []);
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => void refresh(), 1000);
    return () => clearInterval(timer);
  }, [busy, refresh]);
  const act = useCallback(async (model: SpeechModelId, action: "download" | "cancel" | "remove") => {
    try {
      setStatus(await speechAction(model, action));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The server did not answer.");
    }
  }, []);
  return { status, act, error };
}

/** Which engine a new clip will get, given what is chosen and what is ready. */
export function engineFor(choice: SpeechEngine | null, status: SpeechStatus | null, hasKey: boolean): SpeechEngine | null {
  const ready = (engine: SpeechEngine) => (engine === "deepgram" ? hasKey : Boolean(status?.allowed && status.models[engine].installed));
  if (choice && ready(choice)) return choice;
  return ([...SPEECH_MODEL_IDS, "deepgram"] as const).find(ready) ?? null;
}

export function ModelProgress({ progress, step, onCancel }: { progress: number; step: "download" | "unpack" | null; onCancel: () => void }) {
  return (
    <div className="flex items-center gap-2.5" role="status">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/12"><span className={cn("block h-full rounded-full bg-white transition-[width]", step === "unpack" && "animate-pulse")} style={{ width: `${step === "unpack" ? 100 : progress * 100}%` }} /></span>
      <span className="w-20 text-xs text-muted-foreground tabular">{step === "unpack" ? "Unpacking" : `${Math.round(progress * 100)}%`}</span>
      <Button variant="ghost" size="xs" onClick={onCancel}><X aria-hidden="true" />Cancel</Button>
    </div>
  );
}

/** Cards to choose who listens. Used in Settings and on the start screen. */
export function SpeechChoices({ hasKey }: { hasKey: boolean }) {
  const choice = useSettings((s) => s.speech);
  const { status, act, error } = useSpeech();
  const active = engineFor(choice, status, hasKey);
  const pick = (speech: SpeechEngine) => updateSettings({ speech });
  return (
    <div className="space-y-2">
      {SPEECH_MODEL_IDS.map((id) => {
        const info = SPEECH_MODELS[id];
        const state = status?.models[id];
        const on = active === id;
        return (
          <div key={id} className={cn("rounded-xl p-3.5 ring-1", on ? "bg-white/8 ring-white/40" : "bg-white/3 ring-line")}>
            <div className="flex items-start gap-3">
              <Cpu className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-white">{info.name} <span className="font-normal text-muted-foreground">on this computer</span></p>
                <p className="mt-0.5 text-xs text-pretty text-muted-foreground">{info.summary}</p>
                <p className="mt-1 text-xs text-muted-foreground">{info.megabytes} MB to download, about {info.memory}. Free, and your clip stays here.</p>
              </div>
              {state?.installed ? (
                <div className="flex shrink-0 items-center gap-1">
                  {on ? <span className="flex items-center gap-1 text-xs text-[#5fd38d]"><Check className="size-3.5" aria-hidden="true" />In use</span> : <Button variant="secondary" size="xs" onClick={() => pick(id)}>Use this</Button>}
                  <Button variant="ghost" size="icon-xs" className="size-6" aria-label={`Remove ${info.name}`} title={`Remove it and free ${info.megabytes} MB`} onClick={() => void act(id, "remove")}><Trash2 aria-hidden="true" /></Button>
                </div>
              ) : state && state.progress === null ? (
                <Button size="xs" variant={id === "accurate" ? "default" : "secondary"} className="shrink-0" disabled={!status?.allowed} onClick={() => { pick(id); void act(id, "download"); }}><Download aria-hidden="true" />Download</Button>
              ) : null}
              {status === null && !error ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
            </div>
            {state && state.progress !== null ? <div className="mt-3"><ModelProgress progress={state.progress} step={state.step} onCancel={() => void act(id, "cancel")} /></div> : null}
            {state?.error ? <p role="alert" className="mt-2 flex gap-1.5 text-xs text-pretty text-destructive"><CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />{state.error}</p> : null}
          </div>
        );
      })}
      <div className={cn("flex items-start gap-3 rounded-xl p-3.5 ring-1", active === "deepgram" ? "bg-white/8 ring-white/40" : "bg-white/3 ring-line")}>
        <Globe className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-white">Deepgram Nova-3 <span className="font-normal text-muted-foreground">over the internet</span></p>
          <p className="mt-0.5 text-xs text-pretty text-muted-foreground">Fast on any computer. Needs your own key, and the clip is sent to Deepgram.</p>
        </div>
        {active === "deepgram" ? <span className="flex shrink-0 items-center gap-1 text-xs text-[#5fd38d]"><Check className="size-3.5" aria-hidden="true" />In use</span> : hasKey ? <Button variant="secondary" size="xs" className="shrink-0" onClick={() => pick("deepgram")}>Use this</Button> : <a href="https://console.deepgram.com" target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1 text-xs text-value hover:underline">Get a key<ExternalLink className="size-3" aria-hidden="true" /></a>}
      </div>
      {status && !status.allowed ? <p className="rounded-lg bg-[#ffb84d]/12 p-3 text-xs text-pretty ring-1 ring-[#ffb84d]/35">Models on this computer are switched off on this server. Start it with <code className="font-mono">EDITH_LOCAL_MODELS=1</code>, or run <code className="font-mono">npm run dev</code>.</p> : null}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
