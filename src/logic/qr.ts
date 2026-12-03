/**
 * A QR code encoder (ISO/IEC 18004, model 2): byte mode, error correction level L or M, versions 1 to
 * 40, all eight masks with the standard penalty rules. Pure; the result is a square of booleans (true =
 * dark), without the quiet zone. Written for the invitation link and the answer text; checked in the
 * tests against a fixed reference matrix and a property suite (function patterns, format bits).
 */

export type QrLevel = 'L' | 'M';

export interface QrCode {
  version: number;
  size: number;
  level: QrLevel;
  mask: number;
  /** `modules[y][x]`, true = dark. */
  modules: boolean[][];
}

// Codewords of error correction per block and number of blocks, index = version (0 unused).
const ECC_PER_BLOCK: Record<QrLevel, readonly number[]> = {
  L: [
    -1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30,
    30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
  ],
  M: [
    -1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28,
    28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
  ],
};
const BLOCKS: Record<QrLevel, readonly number[]> = {
  L: [
    -1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14,
    15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25,
  ],
  M: [
    -1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23,
    25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49,
  ],
};
const FORMAT_LEVEL: Record<QrLevel, number> = { L: 1, M: 0 };

/** Modules that carry data and error correction (everything but the function patterns). */
export function rawDataModules(ver: number): number {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const align = Math.floor(ver / 7) + 2;
    result -= (25 * align - 10) * align - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}

/** Data codewords of a version and level. */
export const dataCodewords = (ver: number, level: QrLevel): number =>
  Math.floor(rawDataModules(ver) / 8) -
  (ECC_PER_BLOCK[level][ver] ?? 0) * (BLOCKS[level][ver] ?? 0);

/** Bytes that fit in byte mode. */
export function byteCapacity(ver: number, level: QrLevel): number {
  const header = 4 + (ver <= 9 ? 8 : 16);
  return Math.floor((dataCodewords(ver, level) * 8 - header) / 8);
}

// ── Reed-Solomon over GF(256), polynomial 0x11D ──────────────────────────────────────────────────

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function rsDivisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < result.length; j += 1) {
      result[j] = gfMul(result[j] as number, root);
      if (j + 1 < result.length) result[j] = (result[j] as number) ^ (result[j + 1] as number);
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function rsRemainder(data: readonly number[], divisor: readonly number[]): number[] {
  const result = new Array<number>(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => {
      result[i] = (result[i] as number) ^ gfMul(coef, factor);
    });
  }
  return result;
}

// ── data and error correction ──────────────────────────────────────────────────────────────────────

function dataBytes(bytes: Uint8Array, ver: number, level: QrLevel): number[] {
  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  const capacity = dataCodewords(ver, level) * 8;
  put(0, Math.min(4, capacity - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(pad, 8);
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    out.push(bits.slice(i, i + 8).reduce((acc, bit) => (acc << 1) | bit, 0));
  }
  return out;
}

function interleave(data: readonly number[], ver: number, level: QrLevel): number[] {
  const numBlocks = BLOCKS[level][ver] as number;
  const eccLen = ECC_PER_BLOCK[level][ver] as number;
  const rawCodewords = Math.floor(rawDataModules(ver) / 8);
  const numShort = numBlocks - (rawCodewords % numBlocks);
  const shortLen = Math.floor(rawCodewords / numBlocks);
  const divisor = rsDivisor(eccLen);
  const blocks: number[][] = [];
  for (let i = 0, k = 0; i < numBlocks; i += 1) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, divisor);
    if (i < numShort) dat.push(0);
    blocks.push([...dat, ...ecc]);
  }
  const result: number[] = [];
  for (let i = 0; i < (blocks[0] as number[]).length; i += 1) {
    blocks.forEach((block, j) => {
      if (i !== shortLen - eccLen || j >= numShort) result.push(block[i] as number);
    });
  }
  return result;
}

// ── the matrix ─────────────────────────────────────────────────────────────────────────────────────

/** Centres of the alignment patterns (one axis). */
export function alignmentPositions(ver: number): number[] {
  if (ver === 1) return [];
  const count = Math.floor(ver / 7) + 2;
  const size = ver * 4 + 17;
  const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (count * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < count; pos -= step) result.splice(1, 0, pos);
  return result;
}

const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** The 15 format bits (level and mask, BCH, XOR 0x5412). */
export function formatBits(level: QrLevel, mask: number): number {
  const data = (FORMAT_LEVEL[level] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

/** The 18 version bits (version 7 and up). */
export function versionBits(ver: number): number {
  let rem = ver;
  for (let i = 0; i < 12; i += 1) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (ver << 12) | rem;
}

class Matrix {
  readonly modules: boolean[][];
  readonly fn: boolean[][];
  readonly size: number;
  constructor(size: number) {
    this.size = size;
    this.modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
    this.fn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  }
  set(x: number, y: number, dark: boolean): void {
    (this.modules[y] as boolean[])[x] = dark;
    (this.fn[y] as boolean[])[x] = true;
  }
}

function drawFunctionPatterns(m: Matrix, ver: number, level: QrLevel): void {
  const n = m.size;
  for (let i = 0; i < n; i += 1) {
    m.set(6, i, i % 2 === 0);
    m.set(i, 6, i % 2 === 0);
  }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < n && y >= 0 && y < n) m.set(x, y, dist !== 2 && dist !== 4);
      }
    }
  };
  finder(3, 3);
  finder(n - 4, 3);
  finder(3, n - 4);
  const align = alignmentPositions(ver);
  const last = align.length - 1;
  align.forEach((ay, i) =>
    align.forEach((ax, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          m.set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }),
  );
  drawFormat(m, level, 0);
  if (ver >= 7) {
    const bits = versionBits(ver);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((bits >>> i) & 1) !== 0;
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      m.set(a, b, dark);
      m.set(b, a, dark);
    }
  }
}

function drawFormat(m: Matrix, level: QrLevel, mask: number): void {
  const bits = formatBits(level, mask);
  const bit = (i: number) => ((bits >>> i) & 1) !== 0;
  const n = m.size;
  for (let i = 0; i <= 5; i += 1) m.set(8, i, bit(i));
  m.set(8, 7, bit(6));
  m.set(8, 8, bit(7));
  m.set(7, 8, bit(8));
  for (let i = 9; i < 15; i += 1) m.set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i += 1) m.set(n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i += 1) m.set(8, n - 15 + i, bit(i));
  m.set(8, n - 8, true);
}

function drawCodewords(m: Matrix, data: readonly number[]): void {
  const n = m.size;
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? n - 1 - vert : vert;
        if (!(m.fn[y] as boolean[])[x] && i < data.length * 8) {
          (m.modules[y] as boolean[])[x] =
            (((data[i >>> 3] as number) >>> (7 - (i & 7))) & 1) !== 0;
          i += 1;
        }
      }
    }
  }
}

function applyMask(m: Matrix, mask: number): void {
  const test = MASKS[mask] as (x: number, y: number) => boolean;
  for (let y = 0; y < m.size; y += 1) {
    for (let x = 0; x < m.size; x += 1) {
      if (!(m.fn[y] as boolean[])[x] && test(x, y)) {
        (m.modules[y] as boolean[])[x] = !(m.modules[y] as boolean[])[x];
      }
    }
  }
}

/** The standard penalty (rules 1 to 4: runs, 2×2 blocks, finder-like patterns, dark balance). */
export function penalty(modules: readonly (readonly boolean[])[]): number {
  const n = modules.length;
  const at = (x: number, y: number) => (modules[y] as readonly boolean[])[x] as boolean;
  let score = 0;
  const lines: boolean[][] = [];
  for (let y = 0; y < n; y += 1) lines.push([...(modules[y] as boolean[])]);
  for (let x = 0; x < n; x += 1) lines.push(Array.from({ length: n }, (_, y) => at(x, y)));
  const pattern = [true, false, true, true, true, false, true];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= n; i += 1) {
      if (i < n && line[i] === line[i - 1]) run += 1;
      else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    for (let i = 0; i + 7 <= n; i += 1) {
      if (!pattern.every((p, k) => line[i + k] === p)) continue;
      const light = (from: number, to: number) => {
        for (let k = from; k < to; k += 1) if (k >= 0 && k < n && line[k]) return false;
        return true;
      };
      if (light(i - 4, i)) score += 40;
      if (light(i + 7, i + 11)) score += 40;
    }
  }
  for (let y = 0; y + 1 < n; y += 1) {
    for (let x = 0; x + 1 < n; x += 1) {
      const c = at(x, y);
      if (c === at(x + 1, y) && c === at(x, y + 1) && c === at(x + 1, y + 1)) score += 3;
    }
  }
  let dark = 0;
  for (const row of modules) for (const c of row) if (c) dark += 1;
  const total = n * n;
  score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return score;
}

/**
 * Encodes bytes (a text is taken as UTF-8) in the smallest version that fits. `mask` forces a mask (for
 * tests); else the one with the lowest penalty. Undefined when the data does not fit version 40.
 */
export function encodeQr(
  input: string | Uint8Array,
  level: QrLevel = 'M',
  mask?: number,
): QrCode | undefined {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let ver = 1;
  while (ver <= 40 && bytes.length > byteCapacity(ver, level)) ver += 1;
  if (ver > 40) return undefined;
  const size = ver * 4 + 17;
  const codewords = interleave(dataBytes(bytes, ver, level), ver, level);
  const build = (k: number): Matrix => {
    const m = new Matrix(size);
    drawFunctionPatterns(m, ver, level);
    drawCodewords(m, codewords);
    applyMask(m, k);
    drawFormat(m, level, k);
    return m;
  };
  let best = mask ?? 0;
  if (mask === undefined) {
    let lowest = Infinity;
    for (let k = 0; k < 8; k += 1) {
      const p = penalty(build(k).modules);
      if (p < lowest) {
        lowest = p;
        best = k;
      }
    }
  } else if (!Number.isInteger(mask) || mask < 0 || mask > 7) {
    throw new TypeError('mask must be 0 to 7');
  }
  return { version: ver, size, level, mask: best, modules: build(best).modules };
}

/** An SVG path (one `M…h1v1h-1z` per dark module) for a code drawn with a quiet zone of `border`. */
export function qrPath(code: QrCode, border = 4): string {
  const parts: string[] = [];
  code.modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) parts.push(`M${x + border},${y + border}h1v1h-1z`);
    }),
  );
  return parts.join('');
}
