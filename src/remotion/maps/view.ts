import type { Map as LibreMap, MapOptions, StyleSpecification } from "maplibre-gl";
import type { MapCamera } from "./camera";

type Library = typeof import("maplibre-gl");
let library: Promise<Library> | undefined;

/** The map library, with its worker. The worker is handed over as code, because servers do not agree on what a .mjs file is. */
export function loadLibrary(): Promise<Library> {
  library ??= (async () => {
    const [found, worker] = await Promise.all([import("maplibre-gl"), fetch(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url))]);
    if (!worker.ok) throw new Error("The map could not be started.");
    found.setWorkerUrl(URL.createObjectURL(new Blob([await worker.text()], { type: "text/javascript" })));
    return found;
  })();
  library.catch(() => { library = undefined; });
  return library;
}

/** Longest wait for the ground of one frame. After that it is drawn with what has come. */
const PATIENCE_MS = 45_000;
/** Tiles that were fetched ahead of time, by address. The browser keeps them, this only knows that it does. */
const fetched = new Set<string>();
/** Tiles fetched at once, and for one journey at most. Whatever is missing then still comes when the camera is there. */
const [AT_ONCE, MOST] = [12, 420];
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface Lost { source: string; tile?: { x: number; y: number; z: number } }

/** One map that shows whatever camera it is given, at once, with nothing moving by itself. */
export class MapView {
  private map: LibreMap | null = null;
  private camera: MapCamera;
  private gone = false;
  /** What did not come for a reason that may pass, such as a busy server: tiles, or all that a source knows about itself. */
  private lost = new Map<string, Lost>();
  /** What was asked for again and again and is not going to come. Asking on every frame would take an hour. */
  private missing = new Set<string>();
  /** The camera of the jump that is under way. */
  private asked: MapCamera;
  /** Told of every tile the map asks for. */
  private heard: ((address: string) => void) | null = null;
  /** True once there is something to see, false when the map was taken away before. */
  readonly ready: Promise<boolean>;

  constructor(box: HTMLElement, private style: StyleSpecification, camera: MapCamera, options: Partial<MapOptions> = {}) {
    this.camera = this.asked = camera;
    this.ready = this.start(box, options);
  }

  private async start(box: HTMLElement, options: Partial<MapOptions>): Promise<boolean> {
    const { Map } = await loadLibrary();
    if (this.gone) return false;
    const { lng, lat, zoom, pitch, bearing } = this.camera;
    const map = new Map({
      container: box, style: this.style, center: [lng, lat], zoom, pitch, bearing,
      interactive: false, attributionControl: false, fadeDuration: 0, maxPitch: 85, minZoom: 0, maxZoom: 22, centerClampedToGround: false,
      transformRequest: (url, type) => { if (type === "Tile") this.heard?.(url); return { url }; },
      maxTileCacheZoomLevels: 10, canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
      // Pins and lines are drawn by the video itself, for the camera that was asked for. The library must not know better,
      // as it does where a flat map is lower than the picture, or where the camera would come close to a mountain.
      ...(!options.interactive && { transformConstrain: (center, zoom) => ({ center, zoom }), transformCameraUpdate: () => ({ zoom: this.asked.zoom, pitch: this.asked.pitch }) }),
      ...options,
    });
    this.map = map;
    map.on("error", (event) => {
      const { error, sourceId, tile } = event as unknown as { error?: { status?: number }; sourceId?: string; tile?: { tileID?: { canonical?: { x: number; y: number; z: number } } } };
      // A tile that does not exist is no loss: there is nothing to see there, or not that close.
      if (!sourceId || error?.status === 404 || error?.status === 204) return;
      const at = tile?.tileID?.canonical;
      const key = at ? `${sourceId}/${at.z}/${at.x}/${at.y}` : sourceId;
      if (!this.missing.has(key)) this.lost.set(key, { source: sourceId, ...(at && { tile: { x: at.x, y: at.y, z: at.z } }) });
    });
    await new Promise<void>((resolve) => { if (map.isStyleLoaded()) resolve(); else { map.once("load", () => resolve()); map.once("error", () => setTimeout(resolve, 1500)); } });
    if (this.gone) return false;
    this.show(this.camera);
    return true;
  }

  get library(): LibreMap | null { return this.map; }

  show(camera: MapCamera): void {
    this.camera = camera;
    this.look(camera);
  }

  private look(camera: MapCamera): void {
    if (!this.map) return;
    this.asked = camera;
    const { lng, lat, zoom, pitch, bearing, elevation = 0 } = camera;
    this.map.jumpTo({ center: [lng, lat], zoom, pitch, bearing, elevation });
    // At once, so that the ground is on the same frame as what is drawn over it.
    this.map.redraw();
  }

  dress(style: StyleSpecification): void {
    if (style === this.style) return;
    this.style = style;
    this.map?.setStyle(style, { diff: true });
  }

  /** How strongly the chosen countries stand out, from 0 to 1. */
  pickOut(strength: number, fill: number): void {
    const { map } = this;
    if (!map?.getLayer("areas")) return;
    map.setPaintProperty("areas", "fill-opacity", strength * fill);
    map.setPaintProperty("areas-edge", "line-opacity", strength);
  }

  private still(ms: number): Promise<boolean> {
    const { map } = this;
    if (!map) return Promise.resolve(false);
    return new Promise((resolve) => {
      const done = (came: boolean) => { clearTimeout(timer); map.off("idle", arrived); resolve(came); };
      const arrived = () => done(true);
      const timer = setTimeout(() => done(false), ms);
      map.once("idle", arrived);
      map.triggerRepaint();
    });
  }

  /** Waits until everything that can be seen has arrived. What got lost on the way is asked for again. */
  async settled(): Promise<{ complete: boolean }> {
    if (!(await this.ready) || !this.map) return { complete: false };
    // Whatever went wrong while the map was starting counts as well.
    let came = await this.still(PATIENCE_MS);
    for (let attempt = 0; attempt < 3 && this.lost.size > 0 && !this.gone; attempt++) {
      const again = [...this.lost.values()];
      this.lost.clear();
      await wait(700 * 2 ** attempt);
      for (const id of new Set(again.map((one) => one.source))) this.askAgain(id, again.filter((one) => one.source === id));
      came = await this.still(PATIENCE_MS);
    }
    for (const key of this.lost.keys()) this.missing.add(key);
    this.lost.clear();
    return { complete: came && this.missing.size === 0 };
  }

  private askAgain(id: string, lost: Lost[]): void {
    const source = this.map?.getSource(id) as { url?: string; setUrl?: (url: string) => unknown } | undefined;
    if (!source || !this.map) return;
    const tiles = lost.flatMap((one) => one.tile ?? []);
    // Without its description a source has no tiles at all, and says that all is well.
    if (tiles.length < lost.length && source.url) source.setUrl?.(source.url);
    // Named one by one: asked for as a whole, a tile that failed only waits for itself.
    if (tiles.length > 0) this.map.refreshTiles(id, tiles);
  }

  /**
   * Fetches the ground of views that are still to come, so that it is there when the camera is. To learn which tiles
   * they need, the map looks at all of them between two frames, where nobody sees it.
   * Resolves once the ground of the views that `matter` has come.
   * While it is `hidden`, something else is playing, so it looks at one view a frame and leaves time for that.
   */
  async scout(matter: MapCamera[], others: MapCamera[], hidden: () => boolean = () => false): Promise<void> {
    if (!(await this.ready) || !this.map) return;
    const list = new Set<string>();
    this.heard = (address) => { if (!fetched.has(address)) list.add(address); };
    let first = 0;
    for (const [i, view] of [...matter, ...others].entries()) {
      if (hidden()) { this.show(this.camera); await new Promise((resolve) => requestAnimationFrame(resolve)); }
      if (this.gone) return;
      if (list.size < MOST) this.look(view);
      if (i === matter.length - 1) first = list.size;
    }
    this.heard = null;
    this.show(this.camera);
    const queue = [...list].slice(0, MOST);
    let [next, left] = [0, first];
    await new Promise<void>((resolve) => {
      if (first === 0) resolve();
      const work = async () => {
        while (next < queue.length && !this.gone) {
          const at = next++;
          await fetch(queue[at]).then((answer) => answer.arrayBuffer()).then(() => fetched.add(queue[at])).catch(() => undefined);
          if (at < first && --left === 0) resolve();
        }
        if (this.gone) resolve();
      };
      for (let i = 0; i < AT_ONCE; i++) void work();
    });
  }

  remove(): void {
    this.gone = true;
    this.map?.remove();
    this.map = null;
  }
}
