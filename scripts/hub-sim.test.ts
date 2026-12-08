import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { parseArgs } from './hub-sim.ts';
import { createDecoder } from '../src/core/protocol/codec.ts';

test('hub-sim parses its flags', () => {
  assert.deepEqual(parseArgs(['--seconds', '2', '--drop', '1,3']), {
    seconds: 2,
    fs: 80,
    drop: [1, 3],
    duplicate: undefined,
    corrupt: undefined,
    segments: undefined,
    startSeq: 0,
    startUs: 0,
    manifest: true,
  });
});

test('hub-sim writes a decodable stream to stdout', () => {
  const out = execFileSync(process.execPath, [
    'scripts/hub-sim.ts',
    '--seconds',
    '1',
  ]);
  const events = createDecoder().push(new Uint8Array(out));
  assert.equal(events[0].kind, 'manifest');
  assert.equal(events.length, 11);
});

test('hub-sim parses segments and stream continuation flags', () => {
  const args = parseArgs([
    '--segments',
    '0:2,5.5:1',
    '--start-seq',
    '40',
    '--start-us',
    '2000000',
    '--no-manifest',
  ]);
  assert.deepEqual(args.segments, [
    { kg: 0, seconds: 2 },
    { kg: 5.5, seconds: 1 },
  ]);
  assert.equal(args.startSeq, 40);
  assert.equal(args.startUs, 2_000_000);
  assert.equal(args.manifest, false);
});
