import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { encodeSamples } from '../src/core/protocol/codec.ts';

// The hub firmware's sources (ESP-IDF, firmware/hub/main), as one string.
const firmwareSource = () =>
  fs
    .readdirSync('firmware/hub/main')
    .filter((f) => /\.[ch]$/.test(f))
    .sort()
    .map((f) => fs.readFileSync(`firmware/hub/main/${f}`, 'utf8'))
    .join('\n');

const hex = (b: Uint8Array) =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

test('the golden vector in docs/protocol.md is what the encoder produces', () => {
  const doc = fs.readFileSync('docs/protocol.md', 'utf8');
  const block = doc.split('### Golden vector')[1]?.split('```')[1];
  assert.ok(block, 'docs/protocol.md has a golden vector block');
  const bytes = encodeSamples({
    channel: 2,
    seq: 7,
    t0Us: 1_000_000,
    samples: [1, -1],
  });
  assert.equal(block.replace(/\s+/g, ''), hex(bytes));
});

test('the firmware uses the documented sync, version, types and CRC', () => {
  const ino = firmwareSource();
  for (const needle of [
    'SYNC0 = 0xA5',
    'SYNC1 = 0x5A',
    'FRAME_VERSION = 1',
    'TYPE_MANIFEST = 0x01',
    'TYPE_SAMPLES = 0x02',
    'TYPE_STATUS = 0x03',
    '0x1021',
    '\\"protocol\\":1',
  ])
    assert.ok(ino.includes(needle), `firmware/hub/main has ${needle}`);
});
