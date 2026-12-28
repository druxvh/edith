import type { CSSProperties } from "react";
import type { Direction, TransitionKind } from "../../types/timeline";
import type { TransitionLook, TransitionParams, TransitionUses } from "./transitions";

/** Transitions from explainers and shows: pictures as cards on a page, bars of colour, and a logo that passes by. */
export type CardKind = Extract<TransitionKind, "card_slide" | "slit" | "open_up" | "bar_wipe" | "mosaic" | "stinger">;

/** Which settings each one has, how its controls are called, and where they start. */
export const CARD_USES: Record<CardKind, TransitionUses> = {
  card_slide: {},
  slit: {},
  open_up: {},
  bar_wipe: {},
  mosaic: {},
  stinger: { image: "Logo" },
};
export const CARD_DIRECTION: Partial<Record<CardKind, Direction>> = {};
/** A colour, or the name of one of the look's own ("accent", "text", "background"). */
export const CARD_COLOR: Partial<Record<CardKind, string>> = {};
export const CARD_COLOR2: Partial<Record<CardKind, string>> = {};
export const CARD_NAMES: Record<CardKind, string> = { card_slide: "Through cards", slit: "Slit", open_up: "Open up", bar_wipe: "Colour bar", mosaic: "Mosaic wave", stinger: "Logo sting" };
/** What the library offers: a name, the kind, its length in frames and settings of its own. */
export const CARD_ROWS: readonly (readonly [name: string, kind: CardKind, frames: number, extra?: Partial<Omit<TransitionParams, "accents" | "width" | "height">>])[] = [
  ["Through cards", "card_slide", 34],
  ["Slit", "slit", 22],
  ["Open up", "open_up", 26],
  ["Colour bar", "bar_wipe", 24],
  ["Mosaic wave", "mosaic", 26],
  ["Logo sting", "stinger", 40],
];

const HIDDEN: CSSProperties = { opacity: 0 };

export function cardLook(kind: CardKind, p: number, params: TransitionParams): TransitionLook {
  const look = (incoming: CSSProperties, outgoing: CSSProperties = {}, extra: Partial<TransitionLook> = {}): TransitionLook => ({ incoming, outgoing, overlays: [], ...extra });
  if (p <= 0) return look(HIDDEN);
  if (p >= 1) return look({}, HIDDEN);
  switch (kind) {
    default:
      return look({ opacity: p }, {}, params.image ? { picture: { src: params.image, style: { opacity: 1 - Math.abs(p * 2 - 1) } } } : {});
  }
}
