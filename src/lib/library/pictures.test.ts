import { expect, it } from "vitest";
import { MOTION_GRAPHICS } from "../../remotion/graphics";
import { PICTURE_PARAMS } from "./pictures";

it("lists every setting that holds a picture", () => {
  const real = Object.entries(MOTION_GRAPHICS).flatMap(([kind, def]) => {
    const keys = Object.keys(def.fields).filter((key) => ["image", "pictures", "panorama"].includes(def.fields[key].type));
    return keys.length > 0 ? [[kind, keys]] : [];
  });
  expect(PICTURE_PARAMS).toEqual(Object.fromEntries(real));
});
