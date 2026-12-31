"use client";

import { Clapperboard, Command, Film, GalleryHorizontalEnd, GripVertical, History, Layers2, Loader2, Maximize2, MessagesSquare, Minimize2, Redo2, ScrollText, Settings, SlidersHorizontal, Sparkles, SquarePlay, Undo2, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Separator, TabsetMaximizeButton, useWorkspaceRef, Workspace, type TabNode, type TabRenderProps } from "react-resizable-panels";
import { IconButton } from "@/components/bench/icon-button";
import { ChatMode } from "@/components/chat/chat-mode";
import { leaveChat } from "@/components/chat/use-chat";
import { DirectorPanel } from "@/components/director/director-panel";
import { leaveDirector } from "@/components/director/use-direct";
import { ExportView } from "@/components/export/export-view";
import { WatchExport } from "@/components/export/watch-export";
import { LayersPanel } from "@/components/layers/layers-panel";
import { LibraryPanel } from "@/components/library/library-panel";
import { ProgramMonitor } from "@/components/monitor/program-monitor";
import { PropertiesPanel } from "@/components/properties/properties-panel";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { DirectionDialog } from "@/components/directions/direction-dialog";
import { MapStudio } from "@/components/maps/map-studio";
import { TemplateDialog } from "@/components/templates/template-dialog";
import { TopBar } from "@/components/shell/top-bar";
import { Announcer } from "@/components/studio/announcer";
import { CheckDialog } from "@/components/studio/check-dialog";
import { CommandPalette } from "@/components/studio/command-palette";
import { focusPanel, focusTimelineItem } from "@/components/studio/getting-around";
import { HistoryPanel } from "@/components/studio/history-panel";
import { LayoutMenu } from "@/components/studio/layout-menu";
import { ShortenDialog } from "@/components/studio/shorten-dialog";
import { StatusBar } from "@/components/studio/status-bar";
import { useShortcuts } from "@/components/studio/use-shortcuts";
import { VoiceRecorder } from "@/components/studio/voice-recorder";
import { Timeline } from "@/components/timeline/timeline";
import { TranscriptPanel } from "@/components/transcript/transcript-panel";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { useExport } from "@/store/export-store";
import { attachWorkspace, isPanelShown, keepModel, neighbourOf, PANELS, showPanel, startingModel, togglePanel, useLayout, useSheet, type PanelId, type Size } from "@/store/layout-store";
import { pausePlayback, seekTo } from "@/store/playback-store";
import { editProject, isKeptElsewhere, listProjects, loadProject, openProject, readProject, redo, startAutosave, undo, useHistory, useProjectStore } from "@/store/project-store";
import { resetUi, setUi, useUiStore } from "@/store/ui-store";

/** Opens the project named after the # in the address, or the latest one. Runs before the first render. */
export function restoreSession(): void {
  const wanted = window.location.hash.slice(1);
  const current = useProjectStore.getState().project;
  if (current && (!wanted || current.id === wanted)) return;
  const id = wanted || listProjects()[0]?.id;
  if (!id) return;
  if (isKeptElsewhere(id)) {
    useProjectStore.setState({ opening: true });
    void loadProject(id).then((saved) => {
      // Someone may have gone somewhere else in the meantime.
      const still = !window.location.hash.slice(1) || window.location.hash.slice(1) === id;
      if (saved && still) openProject(saved.project, saved.origin, saved.chat);
      else useProjectStore.setState({ opening: false });
    });
    return;
  }
  const saved = readProject(id);
  if (saved) openProject(saved.project, saved.origin, saved.chat);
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
  const opening = useProjectStore((state) => state.opening);
  if (projectId) return <Bench key={projectId} projectId={projectId} />;
  return opening ? <div role="status" className="flex h-dvh items-center justify-center text-muted-foreground">Opening the edit</div> : <Nothing />;
}

export const PANEL_ICONS: Record<PanelId, LucideIcon> = { monitor: SquarePlay, timeline: GalleryHorizontalEnd, library: Clapperboard, transcript: ScrollText, director: Sparkles, properties: SlidersHorizontal, layers: Layers2, history: History };
const CONTENT: Record<PanelId, () => ReactNode> = { monitor: ProgramMonitor, timeline: Timeline, library: LibraryPanel, transcript: TranscriptPanel, director: DirectorPanel, properties: PropertiesPanel, layers: LayersPanel, history: HistoryPanel };

function Bench({ projectId }: { projectId: string }) {
  const mode = useUiStore((state) => state.mode);
  const phone = useMediaQuery("(max-width: 639px)");
  const wide = useMediaQuery("(min-width: 1120px)");
  const size: Size = wide ? "wide" : "compact";
  const version = useLayout((state) => state.version);
  useShortcuts();
  useEffect(() => {
    if (window.location.hash.slice(1) !== projectId) window.history.replaceState(window.history.state, "", `#${projectId}`);
    const stop = startAutosave();
    return () => {
      leaveChat();
      leaveDirector();
      stop();
      resetUi();
      seekTo(0);
    };
  }, [projectId]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-app">
      {mode === "edit" && !phone ? <SkipLinks /> : null}
      <Announcer />
      <WatchExport />
      <TopBar
        left={<TitleField />}
        right={
          <>
            {mode === "export" ? null : <ModeSwitch />}
            {mode === "chat" ? <HistoryButtons /> : null}
            {mode === "edit" ? (
              <>
                <HistoryButtons />
                {phone ? null : <LayoutMenu size={size} />}
                {phone ? null : <IconButton label="Find a command" shortcut="commands" onClick={() => setUi({ dialog: "commands" })}><Command /></IconButton>}
              </>
            ) : null}
            <IconButton label="Settings" onClick={() => setUi({ dialog: "settings" })}><Settings /></IconButton>
            <Button
              size="sm"
              className="ml-1.5"
              variant={mode === "export" ? "outline" : "default"}
              onClick={() => {
                pausePlayback();
                setUi({ mode: mode === "export" ? "edit" : "export" });
              }}
            >
              {mode === "export" ? "Back to editing" : <ExportLabel />}
            </Button>
          </>
        }
      />
      <main className="flex min-h-0 flex-1 flex-col">
        {mode === "export" ? <ExportView /> : mode === "chat" ? <ChatMode /> : phone ? <PhoneBench /> : <Dock key={`${size}-${version}`} size={size} />}
      </main>
      {mode === "edit" && !phone ? <StatusBar /> : null}
      <SettingsDialog />
      <TemplateDialog />
      <DirectionDialog />
      <MapStudio />
      <CommandPalette />
      <CheckDialog />
      <ShortenDialog />
      {mode === "edit" ? <VoiceRecorder /> : null}
    </div>
  );
}

/** The first thing Tab reaches. They stay out of sight until then. */
function SkipLinks() {
  const jumps: [string, () => void][] = [
    ["Go to the timeline", focusTimelineItem],
    ["Go to the preview", () => focusPanel("monitor")],
    ["Go to the library", () => focusPanel("library")],
    ["Go to properties", () => focusPanel("properties")],
    ["Accessibility settings", () => setUi({ dialog: "settings", settingsPage: "Accessibility" })],
  ];
  return (
    <nav aria-label="Skip to" className="pointer-events-none absolute inset-x-0 top-0 z-[90] flex justify-center">
      <span className="flex -translate-y-full gap-1 rounded-b-xl bg-white p-1.5 opacity-0 shadow-2xl focus-within:pointer-events-auto focus-within:translate-y-0 focus-within:opacity-100">
        {jumps.map(([name, go]) => <button key={name} type="button" onClick={go} className="h-8 rounded-lg px-3 text-sm font-medium text-black outline-none hover:bg-black/8 focus-visible:bg-black focus-visible:text-white">{name}</button>)}
      </span>
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Dockable panels                                                     */
/* ------------------------------------------------------------------ */

const renderContent = (tab: TabNode<null>) => {
  const Content = CONTENT[tab.id as PanelId];
  return <section aria-label={PANELS[tab.id as PanelId]} data-bench-panel={tab.id} tabIndex={-1} className="edith-panel h-full min-h-0 overflow-hidden outline-none"><Content /></section>;
};

const renderTab = (tab: TabNode<null>, { className, ...props }: TabRenderProps) => {
  const Icon = PANEL_ICONS[tab.id as PanelId];
  const selected = props["aria-selected"] === true || props["aria-selected"] === "true";
  return (
    <div
      {...props}
      title={`${PANELS[tab.id as PanelId]}. Drag to move it`}
      className={cn("group/tab relative flex h-full cursor-grab items-center gap-1.5 px-2 text-[0.8125rem] whitespace-nowrap outline-none select-none focus-visible:text-value", selected ? "text-white" : "text-muted-foreground hover:text-foreground", className)}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="edith-tab-label">{PANELS[tab.id as PanelId]}</span>
      {/* For the pointer only: with the keyboard on a tab, Delete closes it. */}
      <span aria-hidden="true" title="Close. Bring it back from the Layout menu" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); togglePanel(tab.id as PanelId); }} className="edith-tab-label -mr-1 flex size-4 items-center justify-center rounded-[4px] text-muted-foreground opacity-0 group-hover/tab:opacity-100 hover:bg-white/15 hover:text-white"><X className="size-3" /></span>
      {selected ? <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-white" aria-hidden="true" /> : null}
    </div>
  );
};

const renderToolbar = () => (
  <TabsetMaximizeButton title={({ isMaximized }) => (isMaximized ? "Back to its place" : "Fill the window")} className="mr-1.5 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-ring">
    {({ isMaximized }) => (isMaximized ? <Minimize2 className="size-3.5" aria-hidden="true" /> : <Maximize2 className="size-3.5" aria-hidden="true" />)}
  </TabsetMaximizeButton>
);

const CLASS_NAMES = {
  tabset: "flex h-full min-h-0 flex-col overflow-hidden rounded-xl bg-panel",
  header: "edith-tabs flex h-8 shrink-0 items-stretch border-b border-line",
  tabList: "flex min-w-0 flex-1 items-stretch overflow-x-auto px-1 [scrollbar-width:none]",
  tabPanels: "min-h-0 flex-1 bg-panel",
  tabContent: "absolute inset-0 overflow-hidden",
  dropIndicator: "rounded-xl bg-value/25 ring-2 ring-value ring-inset",
  dragPreview: "rounded-md bg-white px-2.5 py-1 text-xs font-medium text-black shadow-xl",
  floatingTabset: "rounded-xl shadow-[0_24px_80px_rgb(0_0_0/0.7)] ring-1 ring-white/15",
};

const renderSeparator = (orientation: "horizontal" | "vertical") => (
  <Separator className={cn("group/sep flex items-center justify-center outline-none", orientation === "horizontal" ? "h-full w-1.5 cursor-col-resize" : "h-1.5 w-full cursor-row-resize")}>
    <span className={cn("rounded-full bg-transparent transition-colors group-hover/sep:bg-value/80 group-focus-visible/sep:bg-value group-data-[separator=active]/sep:bg-value", orientation === "horizontal" ? "h-10 w-1" : "h-1 w-10")} />
  </Separator>
);

function Dock({ size }: { size: Size }) {
  const api = useWorkspaceRef<null, null>();
  // Only the first render needs it: afterwards the workspace keeps its own arrangement.
  const [start] = useState(() => startingModel(size));
  useEffect(() => {
    attachWorkspace(api.current, size);
    return () => attachWorkspace(null, size);
  }, [api, size]);
  useFollowSelection(size);
  const keep = useCallback((model: Parameters<typeof keepModel>[1]) => keepModel(size, model), [size]);
  return (
    <Workspace<null, null>
      id="edith-bench"
      workspaceRef={api}
      defaultModel={start}
      onModelChanged={keep}
      renderTab={renderTab}
      renderTabContent={renderContent}
      renderTabsetToolbar={renderToolbar}
      renderSeparator={renderSeparator}
      renderDragPreview={(tab) => PANELS[tab.id as PanelId]}
      classNames={CLASS_NAMES}
      hiddenTabBehavior="unmount"
      lazyTabContent
      tabsetMinWidth="120px"
      tabsetMinHeight="90px"
      className="min-h-0 flex-1 px-1.5"
    />
  );
}

/**
 * On smaller windows Properties shares a place with the library. Picking something shows its
 * settings, and letting go of it brings back what was there before. Adding from the library
 * does not switch, because the next thing people do is add another.
 */
function useFollowSelection(size: Size) {
  const before = useRef<PanelId | null>(null);
  useEffect(
    () =>
      useUiStore.subscribe((state, previous) => {
        if (state.selection === previous.selection || size === "wide") return;
        if (state.selection && !previous.selection) {
          if (isPanelShown("library") && document.activeElement?.closest("[data-library]")) return;
          const neighbour = neighbourOf("properties");
          if (!neighbour || neighbour === "layers" || neighbour === "history" || neighbour === "transcript") return;
          before.current = neighbour;
          showPanel("properties");
        } else if (!state.selection && before.current && isPanelShown("properties")) {
          showPanel(before.current);
          before.current = null;
        }
      }),
    [size],
  );
}

/* ------------------------------------------------------------------ */
/* Phones                                                              */
/* ------------------------------------------------------------------ */

const SHEET_PANELS: PanelId[] = ["library", "properties", "transcript", "director", "layers"];

/** The picture and timeline stay put. Everything else opens over the timeline, one panel at a time. */
function PhoneBench() {
  const panel = useSheet((state) => state.panel);
  const open = panel && SHEET_PANELS.includes(panel) ? panel : null;
  const Content = open ? CONTENT[open] : null;
  return (
    <>
      <div className="h-[calc(56.25vw+4.6rem)] max-h-[46dvh] min-h-52 shrink-0 bg-panel"><ProgramMonitor /></div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div className="h-full bg-panel"><Timeline /></div>
        {Content && open ? (
          <section aria-label={PANELS[open]} data-bench-panel={open} tabIndex={-1} className="absolute inset-0 z-[70] outline-none flex animate-in flex-col bg-panel duration-200 slide-in-from-bottom-10">
            <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3 text-sm text-white"><GripVertical className="size-3.5 text-muted-foreground" aria-hidden="true" />{PANELS[open]}<span className="flex-1" /><IconButton label={`Close ${PANELS[open]}`} onClick={() => useSheet.setState({ panel: null })}><X /></IconButton></div>
            <div className="min-h-0 flex-1"><Content /></div>
          </section>
        ) : null}
      </div>
      <nav aria-label="Panels" className="flex shrink-0 border-t bg-panel pb-[env(safe-area-inset-bottom)]">
        {SHEET_PANELS.map((id) => {
          const Icon = PANEL_ICONS[id];
          return (
            <button key={id} type="button" aria-pressed={open === id} onClick={() => useSheet.setState({ panel: open === id ? null : id })} className={cn("flex h-13 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[0.65625rem] outline-none focus-visible:text-value", open === id ? "text-white" : "text-muted-foreground")}>
              <Icon className="size-4.5" aria-hidden="true" />
              {id === "director" ? "Director" : PANELS[id]}
            </button>
          );
        })}
      </nav>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

/** Tools or words: two ways to work on the same video, and either can be left at any moment. */
/** Shows how far an export has got, for as long as one is on its way. */
function ExportLabel() {
  const share = useExport(({ render }) => (render?.status === "preparing" || render?.status === "rendering" ? Math.round(render.progress * 100) : null));
  if (share === null) return <><Film aria-hidden="true" />Export</>;
  return <><Loader2 className="animate-spin" aria-hidden="true" /><span className="sr-only">Exporting,</span><span className="tabular">{share}%</span></>;
}

function ModeSwitch() {
  const mode = useUiStore((state) => state.mode);
  const modes = [["edit", "Edit", SlidersHorizontal], ["chat", "Chat", MessagesSquare]] as const;
  return (
    <div role="radiogroup" aria-label="Way to work" className="mr-1.5 flex h-8 rounded-full bg-white/8 p-0.5">
      {modes.map(([value, name, Icon]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          tabIndex={mode === value ? 0 : -1}
          onClick={() => { pausePlayback(); setUi({ mode: value, peek: null }); }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            event.preventDefault();
            event.stopPropagation();
            setUi({ mode: value === "edit" ? "chat" : "edit", peek: null });
            ((event.currentTarget.nextElementSibling ?? event.currentTarget.previousElementSibling) as HTMLElement | null)?.focus();
          }}
          className={cn("flex items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring", mode === value ? "bg-white text-black" : "text-muted-foreground hover:text-white")}
        >
          <Icon className="size-3.5" aria-hidden="true" /><span className="max-sm:sr-only">{name}</span>
        </button>
      ))}
    </div>
  );
}

function HistoryButtons() {
  const canUndo = useHistory((history) => history.pastStates.length > 0);
  const canRedo = useHistory((history) => history.futureStates.length > 0);
  return (
    <>
      <IconButton label="Undo" shortcut="undo" onClick={undo} disabled={!canUndo}><Undo2 /></IconButton>
      <IconButton label="Redo" shortcut="redo" onClick={redo} disabled={!canRedo}><Redo2 /></IconButton>
    </>
  );
}

function TitleField() {
  const title = useProjectStore((state) => state.project!.title);
  return (
    <>
    <h1 className="sr-only">{title}, in Edith</h1>
    <input
      value={title}
      aria-label="Project title"
      title="Rename the project"
      maxLength={80}
      spellCheck={false}
      onChange={(event) => {
        const next = event.target.value;
        editProject((project) => ({ ...project, title: next }), { mergeKey: "title" });
      }}
      onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      className="h-7 max-w-[34vw] min-w-12 truncate max-[30rem]:hidden rounded-md bg-transparent px-1.5 text-[0.8125rem] text-foreground outline-none [field-sizing:content] hover:bg-white/7 focus:bg-field focus-visible:ring-1 focus-visible:ring-ring"
    />
    </>
  );
}

function Nothing() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">Nothing is open</h1>
        <p className="mt-1.5 text-muted-foreground">Start a new edit, or open one of your recent ones.</p>
      </div>
      <Button size="lg" asChild><Link href="/home">Go to Home</Link></Button>
    </main>
  );
}
