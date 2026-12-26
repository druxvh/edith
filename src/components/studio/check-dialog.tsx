"use client";

import { Check, CircleAlert, Eye, Info, Mic, Wrench } from "lucide-react";
import { useMemo } from "react";
import { applyFix } from "@/components/studio/actions";
import { useCaptionLight } from "@/components/studio/caption-light";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { checkVideo, type CheckResult, type Finding } from "@/lib/library/check";
import { cn, newId } from "@/lib/utils";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, setUi, useUiStore } from "@/store/ui-store";

/** What would keep people from following the video, worked out again after every change. */
export function useCheck(): CheckResult {
  const project = useProjectStore((state) => state.project)!;
  const words = useProjectStore((state) => state.origin?.words);
  const light = useCaptionLight(project);
  return useMemo(() => checkVideo(project, { words: words?.length ? words : undefined, light, newId: () => newId("caption") }), [project, words, light]);
}

export function CheckDialog() {
  const open = useUiStore((state) => state.dialog === "check");
  return (
    <Dialog open={open} onOpenChange={(next) => !next && setUi({ dialog: null })}>
      <DialogContent className="flex max-h-[min(680px,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="flex h-11 shrink-0 items-center border-b px-4 text-sm font-semibold">Can everyone follow this video?</DialogTitle>
        <DialogDescription className="sr-only">Captions, colours, flashing and timing, with a way to put each finding right</DialogDescription>
        {open ? <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-4"><CheckReport /></div> : null}
      </DialogContent>
    </Dialog>
  );
}

const put = (fix: NonNullable<Finding["fix"]>) => editProject(fix.apply, { label: `Accessibility: ${fix.label.charAt(0).toLowerCase()}${fix.label.slice(1)}` });

/** The list itself, for the window and for the export page. */
export function CheckReport() {
  const { findings, passed } = useCheck();
  const fixable = findings.filter((f) => f.fix);
  const problems = findings.filter((f) => f.level === "problem").length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-pretty">
          {findings.length === 0 ? "Nothing in the way that Edith can see." : problems > 0 ? `${problems === 1 ? "One thing shuts" : `${problems} things shut`} people out${findings.length > problems ? `, and ${findings.length - problems} more could be easier` : ""}.` : `${findings.length === 1 ? "One thing" : `${findings.length} things`} could be easier.`}
        </p>
        {/* Each fix is worked out on the video as the one before it left it. */}
        {fixable.length > 1 ? <Button size="sm" onClick={() => editProject((p) => fixable.reduce((next, f) => f.fix!.apply(next), p), { label: `Accessibility: put ${fixable.length} things right` })}><Wrench aria-hidden="true" />{fixable.length === 2 ? "Put both right" : `Put all ${fixable.length} right`}</Button> : null}
      </div>
      {findings.length > 0 ? <ul className="space-y-1.5">{findings.map((finding) => <Row key={finding.id} finding={finding} />)}</ul> : null}
      {passed.length > 0 ? (
        <ul className="space-y-1 text-muted-foreground">
          {passed.map((line) => <li key={line} className="flex items-start gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-[#5fd38d]" aria-hidden="true" />{line}</li>)}
        </ul>
      ) : null}
      <div className="flex items-start gap-2.5 rounded-md bg-white/4 p-3">
        <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 space-y-2">
          <p className="text-pretty text-muted-foreground">Edith cannot tell whether what is shown is also said. Someone who cannot see the picture misses a chart or a name that nobody reads out.</p>
          <Button variant="secondary" size="xs" onClick={() => setUi({ dialog: null, mode: "edit", recorder: true })}><Mic aria-hidden="true" />Record a voice-over</Button>
        </div>
      </div>
    </div>
  );
}

function Row({ finding }: { finding: Finding }) {
  const { level, title, detail, frame, ref, fix } = finding;
  const problem = level === "problem";
  return (
    <li className={cn("flex items-start gap-2.5 rounded-md p-3 ring-1", problem ? "bg-destructive/10 ring-destructive/35" : "bg-[#ffb84d]/8 ring-[#ffb84d]/25")}>
      <CircleAlert className={cn("mt-0.5 size-4 shrink-0", problem ? "text-destructive" : "text-[#ffc56b]")} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-pretty text-white"><span className="sr-only">{problem ? "Problem: " : "Advice: "}</span>{title}</p>
        <p className="mt-0.5 text-xs text-pretty text-muted-foreground">{detail}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {fix ? <Button size="xs" onClick={() => put(fix)}>{fix.label}</Button> : null}
          {frame !== undefined ? (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                setUi({ dialog: null, mode: "edit" });
                if (ref) select(ref);
                applyFix({ kind: "seek", frame });
              }}
            >
              <Eye aria-hidden="true" />Show
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}
