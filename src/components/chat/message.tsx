"use client";

import { Check, CircleAlert, CornerDownLeft, GalleryHorizontalEnd, Play, RotateCcw } from "lucide-react";
import { Fragment, memo } from "react";
import { goTo, mentionLabel, send, useChat, versionBefore } from "@/components/chat/use-chat";
import { Logo } from "@/components/brand/logo";
import { openJob } from "@/components/settings/models-page";
import { Button } from "@/components/ui/button";
import { secondsOf } from "@/lib/chat/moments";
import { formatClock } from "@/lib/edl/time";
import { cn } from "@/lib/utils";
import { travel, useHistory, useProjectStore } from "@/store/project-store";
import { select, setUi } from "@/store/ui-store";
import type { Message, Step } from "@/types/chat";

/** Edith's name, the way it stands everywhere else. */
export const Signature = () => <><Logo className="h-[15px] translate-y-px text-white" /><span className="sr-only">Edith said</span></>;

const TIMES = /\[((?:\d+:)?\d{1,3}:\d{2}(?:\.\d+)?)(?:\s*(?:-|–|to)\s*((?:\d+:)?\d{1,3}:\d{2}(?:\.\d+)?))?\]/g;

/** Text in which times are buttons that play what they name. */
export function RichText({ text }: { text: string }) {
  const parts: (string | { from: number; to?: number })[] = [];
  let at = 0;
  for (const match of text.matchAll(TIMES)) {
    const from = secondsOf(match[1]);
    if (from === null) continue;
    parts.push(text.slice(at, match.index), { from, to: match[2] ? (secondsOf(match[2]) ?? undefined) : undefined });
    at = match.index + match[0].length;
  }
  parts.push(text.slice(at));
  return <>{parts.map((part, i) => (typeof part === "string" ? <Fragment key={i}>{part}</Fragment> : <TimeButton key={i} {...part} />))}</>;
}

export function TimeButton({ from, to, className }: { from: number; to?: number; className?: string }) {
  const label = `${formatClock(Math.floor(from))}${to !== undefined ? ` to ${formatClock(Math.floor(to))}` : ""}`;
  return (
    <button type="button" onClick={() => goTo(from, to ?? from + 3)} title={`Play from ${label}`} className={cn("mx-0.5 inline-flex h-5 translate-y-px items-center gap-1 rounded-md bg-white/10 px-1.5 align-baseline font-mono text-[0.75rem] text-value outline-none tabular hover:bg-white/18 hover:text-white focus-visible:ring-2 focus-visible:ring-ring", className)}>
      <Play className="size-2.5 fill-current" aria-hidden="true" />{label}
    </button>
  );
}

function StepRow({ step }: { step: Step }) {
  return (
    <li className="flex min-h-7 animate-in items-start gap-2.5 py-1 duration-300 fade-in-0 slide-in-from-left-2">
      <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full", step.problem ? "bg-[#ffb84d]/20 text-[#ffc56b]" : "bg-[#5fd38d]/18 text-[#5fd38d]")} aria-hidden="true">{step.problem ? <CircleAlert className="size-3" /> : <Check className="size-3" />}</span>
      <span className="min-w-0 flex-1 text-pretty">
        <span className={step.problem ? "text-foreground/90" : "text-foreground"}>{step.label}</span>
        {step.problem ? <span className="mt-0.5 block text-xs text-muted-foreground">{step.problem}</span> : null}
      </span>
      {step.at !== undefined && !step.problem ? <TimeButton from={step.at} to={step.until} className="shrink-0" /> : null}
    </li>
  );
}

/** What was done, with the way back. */
function Steps({ message, last }: { message: Message; last: boolean }) {
  const steps = message.steps ?? [];
  const busy = useChat((s) => s.busy === message.id);
  const before = versionBefore(message.id);
  const project = useProjectStore((s) => s.project);
  /** How many steps of the history lie between now and the version before this answer. */
  const back = useHistory((history) => { const i = before ? history.pastStates.findIndex((s) => s.project === before) : -1; return i === -1 ? 0 : history.pastStates.length - i; });
  const changed = steps.some((s) => !s.problem && !s.note);
  if (steps.length === 0) return null;
  const firstShown = steps.find((s) => s.at !== undefined && !s.problem);
  return (
    <div className="mt-2.5 rounded-xl bg-white/4 px-3 py-1.5 ring-1 ring-white/7">
      <ul>{steps.map((step, i) => <StepRow key={i} step={step} />)}</ul>
      {!busy && changed && project ? (
        <div className="mt-1 flex flex-wrap items-center gap-1 border-t border-white/7 pt-1.5 pb-0.5">
          {back > 0 ? <Button variant="ghost" size="xs" onClick={() => { setUi({ peek: null }); travel(-back); }}><RotateCcw aria-hidden="true" />{last || back === 1 ? "Take back" : "Go back to before this"}</Button> : null}
          <Button variant="ghost" size="xs" title="Opens the editor with every tool" onClick={() => {
            const near = firstShown && project.overlays.find((o) => Math.abs(o.startFrame / project.fps - firstShown.at!) < 0.1);
            setUi({ mode: "edit", peek: null });
            select(near ? { track: "overlay", id: near.id } : null);
          }}><GalleryHorizontalEnd aria-hidden="true" />See it on the timeline</Button>
        </div>
      ) : null}
    </div>
  );
}

/** Three bars that move like a voice while Edith works. */
export function Working({ doing }: { doing: string }) {
  return (
    <p role="status" className="flex h-7 items-center gap-2.5 text-muted-foreground">
      <span className="edith-listening" aria-hidden="true"><i /><i /><i /><i /></span>
      <span key={doing} className="edith-shimmer animate-in duration-300 fade-in-0">{doing}</span>
    </p>
  );
}

export const ChatMessage = memo(function ChatMessage({ message, last }: { message: Message; last: boolean }) {
  const busy = useChat((s) => s.busy === message.id);
  const doing = useChat((s) => (s.busy === message.id ? s.doing : ""));
  const free = useChat((s) => s.busy === null);
  if (message.by === "person")
    return (
      <li className="flex animate-in flex-col items-end gap-1.5 pt-5 duration-300 fade-in-0 slide-in-from-bottom-2">
        <span className="sr-only">You said</span>
        {message.mentions?.length ? (
          <span className="flex max-w-[88%] flex-wrap justify-end gap-1">
            {message.mentions.map((m, i) => <span key={i} className="rounded-md bg-value/15 px-1.5 py-0.5 text-xs text-[#a8cbff]">{mentionLabel(m)}</span>)}
          </span>
        ) : null}
        <p className="max-w-[88%] rounded-2xl rounded-br-md bg-white/11 px-3.5 py-2 text-[0.875rem] leading-relaxed text-pretty whitespace-pre-wrap text-white">{message.text}</p>
      </li>
    );
  return (
    <li className="pt-4 text-[0.875rem] leading-relaxed">
      <div className="mb-1.5 flex items-baseline gap-2"><Signature />{message.model === null ? <span className="text-xs text-muted-foreground">built-in rules</span> : null}</div>
      {message.text ? <p className="text-pretty whitespace-pre-wrap text-foreground"><RichText text={message.text} /></p> : null}
      <Steps message={message} last={last} />
      {busy ? <div className={message.text || message.steps ? "mt-2" : ""}><Working doing={doing} /></div> : null}
      {message.error ? (
        <div role="alert" className="mt-2 rounded-xl bg-destructive/12 p-3 text-pretty text-[#ffb0aa]">
          {message.error}
          <div className="mt-2 flex gap-1.5">
            <Button variant="secondary" size="xs" disabled={!free} onClick={() => { const messages = useProjectStore.getState().chat.messages; const asked = messages[messages.indexOf(message) - 1]; if (asked) void send(asked.text, asked.mentions ?? []); }}>Try again</Button>
            {/key|Settings|model|credit/i.test(message.error) ? <Button variant="ghost" size="xs" onClick={() => openJob("chat")}>Open settings</Button> : null}
          </div>
        </div>
      ) : null}
      {last && !busy && !message.error && message.ideas?.length ? (
        <div className="mt-3 flex animate-in flex-wrap gap-1.5 duration-500 fade-in-0" role="group" aria-label="What you could ask next">
          {message.ideas.map((idea) => <button key={idea} type="button" onClick={() => void send(idea)} className="flex items-center gap-1.5 rounded-full px-3 py-1 text-[0.8125rem] text-foreground/90 ring-1 ring-white/16 outline-none hover:bg-white/8 hover:text-white hover:ring-white/40 focus-visible:ring-2 focus-visible:ring-ring">{idea}<CornerDownLeft className="size-3 text-muted-foreground" aria-hidden="true" /></button>)}
          {message.model === null ? <button type="button" onClick={() => openJob("chat")} className="rounded-full bg-white px-3 py-1 text-[0.8125rem] font-medium text-black outline-none hover:bg-[#dcdce2] focus-visible:ring-2 focus-visible:ring-ring">Connect a model</button> : null}
        </div>
      ) : null}
    </li>
  );
});
