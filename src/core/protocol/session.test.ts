import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDecoder, encodeSamples } from './codec.ts';
import { simulateHub } from './simulate.ts';
import { applyEvents, emptySession } from './session.ts';

test('a session takes the manifest, then counts blocks and keeps the latest value (DV-1, DV-2)', () => {
  const events = createDecoder().push(
    simulateHub({ seconds: 1, fs: 10, blockSize: 5 })
  );
  const state = applyEvents(emptySession(), events, 1000);
  assert.equal(state.manifest?.hub, 'simulator');
  assert.deepEqual(state.manifestProblems, []);
  assert.deepEqual(state.channels[0], {
    blocks: 2,
    samples: 10,
    last: 448000,
    lastT0Us: 500_000,
  });
  assert.deepEqual(state.quality, []);
});

test('data-quality events are recorded with the time they arrived (DV-3)', () => {
  const events = createDecoder().push(
    simulateHub({ seconds: 1, fs: 10, blockSize: 2, drop: [1], corrupt: [3] })
  );
  const state = applyEvents(emptySession(), events, 42);
  assert.deepEqual(
    state.quality.map((q) => [q.type, q.atMs]),
    [
      ['gap', 42],
      ['crc', 42],
      ['gap', 42],
    ]
  );
});

test('samples are refused until a valid manifest arrives (DV-2)', () => {
  const early = createDecoder().push(
    encodeSamples({ channel: 0, seq: 0, t0Us: 0, samples: [1] })
  );
  const state = applyEvents(emptySession(), early, 5);
  assert.deepEqual(state.channels, {});
  assert.deepEqual(state.quality, [
    {
      type: 'no-manifest',
      channel: 0,
      detail: 'samples before a valid manifest were dropped',
      atMs: 5,
    },
  ]);
});

test('an invalid manifest is kept as problems and blocks streaming (DV-2)', () => {
  const state = applyEvents(
    emptySession(),
    [{ kind: 'manifest', manifest: { protocol: 1 } }],
    0
  );
  assert.equal(state.manifest, undefined);
  assert.ok(state.manifestProblems.length > 0);
});

test('samples on a channel the manifest does not list are refused (DV-2)', () => {
  const [manifest] = createDecoder().push(simulateHub({ seconds: 0, fs: 10 }));
  const stray = createDecoder().push(
    encodeSamples({ channel: 9, seq: 0, t0Us: 0, samples: [1] })
  );
  const state = applyEvents(emptySession(), [manifest, ...stray], 0);
  assert.deepEqual(state.channels, {});
  assert.equal(state.quality[0].type, 'unknown-channel');
});

test('status messages are kept and the quality log is capped', () => {
  let state = applyEvents(
    emptySession(),
    [{ kind: 'status', message: 'HX711 not ready' }],
    0
  );
  assert.deepEqual(state.status, ['HX711 not ready']);
  const many = Array.from({ length: 600 }, () => ({
    kind: 'quality' as const,
    type: 'resync' as const,
    detail: 'x',
  }));
  state = applyEvents(state, many, 1);
  assert.equal(state.quality.length, 500);
  assert.equal(state.qualityCount, 600);
});
