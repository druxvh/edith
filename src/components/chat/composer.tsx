"use client";

import { ArrowUp, AtSign, Brain, Captions, Clock, Layers2, Square, UserRound, Waypoints, X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { mentionLabel, pointAt, send, stop, unpoint, useChat } from "@/components/chat/use-chat";
import { useJob } from "@/components/settings/model-status";
import { openJob } from "@/components/settings/models-page";
import { overlayIcon } from "@/components/studio/overlay-meta";
import { chaptersOf } from "@/lib/edl/chapters";
import { formatClock } from "@/lib/edl/time";
import { overlayKindName, overlayLabel, shorten } from "@/lib/library/names";
import { cn } from "@/lib/utils";
import { currentFrame } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";
import type { Mention } from "@/types/chat";
import type { TimelineProject } from "@/types/timeline";

interface Target { key: string; label: string; detail: string; group: string; icon: LucideIcon; mention: Mention; at: number }

/** Everything that can be pointed at with @, what is near the playhead first. */
function targetsOf(project: TimelineProject, now: number): Target[] {
  const { fps } = project;
  const near = <T extends { at: number }>(list: T[]) => list.sort((a, b) => Math.abs(a.at - now) - Math.abs(b.at - now));
  const time = (frame: number) => formatClock(frame / fps);
  return [
    { key: "now", label: "This moment", detail: time(now), group: "Moment", icon: Clock, at: now, mention: { kind: "moment", at: Math.round((now / fps) * 10) / 10 } },
    ...(project.speakers ?? []).map((s): Target => ({ key: s.id, label: s.name, detail: s.role ?? "Speaks in this video", group: "People", icon: UserRound, at: project.captions.find((c) => c.speaker === s.id)?.startFrame ?? 0, mention: { kind: "item", track: "person", id: s.id, label: s.name } })),
    ...chaptersOf(project).map((c): Target => ({ key: c.id, label: c.title, detail: `Chapter, ${time(c.from)}`, group: "Chapters", icon: Waypoints, at: c.from, mention: { kind: "item", track: "chapter", id: c.id, label: c.title } })),
    ...near(project.overlays.filter((o) => o.type !== "adjustment").map((o): Target => ({ key: o.id, label: overlayLabel(o), detail: `${overlayKindName(o)}, ${o.lasts ? "stays on" : time(o.startFrame)}`, group: "Graphics", icon: overlayIcon(o), at: o.startFrame, mention: { kind: "item", track: "overlay", id: o.id, label: overlayLabel(o) } }))),
    ...(project.audio ?? []).map((a): Target => ({ key: a.id, label: a.name, detail: a.lasts ? "Music" : `Sound, ${time(a.startFrame)}`, group: "Sound", icon: Layers2, at: a.startFrame, mention: { kind: "item", track: "audio", id: a.id, label: a.name } })),
  ];
}

const MENTION = /(?:^|\s)@([^\s@]*)$/;

export function Composer({ tools }: { tools?: React.ReactNode }) {
  const project = useProjectStore((s) => s.project)!;
  const draft = useChat((s) => s.draft);
  const pointing = useChat((s) => s.pointing);
  const busy = useChat((s) => s.busy !== null);
  const careful = useChat((s) => s.careful);
  const doer = useJob("chat");
  const area = useRef<HTMLTextAreaElement>(null);
  const [menu, setMenu] = useState<{ query: string; now: number } | null>(null);
  const [active, setActive] = useState(0);
  const ids = { list: useId(), input: useId() };
  const setDraft = (text: string) => useChat.setState({ draft: text });

  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    element.style.height = "0px";
    element.style.height = `${Math.min(168, element.scrollHeight)}px`;
  }, [draft]);

  // Typing anywhere writes here, as long as nothing else wants the keys.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const { target, key } = event;
      if (event.metaKey || event.ctrlKey || event.altKey || key.length !== 1 || key === " ") return;
      if (!(target instanceof Element) || target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"], [role="combobox"]')) return;
      area.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const found = useMemo(() => {
    if (!menu) return [];
    const query = menu.query.toLowerCase();
    return targetsOf(project, menu.now).filter((t) => t.label.toLowerCase().includes(query) || t.group.toLowerCase().startsWith(query)).slice(0, 40);
  }, [menu, project]);
  const choice = Math.min(active, Math.max(0, found.length - 1));

  const change = (text: string, caret: number) => {
    setDraft(text);
    const begun = MENTION.exec(text.slice(0, caret));
    setMenu(begun ? { query: begun[1], now: menu?.now ?? currentFrame() } : null);
    setActive(0);
  };
  const choose = (target: Target) => {
    const element = area.current;
    const caret = element?.selectionStart ?? draft.length;
    const start = draft.slice(0, caret).lastIndexOf("@");
    const said = target.key === "now" ? "this moment" : shorten(target.label, 26);
    setDraft(`${draft.slice(0, start)}${said} ${draft.slice(caret)}`);
    pointAt(target.mention);
    setMenu(null);
    requestAnimationFrame(() => { element?.focus(); element?.setSelectionRange(start + said.length + 1, start + said.length + 1); });
  };
  const submit = () => {
    if (busy || !draft.trim()) return;
    setMenu(null);
    void send(draft);
  };
  const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
    if (menu && found.length > 0) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); return setActive((choice + (event.key === "ArrowDown" ? 1 : -1) + found.length) % found.length); }
      if (event.key === "Enter" || event.key === "Tab") { event.preventDefault(); return choose(found[choice]); }
    }
    if (event.key === "Escape") { if (menu) return setMenu(null); return area.current?.blur(); }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); return submit(); }
    if (event.key === "ArrowUp" && draft === "") {
      const last = useProjectStore.getState().chat.messages.findLast((m) => m.by === "person");
      if (last) { event.preventDefault(); setDraft(last.text); }
    }
    if (event.key === "Backspace" && draft === "" && pointing.length > 0) unpoint(pointing.at(-1)!);
  };

  return (
    <div className="relative shrink-0 p-2.5 pt-1">
      {menu ? (
        <div id={ids.list} role="listbox" aria-label="Point at something" className="thin-scroll absolute inset-x-2.5 bottom-full z-30 mb-1 max-h-72 animate-in overflow-y-auto rounded-xl bg-popover p-1 shadow-2xl ring-1 ring-white/14 duration-150 fade-in-0 slide-in-from-bottom-2">
          {found.length === 0 ? <p className="px-2.5 py-3 text-xs text-muted-foreground">Nothing in this video is called that.</p> : found.map((t, i) => {
            const Icon = t.icon;
            return (
              <div key={t.key}>
                {i === 0 || found[i - 1].group !== t.group ? <p className="px-2.5 pt-1.5 pb-0.5 text-[0.6875rem] text-muted-foreground">{t.group}</p> : null}
                <button id={`${ids.list}-${i}`} type="button" role="option" aria-selected={i === choice} tabIndex={-1} ref={(element) => { if (i === choice) element?.scrollIntoView({ block: "nearest" }); }} onPointerMove={() => setActive(i)} onPointerDown={(event) => { event.preventDefault(); choose(t); }} className={cn("flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left", i === choice && "bg-white/12 text-white")}>
                  <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{t.label}</span>
                  <span className={cn("max-w-[45%] shrink-0 truncate text-xs", i === choice ? "text-foreground" : "text-muted-foreground")}>{t.detail}</span>
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="rounded-2xl bg-field ring-1 ring-white/14 transition-shadow focus-within:ring-white/45" onClick={(event) => { if (event.target === event.currentTarget) area.current?.focus(); }}>
        {pointing.length > 0 ? (
          <div className="flex flex-wrap gap-1 px-2.5 pt-2.5" aria-label="You point at">
            {pointing.map((m, i) => (
              <span key={i} className="flex h-6 animate-in items-center gap-1 rounded-md bg-value/16 pr-0.5 pl-2 text-xs text-[#a8cbff] duration-200 zoom-in-90 fade-in-0">
                {m.kind === "range" || m.kind === "moment" ? <Clock className="size-3" aria-hidden="true" /> : m.kind === "reference" ? <Captions className="size-3" aria-hidden="true" /> : null}
                {mentionLabel(m)}
                <button type="button" aria-label={`Stop pointing at ${mentionLabel(m)}`} onClick={() => unpoint(m)} className="flex size-5 items-center justify-center rounded-sm outline-none hover:bg-white/15 hover:text-white focus-visible:ring-1 focus-visible:ring-ring"><X className="size-3" aria-hidden="true" /></button>
              </span>
            ))}
          </div>
        ) : null}
        <label htmlFor={ids.input} className="sr-only">Say what should change</label>
        <textarea
          ref={area}
          id={ids.input}
          value={draft}
          rows={1}
          maxLength={6000}
          placeholder={pointing.length > 0 ? "What should happen there?" : "Say what should change"}
          aria-haspopup="listbox"
          aria-controls={menu ? ids.list : undefined}
          aria-autocomplete="list"
          aria-activedescendant={menu && found.length > 0 ? `${ids.list}-${choice}` : undefined}
          onChange={(event) => change(event.target.value, event.target.selectionStart)}
          onKeyDown={keys}
          onBlur={() => setMenu(null)}
          className="thin-scroll block w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-[0.875rem] leading-relaxed text-white outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center gap-0.5 px-2 pt-0.5 pb-2">
          <IconButton label="Point at something" side="top" onMouseDown={(event) => event.preventDefault()} onClick={() => { const caret = area.current?.selectionStart ?? draft.length; const spaced = caret > 0 && !/\s$/.test(draft.slice(0, caret)) ? " @" : "@"; area.current?.focus(); const next = `${draft.slice(0, caret)}${spaced}${draft.slice(caret)}`; change(next, caret + spaced.length); requestAnimationFrame(() => area.current?.setSelectionRange(caret + spaced.length, caret + spaced.length)); }}><AtSign /></IconButton>
          {tools}
          {doer.connected ? <IconButton label={careful ? "Thinks longer before answering" : "Think longer before answering"} side="top" active={careful} onClick={() => useChat.setState({ careful: !careful })}><Brain /></IconButton> : null}
          <button type="button" onClick={() => openJob("chat")} title="Who answers. Click to change" className="ml-auto max-w-[45%] truncate rounded-md px-2 py-1 text-xs text-muted-foreground outline-none hover:bg-white/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">{doer.name}</button>
          {busy ? (
            <button type="button" aria-label="Stop" title="Stop" onClick={stop} className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-black outline-none hover:bg-[#dcdce2] focus-visible:ring-2 focus-visible:ring-ring"><Square className="size-3 fill-current" aria-hidden="true" /></button>
          ) : (
            <button type="button" aria-label="Send" title="Send (Enter)" disabled={!draft.trim()} onClick={submit} className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-black transition-opacity outline-none hover:bg-[#dcdce2] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-25"><ArrowUp className="size-4.5" aria-hidden="true" /></button>
          )}
        </div>
      </div>
    </div>
  );
}
