"use client";

import { RotateCcw, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { ACTION_IDS, bindings, comboOf, GESTURES, keysOf, SHORTCUT_GROUPS, SHORTCUTS, showCombo, type ActionId } from "@/components/studio/shortcuts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { say } from "@/store/announcer";
import { setComfort, useComfort } from "@/store/comfort-store";

/** Gives an action these keys. Whatever had them before loses them, so one key never does two things. */
function assign(id: ActionId, combo: string | null): void {
  const { keys } = useComfort.getState();
  const next = { ...keys, [id]: combo === null ? [] : [combo] };
  if (combo !== null) {
    for (const other of ACTION_IDS) {
      const theirs = next[other] ?? SHORTCUTS[other].keys;
      if (other !== id && theirs.includes(combo)) next[other] = theirs.filter((key) => key !== combo);
    }
  }
  setComfort({ keys: next });
}

/** Back to the keys it came with, taking them from whatever got them since. */
function putBack(id: ActionId): void {
  const own: string[] = SHORTCUTS[id].keys;
  const { [id]: _mine, ...rest } = useComfort.getState().keys;
  const next = Object.fromEntries(Object.entries(rest).map(([other, keys]) => [other, keys.filter((key) => !own.includes(key))]));
  setComfort({ keys: next });
}

export function ShortcutsPage() {
  const [query, setQuery] = useState("");
  const [listening, setListening] = useState<ActionId | null>(null);
  const changed = useComfort((state) => Object.keys(state.keys).length);
  const letters = useComfort((state) => state.letters);
  const wanted = query.trim().toLowerCase();
  const matches = (id: ActionId) => !wanted || SHORTCUTS[id].what.toLowerCase().includes(wanted) || keysOf(id).some((combo) => showCombo(combo).toLowerCase() === wanted);
  const groups = SHORTCUT_GROUPS.map((group) => ({ group, ids: ACTION_IDS.filter((id) => SHORTCUTS[id].group === group && matches(id)) })).filter(({ ids }) => ids.length > 0);
  return (
    <>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Keyboard shortcuts</h2>
          <p className="mt-1 text-pretty text-muted-foreground">Press a shortcut in the list to give it other keys.{letters ? "" : " Single letters are switched off under Accessibility."}</p>
        </div>
        <Button variant="ghost" size="sm" disabled={changed === 0} onClick={() => setComfort({ keys: {} })}><RotateCcw aria-hidden="true" />Put all back</Button>
      </header>
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a shortcut" aria-label="Find a shortcut" className="pl-8" />
      </div>
      <div className="columns-1 gap-8 sm:columns-2">
        {groups.map(({ group, ids }) => (
          <section key={group} className="mb-5 break-inside-avoid" aria-label={group}>
            <h3 className="mb-1 text-xs text-muted-foreground">{group}</h3>
            <ul>{ids.map((id) => <ShortcutRow key={id} id={id} listening={listening === id} onListen={(on) => setListening(on ? id : null)} />)}</ul>
          </section>
        ))}
        {wanted ? null : GESTURES.map((group) => (
          <section key={group.title} className="mb-5 break-inside-avoid">
            <h3 className="mb-1 text-xs text-muted-foreground">{group.title}</h3>
            <dl>
              {group.keys.map(([keys, what]) => (
                <div key={what} className="flex items-center justify-between gap-3 border-b border-white/6 py-1.5">
                  <dt>{what}</dt>
                  <dd className="shrink-0 text-xs text-muted-foreground">{keys}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      {groups.length === 0 ? <p className="py-6 text-center text-muted-foreground">Nothing matches “{query}”</p> : null}
    </>
  );
}

function ShortcutRow({ id, listening, onListen }: { id: ActionId; listening: boolean; onListen: (on: boolean) => void }) {
  const choices = useComfort();
  const own = choices.keys[id] !== undefined;
  const keys = keysOf(id, choices);
  const button = useRef<HTMLButtonElement>(null);
  const [taken, setTaken] = useState<{ combo: string; by: ActionId } | null>(null);
  const { what } = SHORTCUTS[id];

  useEffect(() => {
    if (!listening) return;
    const listen = (event: KeyboardEvent) => {
      if (event.key === "Tab") return onListen(false);
      event.preventDefault();
      event.stopPropagation();
      const combo = comboOf(event);
      if (!combo) return;
      if (combo === "Escape" && id !== "escape") return onListen(false);
      const by = bindings().get(combo);
      if (by && by !== id) return setTaken({ combo, by });
      assign(id, combo);
      say(`${what} is now ${showCombo(combo)}`);
      onListen(false);
    };
    // Before the dialog and the editor hear it.
    window.addEventListener("keydown", listen, true);
    return () => window.removeEventListener("keydown", listen, true);
  }, [listening, id, what, onListen]);

  const finish = () => {
    setTaken(null);
    onListen(false);
    button.current?.focus();
  };
  return (
    <li className="border-b border-white/6 py-1">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <span className={cn(own && "text-white")}>{what}</span>
        <span className="flex shrink-0 items-center gap-0.5">
          {own ? <IconButton label={`Put back ${what}`} size="icon-xs" onClick={() => putBack(id)}><RotateCcw /></IconButton> : null}
          {listening ? <IconButton label={`No keys for ${what}`} size="icon-xs" onClick={() => { assign(id, null); finish(); }}><X /></IconButton> : null}
          <button
            ref={button}
            type="button"
            aria-label={listening ? "Press keys. Escape leaves it as it was" : `${keys.length > 0 ? keys.map(showCombo).join(", ") : "None"}. Change the keys for: ${what}`}
            onClick={() => { setTaken(null); onListen(!listening); }}
            className={cn("min-h-6 min-w-7 rounded-[5px] px-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", listening ? "bg-value text-black" : keys.length > 0 ? "bg-white/9 text-foreground hover:bg-white/18" : "text-muted-foreground hover:bg-white/10")}
          >
            {listening ? "Press keys" : keys.length > 0 ? keys.map(showCombo).join(", ") : "None"}
          </button>
        </span>
      </div>
      {listening && taken ? (
        <div role="alert" className="mt-1 mb-1.5 flex flex-wrap items-center gap-2 rounded-md bg-[#ffb84d]/12 px-2 py-1.5 text-xs">
          <span className="min-w-0 flex-1 text-pretty">{showCombo(taken.combo)} is used for “{SHORTCUTS[taken.by].what}”.</span>
          <Button size="xs" onClick={() => { assign(id, taken.combo); finish(); }}>Use it here</Button>
          <Button size="xs" variant="ghost" onClick={finish}>Leave it</Button>
        </div>
      ) : null}
    </li>
  );
}
