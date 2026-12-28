/** Colours worked out from other colours, as CSS. */

/** Which way round the wheel violet is. Greens reach it through blue and oranges through pink, so nothing passes through mud. */
function towardViolet(color: string): 1 | -1 {
  const hex = /^#([0-9a-f]{6})/i.exec(color)?.[1];
  if (!hex) return 1;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [top, low] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (top === low) return 1;
  const angle = 60 * (top === r ? ((g - b) / (top - low) + 6) % 6 : top === g ? (b - r) / (top - low) + 2 : (r - g) / (top - low) + 4);
  return angle >= 95 && angle <= 285 ? 1 : -1;
}
/** A colour with its hue moved towards violet, keeping how light and strong it is, so a set belongs together. */
export const hue = (color: string, degrees: number) => (degrees === 0 ? color : `oklch(from ${color} l c calc(h + ${(degrees * towardViolet(color)).toFixed(1)}))`);
/** The colour of the nth thing in a row: someone's own second colour if there is one, and then turns of the first. */
export const nth = (palette: { accent: string; second?: string }, first: string, i: number, spread: number) => (i === 1 && palette.second && first === palette.accent ? palette.second : hue(first, i * spread));
/** `share` of the second colour in the first. */
export const mix = (a: string, b: string, share: number) => `color-mix(in oklab, ${b} ${(Math.min(1, Math.max(0, share)) * 100).toFixed(1)}%, ${a})`;
/** The same colour, light enough to be read on footage or a dark ground. A colour that already is stays as it is. */
export const bright = (color: string, least = 0.74) => `oklch(from ${color} max(l, ${least}) c h)`;
