import "server-only";

const KEYED = /([?&](?:key|token|access_token|api_key|apikey)=)[^&\s"'`)\]]+/gi;
/** A text as it may be written into a log: without the keys that some addresses carry. */
export const withoutKeys = (text: string): string => text.replace(KEYED, "$1…");

const store = globalThis as typeof globalThis & { __edithQuiet?: boolean };
/**
 * Pictures of the ground are fetched with a person's key in their address, and Remotion prints the whole address of
 * whatever does not load. From here on nothing this server prints contains such a key.
 */
export function keepKeysOutOfTheLog(): void {
  if (store.__edithQuiet) return;
  store.__edithQuiet = true;
  for (const level of ["log", "info", "warn", "error"] as const) {
    const print = console[level].bind(console);
    console[level] = (...said: unknown[]) => print(...said.map((part) => (typeof part === "string" ? withoutKeys(part) : part)));
  }
}
