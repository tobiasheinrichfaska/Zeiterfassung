import { createHash } from 'node:crypto';
import {
  JITTER_MAX_MS,
  alignmentPositions,
  byteCapacity,
  encodeQr,
  formatBits,
  penalty,
  qrPath,
  versionBits,
  withJitter,
} from '../src/logic/index.ts';

const digest = (rows: boolean[][]) =>
  createHash('sha256')
    .update(rows.map((r) => r.map((b) => (b ? '1' : '0')).join('')).join('\n'))
    .digest('hex');

describe('QR code', () => {
  // Reference matrices made with the Python package `qrcode` (byte mode, the same mask forced),
  // stored as SHA-256 of the rows; each matched module for module.
  const REFERENCE = [
    {
      text: 'hello',
      level: 'M',
      mask: 2,
      version: 1,
      sha: 'f67f2bc632df800dbc2c111f69cd9af3812f0488abf74fb397641a9c00b86c64',
    },
    {
      text: 'hello',
      level: 'L',
      mask: 5,
      version: 1,
      sha: '9ff26b49415bb8225dfbad4e90477bbf6f0aee8f566f65c8a07a7dfd45f10558',
    },
    {
      text: 'abcdefghij'.repeat(5),
      level: 'M',
      mask: 0,
      version: 4,
      sha: '8408d515056d1d5f86f4675ff07f7d16168b0e5a49648b8957fb2095bd86bba9',
    },
    {
      text: `https://example.org/zeit#join=${'aB3_-'.repeat(90)}`,
      level: 'M',
      mask: 3,
      version: 17,
      sha: '65546a42b7ae6bf123ee20e64319e49400d9e3847c653ab56cc55c3d50afd0ed',
    },
    {
      text: 'x'.repeat(300),
      level: 'L',
      mask: 7,
      version: 11,
      sha: '44874a4f4cac40c63df9b231d344abff708ea94b653588a55274007d68a27e12',
    },
  ] as const;

  it.each(REFERENCE)('matches the reference for $version-$level mask $mask', (c) => {
    const code = encodeQr(c.text, c.level, c.mask);
    expect(code?.version).toBe(c.version);
    expect(digest(code!.modules)).toBe(c.sha);
  });

  it('has the known format and version bits and alignment positions', () => {
    expect(formatBits('M', 0)).toBe(0x5412);
    expect(formatBits('L', 0)).toBe(0x77c4);
    expect(versionBits(7)).toBe(0x07c94);
    expect(versionBits(40)).toBe(0x28c69);
    expect(alignmentPositions(1)).toEqual([]);
    expect(alignmentPositions(7)).toEqual([6, 22, 38]);
    expect(alignmentPositions(32)).toEqual([6, 34, 60, 86, 112, 138]);
  });

  it('chooses the smallest version that fits and refuses what version 40 cannot hold', () => {
    const cap = byteCapacity(10, 'M');
    expect(cap).toBe(213);
    expect(encodeQr('a'.repeat(cap), 'M')?.version).toBe(10);
    expect(encodeQr('a'.repeat(cap + 1), 'M')?.version).toBe(11);
    expect(byteCapacity(40, 'M')).toBe(2331);
    expect(encodeQr('a'.repeat(2331), 'M')?.version).toBe(40);
    expect(encodeQr('a'.repeat(2332), 'M')).toBeUndefined();
  });

  it('picks the mask with the lowest penalty and draws a path', () => {
    const auto = encodeQr('Einladung', 'M')!;
    const scores = [0, 1, 2, 3, 4, 5, 6, 7].map((m) =>
      penalty(encodeQr('Einladung', 'M', m)!.modules),
    );
    expect(penalty(auto.modules)).toBe(Math.min(...scores));
    expect(qrPath(auto)).toMatch(/^M\d+,\d+h1v1h-1z/);
    expect(() => encodeQr('x', 'M', 8)).toThrow(TypeError);
  });
});

describe('random spread of the retries', () => {
  const BASE = 15 * 60_000;
  it('adds 0 to 2 minutes', () => {
    expect(JITTER_MAX_MS).toBe(120_000);
    expect(withJitter(BASE, 0)).toBe(BASE);
    expect(withJitter(BASE, 0.5)).toBe(BASE + 60_000);
    expect(withJitter(BASE, 0.9999999)).toBe(BASE + JITTER_MAX_MS - 1);
  });
  it('clamps what lies outside', () => {
    expect(withJitter(BASE, -1)).toBe(BASE);
    expect(withJitter(BASE, 1)).toBe(BASE + JITTER_MAX_MS);
    expect(withJitter(BASE, 7)).toBe(BASE + JITTER_MAX_MS);
    expect(withJitter(BASE, Number.NaN)).toBe(BASE);
  });
});
