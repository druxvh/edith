"use client";

import { Compass, Cpu, Loader2, Settings2, Sparkles, TriangleAlert } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Field, Segmented, Switch } from "@/components/bench/fields";
import { Empty } from "@/components/bench/panel";
import { useDirector } from "@/components/settings/model-status";
import { newId } from "@/components/studio/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { requestPlan } from "@/lib/client/api";
import { directWithRules } from "@/lib/director/rules";
import { notesFor } from "@/lib/direction/words";
import { redirectProject } from "@/lib/edl/applyPlan";
import { DIRECTOR_LAYER, layerById } from "@/lib/edl/layers";
import { useDirections } from "@/store/direction-store";
import { editProject, updateOrigin, useProjectStore } from "@/store/project-store";
import { directorRequest, useSettings } from "@/store/settings-store";
import { select, setUi } from "@/store/ui-store";
import type { AiEditPlan } from "@/types/timeline";

const IDEAS = ["Only charts and numbers", "Make it calmer", "Use a title for each chapter", "Highlight the best quote"];

/** Asks for a new set of graphics on the edit that is open. Cuts and hand-placed work stay. */
export function DirectorPanel() {
  const words = useProjectStore((state) => state.origin?.words) ?? [];
  const own = useProjectStore((state) => state.project!.overlays.filter((o) => o.layer !== DIRECTOR_LAYER).length);
  const layerName = useProjectStore((state) => layerById(state.project!, DIRECTOR_LAYER)?.name ?? "AI graphics");
  const director = useDirector();
  const followed = useProjectStore((state) => state.chat.direction);
  const direction = useDirections((state) => state.directions.find((d) => d.id === followed?.id));
  const [notes, setNotes] = useState("");
  const density = useSettings((s) => s.brief.density);
  const standing = useSettings((s) => s.brief.notes);
  const wanted = direction && direction.manual.graphics.amount !== "none" ? direction.manual.graphics.amount : density;
  const [chosen, setAmount] = useState<typeof density | null>(null);
  const amount = chosen ?? wanted;
  const [transitions, setTransitions] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const id = useId();

  if (words.length === 0) return <Empty title="Nothing to direct yet">The director works from the transcript, and this edit was saved without one.</Empty>;

  const apply = (plan: AiEditPlan, by: { director: "model" | "rules"; model?: string }, extra: string[] = []) => {
    let result: string[] = [];
    let placed = 0;
    editProject((p) => {
      const { project, notes: pacing } = redirectProject(p, plan, words, { transitions, idPrefix: newId("ai") });
      result = pacing;
      placed = project.overlays.filter((o) => o.layer === DIRECTOR_LAYER).length;
      return project;
    }, { label: by.director === "model" ? "Directed again with AI" : "Directed again with the built-in rules" });
    updateOrigin({ director: by.director, model: by.model, notes: [...extra, ...result] });
    select(null);
    toast.success(`Placed ${placed} ${placed === 1 ? "graphic" : "graphics"}. Undo brings the old ones back.`);
  };

  const run = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError(null);
    try {
      const { plan, model, notes: said } = await requestPlan({ transcript: words, director: directorRequest(), brief: { notes: [standing, direction ? notesFor(direction) : "", notes].filter((n) => n.trim()).join("\n").slice(0, 2000), density: amount } }, controller.signal);
      apply(plan, { director: "model", model }, said);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The director could not finish. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="thin-scroll h-full min-h-0 space-y-4 overflow-y-auto p-3">
      <button type="button" onClick={() => setUi({ dialog: "settings" })} className="flex w-full items-center gap-2.5 rounded-md bg-white/5 p-2.5 text-left outline-none hover:bg-white/9 focus-visible:ring-2 focus-visible:ring-ring">
        <Cpu className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{director.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{director.detail}</span>
        </span>
        <Settings2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>

      {followed ? <p className="flex items-start gap-2 text-xs text-pretty text-muted-foreground"><Compass className="mt-px size-3.5 shrink-0" aria-hidden="true" />{direction ? `Goes by the direction “${followed.name}”.` : `The direction “${followed.name}” was deleted, so only the chat still goes by it.`}</p> : null}

      <Field label="What should change?" htmlFor={id}>
        <Textarea id={id} rows={4} maxLength={1500} value={notes} disabled={!director.connected || busy} onChange={(event) => setNotes(event.target.value)} placeholder={director.connected ? "For example: fewer graphics in the first half, and a chart for the retention numbers" : "Connect a model to give it notes"} />
        {director.connected ? (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {IDEAS.map((idea) => <button key={idea} type="button" disabled={busy} onClick={() => setNotes(idea)} className="h-6 rounded-sm bg-white/8 px-2 text-xs outline-none hover:bg-white/14 focus-visible:ring-2 focus-visible:ring-ring">{idea}</button>)}
          </div>
        ) : null}
      </Field>
      <Field label="How many graphics">
        <Segmented label="How many graphics" value={amount} onChange={setAmount} options={[{ value: "light", label: "A few" }, { value: "balanced", label: "Balanced" }, { value: "rich", label: "Many" }]} />
      </Field>
      <Switch label="Place transitions too" checked={transitions} onChange={setTransitions} />
      <p className="text-xs text-pretty text-muted-foreground">
        Replaces everything on the layer “{layerName}”{transitions ? ", and the transitions" : ""}. Your cuts, captions and sound stay{own > 0 ? `, and so do the ${own} ${own === 1 ? "graphic" : "graphics"} on your other layers` : ""}.
      </p>

      {error ? <p role="alert" className="flex gap-2 rounded-md bg-destructive/12 p-2.5 text-pretty text-destructive"><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{error}</p> : null}

      <div className="flex flex-wrap gap-2">
        {director.connected ? (
          <Button onClick={() => void run()} disabled={busy}>{busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}{busy ? "Directing" : "Direct again"}</Button>
        ) : (
          <Button onClick={() => setUi({ dialog: "settings" })}>Connect a model</Button>
        )}
        {busy ? <Button variant="outline" onClick={() => abort.current?.abort()}>Cancel</Button> : <Button variant="outline" onClick={() => apply(directWithRules(words, undefined, amount), { director: "rules" })}>Use built-in rules</Button>}
      </div>
    </div>
  );
}
