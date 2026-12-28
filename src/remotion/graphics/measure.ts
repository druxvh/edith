import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";

/** Where something stands on a page, in the page's own pixels, whatever a camera does to that page. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const same = (a: Box[], b: Box[]) => a.length === b.length && a.every((box, i) => box.x === b[i].x && box.y === b[i].y && box.w === b[i].w && box.h === b[i].h);

/**
 * Finds every element marked `data-spot` inside a page, in order, so a camera can be sent to it.
 * The page has to be the nearest positioned parent of what is marked. `key` names everything the
 * layout depends on. Until the page has been drawn once, and on a server, `guess` stands in.
 *
 * What is marked has to be a box, not plain words in a line, because its size is watched: a
 * typeface or a picture that arrives late moves everything, and says nothing about it.
 */
export function useBoxes(key: string, guess: () => Box[]): [RefObject<HTMLDivElement | null>, Box[]] {
  const page = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<{ key: string; boxes: Box[] } | null>(null);
  useLayoutEffect(() => {
    const spots = [...(page.current?.querySelectorAll<HTMLElement>("[data-spot]") ?? [])];
    const read = () => {
      const boxes = spots.map((spot) => ({ x: spot.offsetLeft, y: spot.offsetTop, w: spot.offsetWidth, h: spot.offsetHeight }));
      setFound((before) => (before?.key === key && same(before.boxes, boxes) ? before : { key, boxes }));
    };
    read();
    // At once, so that an export never takes a picture with new letters in old places.
    const watch = new ResizeObserver(() => flushSync(read));
    spots.forEach((spot) => watch.observe(spot));
    return () => watch.disconnect();
  }, [key]);
  return [page, found?.key === key ? found.boxes : guess()];
}

/** The smallest box around several. */
export function around(boxes: Box[]): Box {
  if (boxes.length === 0) return { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

/** Lays words out roughly, by how wide letters usually are. Good enough to aim at before anything is drawn. */
export function roughBoxes(paragraphs: string[][], { size, width, line, x = 0, y = 0, gap = 0 }: { size: number; width: number; line: number; x?: number; y?: number; gap?: number }): Box[] {
  const boxes: Box[] = [];
  let top = y;
  for (const words of paragraphs) {
    let left = 0;
    for (const word of words) {
      const w = word.length * size * 0.5;
      if (left > 0 && left + w > width) {
        left = 0;
        top += line;
      }
      boxes.push({ x: x + left, y: top, w, h: line });
      left += w + size * 0.27;
    }
    top += line + gap;
  }
  return boxes;
}
