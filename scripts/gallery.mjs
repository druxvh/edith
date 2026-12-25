// Renders contact-sheet frames of everything in the library, to check it by eye.
//   node scripts/gallery.mjs <outDir> transitions|graphics|looks|motion|captions [preset] [16:9|9:16|1:1|4:5] [only,these]
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { createReadStream, readFileSync, statSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const [out, what = "transitions", preset = "editorial-dark", ratio = "16:9", only = ""] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const file = path.join(root, "public/sample/maya-raw.mp4");
const media = createServer((_, res) => {
  res.setHeader("Content-Length", statSync(file).size);
  createReadStream(file).pipe(res);
});
await new Promise((ready) => media.listen(0, "127.0.0.1", ready));
const aRollSrc = `http://127.0.0.1:${media.address().port}/maya-raw.mp4`;

// Lists come from the schema source, so a new kind can never be missed here.
const schema = readFileSync(path.join(root, "src/types/timeline.ts"), "utf8");
const list = (name) => [...schema.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const`))[1].replace(/\/\/.*/g, "").matchAll(/"([\w-]+)"/g)].map((m) => m[1]);

const serveUrl = await bundle({ entryPoint: path.join(root, "src/remotion/index.ts"), publicDir: null });
const browser = await openBrowser("chrome");
const base = await selectComposition({ serveUrl, id: "Main", puppeteerInstance: browser });
const size = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080], "4:5": [1080, 1350] }[ratio];
const project = { ...base.defaultProps.project, aRollSrc, activePresetId: preset, width: size[0], height: size[1] };
const segment = (i, length = 60, extra = {}) => ({ id: `s${i}`, startFrame: i * length, durationInFrames: length, sourceStartFrame: i * 90 + 30, zoom: 1, focusX: 0.5, focusY: 0.4, ...extra });
const neutral = { look: "none", lookAmount: 1, exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, vignette: 0, grain: 0, blur: 0 };

const shots = [];
if (what === "transitions") {
  const kinds = list("TRANSITION_KINDS");
  const segments = Array.from({ length: kinds.length + 1 }, (_, i) => segment(i, 60, { mirrored: i % 2 === 1, grade: { ...neutral, look: i % 2 ? "sunset" : "cool_steel" } }));
  const p = { ...project, aRollSegments: segments, durationInFrames: segments.length * 60, overlays: [], captions: [], transitions: kinds.map((kind, i) => ({ id: kind, toSegmentId: `s${i + 1}`, durationInFrames: 24, kind })) };
  kinds.forEach((kind, i) => [-6, -1, 5].forEach((d, k) => shots.push([p, (i + 1) * 60 + d, `${String(i).padStart(2, "0")}-${kind}-${k}`])));
}
if (what === "graphics") {
  const samples = JSON.parse(readFileSync(path.join(root, "scripts/gallery-props.json"), "utf8"));
  const p = (overlay) => ({ ...project, aRollSegments: [segment(0, 150)], durationInFrames: 150, captions: [], transitions: [], overlays: [{ id: "x", startFrame: 0, durationInFrames: 150, placement: "right", ...overlay }] });
  samples.forEach((overlay, i) => shots.push([p(overlay), 95, `${String(i).padStart(2, "0")}-${overlay.type}`]));
}
if (what === "looks") {
  const looks = list("LOOKS");
  const segments = looks.map((look, i) => segment(i, 60, { grade: { ...neutral, look, vignette: i % 3 === 2 ? 0.6 : 0, grain: i % 4 === 3 ? 0.7 : 0 } }));
  const p = { ...project, aRollSegments: segments, durationInFrames: looks.length * 60, overlays: [], captions: [], transitions: [] };
  looks.forEach((look, i) => shots.push([p, i * 60 + 30, `${String(i).padStart(2, "0")}-${look}`]));
}
if (what === "motion") {
  const kinds = list("MOTION_KINDS");
  kinds.forEach((kind, i) => {
    const overlay = { id: "x", type: "stat_counter", startFrame: 0, durationInFrames: 120, placement: "right", props: { value: 68, suffix: "%", label: "Of new users" }, motion: { in: { kind, durationInFrames: 20, ease: "ease_out" } } };
    const p = { ...project, aRollSegments: [segment(0, 120)], durationInFrames: 120, captions: [], transitions: [], overlays: [overlay] };
    [3, 8].forEach((f) => shots.push([p, f, `${String(i).padStart(2, "0")}-${kind}-${f}`]));
  });
}
if (what === "captions") {
  const modes = list("CAPTION_MODES");
  const words = "Retention more than doubled in April".split(" ").map((text, i) => ({ text, from: i * 14, to: i * 14 + 13 }));
  modes.forEach((mode, i) => {
    const p = { ...project, aRollSegments: [segment(0, 100)], durationInFrames: 100, overlays: [], transitions: [], captions: [{ id: "c", startFrame: 0, durationInFrames: 100, words }], captionStyle: { mode } };
    shots.push([p, 34, `${i}-${mode}`]);
  });
}

const names = only.split(",").filter(Boolean);
const wanted = names.length > 0 ? shots.filter(([, , name]) => names.some((n) => name.includes(n))) : shots;
const queue = wanted.entries();
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (const [, [p, frame, name]] of queue) {
      const inputProps = { project: p };
      const composition = { ...base, width: size[0], height: size[1], durationInFrames: p.durationInFrames, props: inputProps };
      await renderStill({ serveUrl, composition, inputProps, frame, scale: ratio === "16:9" ? 0.25 : 0.3, imageFormat: "jpeg", puppeteerInstance: browser, output: path.join(out, `${name}.jpg`) });
    }
  }),
);
console.log(`${wanted.length} frames in ${out}`);
await browser.close({ silent: true });
media.close();
