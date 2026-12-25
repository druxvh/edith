"use client";

import { Section } from "@/components/editor/inspector/fields";
import { addGraphic, reveal } from "@/components/editor/actions";
import { OVERLAY_META, overlayLabel } from "@/components/editor/overlay-meta";
import { formatClock } from "@/lib/edl/time";
import { useProjectStore, type EditOrigin } from "@/store/project-store";
import { OVERLAY_TYPES } from "@/types/timeline";

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function summary({ fillersRemoved, silencesRemoved, secondsRemoved }: EditOrigin["stats"]): string {
  const cuts = [
    silencesRemoved ? plural(silencesRemoved, "pause") : null,
    fillersRemoved ? plural(fillersRemoved, "filler word") : null,
  ].filter(Boolean);
  if (cuts.length === 0) return "Nothing was cut from the original.";
  return `Cut ${cuts.join(" and ")}. ${Math.round(secondsRemoved)} seconds shorter.`;
}

/** Says plainly when the words on screen are not the speaker's own. */
function DemoNotice() {
  return (
    <div role="note" className="m-3 rounded-lg bg-[#f0b65a]/12 p-3 text-sm ring-1 ring-[#f0b65a]/35">
      <p className="font-medium">These are demo words, not yours</p>
      <p className="mt-1 text-pretty text-foreground/80">
        Edith needs a Deepgram key to hear your clip. Until then the captions and graphics come from the sample script, and nothing is trimmed.
      </p>
      <p className="mt-2 text-pretty text-foreground/80">
        Add <code className="font-mono text-[0.8em]">DEEPGRAM_API_KEY</code> to <code className="font-mono text-[0.8em]">.env.local</code>, restart, then add the clip again.
      </p>
    </div>
  );
}

/** What the inspector shows when nothing is selected. */
export function ProjectPanel() {
  const overlays = useProjectStore((state) => state.project!.overlays);
  const fps = useProjectStore((state) => state.project!.fps);
  const origin = useProjectStore((state) => state.origin);
  return (
    <>
      {origin?.transcript === "mock" ? <DemoNotice /> : null}
      {origin && origin.transcript !== "mock" ? (
        <Section title="This edit">
          <p className="text-sm">{summary(origin.stats)}</p>
          {origin.notes.map((note) => (
            <p key={note} className="text-xs text-pretty text-muted-foreground">{note}</p>
          ))}
        </Section>
      ) : null}
      <Section title="Graphics">
        {overlays.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet. Add one below and it lands at the playhead.</p>
        ) : (
          <ul className="-mx-2">
            {overlays.map((overlay) => {
              const { icon: Icon, name } = OVERLAY_META[overlay.type];
              return (
                <li key={overlay.id}>
                  <button
                    type="button"
                    onClick={() => reveal({ track: "overlay", id: overlay.id })}
                    className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-label={name} />
                    <span className="flex-1 truncate">{overlayLabel(overlay)}</span>
                    <span className="text-xs text-muted-foreground tabular">{formatClock(overlay.startFrame / fps)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      <Section title="Add at playhead">
        <div className="grid grid-cols-2 gap-1.5">
          {OVERLAY_TYPES.map((type) => {
            const { icon: Icon, name } = OVERLAY_META[type];
            return (
              <button
                key={type}
                type="button"
                onClick={() => addGraphic(type)}
                className="flex items-center gap-2 rounded-md bg-secondary px-2.5 py-2 text-left text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                {name}
              </button>
            );
          })}
        </div>
      </Section>
    </>
  );
}
