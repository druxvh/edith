import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

/**
 * Next refuses to run a route that reaches a module made for the browser, but only says so when the route is
 * called. This follows the imports of every route and finds out beforehand.
 */
const SRC = path.resolve(import.meta.dirname, "../..");
const routes = (folder: string): string[] => readdirSync(folder).flatMap((name) => { const file = path.join(folder, name); return statSync(file).isDirectory() ? routes(file) : name === "route.ts" ? [file] : []; });
const found = (file: string): string | undefined => ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => file + end).find((f) => { try { return statSync(f).isFile(); } catch { return false; } });

function wayToBrowser(file: string, seen = new Set<string>()): string[] | null {
  if (seen.has(file)) return null;
  seen.add(file);
  const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  if (/^\s*["']use client["']/.test(text)) return null;
  // What is only needed as a type is gone by the time it runs.
  for (const [, what, from] of text.matchAll(/^\s*(?:import|export)\s+(?!type\b)([^"';]*?)\s*(?:from\s*)?["']([^"']+)["']/gm)) {
    if (/^\{\s*(type\s+\w+(\s+as\s+\w+)?\s*,?\s*)+\}$/.test(what.trim())) continue;
    if (["remotion", "react", "react-dom", "@remotion/player"].includes(from)) return [path.relative(SRC, file), from];
    const next = from.startsWith("@/") ? found(path.join(SRC, from.slice(2))) : from.startsWith(".") ? found(path.resolve(path.dirname(file), from)) : undefined;
    const way = next && /\.tsx?$/.test(next) ? wayToBrowser(next, seen) : null;
    if (way) return [path.relative(SRC, file), ...way];
  }
  return null;
}

it.each(routes(path.join(SRC, "app/api")).map((file) => [path.relative(SRC, file), file]))("%s can run on the server", (_name, file) => {
  expect(wayToBrowser(file)).toBeNull();
});
