import "server-only";

type Dispatcher = object & { constructor: new (options: { headersTimeout: number; bodyTimeout: number }) => object };
let patient: object | null | undefined;

/** The part of Node that carries requests, told not to give up. Null where Node keeps it somewhere else, and then its own limit stays. */
function dispatcher(): object | null {
  if (patient !== undefined) return patient;
  // Newer versions of Node keep an older shape of it as well, which cannot be made anew.
  const own = (globalThis as Record<symbol, unknown>)[Symbol.for("undici.globalDispatcher.2")] ?? (globalThis as Record<symbol, unknown>)[Symbol.for("undici.globalDispatcher.1")];
  try {
    patient = own ? new (own as Dispatcher).constructor({ headersTimeout: 0, bodyTimeout: 0 }) : null;
  } catch {
    patient = null;
  }
  return patient;
}

/**
 * A fetch that waits as long as whoever asks wants to. The usual one hangs up when nothing has come back after five
 * minutes, and a model on a slow computer, or one that listens to hours of talk, can need longer. Ask with a `signal`.
 */
export const patientFetch: typeof globalThis.fetch = (input, init) => {
  const own = dispatcher();
  return fetch(input, own ? ({ ...init, dispatcher: own } as RequestInit) : init);
};
