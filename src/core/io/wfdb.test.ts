import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeFormat212,
  isBeat,
  parseAnnotations,
  parseHeader,
} from './wfdb.ts';

test('parses a WFDB header: record line and signal lines', () => {
  const header = parseHeader(
    '# a comment\n100 2 360 650000\n100.dat 212 200 11 1024 995 -22131 0 MLII\n100.dat 212 200 11 1024 1011 20052 0 V5\n# 69 M\n'
  );
  assert.deepEqual(header, {
    record: '100',
    fs: 360,
    samples: 650000,
    signals: [
      { file: '100.dat', format: 212, gain: 200, baseline: 1024, name: 'MLII' },
      { file: '100.dat', format: 212, gain: 200, baseline: 1024, name: 'V5' },
    ],
  });
});

test('decodes format 212: two 12-bit samples in three bytes, two signals interleaved', () => {
  // Samples (ch0, ch1) = (1, -1), (2047, -2048).
  const pack = (a: number, b: number) => {
    const ua = a & 0xfff;
    const ub = b & 0xfff;
    return [ua & 0xff, ((ub >> 8) << 4) | (ua >> 8), ub & 0xff];
  };
  const bytes = Uint8Array.from([...pack(1, -1), ...pack(2047, -2048)]);
  const [s0, s1] = decodeFormat212(bytes, 2);
  assert.deepEqual(Array.from(s0), [1, 2047]);
  assert.deepEqual(Array.from(s1), [-1, -2048]);
});

test('parses MIT-format annotations, including SKIP, AUX and the end word', () => {
  const word = (code: number, dt: number) => {
    const w = (code << 10) | dt;
    return [w & 0xff, w >> 8];
  };
  const bytes = Uint8Array.from([
    ...word(1, 18), // N at 18
    ...word(63, 3), // AUX of 3 bytes, padded to 4
    0x28,
    0x4e,
    0x00,
    0x00,
    ...word(5, 300), // V at 318
    ...word(59, 0), // SKIP: next 4 bytes are a 32-bit interval, high word first
    0x01,
    0x00,
    0x00,
    0x00, // 0x0001_0000 = 65536
    ...word(28, 0), // rhythm change (not a beat) at 318 + 65536
    ...word(0, 0), // end
  ]);
  assert.deepEqual(parseAnnotations(bytes), [
    { sample: 18, code: 1 },
    { sample: 318, code: 5 },
    { sample: 318 + 65536, code: 28 },
  ]);
});

test('beat codes are the QRS annotations; rhythm and noise marks are not', () => {
  for (const code of [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 25, 30, 34, 35, 38, 41,
  ])
    assert.equal(isBeat(code), true, `code ${code}`);
  for (const code of [0, 14, 16, 22, 28, 37])
    assert.equal(isBeat(code), false, `code ${code}`);
});
