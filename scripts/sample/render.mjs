// Builds public/sample from the generated voice track.
//   node scripts/sample/render.mjs           full clip + poster
//   node scripts/sample/render.mjs --still   poster only, for quick looks
import { bundle } from "@remotion/bundler";
import { ensureBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const out = path.join(root, "public/sample");
await mkdir(out, { recursive: true });
await ensureBrowser();
const serveUrl = await bundle({
  entryPoint: path.join(root, "scripts/sample/presenter.tsx"),
  publicDir: path.join(root, ".data/sample"),
});
const composition = await selectComposition({ serveUrl, id: "Presenter" });
await renderStill({
  serveUrl,
  composition,
  frame: 395,
  imageFormat: "jpeg",
  jpegQuality: 84,
  output: path.join(out, "poster.jpg"),
});
if (!process.argv.includes("--still")) {
  let shown = -1;
  await renderMedia({
    serveUrl,
    composition,
    codec: "h264",
    crf: 25,
    audioCodec: "aac",
    outputLocation: path.join(out, "maya-raw.mp4"),
    onProgress: ({ progress }) => {
      const step = Math.floor(progress * 10);
      if (step !== shown) console.log(`${(shown = step) * 10}%`);
    },
  });
}
