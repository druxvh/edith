/** Repeatable pseudo-random numbers. The same frame must look the same in the preview and in every export. */
export const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const jitter = (n: number): number => hash(n) * 2 - 1;

/** Smooth wandering between -1 and 1. */
export const wander = (t: number, seed = 0): number =>
  (Math.sin(t * 1.3 + seed) + Math.sin(t * 2.17 + seed * 1.7 + 1.1) * 0.6 + Math.sin(t * 3.71 + seed * 2.3 + 2.4) * 0.3) / 1.9;
