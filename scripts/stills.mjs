// Renders check frames of the sample edit for every preset and both aspect ratios.
//   node scripts/stills.mjs <outDir> [preset] [16:9|9:16] [frame,frame,...]
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { createReadStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const [out = ".data/stills", onlyPreset, onlyRatio, frameList] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const serveUrl = await bundle({
  entryPoint: path.join(root, "src/remotion/index.ts"),
  publicDir: path.join(root, "public"),
});
const browser = await openBrowser("chrome");
const base = await selectComposition({ serveUrl, id: "Main", puppeteerInstance: browser });
const { project } = base.defaultProps;
// The renderer needs an absolute URL for the footage, so serve that one file.
const media = createServer((_, res) => createReadStream(path.join(root, "public", project.aRollSrc)).pipe(res));
await new Promise((ready) => media.listen(0, "127.0.0.1", ready));
const aRollSrc = `http://127.0.0.1:${media.address().port}${project.aRollSrc}`;
const presets = ["editorial-dark", "clean-saas-light", "high-energy-creator"].filter((p) => !onlyPreset || p === onlyPreset);
const ratios = ["16:9", "9:16"].filter((r) => !onlyRatio || r === onlyRatio);
const frames = frameList
  ? frameList.split(",").map(Number)
  : project.overlays.map((o) => o.startFrame + Math.round(o.durationInFrames * 0.7));

for (const activePresetId of presets) {
  for (const ratio of ratios) {
    const [width, height] = ratio === "16:9" ? [1920, 1080] : [1080, 1920];
    const inputProps = {
      project: { ...project, width, height, activePresetId, aRollSrc },
    };
    const composition = await selectComposition({ serveUrl, id: "Main", inputProps, puppeteerInstance: browser });
    await Promise.all(
      frames.map((frame) =>
        renderStill({
          serveUrl,
          composition,
          inputProps,
          frame,
          scale: 0.5,
          imageFormat: "jpeg",
          puppeteerInstance: browser,
          output: path.join(out, `${activePresetId}-${ratio.replace(":", "x")}-${String(frame).padStart(4, "0")}.jpg`),
        }),
      ),
    );
  }
}
await browser.close({ silent: true });
media.close();
