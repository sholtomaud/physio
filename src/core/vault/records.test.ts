import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMA_VERSION, isoWithOffset, validateRecord } from './records.ts';

const ok = {
  schemaVersion: SCHEMA_VERSION,
  id: '01ARYZ6S410000000000000000',
  kind: 'measure',
  createdAt: '2026-12-09T08:30:00.000+11:00',
  data: { value: 1 },
};

test('isoWithOffset writes local time with its offset', () => {
  const ms = Date.UTC(2026, 11, 8, 21, 30, 0, 5);
  assert.equal(isoWithOffset(ms, 660), '2026-12-09T08:30:00.005+11:00');
  assert.equal(isoWithOffset(ms, -330), '2026-12-08T16:00:00.005-05:30');
  assert.equal(isoWithOffset(ms, 0), '2026-12-08T21:30:00.005Z');
});

test('a record needs a schemaVersion, ULID, kind, offset time and data', () => {
  assert.deepEqual(validateRecord(ok), []);
  assert.deepEqual(validateRecord('x'), ['record: must be an object']);
  const p = validateRecord({
    schemaVersion: 2,
    id: 'not-a-ulid',
    kind: 'thing',
    createdAt: '2026-12-09T08:30:00',
    data: [],
    extra: 1,
  });
  assert.equal(p.length, 6);
});

test('a recording says how to read its samples', () => {
  const rec = {
    ...ok,
    kind: 'recording',
    data: { label: 'ECG', fs: 250, unit: 'mV', samples: 10 },
  };
  assert.deepEqual(validateRecord(rec), []);
  assert.equal(
    validateRecord({ ...rec, data: { fs: 0, samples: 1.5 } }).length,
    4
  );
});
