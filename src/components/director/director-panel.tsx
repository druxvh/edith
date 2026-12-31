"use client";

import { Compass, Cpu, Loader2, Settings2, Sparkles, TriangleAlert } from "lucide-react";
import { useId } from "react";
import { Field, Segmented, Switch } from "@/components/bench/fields";
import { Empty } from "@/components/bench/panel";
import { useDirector } from "@/components/settings/model-status";
import { cancelDirecting, directAgain, placePlan, useDirect } from "@/components/director/use-direct";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { directWithRules } from "@/lib/director/rules";
import { DIRECTOR_LAYER, layerById } from "@/lib/edl/layers";
import { useDirections } from "@/store/direction-store";
import { useProjectStore } from "@/store/project-store";
import { useSettings } from "@/store/settings-store";
import { setUi } from "@/store/ui-store";

const IDEAS = ["Only charts and numbers", "Make it calmer", "Use a title for each chapter", "Highlight the best quote"];

/** Asks for a new set of graphics on the edit that is open. Cuts and hand-placed work stay. */
export function DirectorPanel() {
  const words = useProjectStore((state) => state.origin?.words) ?? [];
  const own = useProjectStore((state) => state.project!.overlays.filter((o) => o.layer !== DIRECTOR_LAYER).length);
  const layerName = useProjectStore((state) => layerById(state.project!, DIRECTOR_LAYER)?.name ?? "AI graphics");
  const director = useDirector();
  const followed = useProjectStore((state) => state.chat.direction);
  const direction = useDirections((state) => state.directions.find((d) => d.id === followed?.id));
  const { notes, amount: chosen, transitions, busy, error } = useDirect();
  const setNotes = (next: string) => useDirect.setState({ notes: next });
  const density = useSettings((s) => s.brief.density);
  const wanted = direction && direction.manual.graphics.amount !== "none" ? direction.manual.graphics.amount : density;
  const amount = chosen ?? wanted;
  const id = useId();

  if (words.length === 0) return <Empty title="Nothing to direct yet">The director works from the transcript, and this edit was saved without one.</Empty>;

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
        <Segmented label="How many graphics" value={amount} onChange={(next) => useDirect.setState({ amount: next })} options={[{ value: "light", label: "A few" }, { value: "balanced", label: "Balanced" }, { value: "rich", label: "Many" }]} />
      </Field>
      <Switch label="Place transitions too" checked={transitions} onChange={(next) => useDirect.setState({ transitions: next })} />
      <p className="text-xs text-pretty text-muted-foreground">
        Replaces everything on the layer “{layerName}”{transitions ? ", and the transitions" : ""}. Your cuts, captions and sound stay{own > 0 ? `, and so do the ${own} ${own === 1 ? "graphic" : "graphics"} on your other layers` : ""}.
      </p>

      {error ? <p role="alert" className="flex gap-2 rounded-md bg-destructive/12 p-2.5 text-pretty text-destructive"><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{error}</p> : null}

      <div className="flex flex-wrap gap-2">
        {director.connected ? (
          <Button onClick={() => void directAgain(amount)} disabled={busy}>{busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}{busy ? "Directing" : "Direct again"}</Button>
        ) : (
          <Button onClick={() => setUi({ dialog: "settings" })}>Connect a model</Button>
        )}
        {busy ? <Button variant="outline" onClick={cancelDirecting}>Cancel</Button> : <Button variant="outline" onClick={() => placePlan(directWithRules(words, undefined, amount), { director: "rules" })}>Use built-in rules</Button>}
      </div>
    </div>
  );
}
