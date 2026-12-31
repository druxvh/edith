import "server-only";
import { apiError } from "./media";

/**
 * Edith has no accounts, and mostly runs on someone's own computer. There, any website open in the same browser
 * could send it requests as well: to draw videos, to fill the disk, or to spend what the keys on this server cost.
 */

/** Names this server goes by on the internet, from the one who runs it. */
const listed = () => (process.env.EDITH_HOST ?? "").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean);
const nameOf = (host: string) => host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");

/**
 * Whether a server may be called this. A website can point its own name at this computer and then look like it was us,
 * so a name has to be known. This computer, a computer nearby and a bare address cannot be taken over like that.
 */
export const isKnownHost = (host: string): boolean => {
  const name = nameOf(host);
  return /^(localhost|[\w-]+\.localhost|[\w-]+\.local)$/.test(name) || /^\d{1,3}(\.\d{1,3}){3}$/.test(name) || /^\[[0-9a-f:.]+\]$/.test(name) || listed().includes(name);
};

/** What is wrong with where a request comes from, or null when it is one of ours. */
export function strangeness(request: Request): string | null {
  const { headers } = request;
  // Whoever passes requests on may say which name was asked for. That one has to be known as well.
  const hosts = [headers.get("host") ?? new URL(request.url).host, headers.get("x-forwarded-host")?.split(",")[0]].filter((host): host is string => Boolean(host));
  const unknown = hosts.find((host) => !isKnownHost(host));
  if (unknown) return `This server does not know the name “${nameOf(unknown).slice(0, 80)}”. Start it with EDITH_HOST=${nameOf(unknown).slice(0, 80)} to use it there.`;
  const foreign = "This came from another website, so Edith did not do it.";
  const site = headers.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none" ? null : foreign;
  // Browsers leave that out without a safe connection, and still name the page. Programs name nothing, and someone who runs one here is at home already.
  const origin = headers.get("origin");
  if (!origin) return null;
  try {
    const from = new URL(origin).host;
    return hosts.includes(from) || listed().includes(nameOf(from)) ? null : foreign;
  } catch {
    return foreign;
  }
}

/** Every route that does something goes through this one. */
export const own = <Rest extends unknown[]>(handler: (request: Request, ...rest: Rest) => Promise<Response>) => async (request: Request, ...rest: Rest): Promise<Response> => {
  const wrong = strangeness(request);
  return wrong ? apiError(wrong, 403) : handler(request, ...rest);
};

/**
 * This server, as the browser that draws a video reaches it: directly and without encryption, whichever way the
 * request itself came here.
 */
export function here(request: Request): string {
  const { hostname, port } = new URL(request.url);
  return `http://${/^(0\.0\.0\.0|\[::\])$/.test(hostname) ? "localhost" : hostname}:${port || process.env.PORT || 3000}`;
}

/** More than the longest edit there is, and little enough to fit in memory many times over. */
const MOST_BYTES = 64 * 1024 * 1024;

/** The JSON that came with a request. Null when there is none, when it is broken, and when there is far too much of it. */
export async function jsonOf(request: Request): Promise<unknown> {
  if (!request.body || Number(request.headers.get("content-length") ?? 0) > MOST_BYTES) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MOST_BYTES) return null;
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}
