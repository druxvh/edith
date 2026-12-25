import { clamp } from "./time";

/** Shared geometry for anything that sits on a layer: free gaps, neighbours and trims. */

export const MIN_BLOCK_FRAMES = 6;
export type Edge = "start" | "end";

export interface Timed {
  id: string;
  startFrame: number;
  durationInFrames: number;
}
export const endOf = (block: Omit<Timed, "id">) => block.startFrame + block.durationInFrames;
export const byStart = (a: Timed, b: Timed) => a.startFrame - b.startFrame;
export const overlaps = (block: Timed, from: number, to: number) => block.startFrame < to && endOf(block) > from;

/** Free stretches of a layer, ignoring some blocks. */
export function gaps(blocks: Timed[], ignore: ReadonlySet<string> | string | null, total: number): { from: number; to: number }[] {
  const ignored = (id: string) => (typeof ignore === "string" ? ignore === id : (ignore?.has(id) ?? false));
  const free: { from: number; to: number }[] = [];
  let cursor = 0;
  for (const block of [...blocks].sort(byStart)) {
    if (ignored(block.id)) continue;
    if (block.startFrame > cursor) free.push({ from: cursor, to: block.startFrame });
    cursor = Math.max(cursor, endOf(block));
  }
  if (cursor < total) free.push({ from: cursor, to: total });
  return free;
}

/** Closest start to `wanted` where a block of this length fits, jumping over neighbours. */
export function nearestStart(blocks: Timed[], id: string | null, wanted: number, length: number, total: number): number | null {
  const options = gaps(blocks, id, total)
    .filter((gap) => gap.to - gap.from >= length)
    .map((gap) => clamp(wanted, gap.from, gap.to - length));
  if (options.length === 0) return null;
  return options.reduce((best, start) => (Math.abs(start - wanted) < Math.abs(best - wanted) ? start : best));
}

/** Closest place to `wanted` for a new block that may be shortened, but not below `least`. */
export function nearestRoom(blocks: Timed[], wanted: number, length: number, least: number, total: number): { startFrame: number; durationInFrames: number } | null {
  const rooms = gaps(blocks, null, total)
    .filter((gap) => gap.to - gap.from >= least)
    .map((gap) => {
      const startFrame = clamp(Math.round(wanted), gap.from, gap.to - least);
      return { startFrame, durationInFrames: Math.min(length, gap.to - startFrame) };
    });
  if (rooms.length === 0) return null;
  const cost = (room: (typeof rooms)[number]) => Math.abs(room.startFrame - wanted) * 5 + (length - room.durationInFrames);
  return rooms.reduce((best, room) => (cost(room) < cost(best) ? room : best));
}

/** New bounds after dragging one edge to `frame`, stopped by neighbours and a minimum length. */
export function trimBounds(blocks: Timed[], block: Timed, edge: Edge, frame: number, total: number) {
  const others = blocks.filter((b) => b.id !== block.id);
  const end = endOf(block);
  if (edge === "start") {
    const floor = Math.max(0, ...others.filter((b) => b.startFrame < block.startFrame).map(endOf));
    const startFrame = clamp(Math.round(frame), floor, end - MIN_BLOCK_FRAMES);
    return { startFrame, durationInFrames: end - startFrame };
  }
  const ceiling = Math.min(total, ...others.filter((b) => b.startFrame > block.startFrame).map((b) => b.startFrame));
  const nextEnd = clamp(Math.round(frame), block.startFrame + MIN_BLOCK_FRAMES, ceiling);
  return { startFrame: block.startFrame, durationInFrames: nextEnd - block.startFrame };
}

/** Lays blocks out again after the video changed length, dropping what no longer fits. */
function settle<T extends Timed>(blocks: T[], total: number): T[] {
  let cursor = 0;
  return [...blocks].sort(byStart).flatMap((block) => {
    const startFrame = Math.max(block.startFrame, cursor);
    const durationInFrames = Math.min(block.durationInFrames, total - startFrame);
    if (durationInFrames < Math.min(MIN_BLOCK_FRAMES, block.durationInFrames)) return [];
    cursor = startFrame + durationInFrames;
    return [{ ...block, startFrame, durationInFrames }];
  });
}

/** Settles each layer on its own, because only blocks that share a layer can collide. */
export const settleLayers = <T extends Timed & { layer: string }>(blocks: T[], total: number): T[] =>
  [...new Set(blocks.map((b) => b.layer))].flatMap((layer) => settle(blocks.filter((b) => b.layer === layer), total)).sort(byStart);
