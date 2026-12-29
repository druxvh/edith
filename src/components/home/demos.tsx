"use client";

import { Loader2, PencilRuler } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { EditPreview } from "@/components/home/preview";
import { Button } from "@/components/ui/button";
import { DEMOS, type Demo } from "@/data/demos";
import { formatClock } from "@/lib/edl/time";
import { cn } from "@/lib/utils";
import { DEFAULT_PRESET_ID } from "@/remotion/presets";
import { openProject, saveProject } from "@/store/project-store";
import type { TimelineProject } from "@/types/timeline";

/** Finished videos to watch, and to open and take apart. The first one is there when the page opens, paused. */
export function DemoShelf({ here }: { /** Ids of the ones whose files are there. */ here: string[] }) {
  const router = useRouter();
  const demos = DEMOS.filter((demo) => here.includes(demo.id));
  const [chosen, setChosen] = useState<Demo>(demos[0]);
  const [loaded, setLoaded] = useState<Record<string, TimelineProject>>({});
  const project = loaded[chosen.id];
  useEffect(() => {
    if (loaded[chosen.id]) return;
    let gone = false;
    void chosen.load(DEFAULT_PRESET_ID).then((found) => { if (!gone) setLoaded((all) => ({ ...all, [chosen.id]: found.project })); }).catch(() => { if (!gone) toast.error("That demo could not be loaded."); });
    return () => {
      gone = true;
    };
  }, [chosen, loaded]);

  const open = async () => {
    const { project: demo, words } = await chosen.load(DEFAULT_PRESET_ID);
    const copy = { ...demo, id: crypto.randomUUID() };
    openProject(copy, { transcript: "sample", director: "sample", stats: { fillersRemoved: 0, silencesRemoved: 0, secondsRemoved: chosen.removed }, notes: [], words });
    saveProject(chosen.thumb);
    router.push(`/editor#${copy.id}`);
  };

  return (
    <section aria-label="Finished videos" className="flex min-w-0 flex-col">
      {project ? <EditPreview key={chosen.id} project={project} still={chosen.still} poster={chosen.poster} label={`“${chosen.name}”`} className="aspect-video" /> : (
        <div role="status" className="relative aspect-video overflow-hidden rounded-xl bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element -- a small still of this app's own */}
          <img src={chosen.poster ?? chosen.thumb} alt="" className="size-full object-cover opacity-50" />
          <Loader2 className="absolute top-1/2 left-1/2 size-6 -translate-1/2 animate-spin text-white" aria-label="Loading the video" />
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {demos.length > 1 ? (
          <div role="radiogroup" aria-label="Which video" className="flex min-w-0 flex-1 gap-2">
            {demos.map((demo) => {
              const on = demo.id === chosen.id;
              return (
                <button key={demo.id} type="button" role="radio" aria-checked={on} onClick={() => setChosen(demo)} className={cn("flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-white/12" : "bg-white/4 hover:bg-white/8")}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a small still of this app's own */}
                  <img src={demo.thumb} alt="" className="aspect-video w-16 shrink-0 rounded-md object-cover max-lg:hidden" />
                  <span className="min-w-0 pl-1 lg:pl-0"><span className={cn("block truncate font-medium", on ? "text-white" : "text-foreground/80")}>{demo.name}</span><span className="block truncate text-xs text-muted-foreground tabular">{formatClock(demo.seconds)}</span></span>
                </button>
              );
            })}
          </div>
        ) : null}
        <Button variant="secondary" size="sm" disabled={!project} onClick={() => void open()}><PencilRuler aria-hidden="true" />Open it in the editor</Button>
      </div>
      <p className="mt-2.5 text-xs text-pretty text-muted-foreground">{chosen.about} {chosen.credit.short} <a href={chosen.credit.url} target="_blank" rel="noreferrer" className="underline decoration-white/30 underline-offset-2 hover:text-foreground">Source</a></p>
    </section>
  );
}
