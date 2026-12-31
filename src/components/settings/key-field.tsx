"use client";

import { Check, CircleAlert, ExternalLink, Eye, EyeOff, Loader2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { check, forget, useChecks } from "@/components/settings/model-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { keyInfo, type KeyId } from "@/lib/ai/providers";
import { setKey, useSettings } from "@/store/settings-store";

/**
 * One key: where to get it, where to put it, and whether it works. A pasted key is tried at once. One that
 * is typed waits until the field is left, so that half a key never goes anywhere.
 */
export function KeyField({ id, label = false, quiet = false, onReady }: { id: KeyId; /** Says whose key it is, where nothing around it does. */ label?: boolean; /** Something beside it says already whether it works. */ quiet?: boolean; onReady?: (models: string[]) => void }) {
  const info = keyInfo(id);
  const key = useSettings((s) => s.keys[id] ?? "");
  const onServer = useSettings((s) => s.server?.providers.includes(id) ?? false);
  const state = useChecks((s) => s[id]);
  const [shown, setShown] = useState(false);
  const field = useId();
  const pasted = useRef(false);
  const tried = useRef<string | null>(null);
  const ready = useRef(onReady);
  useEffect(() => { ready.current = onReady; });

  const run = async () => {
    const value = useSettings.getState().keys[id] ?? "";
    if (!value && !onServer) return;
    tried.current = value;
    const models = await check(id);
    if (models) ready.current?.(models);
  };
  // A key from last time is tried once, so that the page says what works.
  useEffect(() => {
    if (!key && !onServer) return;
    const known = useChecks.getState()[id];
    tried.current = key;
    if (!known) void check(id);
    // Only when it appears. Typing is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, onServer]);

  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-baseline gap-2">
        <label htmlFor={field} className={label ? "text-foreground" : "sr-only"}>{info.name} key</label>
        {info.keyUrl ? <a href={info.keyUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 rounded-sm text-xs text-value outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">Get a key<ExternalLink className="size-3" aria-hidden="true" /><span className="sr-only"> from {info.name}</span></a> : null}
      </div>
      <div className="flex gap-1.5">
        <div className="relative min-w-0 flex-1">
          <Input
            id={field}
            type={shown ? "text" : "password"}
            value={key}
            placeholder={onServer ? "Using the key on this server" : `Paste your ${info.name} key`}
            // Password managers would otherwise offer to save an API key as a login.
            autoComplete="off"
            data-1p-ignore
            data-lpignore="true"
            spellCheck={false}
            onPaste={() => { pasted.current = true; }}
            onChange={(event) => {
              setKey(id, event.target.value.trim());
              forget(id);
              if (pasted.current) { pasted.current = false; void run(); }
            }}
            onBlur={() => { if ((useSettings.getState().keys[id] ?? "") !== (tried.current ?? "")) void run(); }}
            onKeyDown={(event) => event.key === "Enter" && void run()}
            className="pr-8 font-mono text-xs"
          />
          <IconButton label={shown ? "Hide key" : "Show key"} size="icon-xs" className="absolute top-1/2 right-1 size-6 -translate-y-1/2" onClick={() => setShown(!shown)}>{shown ? <EyeOff /> : <Eye />}</IconButton>
        </div>
        {key ? <Button variant="ghost" size="sm" onClick={() => { setKey(id, ""); forget(id); tried.current = ""; }}>Forget</Button> : null}
      </div>
      {quiet ? null : <p role="status" className="mt-1.5 min-h-4 text-xs text-pretty">
        {state?.state === "checking" ? <span className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" aria-hidden="true" />Trying the key</span> : null}
        {state?.state === "ok" ? <span className="flex items-center gap-1.5 text-[#5fd38d]"><Check className="size-3.5 shrink-0" aria-hidden="true" />{state.message}</span> : null}
        {state?.state === "failed" ? <span className="flex items-start gap-1.5 text-destructive"><CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />{state.message}</span> : null}
      </p>}
    </div>
  );
}
