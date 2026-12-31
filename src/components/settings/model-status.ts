"use client";

import { useEffect } from "react";
import { create } from "zustand";
import type { JobId } from "@/lib/ai/jobs";
import { pickFor } from "@/lib/ai/jobs";
import { isProvider, keyInfo, KEY_IDS, PROVIDERS, type KeyId, type ServerStatus } from "@/lib/ai/providers";
import { checkKey, fetchModels, serverStatus } from "@/lib/client/api";
import { hasKey, useSettings, whoDoes } from "@/store/settings-store";

/** What this server can do by itself. Asked once, and kept with the settings so that everything can take it into account. */
export function useServerStatus(): ServerStatus | null {
  const server = useSettings((s) => s.server);
  useEffect(() => {
    if (useSettings.getState().server) return;
    let live = true;
    serverStatus().then((status) => live && useSettings.setState({ server: status })).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return server;
}

export interface Doer {
  /** Ready to work: someone was found, and there is a key for them. */
  connected: boolean;
  name: string;
  detail: string;
  /** The key that is still missing for the one who was chosen. */
  missing?: KeyId;
}
const isKeyId = (id: string): id is KeyId => (KEY_IDS as readonly string[]).includes(id);

/** Who does a job, in words. */
export function useJob(job: JobId): Doer {
  useServerStatus();
  const state = useSettings();
  const who = whoDoes(job, state);
  if (!who || !who.model) return { connected: false, name: "Built-in rules", detail: "No model connected" };
  const known = pickFor(job, who.provider, who.model);
  const by = isKeyId(who.provider) ? keyInfo(who.provider).name : "This computer";
  if (isKeyId(who.provider) && (!isProvider(who.provider) || PROVIDERS[who.provider].needsKey) && !hasKey(who.provider, state)) return { connected: false, name: known?.name ?? who.model, detail: `Needs your ${by} key`, missing: who.provider };
  const own = isKeyId(who.provider) && Boolean(state.keys[who.provider]);
  return { connected: true, name: known?.name ?? who.model, detail: own || !isProvider(who.provider) ? by : state.server?.providers.includes(who.provider as KeyId) ? `${by}, set up on this server` : by };
}
export const useDirector = (): Doer => useJob("direct");

/* ------------------------------------------------------------------ */
/* Checks                                                              */
/* ------------------------------------------------------------------ */

export type Check = { state: "checking" } | { state: "ok"; message: string; models: string[] } | { state: "failed"; message: string };
/** Whether each key works, for as long as the page is open. */
export const useChecks = create<Partial<Record<KeyId, Check>>>()(() => ({}));
const running = new Map<KeyId, AbortController>();

export function forget(id: KeyId): void {
  running.get(id)?.abort();
  useChecks.setState({ [id]: undefined });
}

/** Asks the provider whether it knows the key, and which models it opens. Returns them, or null when it does not. */
export async function check(id: KeyId): Promise<string[] | null> {
  running.get(id)?.abort();
  const controller = new AbortController();
  running.set(id, controller);
  useChecks.setState({ [id]: { state: "checking" } });
  try {
    const { keys, baseUrls } = useSettings.getState();
    if (isProvider(id)) {
      const models = await fetchModels({ provider: id, apiKey: keys[id] || undefined, baseUrl: baseUrls[id] || undefined }, controller.signal);
      if (controller.signal.aborted) return null;
      const message = models.length > 0 ? `Connected. ${models.length} ${models.length === 1 ? "model" : "models"}.` : id === "ollama" ? "Connected, but no models are installed yet." : "Connected, but it listed no models.";
      useChecks.setState({ [id]: { state: "ok", message, models } });
      return models;
    }
    const message = await checkKey(id, keys[id], controller.signal);
    if (controller.signal.aborted) return null;
    useChecks.setState({ [id]: { state: "ok", message, models: [] } });
    return [];
  } catch (error) {
    if (!controller.signal.aborted) useChecks.setState({ [id]: { state: "failed", message: error instanceof Error ? error.message : "The check failed. Try again." } });
    return null;
  }
}
