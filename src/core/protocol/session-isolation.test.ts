import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDecoder } from './codec.ts';
import { applyEvents, emptySession } from './session.ts';
import { simulateHub } from './simulate.ts';

test('the session drops samples from a channel the isolation guard blocks', () => {
  const events = createDecoder().push(
    simulateHub({ seconds: 1, ecg: true, isolation: 'battery' })
  );
  const state = applyEvents(emptySession('usb'), events, 7);
  assert.deepEqual(
    state.blocked.map((b) => [b.channel, b.dropped > 0]),
    [[1, true]]
  );
  assert.equal(state.channels[1], undefined);
  assert.ok(state.channels[0].samples > 0, 'force still streams');
  const refused = state.quality.filter((q) => q.type === 'isolation');
  assert.equal(refused.length, 1, 'recorded once, not per block');
  assert.equal(refused[0].channel, 1);
});

test('with a declared USB isolator the ECG channel streams', () => {
  const events = createDecoder().push(
    simulateHub({ seconds: 1, ecg: true, isolation: 'isolated-usb' })
  );
  const state = applyEvents(emptySession('usb'), events, 7);
  assert.deepEqual(state.blocked, []);
  assert.equal(state.channels[1].samples, 250);
});
