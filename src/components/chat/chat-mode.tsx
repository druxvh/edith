"use client";

import { Compass, Eraser, NotebookPen, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { ChatStage } from "@/components/chat/chat-stage";
import { Composer } from "@/components/chat/composer";
import { ChatMessage } from "@/components/chat/message";
import { clearChat, send, useChat } from "@/components/chat/use-chat";
import { forgetDirection, openDirection, studyFiles } from "@/components/directions/actions";
import { useJob } from "@/components/settings/model-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { chaptersOf } from "@/lib/edl/chapters";
import { aspectOf } from "@/lib/edl/edit";
import { cn } from "@/lib/utils";
import { useDirections } from "@/store/direction-store";
import { updateChat, useProjectStore } from "@/store/project-store";
import type { Conversation } from "@/types/chat";
import type { TimelineProject } from "@/types/timeline";

/** Editing by talking: the conversation on one side, the video on the other, and no tools in between. */
export function ChatMode() {
  const [over, setOver] = useState(false);
  const files = (event: DragEvent) => event.dataTransfer.types.includes("Files");
  return (
    <div
      onDragOver={(event) => { if (files(event)) { event.preventDefault(); setOver(true); } }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(event) => { if (!files(event)) return; event.preventDefault(); setOver(false); studyFiles([...event.dataTransfer.files]); }}
      className="relative grid min-h-0 flex-1 gap-1.5 px-1.5 pb-1.5 max-md:grid-rows-[minmax(0,44%)_minmax(0,1fr)] md:grid-cols-[minmax(20rem,42%)_minmax(0,1fr)] xl:grid-cols-[minmax(24rem,33rem)_minmax(0,1fr)]">
      <section aria-label="Conversation" className="flex min-h-0 animate-in flex-col overflow-hidden rounded-xl bg-panel duration-300 fade-in-0 slide-in-from-left-4 max-md:order-2">
        <Conversation />
      </section>
      <section aria-label="Video" className="min-h-0 min-w-0 animate-in duration-300 fade-in-0 zoom-in-98 max-md:order-1"><ChatStage /></section>
      {over ? <div className="pointer-events-none absolute inset-1.5 z-40 flex flex-col items-center justify-center gap-2 rounded-xl bg-black/80 text-center ring-2 ring-white"><Compass className="size-7" strokeWidth={1.5} aria-hidden="true" /><p className="text-lg font-semibold text-white">Drop it to edit in its direction</p><p className="text-muted-foreground">A video or pictures you like</p></div> : null}
    </div>
  );
}

function Conversation() {
  const messages = useProjectStore((s) => s.chat.messages);
  const busy = useChat((s) => s.busy);
  const pane = useRef<HTMLDivElement>(null);
  /** Stays at the end while Edith writes, unless someone has scrolled up to read. */
  const following = useRef(true);
  useEffect(() => {
    const element = pane.current;
    if (element && following.current && messages.length > 0) element.scrollTo({ top: element.scrollHeight, behavior: busy ? "auto" : "smooth" });
  }, [messages, busy]);
  return (
    <>
      <ContextBar />
      <div ref={pane} onScroll={(event) => { const e = event.currentTarget; following.current = e.scrollHeight - e.scrollTop - e.clientHeight < 60; }} className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4" aria-live="off">
        {messages.length === 0 ? <Welcome /> : <ol>{messages.map((m, i) => <ChatMessage key={m.id} message={m} last={i === messages.length - 1} />)}</ol>}
      </div>
      <Composer tools={<IconButton label="Show Edith a video or picture you like" side="top" onClick={() => studyFiles()}><Compass /></IconButton>} />
    </>
  );
}

/** What goes along with every message: the direction the video follows, and what is to be remembered. */
function ContextBar() {
  const { remember, messages, direction } = useProjectStore((s) => s.chat);
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-2">
      {direction ? <Following direction={direction} /> : null}
      <Memory wishes={remember} short={direction !== null} />
      <span className="flex-1" />
      {messages.length > 0 ? <IconButton label="Clear the conversation. The video stays as it is" onClick={clearChat}><Eraser /></IconButton> : null}
    </div>
  );
}

/** The direction the video follows. It goes along with everything that is asked, for as long as it stays here. */
function Following({ direction }: { direction: NonNullable<Conversation["direction"]> }) {
  const preset = useDirections((s) => s.directions.find((d) => d.id === direction.id));
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant="ghost" size="sm" className="min-w-0 shrink text-white"><Compass aria-hidden="true" /><span className="truncate">{direction.name}</span></Button></PopoverTrigger>
      <PopoverContent className="w-80">
        <p className="font-semibold text-white">In the direction of “{direction.name}”</p>
        <p className="thin-scroll mt-1.5 max-h-52 overflow-y-auto text-xs leading-relaxed text-pretty whitespace-pre-line text-muted-foreground">{direction.brief}</p>
        <div className="mt-3 flex gap-1.5">
          {preset ? <Button size="sm" variant="secondary" onClick={() => openDirection(preset)}>Open the board</Button> : null}
          <Button size="sm" variant="ghost" onClick={forgetDirection}>Stop following it</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Memory({ wishes, short }: { wishes: string[]; /** There is something else beside it. */ short: boolean }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const wish = draft.trim();
    if (!wish) return;
    updateChat((chat) => ({ ...chat, remember: [...chat.remember.filter((r) => r !== wish), wish.slice(0, 300)].slice(-40) }));
    setDraft("");
  };
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant="ghost" size="sm" className="text-muted-foreground"><NotebookPen aria-hidden="true" />{wishes.length === 0 ? (short ? "Memory" : "Remembers nothing yet") : `Remembers ${wishes.length} ${wishes.length === 1 ? "thing" : "things"}`}</Button></PopoverTrigger>
      <PopoverContent className="w-80">
        <p className="font-semibold text-white">What Edith keeps in mind</p>
        <p className="mt-0.5 text-xs text-pretty text-muted-foreground">These go with everything you ask about this video. Say “from now on” in the chat, or write one here.</p>
        {wishes.length > 0 ? (
          <ul className="mt-2.5 space-y-1">
            {wishes.map((wish) => (
              <li key={wish} className="flex items-start gap-2 rounded-md bg-white/6 py-1 pr-1 pl-2.5">
                <span className="min-w-0 flex-1 py-0.5 text-pretty">{wish}</span>
                <IconButton label={`Forget “${wish}”`} size="icon-xs" className="size-6 shrink-0" onClick={() => updateChat((chat) => ({ ...chat, remember: chat.remember.filter((r) => r !== wish) }))}><X /></IconButton>
              </li>
            ))}
          </ul>
        ) : null}
        <form className="mt-2.5 flex gap-1.5" onSubmit={(event) => { event.preventDefault(); add(); }}>
          <Input aria-label="Something to keep in mind" value={draft} maxLength={300} placeholder="For example: never cover his face" onChange={(event) => setDraft(event.target.value)} />
          <Button type="submit" variant="secondary" size="icon" aria-label="Add" disabled={!draft.trim()}><Plus aria-hidden="true" /></Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

/** First things to ask, chosen by what this video does not have yet. */
function startersFor(project: TimelineProject, model: boolean, directed: boolean): string[] {
  const seconds = project.durationInFrames / project.fps;
  const music = (project.audio ?? []).some((a) => a.lasts || a.repeat);
  const list = [
    model && directed && "Edit the whole video in this direction",
    model && seconds > 60 && "Find the strongest line and open with it",
    seconds > 100 && "Make a 60 second version",
    !project.flow && "Make the cuts smooth",
    model && chaptersOf(project).length === 0 && seconds > 120 && "Split it into chapters and give each a title",
    model && "Put a graphic on every number that is said",
    !music && "Add calm music",
    "Bigger captions, with key words picked out",
    aspectOf(project) === "16:9" && "Make it vertical for Reels",
    !model && "Cut the filler words",
    !model && "Make the colours warmer",
  ];
  return list.filter((item): item is string => typeof item === "string").slice(0, 5);
}

function Welcome() {
  const project = useProjectStore((s) => s.project)!;
  const { connected } = useJob("chat");
  const directed = useProjectStore((s) => s.chat.direction !== null);
  const starters = useMemo(() => startersFor(project, connected, directed), [project, connected, directed]);
  return (
    <div className="flex min-h-full flex-col justify-end pt-8">
      <h2 className="font-(family-name:--font-wordmark) text-[2rem] leading-[1.1] tracking-[-0.01em] text-white italic">What should we change?</h2>
      <p className="mt-2.5 max-w-sm text-[0.875rem] leading-relaxed text-pretty text-muted-foreground">Say it in your own words. Drag across the strip under the video to mark a stretch, or click something in the picture to point at it.</p>
      <ul className="mt-5 -ml-3 space-y-px">
        {starters.map((starter, i) => (
          <li key={starter} className="animate-in fill-mode-backwards duration-500 fade-in-0 slide-in-from-bottom-2" style={{ animationDelay: `${120 + i * 60}ms` }}>
            <button type="button" onClick={() => void send(starter)} className={cn("group/starter flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[0.875rem] text-foreground/90 outline-none hover:bg-white/7 hover:text-white focus-visible:ring-2 focus-visible:ring-ring")}>
              <span className="h-px w-4 bg-white/30 transition-[width,background-color] group-hover/starter:w-7 group-hover/starter:bg-white" aria-hidden="true" />{starter}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
