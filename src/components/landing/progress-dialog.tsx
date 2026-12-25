"use client";

import { Check, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type Stage = "upload" | "transcribe" | "direct" | "open";

export interface Job {
  presetName: string;
  stages: Stage[];
  stage: Stage;
  uploadProgress: number;
  error: string | null;
}

const LABELS: Record<Stage, { doing: string; done: string }> = {
  upload: { doing: "Uploading the clip", done: "Clip uploaded" },
  transcribe: { doing: "Timing every word", done: "Words timed" },
  direct: { doing: "Cutting pauses and placing graphics", done: "Edit directed" },
  open: { doing: "Opening the studio", done: "Studio ready" },
};

export function ProgressDialog({ job, onCancel, onRetry }: { job: Job | null; onCancel: () => void; onRetry: () => void }) {
  const current = job ? job.stages.indexOf(job.stage) : 0;
  return (
    <Dialog open={job !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="gap-0 p-6 sm:max-w-sm" showCloseButton={false} onInteractOutside={(event) => event.preventDefault()}>
        <DialogTitle className="text-lg">{job?.error ? "The edit stopped" : "Directing your edit"}</DialogTitle>
        <DialogDescription className="mt-1">
          {job?.error ? "Nothing was lost. You can try again." : `In ${job?.presetName ?? ""}. You can change the look later.`}
        </DialogDescription>
        <ol className="mt-6 space-y-3.5" aria-live="polite">
          {job?.stages.map((stage, i) => {
            const state = i < current ? "done" : i > current ? "waiting" : job.error ? "failed" : "active";
            return (
              <li key={stage} className={cn("flex items-center gap-3 text-sm", state === "waiting" && "text-muted-foreground")}>
                <span className="flex size-5 items-center justify-center">
                  {state === "done" ? <Check className="size-4" aria-hidden="true" /> : null}
                  {state === "active" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                  {state === "failed" ? <TriangleAlert className="size-4 text-destructive" aria-hidden="true" /> : null}
                  {state === "waiting" ? <span className="size-1.5 rounded-full bg-muted-foreground/50" /> : null}
                </span>
                <span className="flex-1">{state === "done" ? LABELS[stage].done : LABELS[stage].doing}</span>
                {stage === "upload" && state === "active" ? (
                  <span className="text-muted-foreground tabular">{Math.round(job.uploadProgress * 100)}%</span>
                ) : null}
              </li>
            );
          })}
        </ol>
        {job?.error ? <p className="mt-5 rounded-md bg-destructive/10 p-3 text-sm text-destructive" role="alert">{job.error}</p> : null}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>{job?.error ? "Close" : "Cancel"}</Button>
          {job?.error ? <Button onClick={onRetry}>Try again</Button> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
