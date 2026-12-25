"use client";

import { Check, CircleAlert, ExternalLink, Eye, EyeOff, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Field, Segmented, Switch } from "@/components/bench/fields";
import { IconButton } from "@/components/bench/icon-button";
import { useServerStatus } from "@/components/settings/model-status";
import { SpeechChoices } from "@/components/settings/speech-page";
import { SHORTCUTS } from "@/components/studio/shortcuts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_ANTHROPIC_MODEL, PROVIDER_IDS, PROVIDERS, type ProviderId } from "@/lib/ai/providers";
import { fetchModels } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { resetWorkspace, setPreference, useLayout } from "@/store/layout-store";
import { setKey, updateSettings, useSettings } from "@/store/settings-store";
import { setUi, useUiStore } from "@/store/ui-store";

const PAGES = ["AI Director", "Transcription", "First cut", "Editor", "Privacy", "Shortcuts"] as const;
export type SettingsPage = (typeof PAGES)[number];
type Page = SettingsPage;

export function SettingsDialog() {
  const dialog = useUiStore((state) => state.dialog);
  const [page, setPage] = useState<Page>("AI Director");
  const wanted = useUiStore((state) => state.settingsPage) as Page | null;
  const shown = dialog === "shortcuts" ? "Shortcuts" : (wanted ?? page);
  return (
    <Dialog open={dialog === "settings" || dialog === "shortcuts"} onOpenChange={(open) => !open && setUi({ dialog: null, settingsPage: null })}>
      <DialogContent className="flex h-[min(640px,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogTitle className="flex h-11 shrink-0 items-center border-b px-4 text-sm font-semibold">Settings</DialogTitle>
        <DialogDescription className="sr-only">Models, keys, first-cut choices and shortcuts</DialogDescription>
        <div className="flex min-h-0 flex-1 max-sm:flex-col">
          <nav aria-label="Settings pages" className="flex w-44 shrink-0 flex-col gap-0.5 border-r p-2 max-sm:w-full max-sm:flex-row max-sm:overflow-x-auto max-sm:border-r-0 max-sm:border-b">
            {PAGES.map((name) => (
              <button
                key={name}
                type="button"
                aria-current={shown === name}
                onClick={() => {
                  setPage(name);
                  setUi({ dialog: "settings", settingsPage: null });
                }}
                className={cn("h-7 shrink-0 rounded-md px-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", shown === name ? "bg-white/14 text-white" : "text-muted-foreground hover:bg-white/6 hover:text-foreground")}
              >
                {name}
              </button>
            ))}
          </nav>
          <div className="thin-scroll min-h-0 min-w-0 flex-1 overflow-y-auto p-5">
            {shown === "AI Director" ? <DirectorPage /> : null}
            {shown === "Transcription" ? <TranscriptionPage /> : null}
            {shown === "First cut" ? <FirstCutPage /> : null}
            {shown === "Editor" ? <EditorPage /> : null}
            {shown === "Privacy" ? <PrivacyPage /> : null}
            {shown === "Shortcuts" ? <ShortcutsPage /> : null}
          </div>
        </div>
        <div className="flex h-13 shrink-0 items-center justify-between border-t px-4">
          <p className="text-xs text-muted-foreground">Changes are saved as you make them.</p>
          <Button onClick={() => setUi({ dialog: null })}>Done</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const Intro = ({ title, children }: { title: string; children: ReactNode }) => (
  <header className="mb-4">
    <h2 className="text-base font-semibold text-white">{title}</h2>
    <p className="mt-1 max-w-prose text-pretty text-muted-foreground">{children}</p>
  </header>
);

function KeyInput({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={shown ? "text" : "password"}
        value={value}
        placeholder={placeholder}
        // Password managers would otherwise offer to save an API key as a login.
        autoComplete="off"
        data-1p-ignore
        data-lpignore="true"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value.trim())}
        className="pr-8 font-mono text-xs"
      />
      <IconButton label={shown ? "Hide key" : "Show key"} size="icon-xs" className="absolute top-1/2 right-1 -translate-y-1/2" onClick={() => setShown(!shown)}>{shown ? <EyeOff /> : <Eye />}</IconButton>
    </div>
  );
}

function DirectorPage() {
  const provider = useSettings((s) => s.provider);
  const status = useServerStatus();
  const onServer = status?.providers.includes("anthropic");
  const choose = (next: ProviderId | null) => updateSettings({ provider: next });
  const options: (ProviderId | null)[] = [null, ...PROVIDER_IDS];
  return (
    <>
      <Intro title="Who directs the edit">The director reads your transcript and decides which moments get a chart, a title or a transition. Use any model you have a key for, or run one on this computer with Ollama.</Intro>
      <div role="radiogroup" aria-label="Provider" className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {options.map((id) => {
          const on = provider === id;
          return (
            <button
              key={id ?? "default"}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => choose(id)}
              className={cn("rounded-md px-3 py-2 text-left ring-1 outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-white/10 ring-white/50" : "bg-white/3 ring-line hover:bg-white/7")}
            >
              <span className="block font-semibold">{id ? PROVIDERS[id].name : onServer ? "This server’s key" : "No model"}</span>
              <span className="block truncate text-xs text-muted-foreground">{id ? PROVIDERS[id].summary : onServer ? status?.defaultModel : "Built-in rules"}</span>
            </button>
          );
        })}
      </div>
      {provider ? (
        <ConnectionForm key={provider} provider={provider} localAllowed={status?.localModels ?? true} hasServerKey={status?.providers.includes(provider) ?? false} />
      ) : (
        <p className="mt-4 max-w-prose rounded-md bg-white/4 p-3 text-pretty text-muted-foreground">
          {onServer ? "Edits use the Anthropic key in this server’s .env.local file." : "Edith finds spoken numbers, lists and names with fixed rules. It works offline and costs nothing, but it cannot judge what matters the way a model can."}
        </p>
      )}
    </>
  );
}

type Check = { state: "idle" } | { state: "checking" } | { state: "ok"; models: string[] } | { state: "failed"; message: string };

function ConnectionForm({ provider, localAllowed, hasServerKey }: { provider: ProviderId; localAllowed: boolean; hasServerKey: boolean }) {
  const info = PROVIDERS[provider];
  const key = useSettings((s) => s.keys.providers[provider] ?? "");
  const baseUrl = useSettings((s) => s.baseUrls[provider] ?? "");
  const model = useSettings((s) => s.models[provider] ?? "");
  const [check, setCheck] = useState<Check>({ state: "idle" });
  const ids = { key: useId(), url: useId(), model: useId(), list: useId() };
  const running = useRef<AbortController | null>(null);

  const setModel = (value: string) => updateSettings({ models: { ...useSettings.getState().models, [provider]: value } });
  const connect = async () => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setCheck({ state: "checking" });
    try {
      const { keys, baseUrls, models } = useSettings.getState();
      const list = await fetchModels({ provider, apiKey: keys.providers[provider] || undefined, baseUrl: baseUrls[provider] || undefined }, controller.signal);
      if (controller.signal.aborted) return;
      setCheck({ state: "ok", models: list });
      if (!models[provider] || !list.includes(models[provider])) {
        const first = list.includes(DEFAULT_ANTHROPIC_MODEL) ? DEFAULT_ANTHROPIC_MODEL : list[0];
        if (first && !models[provider]) setModel(first);
      }
    } catch (error) {
      if (!controller.signal.aborted) setCheck({ state: "failed", message: error instanceof Error ? error.message : "The check failed. Try again." });
    }
  };

  // A connection that was set up before is checked again on opening, so the model list is ready.
  const ready = info.local || Boolean(key) || hasServerKey;
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => void connect(), 0);
    return () => {
      clearTimeout(timer);
      running.current?.abort();
    };
    // Only when the form opens; typing a key should not send half of it anywhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (info.local && !localAllowed) {
    return <p className="mt-4 rounded-md bg-[#ffb84d]/12 p-3 text-pretty ring-1 ring-[#ffb84d]/35">Local models are switched off on this server. Start it with <code className="font-mono text-xs">EDITH_LOCAL_MODELS=1</code>, or run <code className="font-mono text-xs">npm run dev</code>.</p>;
  }

  const models = check.state === "ok" ? check.models : [];
  return (
    <div className="mt-4 space-y-3.5 rounded-md bg-white/4 p-4">
      {info.local ? (
        <Field label="Server address" htmlFor={ids.url} hint={provider === "ollama" ? <>New to Ollama? Install it from <a href="https://ollama.com/download" target="_blank" rel="noreferrer" className="text-value hover:underline">ollama.com</a>, then run <code className="font-mono">ollama pull qwen3:8b</code>. Very small models may not follow the format, so start with one of 8B or more if you have the memory.</> : "Any server with an OpenAI-style /chat/completions address."}>
          <Input id={ids.url} value={baseUrl} placeholder={info.baseUrl} spellCheck={false} className="font-mono text-xs" onChange={(event) => updateSettings({ baseUrls: { ...useSettings.getState().baseUrls, [provider]: event.target.value.trim() } })} onKeyDown={(event) => event.key === "Enter" && void connect()} />
        </Field>
      ) : null}
      {info.needsKey || provider === "custom" ? (
        <Field
          label={`${info.name} key${provider === "custom" ? ", if it needs one" : ""}`}
          htmlFor={ids.key}
          hint={info.keyUrl ? <a href={info.keyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-value hover:underline">Get a key from {info.name}<ExternalLink className="size-3" aria-hidden="true" /></a> : undefined}
        >
          <KeyInput id={ids.key} value={key} placeholder={hasServerKey ? "Using the key on this server" : "Paste your key"} onChange={(value) => { setKey(provider, value); setCheck({ state: "idle" }); }} />
        </Field>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" disabled={check.state === "checking" || !ready} onClick={() => void connect()}>
          {check.state === "checking" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
          {check.state === "checking" ? "Checking" : info.local ? "Connect" : "Check key"}
        </Button>
        <p role="status" className="min-w-0 flex-1 text-xs text-pretty">
          {check.state === "ok" ? <span className="flex items-center gap-1.5 text-[#5fd38d]"><Check className="size-3.5 shrink-0" aria-hidden="true" />{models.length > 0 ? `Connected. ${models.length} ${models.length === 1 ? "model" : "models"} available.` : provider === "ollama" ? "Connected, but no models are installed yet. Run “ollama pull qwen3:8b”." : "Connected."}</span> : null}
          {check.state === "failed" ? <span className="flex items-start gap-1.5 text-destructive"><CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />{check.message}</span> : null}
        </p>
      </div>

      <Field label="Model" htmlFor={ids.model} hint={provider === "anthropic" && model === DEFAULT_ANTHROPIC_MODEL ? "Needs 30-day data retention on your Anthropic account. With zero data retention, choose claude-opus-5-5." : undefined}>
        <Input id={ids.model} list={ids.list} value={model} spellCheck={false} placeholder={models.length > 0 ? "Choose or type a model" : "Check the connection to see your models"} className="font-mono text-xs" onChange={(event) => setModel(event.target.value.trim())} />
        <datalist id={ids.list}>{models.map((name) => <option key={name} value={name} />)}</datalist>
      </Field>
      {models.length > 0 && models.length <= 12 ? (
        <div className="flex flex-wrap gap-1">
          {models.map((name) => <button key={name} type="button" aria-pressed={name === model} onClick={() => setModel(name)} className={cn("h-6 max-w-full truncate rounded-sm px-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", name === model ? "bg-value text-black" : "bg-white/8 hover:bg-white/14")}>{name}</button>)}
        </div>
      ) : null}
    </div>
  );
}

function TranscriptionPage() {
  const key = useSettings((s) => s.keys.deepgram);
  const status = useServerStatus();
  const id = useId();
  return (
    <>
      <Intro title="Who listens to your clip">Edith times every word, including the ums. Captions, cuts and graphics all hang on those timings.</Intro>
      <SpeechChoices hasKey={Boolean(key) || Boolean(status?.deepgram)} />
      <div className="mt-4">
        <Field label="Deepgram key" htmlFor={id} hint="Only needed if you want Deepgram to listen.">
          <KeyInput id={id} value={key} placeholder={status?.deepgram ? "Using the key on this server" : "Paste your key"} onChange={(value) => setKey("deepgram", value)} />
        </Field>
      </div>
    </>
  );
}

function EditorPage() {
  const autoPreview = useLayout((state) => state.autoPreview);
  const snapping = useUiStore((state) => state.snapping);
  return (
    <>
      <Intro title="How the editor behaves">Arrange the panels themselves from the Layout menu at the top.</Intro>
      <div className="max-w-md space-y-4">
        <Switch label="Play what I add" hint="Plays the moment around a new graphic, transition or camera move once, so you see its effect at once." checked={autoPreview} onChange={(on) => setPreference({ autoPreview: on })} />
        <Switch label="Snap to edges" hint="Things line up with cuts, markers and each other while you drag. Hold Alt to ignore it once." checked={snapping} onChange={(on) => setUi({ snapping: on })} />
        <div className="flex items-center gap-3 pt-1"><Button variant="secondary" size="sm" onClick={resetWorkspace}>Put every panel back</Button></div>
      </div>
    </>
  );
}

function FirstCutPage() {
  const cut = useSettings((s) => s.cut);
  const brief = useSettings((s) => s.brief);
  const id = useId();
  return (
    <>
      <Intro title="How a new edit starts">These are the defaults for new edits. You can change them each time on the start screen.</Intro>
      <div className="max-w-md space-y-4">
        <Switch label="Cut long pauses" hint="Anything longer than half a second." checked={cut.pauses} onChange={(pauses) => updateSettings({ cut: { ...cut, pauses } })} />
        <Switch label="Cut filler words" hint="Um, uh, erm and the like." checked={cut.fillers} onChange={(fillers) => updateSettings({ cut: { ...cut, fillers } })} />
        <Field label="How many graphics">
          <Segmented label="How many graphics" value={brief.density} onChange={(density) => updateSettings({ brief: { ...brief, density } })} options={[{ value: "light", label: "A few" }, { value: "balanced", label: "Balanced" }, { value: "rich", label: "Many" }]} />
        </Field>
        <Field label="Standing notes for the director" htmlFor={id} hint="Used with a connected model. For example: “We are a finance brand. Never use exclamation marks.”">
          <Textarea id={id} value={brief.notes} maxLength={2000} rows={3} onChange={(event) => updateSettings({ brief: { ...brief, notes: event.target.value } })} />
        </Field>
      </div>
    </>
  );
}

function PrivacyPage() {
  const remember = useSettings((s) => s.rememberKeys);
  return (
    <>
      <Intro title="Where your keys and clips go">Keys are stored in this browser only. When you make an edit, the key is sent to the Edith server you are using, passed on to the provider, and forgotten.</Intro>
      <div className="max-w-prose space-y-4">
        <Switch label="Remember keys in this browser" hint="Turn this off on a shared computer. Keys are then forgotten when the browser closes." checked={remember} onChange={(rememberKeys) => updateSettings({ rememberKeys })} />
        <dl className="space-y-3 text-pretty">
          <div><dt className="font-semibold">Your video</dt><dd className="text-muted-foreground">Stays on the computer running Edith, and so does listening to it when you use a model here. If you choose Deepgram, the clip is sent there to be transcribed.</dd></div>
          <div><dt className="font-semibold">Your words</dt><dd className="text-muted-foreground">The transcript goes to the model you choose. With Ollama it never leaves your computer.</dd></div>
          <div><dt className="font-semibold">Your projects</dt><dd className="text-muted-foreground">Saved in this browser. Clearing its data removes them, so download the edit list from Export to keep a copy.</dd></div>
        </dl>
      </div>
    </>
  );
}

function ShortcutsPage() {
  return (
    <>
      <h2 className="mb-3 text-base font-semibold text-white">Keyboard shortcuts</h2>
      <div className="columns-1 gap-8 sm:columns-2">
        {SHORTCUTS.map((group) => (
          <section key={group.title} className="mb-5 break-inside-avoid">
            <h3 className="mb-1 text-xs text-muted-foreground">{group.title}</h3>
            <dl>
              {group.keys.map(([keys, what]) => (
                <div key={what} className="flex items-center justify-between gap-3 border-b border-white/6 py-1.5">
                  <dt>{what}</dt>
                  <dd className="shrink-0 text-xs text-muted-foreground">{keys}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </>
  );
}
