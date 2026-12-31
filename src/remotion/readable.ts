/** How light a colour is to the eye, from 0 to 1. Anything but a plain hex colour counts as dark. */
export function lightness(color: string): number {
  const hex = /^#([0-9a-f]{6})/i.exec(color)?.[1];
  if (!hex) return 0;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return r * 0.299 + g * 0.587 + b * 0.114;
}
/** Black or white, whichever can be read on a colour. */
export const readableOn = (color: string) => (lightness(color) > 0.58 ? "#0B0C0F" : "#FFFFFF");
