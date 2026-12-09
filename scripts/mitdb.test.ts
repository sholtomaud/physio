import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkFloors, flutterEpisodes, type RecordResult } from './mitdb.ts';

const config = JSON.parse(
  fs.readFileSync('validation/qrs-floors.json', 'utf8')
);

test('the MIT-BIH check covers all 48 records except the 4 paced ones', () => {
  assert.equal(config.records.length, 44);
  for (const paced of ['102', '104', '107', '217'])
    assert.ok(!config.records.includes(paced));
  assert.equal(new Set(config.records).size, 44);
});

const result = (
  record: string,
  tp: number,
  fn: number,
  fp: number
): RecordResult => ({
  record,
  tp,
  fn,
  fp,
  sensitivity: tp / (tp + fn),
  ppv: tp / (tp + fp),
});

const floors = {
  sensitivity: 0.99,
  ppv: 0.99,
  recordSensitivity: 0.9,
  recordPpv: 0.9,
};

test('checkFloors passes when the totals and every record meet their floors', () => {
  assert.deepEqual(
    checkFloors(
      [result('100', 2000, 5, 5), result('101', 1800, 10, 3)],
      floors
    ),
    []
  );
});

test('checkFloors reports a low total and a single bad record', () => {
  const failures = checkFloors(
    [result('100', 2000, 0, 0), result('105', 2000, 10, 300)],
    floors
  );
  assert.deepEqual(failures, [
    'gross PPV 0.9302 is below the floor 0.99',
    'record 105: PPV 0.8696 is below the floor 0.9',
  ]);
});

test('flutter episodes run from VFON to VFOFF, or to the end of the record', () => {
  const annotations = [
    { sample: 10, code: 1 },
    { sample: 100, code: 32 },
    { sample: 300, code: 33 },
    { sample: 400, code: 1 },
    { sample: 900, code: 32 },
  ];
  assert.deepEqual(flutterEpisodes(annotations, 1000), [
    [100, 300],
    [900, 1000],
  ]);
});
