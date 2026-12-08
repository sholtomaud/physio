import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs } from './hub-sim.ts';
import { simulatedEcg, SIM_ECG } from '../src/core/protocol/simulate.ts';

test('hub-sim takes --ecg and --isolation (#15)', () => {
  const opts = parseArgs(['--ecg', '--isolation', 'none']);
  assert.equal(opts.ecg, true);
  assert.equal(opts.isolation, 'none');
  assert.throws(() => parseArgs(['--isolation', 'maybe']), /--isolation/);
});

test('the simulated ECG beats once a second', () => {
  const beats = Array.from({ length: SIM_ECG.fs * 3 }, (_, i) =>
    simulatedEcg(i)
  ).filter((v, i, a) => v === SIM_ECG.rPeak && a[i - 1] !== SIM_ECG.rPeak);
  assert.equal(beats.length, 3);
});
