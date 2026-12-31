import type { KeyId } from "@/lib/ai/providers";
import { hasKey, keyFor, whoDoes } from "@/store/settings-store";

/** Who makes pictures and voices, ready to be sent with a request. Null when there is no key for anyone. */
export function pictureMaker(): { provider: string; model: string; apiKey?: string } | null {
  const who = whoDoes("picture");
  return who && hasKey(who.provider as KeyId) ? { provider: who.provider, model: who.model, apiKey: keyFor(who.provider as KeyId) } : null;
}
export function voiceMaker(): { provider: string; model: string; voice?: string; apiKey?: string } | null {
  const who = whoDoes("speak");
  return who && hasKey(who.provider as KeyId) ? { provider: who.provider, model: who.model, voice: who.voice, apiKey: keyFor(who.provider as KeyId) } : null;
}
