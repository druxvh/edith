import { expect, it } from "vitest";
import { MOTION_GRAPHICS } from "../../remotion/graphics";
import { PICTURE_PARAMS } from "./pictures";

it("lists every setting that holds a picture", () => {
  const real = Object.entries(MOTION_GRAPHICS).flatMap(([kind, def]) => {
    const keys = Object.keys(def.fields).filter((key) => def.fields[key].type === "image" || def.fields[key].type === "pictures");
    return keys.length > 0 ? [[kind, keys]] : [];
  });
  expect(PICTURE_PARAMS).toEqual(Object.fromEntries(real));
});
