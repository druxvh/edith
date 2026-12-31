import { describe, expect, it } from "vitest";
import { findLean, upOf, wayTowards, type Lean } from "./level";

const [W, H] = [1024, 512];
const RAD = Math.PI / 180;
const rand = (n: number) => { const v = Math.sin(n * 91.17) * 43758.5453; return v - Math.floor(v); };

/** A 360° photo of a made-up street, taken with a camera that leans. The same turn as in the shader of the panorama. */
function photo({ lean, nod }: Lean, world: (way: number, up: number) => number, points = [0, 1, 2, 3, 4, 5, 6, 7, 8]): Float32Array {
  const [ca, sa, cb, sb] = [Math.cos(lean * RAD), Math.sin(lean * RAD), Math.cos(nod * RAD), Math.sin(nod * RAD)];
  // Each pixel is the mean of several points, as it is in a camera.
  return Float32Array.from({ length: W * H }, (_, i) => points.reduce((sum, k) => sum + point(i, (k % 3) / 3 + 1 / 6, Math.floor(k / 3) / 3 + 1 / 6), 0) / points.length);
  function point(i: number, dx: number, dy: number): number {
    const [way, up] = [((i % W) + dx) / W * 2 * Math.PI - Math.PI, (0.5 - (Math.floor(i / W) + dy) / H) * Math.PI];
    const [x, y, z] = [Math.cos(up) * Math.sin(way), Math.sin(up), -Math.cos(up) * Math.cos(way)];
    // From the photo back to the street: first the nod is undone, then the lean.
    const [y1, z1] = [y * cb + z * sb, -y * sb + z * cb];
    const [x2, y2] = [x * ca - y1 * sa, x * sa + y1 * ca];
    return world(Math.atan2(x2, -z1), Math.asin(Math.max(-1, Math.min(1, y2))));
  }
}
const street = (way: number, up: number) => {
  const cell = Math.floor((way / Math.PI + 1) * 23);
  const roof = 0.15 + rand(cell) * 0.7;
  if (up < -0.25) return 90 + 40 * rand(Math.floor(way * 40) + Math.floor(up * 40) * 131);
  if (up > roof) return 225;
  const window = Math.floor((way / Math.PI + 1) * 23 * 5) % 2 === 0 && Math.floor(up * 24) % 2 === 0;
  return 40 + rand(cell + 7) * 120 + (window ? 60 : 0);
};
/** Waves in every direction, so that no edge is more likely to stand up than to lie down. */
const waves = Array.from({ length: 24 }, (_, i) => { const [z, a, f] = [rand(i) * 2 - 1, rand(i + 100) * 2 * Math.PI, 18 + rand(i + 200) * 30]; const r = Math.sqrt(1 - z * z); return [r * Math.cos(a) * f, z * f, r * Math.sin(a) * f, rand(i + 300) * 6.28]; });
const leaves = (way: number, up: number) => { const d = [Math.cos(up) * Math.sin(way), Math.sin(up), -Math.cos(up) * Math.cos(way)]; return 128 + waves.reduce((sum, [a, b, c, p]) => sum + Math.sin(a * d[0] + b * d[1] + c * d[2] + p), 0) * 30; };

describe("levelling a 360° photo", () => {
  it.each([[0, 0], [14, 0], [0, -11], [-9, 6.5], [21, -17]])("finds that it leans by %d and %d", (lean, nod) => {
    const found = findLean(photo({ lean, nod }, street), W, H)!;
    expect(Math.abs(found.lean - lean)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(found.nod - nod)).toBeLessThanOrEqual(0.5);
  });
  it("says nothing when nothing stands upright", () => {
    expect(findLean(photo({ lean: 12, nod: 5 }, leaves, [4]), W, H)).toBeNull();
    expect(findLean(new Float32Array(W * H).fill(120), W, H)).toBeNull();
  });
  it("knows which way up is", () => {
    expect(upOf({ lean: 0, nod: 0 })[1]).toBe(1);
    expect(upOf({ lean: 90, nod: 0 })[0]).toBeCloseTo(1, 6);
  });
});

it("knows which way to look to see a place", () => {
  const eiffel = { lng: 2.2945, lat: 48.8584 };
  expect(wayTowards({ lng: 2.2945, lat: 48.85 }, eiffel)).toBeCloseTo(0, 1);
  expect(wayTowards({ lng: 2.28, lat: 48.8584 }, eiffel)).toBeCloseTo(90, 0);
  expect(wayTowards({ lng: 2.31, lat: 48.8584 }, eiffel)).toBeCloseTo(270, 0);
});
