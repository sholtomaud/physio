import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVault,
  localFields,
  parseVault,
  planMerge,
  type VaultFile,
} from './vault.ts';
import { buildClinicianBundle } from './clinician.ts';
import { legacyTime, stableEntropy, wrapLegacy } from './legacy.ts';
import {
  SCHEMA_VERSION,
  validateRecord,
  type PhysioRecord,
} from './records.ts';
import { readZip, writeZip } from './zip.ts';
import type { Reference } from '../evidence/types.ts';

const rec = (
  id: string,
  kind: PhysioRecord['kind'],
  data: Record<string, unknown>
): PhysioRecord => ({
  schemaVersion: SCHEMA_VERSION,
  id,
  kind,
  createdAt: '2026-12-09T08:30:00.000+11:00',
  data,
});

const ECG = '01JF0000000000000000000001';
const HRV = '01JF0000000000000000000002';
const FIND = '01JF0000000000000000000003';
const ODD = '01JF0000000000000000000004';
const CAL = '01JF0000000000000000000005';
const FLAG = '01JF0000000000000000000006';

const contents = () => ({
  records: [
    rec(HRV, 'measure', {
      key: 'hrv.rmssd_ms',
      value: 42,
      unit: 'ms',
      quality: 0.9,
      provenance: {
        algorithm: 'hrv/rmssd',
        version: 1,
        calibrationId: null,
        recordingIds: [ECG],
      },
      citations: ['TaskForce1996'],
      notes: ['2 ectopic beats removed'],
    }),
    rec(ECG, 'recording', { label: 'ECG I', fs: 4, unit: 'mV', samples: 6 }),
    rec(ODD, 'recording', { label: 'PPG', fs: 2.5, unit: 'au', samples: 2 }),
    rec(CAL, 'calibration', { channel: 0, gain: 1.5 }),
    rec(FIND, 'finding', {
      playbook: 'hrv',
      version: '1.0.0',
      rule: 'trend-not-single-value',
      statement: 'A single RMSSD value is not compared with norms.',
      cite: ['Plews2013'],
      certainty: 'low',
      kind: 'association',
      caveats: [{ text: 'Not a Jamar.', cite: ['Roberts2011'] }],
    }),
    rec(FLAG, 'redflag', {
      rule: 'spo2',
      version: 1,
      message: 'Your SpO₂ read below 92%.',
    }),
  ],
  samples: new Map<string, number[]>([
    [ECG, [0, 0.5, 1, 0.5, 0, -0.5]],
    [ODD, [1, 2]],
  ]),
});

const text = (files: VaultFile[], path: string) => {
  const f = files.find((x) => x.path === path);
  assert.ok(f, path);
  return new TextDecoder().decode(f.data);
};

test('the vault holds a README with the notice, a manifest, records, CSV and EDF+', () => {
  const files = buildVault(contents(), '2026-12-09T09:00:00.000+11:00');
  const paths = files.map((f) => f.path);
  assert.deepEqual(paths.slice(0, 2), [
    'physio-vault/README.md',
    'physio-vault/manifest.json',
  ]);
  assert.match(
    text(files, 'physio-vault/README.md'),
    /^> physio is a self-built, uncertified/
  );
  assert.deepEqual(JSON.parse(text(files, 'physio-vault/manifest.json')), {
    format: 'physio-vault',
    schemaVersion: 1,
    exportedAt: '2026-12-09T09:00:00.000+11:00',
    counts: {
      calibration: 1,
      finding: 1,
      measure: 1,
      recording: 2,
      redflag: 1,
    },
  });
  assert.ok(paths.includes(`physio-vault/records/measure/${HRV}.json`));
  assert.ok(paths.includes(`physio-vault/signals/${ECG}.csv`));
  assert.ok(paths.includes(`physio-vault/signals/${ECG}.edf`));
  // A fractional sample rate gets CSV only.
  assert.ok(paths.includes(`physio-vault/signals/${ODD}.csv`));
  assert.ok(!paths.includes(`physio-vault/signals/${ODD}.edf`));
});

test('an invalid record is never exported', () => {
  const c = contents();
  c.records.push({ ...c.records[0], id: 'bad' });
  assert.throws(() => buildVault(c, 'x'), /record bad/);
});

test('a vault zipped and read back gives the same records and samples', () => {
  const zip = writeZip(buildVault(contents(), '2026-12-09T09:00:00.000+11:00'));
  const back = parseVault(readZip(zip));
  assert.deepEqual(back.problems, []);
  const sortById = (r: PhysioRecord[]) =>
    [...r].sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(sortById(back.records), sortById(contents().records));
  assert.deepEqual(back.samples.get(ECG), [0, 0.5, 1, 0.5, 0, -0.5]);
});

test('a vault in a folder with any prefix is read too', () => {
  const files = buildVault(contents(), 'x').map((f) => ({
    ...f,
    path: `Backups/2026/${f.path}`,
  }));
  assert.equal(parseVault(files).records.length, 6);
});

test('parseVault reports what it cannot read, and reads the rest', () => {
  const enc = new TextEncoder();
  assert.match(parseVault([]).problems[0], /not a physio vault/);
  const files = buildVault(contents(), 'x');
  const manifest = files[1];
  assert.match(
    parseVault([
      {
        ...manifest,
        data: enc.encode('{"format":"physio-vault","schemaVersion":9}'),
      },
    ]).problems[0],
    /Schema version 9/
  );
  assert.match(
    parseVault([{ ...manifest, data: enc.encode('{') }]).problems[0],
    /not valid JSON/
  );
  const p = parseVault([
    { ...manifest, data: enc.encode('{"format":"other","schemaVersion":1}') },
    { path: `physio-vault/records/measure/${HRV}.json`, data: enc.encode('{') },
    {
      path: `physio-vault/records/finding/${HRV}.json`,
      data: files.find((f) => f.path.endsWith(`${HRV}.json`))!.data,
    },
    {
      path: `physio-vault/records/recording/${ECG}.json`,
      data: files.find((f) => f.path.endsWith(`${ECG}.json`))!.data,
    },
    {
      path: `physio-vault/signals/${ECG}.csv`,
      data: enc.encode('time_s,x\r\n0,1\r\n'),
    },
    { path: 'physio-vault/notes.txt', data: enc.encode('ignored') },
  ]).problems.join('\n');
  assert.match(p, /not a physio vault/);
  assert.match(p, /measure\/.*not valid JSON/);
  assert.match(p, /does not match its path/);
  assert.match(p, /1 samples, the record says 6/);
});

test('importing adds new records and never overwrites one that differs', () => {
  const [a, b] = contents().records;
  const changed = { ...b, data: { ...b.data, label: 'changed' } };
  const plan = planMerge([a, b], [a, changed, contents().records[2]]);
  assert.equal(plan.unchanged, 1);
  assert.deepEqual(plan.conflicts, [b.id]);
  assert.deepEqual(
    plan.add.map((r) => r.id),
    [ODD]
  );
});

test('localFields reads the local time of an ISO time', () => {
  assert.deepEqual(localFields('2026-12-09T08:05:03.000+11:00'), {
    year: 2026,
    month: 12,
    day: 9,
    hour: 8,
    minute: 5,
    second: 3,
  });
  assert.throws(() => localFields('yesterday'));
});

test('legacy records become valid records with stable ids', () => {
  const cal = { id: 'cal-1', performedAt: Date.UTC(2026, 0, 2), gain: 2 };
  const a = wrapLegacy('calibration', cal, 600);
  assert.deepEqual(validateRecord(a), []);
  assert.equal(a.createdAt, '2026-01-02T10:00:00.000+10:00');
  assert.deepEqual(wrapLegacy('calibration', cal, 600), a);
  assert.notEqual(wrapLegacy('calibration', { ...cal, gain: 3 }, 600).id, a.id);
  assert.equal(legacyTime('screening', { completedAt: 5 }), 5);
  assert.equal(
    legacyTime('checkin', { day: '2026-03-04' }),
    Date.UTC(2026, 2, 4, 12)
  );
  assert.throws(() => legacyTime('checkin', {}), /no time/);
  assert.equal(stableEntropy('x').length, 10);
});

test('the clinician bundle has measures with algorithms, findings, flags, references and raw data (DP-5)', () => {
  const refs: Reference[] = [
    {
      key: 'Plews2013',
      kind: 'article',
      section: 'S',
      title: 'T',
      citation: 'Plews DJ, et al. 2013.',
      status: 'verified',
    },
  ];
  const files = buildClinicianBundle(
    contents(),
    refs,
    '2026-12-09T09:00:00.000+11:00'
  );
  const readme = text(files, 'physio-clinician/README.md');
  assert.match(readme, /^> physio is a self-built, uncertified/);
  assert.match(readme, /SpO₂ read below 92%.*spo2@1/);
  assert.match(
    readme,
    /A single RMSSD value.*\[Plews2013\].*association, certainty low; hrv@1\.0\.0 rule trend-not-single-value/
  );
  assert.match(readme, /Caveat: Not a Jamar\. \[Roberts2011\]/);
  const csv = text(files, 'physio-clinician/measures.csv');
  assert.match(
    csv,
    new RegExp(
      `${HRV},.*,hrv\\.rmssd_ms,42,ms,0\\.9,hrv/rmssd,1,,${ECG},TaskForce1996,2 ectopic beats removed`
    )
  );
  assert.deepEqual(
    JSON.parse(text(files, 'physio-clinician/algorithms.json')),
    ['hrv/rmssd@1']
  );
  assert.equal(
    JSON.parse(text(files, 'physio-clinician/calibrations.json'))[0].gain,
    1.5
  );
  const refsMd = text(files, 'physio-clinician/references.md');
  assert.match(refsMd, /\*\*Plews2013\*\*: Plews DJ, et al\. 2013\./);
  assert.match(refsMd, /\*\*Roberts2011\*\*: not in physio's evidence store/);
  assert.match(refsMd, /TaskForce1996/);
  assert.ok(
    files.some(
      (f) => f.path === `physio-clinician/physio-vault/signals/${ECG}.edf`
    )
  );
});

test('an empty clinician bundle says so', () => {
  const files = buildClinicianBundle(
    { records: [], samples: new Map() },
    [],
    'x'
  );
  const readme = text(files, 'physio-clinician/README.md');
  assert.match(readme, /Red flags raised\n\nNone recorded\./);
  assert.match(text(files, 'physio-clinician/references.md'), /None cited/);
});
