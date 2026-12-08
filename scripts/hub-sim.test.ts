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
