import { writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { MOTION_GRAPHICS } from "../../remotion/graphics";
import type { Field, GraphicDef } from "../../remotion/graphics/define";
import { CATALOGUE } from "./catalogue";

const round = (n: number) => Number(n.toFixed(2));
function written(name: string, spec: Field): string {
  switch (spec.type) {
    case "number":
      return `${name} ${round(spec.min)}..${round(spec.max)}`;
    case "choice":
      return `${name} ${spec.options.map(([id]) => id).join("|")}`;
    case "toggle":
      return `${name} true|false`;
    case "list":
      return `${name} [text, up to ${spec.max}]`;
    case "table":
      return `${name} [{label, value}, up to ${spec.max}]`;
    case "color":
      return `${name} colour`;
    case "icon":
      return `${name} icon`;
    case "stops":
      return `${name} [{name, note, lng, lat, zoom, pitch, bearing, hold, travel}, up to ${spec.max}]`;
    case "image":
    case "panorama":
    case "pictures":
      return "";
    default:
      return name;
  }
}
const lineFor = (kind: string, def: GraphicDef) => `${kind} (${def.layout}): ${Object.entries(def.fields).map(([name, spec]) => written(name, spec)).filter(Boolean).join(", ")}`;
/** Pictures have to be chosen by a person, and a backdrop is seldom what anyone means. */
const askedFor = ([kind, def]: [string, GraphicDef]) => def.category !== "Pictures" && !kind.startsWith("backdrop_");

it("lists every graphic a model may ask for, as it is now", () => {
  const now = Object.entries(MOTION_GRAPHICS).filter(askedFor).map(([kind, def]) => lineFor(kind, def));
  // The library cannot be loaded on the server, so the list is written down. WRITE=1 npx vitest run src/lib/chat/catalogue.test.ts
  if (process.env.WRITE) {
    writeFileSync(new URL("./catalogue.ts", import.meta.url), `/** Every motion graphic with its settings, written by catalogue.test.ts from the library itself. Do not edit by hand. */\nexport const CATALOGUE: readonly string[] = ${JSON.stringify(now, null, 2)};\n`);
    return;
  }
  expect(CATALOGUE).toEqual(now);
});
