"use client";

import { Check, ChevronDown, Clapperboard, Copy, Ear, Eye, ImagePlus, KeyRound, Loader2, Map as MapIcon, MessagesSquare, Mic, Play, RefreshCw, Square, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Field, Segmented, SelectRow } from "@/components/bench/fields";
import { KeyField } from "@/components/settings/key-field";
import { check, useChecks, useJob, useServerStatus } from "@/components/settings/model-status";
import { InUse, SpeechChoices, useListener, useSpeech } from "@/components/settings/speech-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CHECKED, JOB_IDS, JOBS, jobsOf, pickFor, SETUPS, suggestedModel, TIER_NAMES, type JobId, type LanguageJob, type Pick, type Setup, type Tier } from "@/lib/ai/jobs";
import { isProvider, keyInfo, PROVIDER_IDS, PROVIDERS, SERVICE_IDS, type KeyId, type ProviderId } from "@/lib/ai/providers";
import { fetchVoices, makeSound, type SpeakerId, type Voice } from "@/lib/client/api";
import { SPEECH_MODELS } from "@/lib/speech";
import { cn } from "@/lib/utils";
import { hasKey, setJob, updateSettings, useSettings, whoDoes } from "@/store/settings-store";
import { setUi, useUiStore } from "@/store/ui-store";

export const JOB_ICONS: Record<JobId, LucideIcon> = { listen: Ear, direct: Clapperboard, chat: MessagesSquare, look: Eye, picture: ImagePlus, speak: Mic, maps: MapIcon };
const TABS = ["Set up", "Jobs", "Keys"] as const;
type Tab = (typeof TABS)[number];

/** Whether a job is done by someone, and by whom. */
function useWho(job: JobId): { ready: boolean; name: string; detail: string; missing?: KeyId } {
  const doer = useJob(job);
  const listener = useListener();
  const keys = useSettings((s) => s.keys);
  if (job === "listen") return { ready: listener.engine !== null, name: listener.waiting ? "Checking" : listener.name, detail: listener.detail };
  if (job === "maps") return { ready: true, name: keys.maptiler ? "MapTiler satellite" : "Open maps", detail: keys.mapillary ? "With Mapillary street photos" : "No key needed" };
  if (doer.missing) return { ready: false, name: doer.name, detail: doer.detail, missing: doer.missing };
  return { ready: doer.connected, name: doer.connected ? doer.name : job === "direct" || job === "chat" || job === "look" ? "Built-in rules" : "Not set up", detail: doer.connected ? doer.detail : JOBS[job].without };
}

/** Keys and models: one place for everything Edith can hand to somebody else. */
export function ModelsPage() {
  const wanted = useUiStore((s) => s.settingsJob);
  const [tab, setTab] = useState<Tab>(() => (wanted ? "Jobs" : Object.keys(useSettings.getState().keys).length > 0 || Object.keys(useSettings.getState().jobs).length > 0 ? "Jobs" : "Set up"));
  const [open, setOpen] = useState<JobId | null>(wanted);
  useServerStatus();
  return (
    <>
      <header className="mb-4">
        <h2 className="text-base font-semibold text-white">Keys and models</h2>
        <p className="mt-1 max-w-prose text-pretty text-muted-foreground">Bring your own keys. Paste one, and every job it can do is ready. Keys stay in this browser and are only used for what you ask.</p>
      </header>
      <ul className="mb-4 grid grid-cols-4 gap-1.5 sm:grid-cols-7" aria-label="What is ready">
        {JOB_IDS.map((job) => <ReadyTile key={job} job={job} on={tab === "Jobs" && open === job} onOpen={() => { setTab("Jobs"); setOpen(job); }} />)}
      </ul>
      <Segmented<Tab> label="Part of this page" value={tab} onChange={setTab} options={TABS.map((value) => ({ value, label: value }))} className="mb-4 max-w-sm" />
      {tab === "Set up" ? <SetupTab onDone={() => { setOpen(null); setTab("Jobs"); }} /> : null}
      {tab === "Jobs" ? (
        <div className="space-y-1.5">
          {JOB_IDS.map((job) => <JobRow key={job} job={job} open={open === job} onToggle={() => { setOpen(open === job ? null : job); setUi({ settingsJob: null }); }} />)}
          <p className="pt-2 text-xs text-pretty text-muted-foreground">Suggestions and prices were checked in {CHECKED}. Makers change both, so look at their own pages before a big job.</p>
        </div>
      ) : null}
      {tab === "Keys" ? <KeysTab /> : null}
    </>
  );
}

function ReadyTile({ job, on, onOpen }: { job: JobId; on: boolean; onOpen: () => void }) {
  const Icon = JOB_ICONS[job];
  const { ready, name, detail, missing } = useWho(job);
  return (
    <li>
      <button type="button" onClick={onOpen} title={`${JOBS[job].name}: ${name}${missing ? `. ${detail}` : ""}`} className={cn("relative flex w-full flex-col items-center gap-1.5 rounded-lg px-1 pt-2.5 pb-2 text-xs ring-1 outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-white/10 ring-white/50" : "bg-white/3 ring-line hover:bg-white/7")}>
        <Icon className={cn("size-4", ready ? "text-white" : "text-muted-foreground")} aria-hidden="true" />
        <span className={ready ? "text-foreground" : "text-muted-foreground"}>{JOBS[job].name}</span>
        <span aria-hidden="true" className={cn("absolute top-1.5 right-1.5 size-1.5 rounded-full", ready ? "bg-[#5fd38d]" : missing ? "bg-[#ffb84d]" : "bg-white/25")} />
        <span className="sr-only">{ready ? "is ready" : missing ? "needs a key" : "is not set up"}</span>
      </button>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Set up                                                              */
/* ------------------------------------------------------------------ */

function SetupTab({ onDone }: { onDone: () => void }) {
  const [chosen, setChosen] = useState<Setup["id"]>("best");
  const setup = SETUPS.find((s) => s.id === chosen)!;
  const state = useSettings();
  const speech = useSpeech();
  const missing = setup.keys.filter((id) => !hasKey(id, state));
  const local = setup.jobs.listen?.provider === "here";
  const parakeet = speech.status?.models.accurate;
  const homeModel = SETUPS.find((s) => s.id === "free")!.jobs.direct!.model;
  const atHome = useOllama(homeModel);
  const use = () => {
    const { listen, ...jobs } = setup.jobs;
    updateSettings({ jobs, speech: listen ? (listen.provider === "here" ? "accurate" : (listen.provider as "elevenlabs")) : null });
    if (local && parakeet && !parakeet.installed && parakeet.progress === null && speech.status?.allowed) void speech.act("accurate", "download");
    toast.success(`“${setup.name}” is set up`, { description: missing.length > 0 ? `Still to add: ${missing.map((id) => keyInfo(id).name).join(", ")}.` : "You can change who does what at any time." });
    onDone();
  };
  return (
    <div>
      <div role="radiogroup" aria-label="Way to begin" className="grid gap-1.5 sm:grid-cols-3">
        {SETUPS.map((s) => (
          <button key={s.id} type="button" role="radio" aria-checked={chosen === s.id} onClick={() => setChosen(s.id)} className={cn("flex flex-col items-start rounded-xl p-3 text-left ring-1 outline-none focus-visible:ring-2 focus-visible:ring-ring", chosen === s.id ? "bg-white/10 ring-white/50" : "bg-white/3 ring-line hover:bg-white/7")}>
            <span className="flex items-center gap-1.5 font-semibold text-white">{s.name}{chosen === s.id ? <Check className="size-3.5" aria-hidden="true" /> : null}</span>
            <span className="mt-1 block text-xs text-pretty text-muted-foreground">{s.about}</span>
            <span className="mt-2 block text-xs text-foreground/85">{s.keys.length === 0 ? "No key" : s.keys.length === 1 ? "One key" : `${s.keys.length} keys`}</span>
          </button>
        ))}
      </div>
      <ol className="mt-4 space-y-3 rounded-xl bg-white/4 p-4">
        {local && state.server?.localModels === false ? <li><LocalOff /></li> : null}
        {setup.keys.map((id) => <Step key={id} done={hasKey(id, state)}><KeyField id={id} label /></Step>)}
        {chosen === "free" ? <Step done={atHome}><OllamaSteps model={homeModel} /></Step> : null}
        {local ? (
          <Step done={parakeet?.installed ?? false}>
            <p>{SPEECH_MODELS.accurate.name} listens on this computer</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{parakeet?.installed ? "It is here already." : parakeet?.progress != null ? `On its way, ${Math.round(parakeet.progress * 100)}%` : `${SPEECH_MODELS.accurate.megabytes} MB, downloaded once when you press the button below.`}</p>
          </Step>
        ) : null}
        <li className="flex flex-wrap items-center gap-3 pt-1">
          <Button onClick={use}>Use this setup</Button>
          <span className="text-xs text-pretty text-muted-foreground">{missing.length > 0 ? "Keys can be added later. Until then those jobs use the built-in rules." : "Everything it needs is here."}</span>
        </li>
      </ol>
    </div>
  );
}

const LocalOff = () => <p className="text-xs text-pretty text-[#ffc56b]">Local models are switched off on this server. Start it with EDITH_LOCAL_MODELS=1, or run npm run dev.</p>;

const Step = ({ done, children }: { done: boolean; children: ReactNode }) => (
  <li className="flex gap-3">
    <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ring-1", done ? "bg-[#5fd38d] text-black ring-[#5fd38d]" : "ring-white/30")} aria-hidden="true">{done ? <Check className="size-3" /> : null}</span>
    <div className="min-w-0 flex-1">{children}<span className="sr-only">{done ? "Done" : "Still to do"}</span></div>
  </li>
);

/** Whether Ollama answers and has a model. */
function useOllama(model: string): boolean {
  const state = useChecks((s) => s.ollama);
  return state?.state === "ok" && state.models.some((m) => m === model || m.startsWith(`${model}-`));
}

function OllamaSteps({ model }: { model: string }) {
  const state = useChecks((s) => s.ollama);
  const command = `ollama pull ${model}`;
  return (
    <>
      <p>A language model on this computer</p>
      <p className="mt-0.5 text-xs text-pretty text-muted-foreground">Install Ollama from <a href="https://ollama.com/download" target="_blank" rel="noreferrer" className="text-value hover:underline">ollama.com</a>, open it, and run this once:</p>
      <span className="mt-1.5 flex items-center gap-1.5">
        <code className="min-w-0 flex-1 truncate rounded-md bg-field px-2 py-1.5 font-mono text-xs ring-1 ring-line">{command}</code>
        <Button variant="secondary" size="xs" onClick={() => void navigator.clipboard.writeText(command).then(() => toast("Copied"), () => toast.error("The browser did not allow copying."))}><Copy aria-hidden="true" />Copy</Button>
        <Button variant="secondary" size="xs" disabled={state?.state === "checking"} onClick={() => void check("ollama")}>{state?.state === "checking" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}Look again</Button>
      </span>
      <p role="status" className={cn("mt-1.5 min-h-4 text-xs text-pretty", state?.state === "ok" ? "text-[#5fd38d]" : state?.state === "failed" ? "text-[#ffc56b]" : "text-muted-foreground")}>{state?.state === "ok" ? (state.models.length > 0 ? `Found ${state.models.slice(0, 4).join(", ")}${state.models.length > 4 ? " and more" : ""}.` : state.message) : state?.state === "failed" ? state.message : ""}</p>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Jobs                                                                */
/* ------------------------------------------------------------------ */

const TIER_TONES: Record<Tier, string> = { best: "bg-white text-black", value: "bg-[#5fd38d]/20 text-[#8ee7ae]", one: "bg-[#7cc4ff]/20 text-[#a9d8ff]", free: "bg-white/10 text-foreground" };

function JobRow({ job, open, onToggle }: { job: JobId; open: boolean; onToggle: () => void }) {
  const Icon = JOB_ICONS[job];
  const { ready, name, detail, missing } = useWho(job);
  const info = JOBS[job];
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) row.current?.scrollIntoView({ block: "nearest" }); }, [open]);
  return (
    <div ref={row} className={cn("rounded-xl ring-1", open ? "bg-white/5 ring-white/25" : "bg-white/3 ring-line")}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="flex w-full items-center gap-3 rounded-xl p-3 text-left outline-none hover:bg-white/4 focus-visible:ring-2 focus-visible:ring-ring">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-white">{info.name}</span>
          <span className="block text-xs text-pretty text-muted-foreground">{info.about}</span>
        </span>
        <span className="max-w-[40%] shrink-0 text-right">
          <span className={cn("block truncate text-xs", ready ? "text-foreground" : "text-muted-foreground")}>{name}</span>
          {ready || missing ? <span className={cn("block truncate text-xs max-sm:hidden", missing ? "text-[#ffc56b]" : "text-muted-foreground")}>{detail}</span> : null}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open ? <div id={id} className="px-3 pb-3">{job === "listen" ? <SpeechChoices /> : job === "maps" ? <MapsChoices /> : <Picks job={job} />}</div> : null}
    </div>
  );
}

function Picks({ job }: { job: Exclude<JobId, "listen" | "maps"> }) {
  const state = useSettings();
  const who = whoDoes(job, state);
  const chosen = state.jobs[job];
  const known = who ? pickFor(job, who.provider, who.model) : undefined;
  const talks = job === "direct" || job === "chat" || job === "look";
  const shared = job === "chat" && !chosen;
  return (
    <div className="space-y-1.5">
      {shared && who ? <p className="pb-1 text-xs text-pretty text-muted-foreground">Whoever directs also chats with you. Choose someone here to change that.</p> : null}
      {JOBS[job].picks.map((pick) => <PickCard key={`${pick.provider}/${pick.model}`} job={job} pick={pick} on={who?.provider === pick.provider && who.model === pick.model} />)}
      {who && !known ? <div className="rounded-lg bg-white/8 p-3 ring-1 ring-white/40"><div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate font-mono text-xs">{who.model}</span><InUse /></div><p className="mt-0.5 text-xs text-muted-foreground">{keyInfo(who.provider as KeyId)?.name ?? who.provider}, chosen by you</p></div> : null}
      {talks ? <OtherModel job={job} /> : null}
      {job === "speak" && who && hasKey(who.provider as KeyId, state) ? <VoiceRow provider={who.provider as SpeakerId} model={who.model} /> : null}
      <div className="flex flex-wrap gap-2 pt-1">
        {chosen ? <Button variant="ghost" size="xs" onClick={() => setJob(job, null)}>Choose for me</Button> : null}
        {talks && !(chosen?.provider === "none") ? <Button variant="ghost" size="xs" onClick={() => setJob(job, { provider: "none", model: "" })}>Use no model</Button> : null}
      </div>
      <p className="text-xs text-pretty text-muted-foreground">{JOBS[job].without}</p>
    </div>
  );
}

function PickCard({ job, pick, on }: { job: JobId; pick: Pick; on: boolean }) {
  const state = useSettings();
  const provider = pick.provider as KeyId;
  const ollama = provider === "ollama";
  const has = ollama || hasKey(provider, state);
  const failed = useChecks((s) => s[provider]?.state === "failed") && !ollama;
  /** Someone is putting a key in. The field stays until that key has been found to work. */
  const [adding, setAdding] = useState(false);
  const works = has && !failed && !adding;
  const installed = useOllama(pick.model);
  const use = () => {
    setJob(job, { provider, model: pick.model });
    if (ollama) void check("ollama");
  };
  return (
    <div className={cn("rounded-lg p-3 ring-1", on ? "bg-white/8 ring-white/40" : "bg-white/3 ring-line")}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold text-white">{pick.name}</span><span className={cn("rounded-full px-1.5 py-px text-[0.6875rem] font-medium", TIER_TONES[pick.tier])}>{TIER_NAMES[pick.tier]}</span></p>
          <p className="mt-0.5 text-xs text-pretty text-muted-foreground">{pick.why}</p>
          <p className="mt-1 text-xs text-foreground/80">{pick.price}</p>
          {pick.note ? <p className="mt-1 text-xs text-pretty text-[#ffd08a]">{pick.note}</p> : null}
        </div>
        {on && works ? <InUse /> : works ? <Button variant="secondary" size="xs" className="shrink-0" onClick={use}>Use this</Button> : on ? null : <Button variant="secondary" size="xs" className="shrink-0" aria-expanded={adding || failed} onClick={() => setAdding(!adding)}><KeyRound aria-hidden="true" />{failed ? "Change key" : "Add key"}</Button>}
      </div>
      {adding || failed || (on && !has) ? <div className="mt-2.5" onFocusCapture={() => setAdding(true)}><KeyField id={provider} onReady={() => { setAdding(false); use(); }} /></div> : null}
      {on && ollama && !installed ? <div className="mt-2.5"><OllamaSteps model={pick.model} /></div> : null}
    </div>
  );
}

/** Any other model, from any provider. */
function OtherModel({ job }: { job: LanguageJob }) {
  const [open, setOpen] = useState(false);
  const own = useSettings((s) => s.jobs[job]);
  const [provider, setProvider] = useState<ProviderId>(() => (own && isProvider(own.provider) ? own.provider : "openrouter"));
  const [model, setModel] = useState(() => (own && isProvider(own.provider) ? own.model : ""));
  const info = PROVIDERS[provider];
  const has = useSettings((s) => hasKey(provider, s));
  const localAllowed = useSettings((s) => s.server?.localModels ?? true);
  const baseUrl = useSettings((s) => s.baseUrls[provider] ?? "");
  const state = useChecks((s) => s[provider]);
  const ids = { model: useId(), list: useId(), url: useId() };
  const models = state?.state === "ok" ? state.models : [];
  useEffect(() => { if (open && (info.local || has) && !useChecks.getState()[provider]) void check(provider); }, [open, provider, info.local, has]);
  if (!open) return <Button variant="ghost" size="xs" onClick={() => setOpen(true)}>Take another model</Button>;
  return (
    <div className="space-y-3 rounded-lg bg-white/4 p-3 ring-1 ring-line">
      <SelectRow label="From" value={provider} options={PROVIDER_IDS.map((value) => ({ value, label: `${PROVIDERS[value].name}: ${PROVIDERS[value].summary}` }))} onChange={(next) => { setProvider(next); setModel(suggestedModel(job, next) ?? ""); }} />
      {info.local && !localAllowed ? <LocalOff /> : null}
      {info.local ? (
        <Field label="Server address" htmlFor={ids.url}>
          <Input id={ids.url} value={baseUrl} placeholder={info.baseUrl} spellCheck={false} className="font-mono text-xs" onChange={(event) => updateSettings({ baseUrls: { ...useSettings.getState().baseUrls, [provider]: event.target.value.trim() } })} onBlur={() => void check(provider)} onKeyDown={(event) => event.key === "Enter" && void check(provider)} />
          {state ? <p role="status" className={cn("mt-1.5 text-xs text-pretty", state.state === "failed" ? "text-destructive" : state.state === "ok" ? "text-[#5fd38d]" : "text-muted-foreground")}>{state.state === "checking" ? "Trying the address" : state.message}</p> : null}
        </Field>
      ) : null}
      {info.needsKey || provider === "custom" ? <KeyField key={provider} id={provider} label quiet={info.local} /> : null}
      <Field label="Model" htmlFor={ids.model} hint={models.length > 0 ? undefined : "Its name as the provider writes it. The list appears once the key works."}>
        <Input id={ids.model} list={ids.list} value={model} spellCheck={false} placeholder="Choose or type a model" className="font-mono text-xs" onChange={(event) => setModel(event.target.value.trim())} />
        <datalist id={ids.list}>{models.map((name) => <option key={name} value={name} />)}</datalist>
      </Field>
      <div className="flex gap-2"><Button size="sm" disabled={!model} onClick={() => { setJob(job, { provider, model }); setOpen(false); }}>Use it</Button><Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Close</Button></div>
    </div>
  );
}

/** Which voice reads, with a short line to hear it by. */
function VoiceRow({ provider, model }: { provider: SpeakerId; model: string }) {
  const key = useSettings((s) => s.keys[provider]);
  const voice = useSettings((s) => s.jobs.speak?.voice);
  const [voices, setVoices] = useState<Voice[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [playing, setPlaying] = useState<"making" | "on" | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchVoices(provider, key, controller.signal).then((list) => { setVoices(list); setProblem(null); }).catch((error: unknown) => { if (!controller.signal.aborted) setProblem(error instanceof Error ? error.message : "The voices could not be listed."); });
    return () => controller.abort();
  }, [provider, key]);
  useEffect(() => () => audio.current?.pause(), []);
  const hear = async () => {
    if (playing) { audio.current?.pause(); return setPlaying(null); }
    setPlaying("making");
    try {
      const { src } = await makeSound({ text: "Hello. This is how I sound when I read your lines.", provider, model, voice, apiKey: key });
      const player = new Audio(src);
      audio.current = player;
      player.onended = () => setPlaying(null);
      await player.play();
      setPlaying("on");
    } catch (error) {
      setPlaying(null);
      toast.error(error instanceof Error ? error.message : "The voice could not be played.");
    }
  };
  if (problem) return <p role="alert" className="text-xs text-pretty text-destructive">{problem}</p>;
  return (
    <div className="flex items-end gap-2 pt-1">
      <div className="min-w-0 flex-1"><SelectRow label="Voice" value={voice ?? "usual"} options={[{ value: "usual", label: "The usual one" }, ...(voices ?? []).map((v) => ({ value: v.id, label: v.about ? `${v.name}, ${v.about.toLowerCase()}` : v.name }))]} onChange={(value) => setJob("speak", { provider, model, ...(value !== "usual" && { voice: value }) })} /></div>
      <Button variant="secondary" size="sm" title="Makes a short line with your key, which costs a fraction of a cent" onClick={() => void hear()}>{playing === "making" ? <Loader2 className="animate-spin" aria-hidden="true" /> : playing === "on" ? <Square aria-hidden="true" /> : <Play aria-hidden="true" />}{playing === "on" ? "Stop" : "Hear it"}</Button>
    </div>
  );
}

function MapsChoices() {
  const keys = useSettings((s) => s.keys);
  const server = useSettings((s) => s.server);
  return (
    <div className="space-y-1.5">
      {JOBS.maps.picks.map((pick) => {
        const id = pick.provider === "here" ? null : (pick.provider as KeyId);
        const on = id === null || hasKey(id, { keys, server });
        return (
          <div key={pick.model} className={cn("rounded-lg p-3 ring-1", on ? "bg-white/8 ring-white/40" : "bg-white/3 ring-line")}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold text-white">{pick.name}</span><span className={cn("rounded-full px-1.5 py-px text-[0.6875rem] font-medium", TIER_TONES[pick.tier])}>{TIER_NAMES[pick.tier]}</span></p>
                <p className="mt-0.5 text-xs text-pretty text-muted-foreground">{pick.why}</p>
                <p className="mt-1 text-xs text-foreground/80">{pick.price}</p>
                {pick.note ? <p className="mt-1 text-xs text-pretty text-[#ffd08a]">{pick.note}</p> : null}
              </div>
              {on ? <InUse /> : null}
            </div>
            {id ? <div className="mt-2.5"><KeyField id={id} /></div> : null}
          </div>
        );
      })}
      <p className="text-xs text-pretty text-muted-foreground">Google and Mapbox pictures are not offered, because their terms do not allow them in videos you publish.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Keys                                                                */
/* ------------------------------------------------------------------ */

function KeysTab() {
  const groups: [string, KeyId[]][] = [["Models", PROVIDER_IDS.filter((id) => PROVIDERS[id].needsKey)], ["Services", [...SERVICE_IDS]]];
  return (
    <div className="space-y-5">
      {groups.map(([title, ids]) => (
        <section key={title}>
          <h3 className="mb-2 text-xs font-semibold text-muted-foreground">{title}</h3>
          <div className="space-y-1.5">{ids.map((id) => <KeyRow key={id} id={id} />)}</div>
        </section>
      ))}
      <p className="text-xs text-pretty text-muted-foreground">Models on this computer need no key. Choose them under Jobs.</p>
    </div>
  );
}

function KeyRow({ id }: { id: KeyId }) {
  const [open, setOpen] = useState(false);
  const { name, summary } = keyInfo(id);
  const own = useSettings((s) => Boolean(s.keys[id]));
  const server = useSettings((s) => s.server?.providers.includes(id) ?? false);
  const state = useChecks((s) => s[id]);
  const jobs = jobsOf(id);
  const region = useId();
  return (
    <div className={cn("rounded-xl ring-1", open ? "bg-white/5 ring-white/25" : "bg-white/3 ring-line")}>
      <button type="button" aria-expanded={open} aria-controls={region} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 rounded-xl p-3 text-left outline-none hover:bg-white/4 focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-white">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">{jobs.length > 0 ? `Opens ${jobs.map((job) => JOBS[job].name.toLowerCase()).join(", ")}` : summary}</span>
        </span>
        <span className={cn("shrink-0 text-xs", state?.state === "failed" ? "text-destructive" : own || server ? "text-[#5fd38d]" : "text-muted-foreground")}>{state?.state === "failed" ? "Does not work" : own ? "Added" : server ? "On this server" : "Not added"}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open ? <div id={region} className="px-3 pb-3"><KeyField id={id} /></div> : null}
    </div>
  );
}
/** Opens Settings on a job, from wherever it is missing. */
export const openJob = (job: JobId) => setUi({ dialog: "settings", settingsPage: "Keys and models", settingsJob: job });
