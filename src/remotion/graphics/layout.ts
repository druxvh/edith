import { graphicDef } from "./index";

export const isCardGraphic = (kind: string): boolean => graphicDef(kind)?.layout === "card";
export const isFillGraphic = (kind: string): boolean => graphicDef(kind)?.layout === "fill";
