/** Ways on the ground, packed small enough to be kept with a video. */
export interface Point { lng: number; lat: number }

/** Packs a line into letters, five decimals a point, the way routing services write them. */
export function packLine(points: Point[]): string {
  let [text, lastLat, lastLng] = ["", 0, 0];
  const write = (value: number) => {
    let rest = value < 0 ? ~(value << 1) : value << 1;
    while (rest >= 0x20) { text += String.fromCharCode((0x20 | (rest & 0x1f)) + 63); rest >>= 5; }
    text += String.fromCharCode(rest + 63);
  };
  for (const { lng, lat } of points) {
    const [y, x] = [Math.round(lat * 1e5), Math.round(lng * 1e5)];
    write(y - lastLat);
    write(x - lastLng);
    [lastLat, lastLng] = [y, x];
  }
  return text;
}
const unpacked = new Map<string, Point[]>();
export function unpackLine(text: string): Point[] {
  const known = unpacked.get(text);
  if (known) return known;
  const points: Point[] = [];
  let [i, lat, lng] = [0, 0, 0];
  const read = () => {
    let [shift, value, byte] = [0, 0, 0];
    do { byte = text.charCodeAt(i++) - 63; value |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20 && i < text.length);
    return value & 1 ? ~(value >> 1) : value >> 1;
  };
  while (i < text.length) { lat += read(); lng += read(); points.push({ lng: lng / 1e5, lat: lat / 1e5 }); }
  const sound = points.filter((p) => Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 360);
  if (unpacked.size > 60) unpacked.clear();
  unpacked.set(text, sound);
  return sound;
}

const flat = (p: Point, lat: number): [number, number] => [p.lng * Math.cos((lat * Math.PI) / 180), p.lat];
/** Leaves out points that hardly bend the line, until no more than `most` are left. */
export function simplify(points: Point[], most: number): Point[] {
  if (points.length <= most) return points;
  const lat = points[0].lat;
  /** How much each point matters: how far the line would be off without it. */
  const weight = new Float64Array(points.length);
  const work: [number, number, number][] = [[0, points.length - 1, Infinity]];
  while (work.length > 0) {
    const [a, b, above] = work.pop()!;
    if (b - a < 2) continue;
    const [p, q] = [flat(points[a], lat), flat(points[b], lat)];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const long = Math.hypot(dx, dy) || 1e-12;
    let [far, at] = [-1, a + 1];
    for (let i = a + 1; i < b; i++) {
      const r = flat(points[i], lat);
      const off = long < 1e-9 ? Math.hypot(r[0] - p[0], r[1] - p[1]) : Math.abs(dy * (r[0] - p[0]) - dx * (r[1] - p[1])) / long;
      if (off > far) [far, at] = [off, i];
    }
    weight[at] = Math.min(far, above);
    work.push([a, at, weight[at]], [at, b, weight[at]]);
  }
  weight[0] = weight[points.length - 1] = Infinity;
  const least = [...weight].sort((a, b) => b - a)[most - 1];
  return points.filter((_, i) => weight[i] >= least).slice(0, most - 1).concat(points.at(-1)!);
}

/** The same line with points that are evenly far apart, so that something can travel along it at one pace. */
export function evenly(points: Point[], count: number): Point[] {
  if (points.length < 2) return points;
  const lat = points[0].lat;
  const sums = [0];
  for (let i = 1; i < points.length; i++) { const [a, b] = [flat(points[i - 1], lat), flat(points[i], lat)]; sums.push(sums[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const total = sums.at(-1)!;
  if (total === 0) return points;
  let k = 1;
  return Array.from({ length: count }, (_, i) => {
    const want = (total * i) / (count - 1);
    while (k < points.length - 1 && sums[k] < want) k++;
    const share = Math.max(0, Math.min(1, (want - sums[k - 1]) / Math.max(1e-12, sums[k] - sums[k - 1])));
    return { lng: points[k - 1].lng + (points[k].lng - points[k - 1].lng) * share, lat: points[k - 1].lat + (points[k].lat - points[k - 1].lat) * share };
  });
}
