import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateManifest } from './manifest.ts';

const good = {
  protocol: 1,
  hub: 'hub-01',
  firmware: '0.1.0',
  isolation: { kind: 'battery', note: 'Runs from a LiPo; no mains path.' },
  channels: [
    {
      id: 0,
      sensor: 'HX711',
      quantity: 'force',
      unit: 'count',
      fs: 80,
      adcBits: 24,
      calibrationId: null,
    },
  ],
};

test('a well-formed manifest is accepted (DV-2)', () => {
  const result = validateManifest(good);
  assert.deepEqual(result.problems, []);
  assert.equal(result.manifest?.channels[0].fs, 80);
});

test('manifest problems are listed, not thrown (DV-2)', () => {
  const bad = {
    ...good,
    protocol: 2,
    isolation: { kind: 'mains' },
    channels: [
      { ...good.channels[0], fs: 0 },
      { ...good.channels[0], adcBits: 40 },
    ],
  };
  const { manifest, problems } = validateManifest(bad);
  assert.equal(manifest, undefined);
  assert.deepEqual(problems, [
    'protocol: expected 1, got 2',
    'isolation.kind: must be one of battery, isolated-usb, none',
    'channels[0].fs: must be a positive number',
    'channels[1].id: duplicate channel id 0',
    'channels[1].adcBits: must be an integer from 1 to 32',
  ]);
  assert.deepEqual(validateManifest('nope').problems, [
    'manifest: must be an object',
  ]);
});
