/** How far a 360° photo leans, in degrees: to one side, and to the front. */
export interface Lean { lean: number; nod: number }

type Vector = [number, number, number];
const RAD = Math.PI / 180;
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vector): Vector => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** Which way up is in a photo that leans. The middle of the photo is ahead, at minus z. */
export const upOf = ({ lean, nod }: Lean): Vector => [Math.sin(lean * RAD), Math.cos(lean * RAD) * Math.cos(nod * RAD), Math.cos(lean * RAD) * Math.sin(nod * RAD)];
const leanOf = (up: Vector): Lean => ({ lean: Math.asin(Math.max(-1, Math.min(1, up[0]))) / RAD, nod: Math.atan2(up[2], up[1]) / RAD });

/** A softer picture. Single pixels only know up, down and sideways, and would say that everything stands straight. */
function soften(grey: ArrayLike<number>, width: number, height: number): Float32Array {
  const weights = [0.06, 0.24, 0.4, 0.24, 0.06];
  const [across, out] = [new Float32Array(width * height), new Float32Array(width * height)];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { let sum = 0; for (let k = -2; k <= 2; k++) sum += weights[k + 2] * grey[y * width + ((x + k + width) % width)]; across[y * width + x] = sum; }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { let sum = 0; for (let k = -2; k <= 2; k++) sum += weights[k + 2] * across[Math.max(0, Math.min(height - 1, y + k)) * width + x]; out[y * width + x] = sum; }
  return out;
}

/** A straight edge in the photo: the plane it lies in with the camera, its two ends, and how long it is, in degrees. */
interface Line { plane: Vector; ends: [Vector, Vector]; long: number }

/** Straight edges that stand more than they lie. Each is a patch of pixels in which the brightness changes in one direction. */
function linesOf(grey: Float32Array, width: number, height: number): Line[] {
  const [size, turn] = [new Float32Array(width * height), new Float32Array(width * height)];
  const [top, bottom] = [Math.round(height * 0.12), Math.round(height * 0.72)];
  const strong: number[] = [];
  for (let y = top; y < bottom; y++) {
    const narrow = Math.cos((0.5 - (y + 0.5) / height) * Math.PI);
    for (let x = 0; x < width; x++) {
      const [l, r] = [(x + width - 1) % width, (x + 1) % width];
      const at = (cx: number, dy: number) => grey[(y + dy) * width + cx];
      const gx = (at(r, -1) + 2 * at(r, 0) + at(r, 1) - at(l, -1) - 2 * at(l, 0) - at(l, 1)) / narrow;
      const gy = at(l, -1) + 2 * at(x, -1) + at(r, -1) - at(l, 1) - 2 * at(x, 1) - at(r, 1);
      const i = y * width + x;
      size[i] = Math.hypot(gx, gy);
      turn[i] = Math.atan2(gy, gx);
      if (size[i] > 34 && Math.abs(gx) > size[i] * 0.6) strong.push(i);
    }
  }
  strong.sort((a, b) => size[b] - size[a]);
  const taken = new Uint8Array(width * height);
  const way = (i: number): Vector => { const [a, u] = [(((i % width) + 0.5) / width - 0.5) * 2 * Math.PI, (0.5 - (Math.floor(i / width) + 0.5) / height) * Math.PI]; return [Math.cos(u) * Math.sin(a), Math.sin(u), -Math.cos(u) * Math.cos(a)]; };
  const lines: Line[] = [];
  for (const first of strong) {
    if (taken[first]) continue;
    taken[first] = 1;
    const patch = [first];
    let [c, s] = [Math.cos(turn[first]), Math.sin(turn[first])];
    for (let k = 0; k < patch.length && patch.length < 900; k++) {
      const [px, py] = [patch[k] % width, Math.floor(patch[k] / width)];
      const facing = Math.atan2(s, c);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const y = py + dy;
        if (y < top || y >= bottom) continue;
        const i = y * width + ((px + dx + width) % width);
        if (taken[i] || size[i] < 22) continue;
        const off = Math.abs(((turn[i] - facing + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
        if (off > 0.32) continue;
        taken[i] = 1;
        patch.push(i);
        c += Math.cos(turn[i]);
        s += Math.sin(turn[i]);
      }
    }
    if (patch.length < 14) continue;
    // Laid flat round its middle, a straight edge is a long thin cloud of points.
    const points = patch.map(way);
    const middle = unit(points.reduce<Vector>((m, p) => [m[0] + p[0], m[1] + p[1], m[2] + p[2]], [0, 0, 0]));
    const right = unit(cross([0, 1, 0], middle));
    const over = cross(middle, right);
    let [xx, xy, yy, mx, my] = [0, 0, 0, 0, 0];
    const flat = points.map((p): [number, number] => { const d = dot(p, middle); return [dot(p, right) / d, dot(p, over) / d]; });
    for (const [x, y] of flat) { mx += x / flat.length; my += y / flat.length; }
    for (const [x, y] of flat) { xx += (x - mx) ** 2; xy += (x - mx) * (y - my); yy += (y - my) ** 2; }
    const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
    const [ax, ay] = [Math.cos(angle), Math.sin(angle)];
    let [low, high, thick] = [Infinity, -Infinity, 0];
    for (const [x, y] of flat) { const along = (x - mx) * ax + (y - my) * ay; low = Math.min(low, along); high = Math.max(high, along); thick += ((x - mx) * ay - (y - my) * ax) ** 2; }
    const long = (Math.atan(high) - Math.atan(low)) / RAD;
    if (long < 2.6 || Math.sqrt(thick / flat.length) / RAD > Math.max(0.42, long * 0.045)) continue;
    const end = (along: number): Vector => { const [x, y] = [mx + ax * along, my + ay * along]; return unit([middle[0] + right[0] * x + over[0] * y, middle[1] + right[1] * x + over[1] * y, middle[2] + right[2] * x + over[2] * y]); };
    const ends: Line["ends"] = [end(low), end(high)];
    lines.push({ plane: unit(cross(ends[0], ends[1])), ends, long });
  }
  return lines.sort((a, b) => b.long - a.long).slice(0, 700);
}

/** Photos lean by less than this. Whatever claims more is not what stands upright. */
const MOST = 40;
/** How exactly a line has to point somewhere to count, as a sine. Short ones know their own direction less well. */
const slack = (long: number) => 0.016 + 0.05 / Math.max(2.6, long);

/** The direction that is least in all of these planes, begun from one that is near. */
function common(planes: { plane: Vector; weight: number }[], near: Vector): Vector {
  const m = [0, 0, 0, 0, 0, 0];
  for (const { plane: [x, y, z], weight: w } of planes) { m[0] += w * x * x; m[1] += w * x * y; m[2] += w * x * z; m[3] += w * y * y; m[4] += w * y * z; m[5] += w * z * z; }
  const whole = m[0] + m[3] + m[5];
  let at = near;
  for (let i = 0; i < 80 && whole > 0; i++) at = unit([whole * at[0] - m[0] * at[0] - m[1] * at[1] - m[2] * at[2], whole * at[1] - m[1] * at[0] - m[3] * at[1] - m[4] * at[2], whole * at[2] - m[2] * at[0] - m[4] * at[1] - m[5] * at[2]]);
  return at;
}

/** Directions along the ground that many lines share: streets, kerbs and walls run to the same point on the horizon. */
function streetsOf(lines: Line[]): { way: Vector; weight: number }[] {
  const weigh = (way: Vector) => { let sum = 0; for (const line of lines) if (Math.abs(dot(line.plane, way)) < slack(line.long)) sum += Math.min(40, line.long); return sum; };
  const main = lines.slice(0, 110);
  const all: { way: Vector; weight: number }[] = [];
  for (let i = 0; i < main.length; i++) for (let j = i + 1; j < main.length; j++) {
    const meet = cross(main[i].plane, main[j].plane);
    if (Math.hypot(...meet) < 0.16) continue;
    const way = unit(meet);
    if (Math.abs(way[1]) < Math.sin(MOST * RAD)) all.push({ way, weight: weigh(way) });
  }
  all.sort((a, b) => b.weight - a.weight);
  const found: { way: Vector; weight: number }[] = [];
  for (const one of all) {
    if (found.length === 10) break;
    if (found.every(({ way }) => Math.abs(dot(way, one.way)) < Math.cos(4 * RAD))) {
      const way = common(lines.filter((l) => Math.abs(dot(l.plane, one.way)) < slack(l.long)).map((l) => ({ plane: l.plane, weight: Math.min(40, l.long) ** 2 })), one.way);
      const weight = weigh(way);
      found.push(weight >= one.weight * 0.95 ? { way, weight } : one);
    }
  }
  return found;
}

/**
 * Finds which way is up in a 360° photo, by two things people build: walls, posts and trunks that stand upright, and
 * streets, which are level. Seen from the camera, each straight edge lies in a plane that has its direction in it, so
 * the direction that many of those planes share is where all of those edges point.
 * Lines on the ground can look upright too, but they never rise above the horizon.
 * Takes grey levels of a whole round, twice as wide as it is tall. Null when there is too little to go by.
 */
export function findLean(photo: ArrayLike<number>, width: number, height: number): Lean | null {
  const lines = linesOf(soften(photo, width, height), width, height);
  if (lines.length < 8) return null;
  const streets = streetsOf(lines);
  const upright = (line: Line, up: Vector) => Math.abs(dot(line.plane, up)) < slack(line.long) && Math.max(dot(line.ends[0], up), dot(line.ends[1], up)) > 0.02;
  const standing = (up: Vector) => { let sum = 0; for (const line of lines) if (upright(line, up)) sum += Math.min(25, line.long); return sum; };
  /** The street that is level when this is up, if one is. */
  const level = (up: Vector) => streets.reduce<{ way: Vector; weight: number } | null>((best, street) => (Math.abs(dot(street.way, up)) < 0.03 && street.weight > (best?.weight ?? 0) ? street : best), null);
  /** Cameras are held roughly straight, so that a small lean needs less to be believed than a large one. */
  const belief = (up: Vector) => Math.exp(-((Math.acos(Math.min(1, up[1])) / RAD / 30) ** 2));

  let [found, high, sum, tried]: [Vector, number, number, number] = [[0, 1, 0], 0, 0, 0];
  const consider = (up: Vector) => {
    if (up[1] < Math.cos(MOST * RAD)) return;
    const plain = standing(up) + (level(up)?.weight ?? 0) * 0.6;
    sum += plain;
    tried += 1;
    if (plain * belief(up) > high) [found, high] = [up, plain * belief(up)];
  };
  consider([0, 1, 0]);
  const main = lines.slice(0, 150);
  for (let i = 0; i < main.length; i++) for (let j = i + 1; j < main.length; j++) {
    const meet = cross(main[i].plane, main[j].plane);
    // Two edges on the same side only say how much the photo leans along with them.
    if (Math.hypot(...meet) >= 0.3) consider(unit(meet[1] < 0 ? [-meet[0], -meet[1], -meet[2]] : meet));
  }
  // Square to each street, whatever stands upright beside it says how far the photo leans across it.
  for (const { way } of streets) {
    const over = unit([-way[0] * way[1], 1 - way[1] * way[1], -way[2] * way[1]]);
    const side = cross(way, over);
    for (let turn = -MOST; turn <= MOST; turn += 0.5) { const [c, s] = [Math.cos(turn * RAD), Math.sin(turn * RAD)]; consider([over[0] * c + side[0] * s, over[1] * c + side[1] * s, over[2] * c + side[2] * s]); }
  }
  const total = (up: Vector) => standing(up) + (level(up)?.weight ?? 0) * 0.6;
  // Leaves and stones have edges in every direction. What people build has to stand out from them.
  if (tried < 12 || standing(found) < 24 || total(found) < (sum / tried) * 1.6) return null;

  for (let i = 0; i < 3; i++) {
    const street = level(found);
    const up = common([...lines.filter((l) => upright(l, found)).map((l) => ({ plane: l.plane, weight: Math.min(25, l.long) ** 2 })), ...(street ? [{ plane: street.way, weight: street.weight * 12 }] : [])], found);
    if (total(up) >= total(found) * 0.92) found = up;
  }
  const { lean, nod } = leanOf(found);
  const tidy = (value: number) => Math.round(value * 2) / 2 + 0;
  return { lean: tidy(lean), nod: tidy(nod) };
}

/** Which way to look from one place to see another, in degrees from north. */
export function wayTowards(from: { lng: number; lat: number }, to: { lng: number; lat: number }): number {
  const [a, b, d] = [from.lat * RAD, to.lat * RAD, (to.lng - from.lng) * RAD];
  return ((Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d)) / RAD) + 360) % 360;
}
