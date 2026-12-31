import type { Map as LibreMap, MapOptions, StyleSpecification } from "maplibre-gl";
import type { MapCamera, View } from "./camera";

type Library = typeof import("maplibre-gl");
let library: Promise<Library> | undefined;

/** The map library, with its worker. The worker is handed over as code, because servers do not agree on what a .mjs file is. */
export function loadLibrary(): Promise<Library> {
  library ??= (async () => {
    const [found, worker] = await Promise.all([import("maplibre-gl"), fetch(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url))]);
    if (!worker.ok) throw new Error("The map could not be started.");
    found.setWorkerUrl(URL.createObjectURL(new Blob([await worker.text()], { type: "text/javascript" })));
    // A copy each time, because whoever reads it may take it along to another thread.
    found.addProtocol(KEPT, async ({ url }) => ({ data: (await fetchKept(url.slice(KEPT.length + 3))).slice(0) }));
    return found;
  })();
  library.catch(() => { library = undefined; });
  return library;
}

/** Pictures of the Earth at night come with the wish not to be kept by the browser, so every look at them would ask for them again. */
const UNKEPT = /^https:\/\/gibs\.earthdata\.nasa\.gov\//;
const KEPT = "kept";
/** They are from 2016 and never change, so they are kept here for as long as the page is open. The ones used last stay longest. */
const kept = new Map<string, Promise<ArrayBuffer>>();
const MOST_KEPT = 300;
function fetchKept(address: string, options?: RequestInit): Promise<ArrayBuffer> {
  const known = kept.get(address);
  const asked = known ?? fetch(address, options).then((answer) => { if (!answer.ok) throw Object.assign(new Error(`A picture of the ground did not come (${answer.status}).`), { status: answer.status }); return answer.arrayBuffer(); });
  if (!known) asked.catch(() => kept.delete(address));
  kept.delete(address);
  kept.set(address, asked);
  if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!);
  return asked;
}

/** Longest wait for the ground of one frame. After that it is drawn with what has come. */
const PATIENCE_MS = 45_000;
/** Tiles that were fetched ahead of time, by address. The browser keeps them, this only knows that it does. */
const fetched = new Set<string>();
/** Tiles fetched at once, and for one journey at most. Whatever is missing then still comes when the camera is there. */
const [AT_ONCE, MOST] = [12, 360];
/** Longest time the map stays somewhere to load it. */
const VISIT_MS = 7000;
/** The camera has not been moved for this long when somebody has paused. */
const CALM_MS = 450;

/** Fetches tiles in the background, so that the browser has them when the map asks. */
async function fetchTiles(addresses: string[], gone: () => boolean): Promise<void> {
  let next = 0;
  const work = async () => {
    while (next < addresses.length && !gone()) {
      const address = addresses[next++];
      // After whatever the map itself wants right now.
      const options: RequestInit = { priority: "low" };
      await (UNKEPT.test(address) ? fetchKept(address, options) : fetch(address, options).then((answer) => answer.arrayBuffer())).then(() => fetched.add(address)).catch(() => undefined);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
}
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** What a source of tiles tells about itself. */
interface TileSource { type: string; tiles?: string[]; tileSize?: number; minzoom?: number; maxzoom?: number; roundZoom?: boolean; scheme?: string; hasTile?: (tile: ReturnType<LibreMap["coveringTiles"]>[number]) => boolean }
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
  /** True once there is something to see, false when the map was taken away before. */
  readonly ready: Promise<boolean>;
  /** A still picture of the map. It lies in front while the map looks at something else. */
  private still: HTMLCanvasElement | null = null;
  /** When somebody has last moved the camera. */
  private moved = 0;
  /** Counts the journeys it was asked to get ready for. Only the last one matters. */
  private journeys = 0;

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
      transformRequest: (url, type) => ({ url: type === "Tile" && UNKEPT.test(url) ? `${KEPT}://${url}` : url }),
      maxTileCacheZoomLevels: 16, canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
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
    this.moved = performance.now();
    if (!this.map) return;
    this.turnTo(camera);
    // At once, so that the ground is on the same frame as what is drawn over it.
    this.map.redraw();
    this.takeStillAway();
  }

  private takeStillAway(): void {
    if (!this.still) return;
    this.still.remove();
    this.still = null;
    if (this.map) this.map.getCanvas().style.visibility = "";
  }

  private turnTo(camera: MapCamera): void {
    this.asked = camera;
    const { lng, lat, zoom, pitch, bearing, elevation = 0 } = camera;
    this.map?.jumpTo({ center: [lng, lat], zoom, pitch, bearing, elevation });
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

  private idle(ms: number): Promise<boolean> {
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
    let came = await this.idle(PATIENCE_MS);
    for (let attempt = 0; attempt < 3 && this.lost.size > 0 && !this.gone; attempt++) {
      const again = [...this.lost.values()];
      this.lost.clear();
      await wait(700 * 2 ** attempt);
      for (const id of new Set(again.map((one) => one.source))) this.askAgain(id, again.filter((one) => one.source === id));
      came = await this.idle(PATIENCE_MS);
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

  /** Addresses of the tiles that a view is made of. They are worked out without asking for any of them. */
  private tilesFor(camera: MapCamera): string[] {
    const { map } = this;
    if (!map) return [];
    this.turnTo(camera);
    return Object.keys(this.style.sources).flatMap((id) => {
      const source = map.getSource(id) as TileSource | undefined;
      if (!source?.tiles) return [];
      const { tiles, tileSize = 512, minzoom, maxzoom, roundZoom, scheme } = source;
      return map.coveringTiles({ tileSize, minzoom, maxzoom, roundZoom }).filter((tile) => source.hasTile?.(tile) ?? true).map((tile) => tile.canonical.url(tiles, map.getPixelRatio(), scheme));
    });
  }

  /**
   * Loads what a view needs into the map itself, so that it is all there when the camera comes. Nobody sees it go,
   * because a still picture of what it shows now lies in front. False when somebody has moved the camera meanwhile.
   */
  private async visit(camera: MapCamera): Promise<boolean> {
    const { map } = this;
    if (!map) return false;
    if (!this.still) {
      const canvas = map.getCanvas();
      const still = document.createElement("canvas");
      Object.assign(still, { width: canvas.width, height: canvas.height });
      Object.assign(still.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none" });
      still.getContext("2d")?.drawImage(canvas, 0, 0);
      map.getContainer().append(still);
      this.still = still;
      // Space around the Earth is clear, and the place that is visited would shine through it.
      canvas.style.visibility = "hidden";
    }
    this.turnTo(camera);
    map.redraw();
    await this.idle(VISIT_MS);
    return this.still !== null;
  }

  /**
   * Gets the ground ready for what is still to come, `at` seconds into it. The map goes to every place at which the
   * camera is going to stay, and what it only passes is fetched in the background after that. Resolves when it is back.
   */
  async scout(views: View[], at = 0): Promise<void> {
    const journey = ++this.journeys;
    const over = () => this.gone || journey !== this.journeys;
    if (!(await this.ready) || over()) return;
    // First of all what can be seen now.
    await this.idle(VISIT_MS);
    const coming = views.filter((view) => view.due > at);
    const stays = coming.filter((view) => view.matters);
    /** Has the browser fetch what the map has not been to. */
    const fetchRest = (first: View[]) => {
      const list = new Set<string>();
      for (const { camera } of [...first, ...coming.filter((view) => !view.matters)]) for (const address of this.tilesFor(camera)) if (list.size < MOST && !fetched.has(address)) list.add(address);
      this.show(this.camera);
      void fetchTiles([...list], over);
    };
    let interrupted = false;
    for (let i = 0; i < stays.length && !over(); ) {
      if (await this.visit(stays[i].camera)) { i += 1; continue; }
      // It plays, or somebody is looking for a moment. The map goes on with this once they pause.
      if (!interrupted && !over()) fetchRest(stays.slice(i));
      interrupted = true;
      while (!over() && performance.now() - this.moved < CALM_MS) await wait(150);
    }
    if (over()) return;
    this.show(this.camera);
    await this.idle(VISIT_MS);
    if (!interrupted && !over()) fetchRest([]);
  }

  remove(): void {
    this.gone = true;
    this.takeStillAway();
    this.map?.remove();
    this.map = null;
  }
}
