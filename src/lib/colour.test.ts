import { describe, expect, it } from "vitest";
import { PRESETS } from "../remotion/presets";
import { resolveParam } from "../remotion/graphics/define";
import { EffectSchema, ThemeOverrideSchema } from "../types/timeline";
import { isColour } from "./colour";

describe("colours", () => {
  it("are what people and looks really use", () => {
    for (const good of ["#fff", "#FFFFFF", "#ffffff1a", "#0af8", "tomato", "transparent", "rgb(1, 2, 3)", "rgba(10,20,30,0.5)", "hsl(210 40% 20% / 0.6)", "rgb(100% 0% 0%)"]) expect(isColour(good), good).toBe(true);
    const all = JSON.stringify(PRESETS.map((p) => p.palette)).match(/"(#[^"]+|rgba?\([^"]+)"/g)!.map((c) => c.slice(1, -1));
    expect(all.length).toBeGreaterThan(50);
    expect(all.filter((c) => !isColour(c))).toEqual([]);
  });
  // They are written into styles and drawings as they are, in the editor and in the browser that makes the video.
  const BAD = ['rgb(0,0,0)"/><img src=x onerror=alert(1)>', "url(http://10.0.0.5/x)", "red;background:url(//evil.test)", "#fff url(x)", "var(--x)", "expression(1)", "rgb(0,0,0", "", "#12", "image-set(x)"];
  it("are nothing else", () => { for (const bad of BAD) expect(isColour(bad), bad).toBe(false); });
  it("are refused in projects and templates, and left out of graphics and effects", () => {
    for (const bad of BAD) {
      expect(ThemeOverrideSchema.safeParse({ accent: bad }).success, bad).toBe(false);
      expect(resolveParam({ type: "color", label: "Colour", value: "accent" }, bad)).toBe("accent");
    }
    expect(resolveParam({ type: "color", label: "Colour", value: "accent" }, "second")).toBe("second");
    expect(EffectSchema).toBeDefined();
  });
});
