import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHeartRateMeasurement, RrCollector } from './heart-rate.ts';

test('8-bit heart rate, no RR', () => {
  assert.deepEqual(parseHeartRateMeasurement(Uint8Array.from([0x00, 72])), {
    bpm: 72,
    contact: 'unsupported',
    rrMs: [],
  });
});

test('16-bit heart rate, contact detected, energy expended and two RR intervals', () => {
  // flags: 16-bit HR (bit 0), contact supported+detected (bits 1-2 = 11),
  // energy expended (bit 3), RR present (bit 4).
  const bytes = Uint8Array.from([
    0b0001_1111,
    0x2c,
    0x01, // 300 bpm (16-bit)
    0x10,
    0x00, // 16 kJ
    0x00,
    0x04, // RR 1024/1024 s = 1000 ms
    0x00,
    0x02, // RR 512/1024 s = 500 ms
  ]);
  assert.deepEqual(parseHeartRateMeasurement(bytes), {
    bpm: 300,
    contact: 'detected',
    energyKj: 16,
    rrMs: [1000, 500],
  });
});

test('contact supported but not detected', () => {
  const m = parseHeartRateMeasurement(Uint8Array.from([0b0000_0100, 60]));
  assert.equal(m.contact, 'not-detected');
});

test('a truncated packet throws rather than inventing values', () => {
  assert.throws(
    () => parseHeartRateMeasurement(Uint8Array.from([0x01, 60])),
    /too short/
  );
  assert.throws(
    () => parseHeartRateMeasurement(Uint8Array.from([0x10, 60, 0x00])),
    /too short/
  );
});

test('RrCollector keeps RR intervals and the time they cover, and flags lost contact', () => {
  const c = new RrCollector();
  c.add({ bpm: 60, contact: 'detected', rrMs: [1000, 1000] });
  c.add({ bpm: 60, contact: 'not-detected', rrMs: [] });
  c.add({ bpm: 60, contact: 'detected', rrMs: [990] });
  assert.deepEqual(c.rrMs, [1000, 1000, 990]);
  assert.equal(c.seconds, 2.99);
  assert.equal(c.contactLost, true);
});
