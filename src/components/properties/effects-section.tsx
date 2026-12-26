"use client";

import { ArrowDown, ArrowUp, ChevronDown, ClipboardPaste, Copy, Eye, EyeOff, Plus, RotateCcw, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PointRow, Section, SelectRow, SliderRow } from "@/components/bench/fields";
import { IconButton } from "@/components/bench/icon-button";
import { Control } from "@/components/properties/motion-form";
import { openLibrary } from "@/components/studio/actions";
import { copyEffects, everyClipLike, pasteEffects } from "@/components/studio/effect-actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import * as edit from "@/lib/edl/edit";
import { cn, newId } from "@/lib/utils";
import { effectDef, EFFECTS, effectName, flashesPerSecond, worksOn } from "@/remotion/effects";
import { EFFECT_CATEGORIES } from "@/remotion/effects/define";
import { resolveParam } from "@/remotion/graphics/define";
import { editProject, useProjectStore } from "@/store/project-store";
import { useUiStore } from "@/store/ui-store";
import { EFFECT_PACES, MAX_EFFECTS, type Effect, type EffectPace } from "@/types/timeline";

const PACE_NAMES: Record<EffectPace, string> = { steady: "Steady", fade_in: "Fades in", fade_out: "Fades out", fade_both: "Fades in and out", pulse: "Pulses", flicker: "Flickers", voice: "Follows the voice" };

/** Every effect that can go here, by kind, for people who know the name. */
function AddEffect({ target }: { target: edit.EffectTarget }) {
  const surface = useProjectStore((state) => edit.surfaceOf(state.project!, target));
  const add = (kind: string) => editProject((p) => edit.addEffects(p, target, [{ kind }], () => newId("fx")));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="secondary" size="sm"><Plus aria-hidden="true" />Add an effect</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        {EFFECT_CATEGORIES.map((category) => {
          const kinds = Object.entries(EFFECTS).filter(([kind, def]) => def.category === category && worksOn(kind, surface));
          return kinds.length === 0 ? null : (
            <DropdownMenuSub key={category}>
              <DropdownMenuSubTrigger>{category}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="thin-scroll max-h-80 overflow-y-auto">
                {kinds.map(([kind, def]) => <DropdownMenuItem key={kind} title={def.about} onSelect={() => add(kind)}>{def.name}</DropdownMenuItem>)}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The effects on a clip, a graphic or a layer. They run from top to bottom. */
export function EffectsSection({ target }: { target: edit.EffectTarget }) {
  const effects = useProjectStore((state) => edit.effectsOf(state.project!, target));
  const clips = useProjectStore((state) => state.project!.aRollSegments.length);
  const clipboard = useUiStore((state) => state.effectClipboard);
  // The one that was just added is open, because it is the one to be tuned.
  const [open, setOpen] = useState<string | null>(null);
  const [known, setKnown] = useState(effects.length);
  if (effects.length !== known) {
    setKnown(effects.length);
    if (effects.length > known) setOpen(effects.at(-1)!.id);
  }
  // One that comes from the library is opened and brought into view, wherever the panel was.
  const fresh = useUiStore((state) => (effects.some((e) => e.id === state.freshEffect) ? state.freshEffect : null));
  const shown = open ?? fresh ?? (effects.length === 1 ? effects[0].id : null);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (fresh) list.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [fresh]);

  return (
    <Section
      title="Effects"
      actions={<Button variant="ghost" size="xs" onClick={() => openLibrary("effects")}>Browse</Button>}
      onReset={effects.length > 0 ? () => editProject((p) => edit.clearEffects(p, target)) : undefined}
    >
      {effects.length === 0 ? <p className="text-xs text-pretty text-muted-foreground">No effects yet. Each one you add can be tuned, reordered and switched off.</p> : (
        <ol ref={list} className="space-y-1" aria-label="Effects, in the order they run">
          {effects.map((effect, i) => <EffectItem key={effect.id} effect={effect} target={target} first={i === 0} last={i === effects.length - 1} open={shown === effect.id} onToggle={() => setOpen(shown === effect.id ? "" : effect.id)} />)}
        </ol>
      )}
      <div className="flex flex-wrap gap-1.5">
        {effects.length < MAX_EFFECTS ? <AddEffect target={target} /> : <p className="text-xs text-muted-foreground">{MAX_EFFECTS} effects are the most one item can hold.</p>}
        {effects.length > 0 ? <Button variant="ghost" size="sm" onClick={() => copyEffects(target)}><Copy aria-hidden="true" />Copy</Button> : null}
        {clipboard ? <Button variant="ghost" size="sm" onClick={() => pasteEffects([target])}><ClipboardPaste aria-hidden="true" />Paste</Button> : null}
        {target.on === "clip" && effects.length > 0 && clips > 1 ? <Button variant="ghost" size="sm" onClick={() => everyClipLike(target.id)}>Use on every clip</Button> : null}
      </div>
    </Section>
  );
}

function EffectItem({ effect, target, first, last, open, onToggle }: { effect: Effect; target: edit.EffectTarget; first: boolean; last: boolean; open: boolean; onToggle: () => void }) {
  const def = effectDef(effect.kind);
  const name = effectName(effect.kind);
  const set = (patch: Partial<Omit<Effect, "id" | "params">>, field?: string) => editProject((p) => edit.updateEffect(p, target, effect.id, patch), field ? { mergeKey: `${effect.id}:${field}` } : undefined);
  const pace = effect.pace ?? "steady";
  const fades = pace.startsWith("fade");
  const flashes = flashesPerSecond(effect);
  const aspect = useProjectStore((state) => state.project!.width / state.project!.height);
  return (
    <li className={cn("rounded-lg ring-1 ring-line", open ? "bg-white/4" : "bg-transparent")}>
      <div className="flex h-8 items-center gap-0.5 pr-1 pl-0.5">
        <IconButton label={effect.off ? `Switch ${name} on` : `Switch ${name} off`} size="icon-xs" onClick={() => set({ off: effect.off ? undefined : true })}>{effect.off ? <EyeOff className="text-[#ffc56b]" /> : <Eye />}</IconButton>
        <button type="button" aria-expanded={open} onClick={onToggle} className={cn("flex h-full min-w-0 flex-1 items-center gap-1 rounded-md px-1 text-left text-[0.8125rem] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring", effect.off ? "text-muted-foreground line-through decoration-white/30" : "text-foreground")}>
          <span className="min-w-0 flex-1 truncate">{name}</span>
          {effect.amount < 1 ? <span className="text-xs text-muted-foreground tabular">{Math.round(effect.amount * 100)}%</span> : null}
          <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} aria-hidden="true" />
        </button>
      </div>
      {open ? (
        <div className="space-y-2.5 border-t px-2.5 pt-2.5 pb-3">
          {def ? (
            <>
              <p className="text-xs text-pretty text-muted-foreground">{def.about}</p>
              {flashes > 3 ? <p role="note" className="flex gap-1.5 rounded-md bg-[#ffb84d]/12 p-2 text-xs text-pretty"><TriangleAlert className="mt-px size-3.5 shrink-0 text-[#ffb84d]" aria-hidden="true" />Flashes up to {flashes.toFixed(0)} times a second. More than three can cause seizures in people with photosensitive epilepsy.</p> : null}
              <SliderRow label="Strength" value={effect.amount} min={0} max={1} suffix="%" onChange={(amount) => set({ amount }, "amount")} />
              {Object.entries(def.fields).map(([key, spec]) => {
                const { x, y } = def.fields;
                // A place in the picture is one control, not two.
                if (x?.type === "number" && y?.type === "number" && (key === "x" || key === "y")) {
                  if (key === "y") return null;
                  return <PointRow key={key} label="Place" x={Number(resolveParam(x, effect.params.x))} y={Number(resolveParam(y, effect.params.y))} aspect={aspect} range={[Math.min(x.min, y.min), Math.max(x.max, y.max)]} onChange={(point) => editProject((p) => Object.entries(point).reduce((next, [axis, value]) => edit.setEffectParam(next, target, effect.id, axis, value), p), { mergeKey: `${effect.id}:place` })} />;
                }
                return <Control key={key} spec={spec} value={resolveParam(spec, effect.params[key])} onChange={(value) => editProject((p) => edit.setEffectParam(p, target, effect.id, key, value), { mergeKey: `${effect.id}:${key}` })} />;
              })}
              <SelectRow label="Over time" value={pace} options={EFFECT_PACES.map((value) => ({ value, label: PACE_NAMES[value] }))} onChange={(next) => set({ pace: next === "steady" ? undefined : next })} />
              {pace === "steady" || pace === "voice" ? null : <SliderRow label={fades ? "Fade lasts" : "Speed"} value={effect.tempo ?? 1} min={0.1} max={fades ? 6 : 4} step={0.05} neutral={1} scale={1} precision={2} suffix={fades ? " s" : "×"} onChange={(tempo) => set({ tempo }, "tempo")} />}
            </>
          ) : <p className="text-xs text-pretty text-muted-foreground">This effect comes from a newer version of Edith, so it cannot be shown or changed here.</p>}
          <div className="flex items-center gap-0.5 pt-0.5">
            <IconButton label={`Run ${name} earlier`} size="icon-xs" disabled={first} onClick={() => editProject((p) => edit.moveEffect(p, target, effect.id, -1))}><ArrowUp /></IconButton>
            <IconButton label={`Run ${name} later`} size="icon-xs" disabled={last} onClick={() => editProject((p) => edit.moveEffect(p, target, effect.id, 1))}><ArrowDown /></IconButton>
            <IconButton label={`Reset ${name}`} size="icon-xs" onClick={() => editProject((p) => edit.resetEffect(p, target, effect.id))}><RotateCcw /></IconButton>
            <span className="flex-1" />
            <IconButton label={`Remove ${name}`} size="icon-xs" onClick={() => editProject((p) => edit.removeEffect(p, target, effect.id))}><Trash2 /></IconButton>
          </div>
        </div>
      ) : null}
    </li>
  );
}
