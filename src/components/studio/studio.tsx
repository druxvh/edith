"use client";

import { Redo2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Group, Panel as Pane, Separator, useDefaultLayout } from "react-resizable-panels";
import { IconButton } from "@/components/bench/icon-button";
import { Panel, PanelTabs } from "@/components/bench/panel";
import { DirectorPanel } from "@/components/director/director-panel";
import { ExportView } from "@/components/export/export-view";
import { LibraryPanel } from "@/components/library/library-panel";
import { ProgramMonitor } from "@/components/monitor/program-monitor";
import { PropertiesPanel } from "@/components/properties/properties-panel";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { AppHeader } from "@/components/shell/app-header";
import { useShortcuts } from "@/components/studio/use-shortcuts";
import { Timeline } from "@/components/timeline/timeline";
import { TranscriptPanel } from "@/components/transcript/transcript-panel";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { pausePlayback, seekTo } from "@/store/playback-store";
import { editProject, listProjects, openProject, readProject, redo, startAutosave, undo, useHistory, useProjectStore } from "@/store/project-store";
import { resetUi, setUi, useUiStore, type LeftTab } from "@/store/ui-store";

/** Opens the project named after the # in the address, or the latest one. Runs before the first render. */
export function restoreSession(): void {
  const wanted = window.location.hash.slice(1);
  const current = useProjectStore.getState().project;
  if (current && (!wanted || current.id === wanted)) return;
  const id = wanted || listProjects()[0]?.id;
  const saved = id ? readProject(id) : null;
  if (saved) openProject(saved.project, saved.origin);
}

export function Studio() {
  const projectId = useProjectStore((state) => state.project?.id);
  useEffect(() => {
    // Next keeps this page mounted when you leave it, so coming back to another project lands here.
    restoreSession();
    const onHash = () => restoreSession();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return projectId ? <Bench key={projectId} projectId={projectId} /> : <Nothing />;
}

function Bench({ projectId }: { projectId: string }) {
  const mode = useUiStore((state) => state.mode);
  const compact = useMediaQuery("(max-width: 1023px)");
  const router = useRouter();
  useShortcuts();
  useEffect(() => {
    if (window.location.hash.slice(1) !== projectId) window.history.replaceState(window.history.state, "", `#${projectId}`);
    const stop = startAutosave();
    return () => {
      stop();
      resetUi();
      seekTo(0);
    };
  }, [projectId]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-app">
      <AppHeader
        workspace={mode}
        title={<TitleField />}
        onWorkspace={(next) => {
          if (next === "import") router.push("/");
          else {
            pausePlayback();
            setUi({ mode: next });
          }
        }}
      >
        {mode === "edit" ? <HistoryButtons /> : null}
      </AppHeader>
      <main className="flex min-h-0 flex-1 flex-col">{mode === "export" ? <ExportView /> : compact ? <CompactBench /> : <WideBench />}</main>
      <SettingsDialog />
    </div>
  );
}

function HistoryButtons() {
  const canUndo = useHistory((history) => history.pastStates.length > 0);
  const canRedo = useHistory((history) => history.futureStates.length > 0);
  return (
    <>
      <IconButton label="Undo" shortcut="⌘Z" onClick={undo} disabled={!canUndo}><Undo2 /></IconButton>
      <IconButton label="Redo" shortcut="⇧⌘Z" onClick={redo} disabled={!canRedo}><Redo2 /></IconButton>
      <span className="mx-1 h-4 w-px bg-line" />
    </>
  );
}

function TitleField() {
  const title = useProjectStore((state) => state.project!.title);
  const saved = useProjectStore((state) => state.savedAt !== null);
  return (
    <span className="flex items-center gap-1.5">
      <input
        value={title}
        aria-label="Project title"
        maxLength={80}
        spellCheck={false}
        onChange={(event) => {
          const next = event.target.value;
          editProject((project) => ({ ...project, title: next }), { mergeKey: "title" });
        }}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        className="h-7 max-w-[38vw] min-w-16 rounded-md bg-transparent px-1.5 text-center outline-none [field-sizing:content] hover:bg-white/7 focus:bg-field focus-visible:ring-1 focus-visible:ring-ring"
      />
      <span role="status" className="w-10 text-left text-xs text-muted-foreground max-sm:hidden">{saved ? "Saved" : "Edited"}</span>
    </span>
  );
}

const TABS: { id: LeftTab; label: string }[] = [
  { id: "library", label: "Library" },
  { id: "transcript", label: "Transcript" },
  { id: "director", label: "AI Director" },
];

function LeftPanel() {
  const tab = useUiStore((state) => state.leftTab);
  return (
    <Panel label="Library, transcript and director">
      <PanelTabs label="Left panel" tabs={TABS} value={tab} onChange={(leftTab) => setUi({ leftTab })} />
      {tab === "library" ? <LibraryPanel /> : tab === "transcript" ? <TranscriptPanel /> : <DirectorPanel />}
    </Panel>
  );
}

const Divider = ({ vertical }: { vertical?: boolean }) => (
  <Separator className={`rounded-full outline-none transition-colors hover:bg-value/70 focus-visible:bg-value data-[separator=active]:bg-value ${vertical ? "h-1 w-full" : "h-full w-1"}`} />
);

function WideBench() {
  const rows = useDefaultLayout({ id: "edith-rows", storage: localStorage, onlySaveAfterUserInteractions: true });
  const columns = useDefaultLayout({ id: "edith-columns", storage: localStorage, onlySaveAfterUserInteractions: true });
  return (
    <Group orientation="vertical" id="edith-rows" defaultLayout={rows.defaultLayout} onLayoutChanged={rows.onLayoutChanged} className="min-h-0 flex-1 px-1 pb-1">
      <Pane id="top" minSize="240px">
        <Group orientation="horizontal" id="edith-columns" defaultLayout={columns.defaultLayout} onLayoutChanged={columns.onLayoutChanged}>
          <Pane id="left" defaultSize="350px" minSize="260px" maxSize="560px"><LeftPanel /></Pane>
          <Divider />
          <Pane id="monitor" minSize="340px"><ProgramMonitor /></Pane>
          <Divider />
          <Pane id="properties" defaultSize="310px" minSize="270px" maxSize="460px"><PropertiesPanel /></Pane>
        </Group>
      </Pane>
      <Divider vertical />
      <Pane id="timeline" defaultSize="384px" minSize="150px"><Timeline /></Pane>
    </Group>
  );
}

/** Phones and small windows: the picture and timeline stay put, and the panels take turns below. */
function CompactBench() {
  const tab = useUiStore((state) => state.leftTab);
  const selection = useUiStore((state) => state.selection);
  const properties = useUiStore((state) => state.compactProperties);
  return (
    <div className="thin-scroll flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1 pb-1">
      <div className="h-[calc(56vw+9.5rem)] max-h-[60vh] min-h-72 shrink-0"><ProgramMonitor /></div>
      <div className="h-72 shrink-0"><Timeline /></div>
      <div className="min-h-[26rem] flex-1">
        <Panel label="Tools">
          <PanelTabs
            label="Tools"
            tabs={[...TABS, { id: "properties" as const, label: selection ? "Properties" : "Sequence" }]}
            value={properties ? "properties" : tab}
            onChange={(id) => (id === "properties" ? setUi({ compactProperties: true }) : setUi({ leftTab: id, compactProperties: false }))}
          />
          {properties ? <PropertiesPanel /> : tab === "library" ? <LibraryPanel /> : tab === "transcript" ? <TranscriptPanel /> : <DirectorPanel />}
        </Panel>
      </div>
    </div>
  );
}

function Nothing() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">Nothing is open</h1>
        <p className="mt-1.5 text-muted-foreground">Start a new edit, or open one of your recent ones.</p>
      </div>
      <Button size="lg" asChild><Link href="/">Go to Home</Link></Button>
    </main>
  );
}
