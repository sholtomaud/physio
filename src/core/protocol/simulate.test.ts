import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDecoder } from './codec.ts';
import { validateManifest } from './manifest.ts';
import { simulateHub } from './simulate.ts';

test('the simulator speaks the protocol: manifest first, then sample blocks (#9)', () => {
  const bytes = simulateHub({ seconds: 1, fs: 80, blockSize: 8 });
  const events = createDecoder().push(bytes);
  const [first, ...rest] = events;
  assert.ok(first.kind === 'manifest');
  assert.deepEqual(validateManifest(first.manifest).problems, []);
  assert.equal(rest.length, 10);
  assert.ok(rest.every((e) => e.kind === 'samples'));
  const last = rest[9];
  assert.ok(last.kind === 'samples');
  assert.equal(last.seq, 9);
  assert.equal(last.t0Us, 900_000); // 72 samples at 80 Hz
});

test('the simulator signal is a deterministic force step around a zero offset', () => {
  const a = simulateHub({ seconds: 1, fs: 10, blockSize: 10 });
  const b = simulateHub({ seconds: 1, fs: 10, blockSize: 10 });
  assert.deepEqual(a, b);
  const [, block] = createDecoder().push(a);
  assert.ok(block.kind === 'samples');
  // Unloaded for the first half second, then a 20 kg pull at the default gain.
  assert.deepEqual(
    Array.from(block.samples),
    [8000, 8000, 8000, 8000, 8000, 448000, 448000, 448000, 448000, 448000]
  );
});

test('the simulator can drop, duplicate and corrupt blocks for tests (DV-3)', () => {
  const bytes = simulateHub({
    seconds: 1,
    fs: 10,
    blockSize: 2,
    drop: [1],
    duplicate: [2],
    corrupt: [3],
  });
  const kinds = createDecoder()
    .push(bytes)
    .map((e) => (e.kind === 'quality' ? e.type : e.kind));
  assert.deepEqual(kinds, [
    'manifest',
    'samples',
    'gap',
    'samples',
    'duplicate',
    'crc',
    'gap',
    'samples',
  ]);
});

test('the simulator can play loads in segments and continue a stream', () => {
  const first = simulateHub({
    fs: 10,
    blockSize: 10,
    segments: [
      { kg: 0, seconds: 1 },
      { kg: 5, seconds: 1 },
    ],
  });
  const next = simulateHub({
    fs: 10,
    blockSize: 10,
    segments: [{ kg: 10, seconds: 1 }],
    startSeq: 2,
    startUs: 2_000_000,
    manifest: false,
  });
  const decoder = createDecoder();
  const events = [...decoder.push(first), ...decoder.push(next)];
  const blocks = events.filter((e) => e.kind === 'samples');
  assert.equal(events.length, 4); // manifest + 3 blocks, no gaps
  assert.deepEqual(
    blocks.map((b) => [b.seq, b.t0Us, b.samples[0]]),
    [
      [0, 0, 8000],
      [1, 1_000_000, 118000],
      [2, 2_000_000, 228000],
    ]
  );
});
