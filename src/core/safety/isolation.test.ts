import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockedChannels, isElectrode } from './isolation.ts';
import type { Manifest } from '../protocol/manifest.ts';

const manifest = (kind: Manifest['isolation']['kind']): Manifest => ({
  protocol: 1,
  hub: 'hub-01',
  firmware: '0.2.0',
  isolation: { kind },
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
    {
      id: 1,
      sensor: 'AD8232',
      quantity: 'ecg',
      unit: 'count',
      fs: 250,
      adcBits: 12,
      calibrationId: null,
    },
    {
      id: 2,
      sensor: 'MAX30102',
      quantity: 'ppg-red',
      unit: 'count',
      fs: 100,
      adcBits: 18,
      calibrationId: null,
    },
    {
      id: 3,
      sensor: 'GSR',
      quantity: 'eda',
      unit: 'count',
      fs: 10,
      adcBits: 12,
      calibrationId: null,
    },
  ],
});

test('electrode channels are ECG and EDA; PPG is optical and is not', () => {
  assert.equal(isElectrode('ecg'), true);
  assert.equal(isElectrode('eda'), true);
  assert.equal(isElectrode('ppg-red'), false);
  assert.equal(isElectrode('force'), false);
});

test('over USB, electrode channels need a declared USB isolator (DV-6)', () => {
  assert.deepEqual(blockedChannels(manifest('isolated-usb'), 'usb'), []);
  for (const kind of ['battery', 'none'] as const) {
    const blocked = blockedChannels(manifest(kind), 'usb');
    assert.deepEqual(
      blocked.map((b) => b.channel),
      [1, 3]
    );
    assert.match(
      blocked[0].reason,
      kind === 'none' ? /no isolation from mains/ : /USB isolator/
    );
  }
});

test('over Bluetooth, a battery hub may stream electrodes; a hub declaring none may not', () => {
  assert.deepEqual(blockedChannels(manifest('battery'), 'ble'), []);
  assert.deepEqual(blockedChannels(manifest('isolated-usb'), 'ble'), []);
  const blocked = blockedChannels(manifest('none'), 'ble');
  assert.deepEqual(
    blocked.map((b) => b.channel),
    [1, 3]
  );
  assert.match(blocked[0].reason, /no isolation from mains/);
});
