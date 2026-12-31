"use client";

import { useId, useState, type ReactNode } from "react";
import { Field, Segmented, Switch } from "@/components/bench/fields";
import { PaceField } from "@/components/home/new-edit-panel";
import { ComfortPage } from "@/components/settings/comfort-page";
import { ModelsPage } from "@/components/settings/models-page";
import { ShortcutsPage } from "@/components/settings/shortcuts-page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { resetWorkspace, setPreference, useLayout } from "@/store/layout-store";
import { updateSettings, useSettings } from "@/store/settings-store";
import { setUi, useUiStore } from "@/store/ui-store";

const PAGES = ["Keys and models", "First cut", "Editor", "Accessibility", "Shortcuts", "Privacy"] as const;
export type SettingsPage = (typeof PAGES)[number];
type Page = SettingsPage;

export function SettingsDialog() {
  const dialog = useUiStore((state) => state.dialog);
  const [page, setPage] = useState<Page>("Keys and models");
  const wanted = useUiStore((state) => state.settingsPage) as Page | null;
  const shown = dialog === "shortcuts" ? "Shortcuts" : (wanted ?? page);
  return (
    <Dialog open={dialog === "settings" || dialog === "shortcuts"} onOpenChange={(open) => !open && setUi({ dialog: null, settingsPage: null, settingsJob: null })}>
      <DialogContent className="flex h-[min(640px,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogTitle className="flex h-11 shrink-0 items-center border-b px-4 text-sm font-semibold">Settings</DialogTitle>
        <DialogDescription className="sr-only">Models, keys, first-cut choices, accessibility and shortcuts</DialogDescription>
        <div className="flex min-h-0 flex-1 max-sm:flex-col">
          <nav aria-label="Settings pages" className="flex w-44 shrink-0 flex-col gap-0.5 border-r p-2 max-sm:w-full max-sm:flex-row max-sm:overflow-x-auto max-sm:border-r-0 max-sm:border-b">
            {PAGES.map((name) => (
              <button
                key={name}
                type="button"
                aria-current={shown === name}
                onClick={() => {
                  setPage(name);
                  setUi({ dialog: "settings", settingsPage: null, settingsJob: null });
                }}
                className={cn("h-7 shrink-0 rounded-md px-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", shown === name ? "bg-white/14 text-white" : "text-muted-foreground hover:bg-white/6 hover:text-foreground")}
              >
                {name}
              </button>
            ))}
          </nav>
          <div className="thin-scroll min-h-0 min-w-0 flex-1 overflow-y-auto p-5">
            {shown === "Keys and models" ? <ModelsPage /> : null}
            {shown === "First cut" ? <FirstCutPage /> : null}
            {shown === "Editor" ? <EditorPage /> : null}
            {shown === "Accessibility" ? <ComfortPage /> : null}
            {shown === "Privacy" ? <PrivacyPage /> : null}
            {shown === "Shortcuts" ? <ShortcutsPage /> : null}
          </div>
        </div>
        <div className="flex h-13 shrink-0 items-center justify-between border-t px-4">
          <p className="text-xs text-muted-foreground">Changes are saved as you make them.</p>
          <Button onClick={() => setUi({ dialog: null, settingsPage: null, settingsJob: null })}>Done</Button>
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
        <Switch label="Cut long pauses" hint="How long is up to the rhythm below." checked={cut.pauses} onChange={(pauses) => updateSettings({ cut: { ...cut, pauses } })} />
        <Switch label="Cut filler words" hint="Um, uh, erm and the like." checked={cut.fillers} onChange={(fillers) => updateSettings({ cut: { ...cut, fillers } })} />
        {cut.pauses || cut.fillers ? <PaceField /> : null}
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
          <div><dt className="font-semibold">Your video</dt><dd className="text-muted-foreground">Stays on the computer running Edith, and so does listening to it when you use a model here. If you choose a service to listen, the sound of the clip is sent there.</dd></div>
          <div><dt className="font-semibold">Your words</dt><dd className="text-muted-foreground">The transcript, and what you write in the chat, go to the model you choose. With Ollama they never leave your computer.</dd></div>
          <div><dt className="font-semibold">Videos and pictures you use as an example</dt><dd className="text-muted-foreground">Are measured here. If a model for looking is connected, stills from them, or the video itself with Gemini, are sent to it.</dd></div>
          <div><dt className="font-semibold">Your projects</dt><dd className="text-muted-foreground">Saved in this browser. Clearing its data removes them, so download the edit list from Export to keep a copy.</dd></div>
        </dl>
      </div>
    </>
  );
}
