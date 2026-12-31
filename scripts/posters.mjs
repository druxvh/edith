// Draws the pictures that stand for maps and 360° views in the library, where drawing the real thing in every
// tile would start a dozen maps at once. Twelve moments of each, side by side, so that a tile can play them.
//   node scripts/posters.mjs [only,these]
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { build } from "esbuild";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "public/library");
const only = (process.argv[2] ?? "").split(",").filter(Boolean);
const [MOMENTS, WIDTH, HEIGHT] = [12, 288, 162];
mkdirSync(out, { recursive: true });

// The list comes from the library itself, so a new one cannot be missed.
const folder = mkdtempSync(path.join(tmpdir(), "edith-posters-"));
const file = path.join(folder, "list.mjs");
await build({ stdin: { contents: `export { MOTION_TEMPLATES } from "./src/lib/library/motion"; export { DRAWN_BY_CARD } from "./src/lib/library/pictures";`, resolveDir: root, loader: "ts" }, bundle: true, platform: "node", format: "esm", outfile: file, jsx: "automatic", logLevel: "error", banner: { js: `import { createRequire } from "node:module"; const require = createRequire(${JSON.stringify(pathToFileURL(path.join(root, "package.json")).href)});` } });
const { MOTION_TEMPLATES, DRAWN_BY_CARD } = await import(pathToFileURL(file).href);
rmSync(folder, { recursive: true, force: true });
const wanted = MOTION_TEMPLATES.filter((t) => t.block.type === "motion" && DRAWN_BY_CARD.has(t.block.props.kind) && (only.length === 0 || only.some((name) => t.id.includes(name))));

const serveUrl = await bundle({ entryPoint: path.join(root, "src/remotion/index.ts"), publicDir: null });
const chromiumOptions = { gl: process.platform === "linux" ? "swangle" : "angle" };
const browser = await openBrowser("chrome", { chromiumOptions });
const base = await selectComposition({ serveUrl, id: "Main", puppeteerInstance: browser, chromiumOptions });
const { project } = base.defaultProps;
for (const template of wanted) {
  const length = Math.round(template.seconds * 30);
  const inputProps = { project: { ...project, activePresetId: "keynote", theme: undefined, durationInFrames: length, aRollSrc: "", aRollSegments: [{ id: "s", startFrame: 0, durationInFrames: length, sourceStartFrame: 0, zoom: 1, focusX: 0.5, focusY: 0.5, still: { color: "#000000" } }], captions: [], transitions: [], audio: [], markers: [], overlays: [{ placement: "center", ...template.block, id: "m", layer: project.layers.find((l) => l.kind === "graphics").id, startFrame: 0, durationInFrames: length }] } };
  const composition = { ...base, durationInFrames: length, props: inputProps };
  const shots = [];
  for (let i = 0; i < MOMENTS; i++) {
    const { buffer } = await renderStill({ serveUrl, composition, inputProps, frame: Math.round((0.05 + (i / (MOMENTS - 1)) * 0.88) * (length - 1)), scale: 0.4, imageFormat: "jpeg", jpegQuality: 92, puppeteerInstance: browser, chromiumOptions, timeoutInMilliseconds: 120_000 });
    shots.push(await sharp(buffer).resize(WIDTH, HEIGHT).toBuffer());
  }
  const name = `${template.id}.jpg`;
  const { size } = await sharp({ create: { width: WIDTH * MOMENTS, height: HEIGHT, channels: 3, background: "#000" } }).composite(shots.map((input, i) => ({ input, left: i * WIDTH, top: 0 }))).jpeg({ quality: 74, mozjpeg: true }).toFile(path.join(out, name));
  console.log(name, `${Math.round(size / 1024)} KB`);
}
await browser.close({ silent: true });
