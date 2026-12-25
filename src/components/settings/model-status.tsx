"use client";

import { useEffect, useState } from "react";
import { PROVIDERS, type ServerStatus } from "@/lib/ai/providers";
import { serverStatus } from "@/lib/client/api";
import { useSettings } from "@/store/settings-store";

export function useServerStatus(): ServerStatus | null {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  useEffect(() => {
    let live = true;
    serverStatus().then((s) => live && setStatus(s)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return status;
}

/** Who will direct the next edit, in words. */
export function useDirector(): { connected: boolean; name: string; detail: string } {
  const provider = useSettings((s) => s.provider);
  const model = useSettings((s) => (s.provider ? s.models[s.provider] : undefined));
  const status = useServerStatus();
  if (provider && model) return { connected: true, name: model, detail: PROVIDERS[provider].name };
  if (status?.providers.includes("anthropic")) return { connected: true, name: status.defaultModel, detail: "Set up on this server" };
  return { connected: false, name: "Built-in rules", detail: "No model connected" };
}
