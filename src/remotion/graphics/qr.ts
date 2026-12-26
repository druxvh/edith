/**
 * QR codes, worked out from the standard (ISO/IEC 18004): byte mode, error correction level M,
 * versions 1 to 10. That holds links of up to 213 bytes and still reads with 15% of it covered.
 */
const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const EC_PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

/* Arithmetic in the field of 256 elements that the error correction works in. */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  EXP[i + 255] = x;
  LOG[x] = i;
  x = x & 128 ? (x << 1) ^ 0x11d : x << 1;
}
const times = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function errorCorrection(data: number[], count: number): number[] {
  let generator = [1];
  for (let i = 0; i < count; i++) {
    const next = new Array<number>(generator.length + 1).fill(0);
    generator.forEach((g, k) => { next[k] ^= g; next[k + 1] ^= times(g, EXP[i]); });
    generator = next;
  }
  const rest = [...data, ...new Array<number>(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    if (lead !== 0) generator.forEach((g, k) => { rest[i + k] ^= times(g, lead); });
  }
  return rest.slice(data.length);
}

/** The bits of a value followed by its check bits, for the format and version areas. */
function checked(value: number, length: number, generator: number): number {
  let rest = value << length;
  const top = Math.floor(Math.log2(generator));
  for (let bit = Math.floor(Math.log2(rest || 1)); rest >= 1 << top && bit >= top; bit--) if ((rest >> bit) & 1) rest ^= generator << (bit - top);
  return (value << length) | rest;
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** How hard a pattern is to read: long runs, solid squares, false corners, too dark or too light. */
function penalty(grid: boolean[][]): number {
  const size = grid.length;
  let score = 0;
  const lines = [...grid, ...grid.map((_, c) => grid.map((row) => row[c]))];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run += 1;
      else { if (run >= 5) score += run - 2; run = 1; }
    }
    const text = line.map((on) => (on ? "1" : "0")).join("");
    for (const pattern of ["10111010000", "00001011101"]) for (let at = text.indexOf(pattern); at !== -1; at = text.indexOf(pattern, at + 1)) score += 40;
  }
  for (let r = 1; r < size; r++) for (let c = 1; c < size; c++) if (grid[r][c] === grid[r - 1][c] && grid[r][c] === grid[r][c - 1] && grid[r][c] === grid[r - 1][c - 1]) score += 3;
  const dark = grid.flat().filter(Boolean).length / size ** 2;
  return score + Math.floor(Math.abs(dark - 0.5) * 20) * 10;
}

/** The squares of a code, dark ones true, or null when the text is too long for one. */
export function qrMatrix(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)];
  const version = TOTAL.findIndex((total, i) => total - EC_PER_BLOCK[i] * BLOCKS[i] >= bytes.length + (i < 9 ? 2 : 3)) + 1;
  if (version === 0) return null;
  const [total, ec, blocks] = [TOTAL[version - 1], EC_PER_BLOCK[version - 1], BLOCKS[version - 1]];
  const room = total - ec * blocks;

  // What it says: the mode, how many bytes, the bytes, then padding.
  const bits: number[] = [];
  const push = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  push(4, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((byte) => push(byte, 8));
  push(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((sum, bit) => sum * 2 + bit, 0));
  for (let i = 0; data.length < room; i++) data.push(i % 2 === 0 ? 0xec : 0x11);

  // Blocks take turns, so a stain does not wipe out all of one of them.
  const short = Math.floor(room / blocks);
  const long = room % blocks;
  let at = 0;
  const parts = Array.from({ length: blocks }, (_, i) => { const size = short + (i >= blocks - long ? 1 : 0); at += size; return data.slice(at - size, at); });
  const checks = parts.map((part) => errorCorrection(part, ec));
  const stream: number[] = [];
  for (let i = 0; i <= short; i++) for (const part of parts) if (i < part.length) stream.push(part[i]);
  for (let i = 0; i < ec; i++) for (const check of checks) stream.push(check[i]);

  const size = 17 + version * 4;
  const grid = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (r: number, c: number, on: boolean) => { if (r >= 0 && c >= 0 && r < size && c < size) { grid[r][c] = on; fixed[r][c] = true; } };
  for (const [r, c] of [[3, 3], [3, size - 4], [size - 4, 3]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const far = Math.max(Math.abs(x), Math.abs(y)); set(r + y, c + x, far !== 2 && far !== 4); }
  const spots = ALIGN[version - 1];
  for (const r of spots) for (const c of spots) if (!((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6))) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(r + y, c + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const format = (mask: number, to: boolean[][]) => {
    // Level M is 00, so the five bits are just the mask.
    const code = checked(mask, 10, 0x537) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const on = ((code >> i) & 1) === 1;
      const [r1, c1] = i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i];
      const [r2, c2] = i < 8 ? [8, size - 1 - i] : [size - 15 + i, 8];
      to[r1][c1] = on;
      to[r2][c2] = on;
      fixed[r1][c1] = true;
      fixed[r2][c2] = true;
    }
    to[size - 8][8] = true;
    fixed[size - 8][8] = true;
  };
  format(0, grid);
  if (version >= 7) {
    const code = checked(version, 12, 0x1f25);
    for (let i = 0; i < 18; i++) { const on = ((code >> i) & 1) === 1; const [a, b] = [Math.floor(i / 3), size - 11 + (i % 3)]; set(a, b, on); set(b, a, on); }
  }

  // The data snakes upwards and downwards in pairs of columns, from the bottom right.
  let bit = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const up = ((size - 1 - right + (right < 6 ? 1 : 0)) / 2) % 2 === 0;
      const r = up ? size - 1 - i : i;
      for (const c of [right, right - 1]) if (!fixed[r][c]) { grid[r][c] = bit < stream.length * 8 && ((stream[bit >> 3] >> (7 - (bit & 7))) & 1) === 1; bit += 1; }
    }
  }
  const tries = MASKS.map((flips, mask) => { const copy = grid.map((row, r) => row.map((on, c) => (fixed[r][c] ? on : on !== flips(r, c)))); format(mask, copy); return copy; });
  return tries.reduce((best, next) => (penalty(next) < penalty(best) ? next : best));
}
