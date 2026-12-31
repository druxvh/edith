"use client";

import { Check, CircleAlert, Cpu, Download, Globe, Loader2, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { speechAction, speechStatus } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { KeyField } from "@/components/settings/key-field";
import { useChecks, useServerStatus } from "@/components/settings/model-status";
import { JOBS } from "@/lib/ai/jobs";
import { keyInfo } from "@/lib/ai/providers";
import { CLOUD_ENGINES, isCloud, SPEECH_MODEL_IDS, SPEECH_MODELS, type CloudEngine, type SpeechEngine, type SpeechModelId, type SpeechStatus } from "@/lib/speech";
import { cn } from "@/lib/utils";
import { hasKey, updateSettings, useSettings } from "@/store/settings-store";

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

/** Which engine a new clip will get, given what is chosen and what is ready. What runs here comes before what costs money. */
export function engineFor(choice: SpeechEngine | null, status: SpeechStatus | null, has: (engine: CloudEngine) => boolean): SpeechEngine | null {
  const ready = (engine: SpeechEngine) => (isCloud(engine) ? has(engine) : Boolean(status?.allowed && status.models[engine].installed));
  if (choice && ready(choice)) return choice;
  return ([...SPEECH_MODEL_IDS, ...CLOUD_ENGINES] as const).find(ready) ?? null;
}
/** Who will listen to the next clip, and what it is called. */
export function useListener(): { engine: SpeechEngine | null; waiting: boolean; name: string; detail: string; status: SpeechStatus | null } {
  const choice = useSettings((s) => s.speech);
  const keys = useSettings((s) => s.keys);
  const server = useServerStatus();
  const { status } = useSpeech();
  const engine = engineFor(choice, status, (id) => hasKey(id, { keys, server }));
  const waiting = status === null || server === null;
  if (!engine) return { engine, waiting, status, name: "Nobody yet", detail: "Clips stay without captions, cuts and graphics" };
  return isCloud(engine) ? { engine, waiting, status, name: CLOUD_INFO[engine].name, detail: `Listens over the internet, ${CLOUD_INFO[engine].price}` } : { engine, waiting, status, name: `${SPEECH_MODELS[engine].name}, on this computer`, detail: "Listens to the clip here, for free" };
}

const CLOUD_INFO: Record<CloudEngine, { name: string; why: string; price: string }> = Object.fromEntries(CLOUD_ENGINES.map((id) => { const pick = JOBS.listen.picks.find((p) => p.provider === id)!; return [id, { name: pick.name, why: pick.why, price: pick.price }]; })) as Record<CloudEngine, { name: string; why: string; price: string }>;

export function ModelProgress({ progress, step, onCancel }: { progress: number; step: "download" | "unpack" | null; onCancel: () => void }) {
  return (
    <div className="flex items-center gap-2.5" role="status">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/12"><span className={cn("block h-full rounded-full bg-white transition-[width]", step === "unpack" && "animate-pulse")} style={{ width: `${step === "unpack" ? 100 : progress * 100}%` }} /></span>
      <span className="w-20 text-xs text-muted-foreground tabular">{step === "unpack" ? "Unpacking" : `${Math.round(progress * 100)}%`}</span>
      <Button variant="ghost" size="xs" onClick={onCancel}><X aria-hidden="true" />Cancel</Button>
    </div>
  );
}

function CloudCard({ id, on, has, onPick }: { id: CloudEngine; on: boolean; has: boolean; onPick: () => void }) {
  const { name, why, price } = CLOUD_INFO[id];
  const failed = useChecks((s) => s[id]?.state === "failed");
  /** Someone is putting a key in. The field stays until that key has been found to work. */
  const [adding, setAdding] = useState(false);
  const works = has && !failed && !adding;
  return (
    <div className={cn("rounded-xl p-3.5 ring-1", on && works ? "bg-white/8 ring-white/40" : "bg-white/3 ring-line")}>
      <div className="flex items-start gap-3">
        <Globe className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-white">{name} <span className="font-normal text-muted-foreground">over the internet</span></p>
          <p className="mt-0.5 text-xs text-pretty text-muted-foreground">{why} {price}. The sound of your clip is sent to {keyInfo(id).name}.</p>
        </div>
        {on && works ? <InUse /> : works ? <Button variant="secondary" size="xs" className="shrink-0" onClick={onPick}>Use this</Button> : null}
      </div>
      {works ? null : <div className="mt-3 pl-7" onFocusCapture={() => setAdding(true)}><KeyField id={id} onReady={() => { setAdding(false); onPick(); }} /></div>}
    </div>
  );
}

/** Cards to choose who listens. Used in Settings and on the start screen. */
export function SpeechChoices() {
  const choice = useSettings((s) => s.speech);
  const keys = useSettings((s) => s.keys);
  const server = useServerStatus();
  const { status, act, error } = useSpeech();
  const has = (id: CloudEngine) => hasKey(id, { keys, server });
  const active = engineFor(choice, status, has);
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
                  {on ? <InUse /> : <Button variant="secondary" size="xs" onClick={() => pick(id)}>Use this</Button>}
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
      {CLOUD_ENGINES.map((id) => <CloudCard key={id} id={id} on={active === id} has={has(id)} onPick={() => pick(id)} />)}
      {status && !status.allowed ? <p className="rounded-lg bg-[#ffb84d]/12 p-3 text-xs text-pretty ring-1 ring-[#ffb84d]/35">Models on this computer are switched off on this server. Start it with <code className="font-mono">EDITH_LOCAL_MODELS=1</code>, or run <code className="font-mono">npm run dev</code>.</p> : null}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

export const InUse = () => <span className="flex shrink-0 items-center gap-1 text-xs text-[#5fd38d]"><Check className="size-3.5" aria-hidden="true" />In use</span>;
