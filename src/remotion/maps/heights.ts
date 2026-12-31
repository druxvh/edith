import { useEffect, useMemo, useState } from "react";
import { useDelayRender, useRemotionEnvironment } from "remotion";
import { HEIGHTS } from "./style";

/** How high the ground is at a place, so that the camera looks at a summit and not at the rock beneath it. */
const SIZE = 512;
const ZOOM = 11;
const tiles = new Map<string, Promise<Uint8ClampedArray | null>>();

function tile(x: number, y: number): Promise<Uint8ClampedArray | null> {
  const key = `${x}/${y}`;
  const known = tiles.get(key);
  if (known) return known;
  const asked = fetch(HEIGHTS.replace("{z}", String(ZOOM)).replace("{x}", String(x)).replace("{y}", String(y))).then(async (response) => {
    if (!response.ok) return null;
    const picture = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context?.drawImage(picture, 0, 0, SIZE, SIZE);
    return context?.getImageData(0, 0, SIZE, SIZE).data ?? null;
  });
  asked.catch(() => tiles.delete(key));
  tiles.set(key, asked);
  return asked;
}

export async function heightAt({ lng, lat }: { lng: number; lat: number }): Promise<number> {
  const world = 2 ** ZOOM * SIZE;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  const [x, y] = [Math.floor(((lng + 180) / 360) * world), Math.floor((0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * world)];
  const data = await tile(Math.floor(x / SIZE), Math.floor(y / SIZE)).catch(() => null);
  if (!data) return 0;
  const i = ((y % SIZE) * SIZE + (x % SIZE)) * 4;
  return Math.max(-450, Math.min(8900, data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768));
}

/** The heights of some places in metres, all of them 0 until they are known and while they do not matter. */
export function useHeights(places: { lng: number; lat: number }[], matter: boolean): number[] {
  const { isRendering } = useRemotionEnvironment();
  const { delayRender, continueRender } = useDelayRender();
  const key = places.map((p) => `${p.lng.toFixed(4)},${p.lat.toFixed(4)}`).join(";");
  const [known, setKnown] = useState<{ key: string; heights: number[] } | null>(null);
  useEffect(() => {
    if (!matter || !key) return;
    let live = true;
    const handle = isRendering ? delayRender("Heights of places", { timeoutInMilliseconds: 60_000 }) : null;
    const done = () => { if (handle !== null) continueRender(handle); };
    void Promise.all(key.split(";").map((p) => { const [lng, lat] = p.split(",").map(Number); return heightAt({ lng, lat }); })).then((heights) => { if (live) setKnown({ key, heights }); }).finally(done);
    return () => { live = false; done(); };
  }, [key, matter, isRendering, delayRender, continueRender]);
  return useMemo(() => (matter && known?.key === key ? known.heights : key.split(";").map(() => 0)), [matter, known, key]);
}
