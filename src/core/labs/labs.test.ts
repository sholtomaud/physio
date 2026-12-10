import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALYTES,
  analyte,
  toCanonical,
  validateLabResult,
  validateClinicalNote,
  latestResults,
  type LabResult,
} from './labs.ts';
import type { PhysioRecord } from '../vault/records.ts';

const close = (a: number, b: number, tol: number) =>
  assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('every analyte has a canonical unit with factor 1 and a panel', () => {
  const ids = new Set<string>();
  for (const a of ANALYTES) {
    assert.ok(!ids.has(a.id), a.id);
    ids.add(a.id);
    assert.ok(a.panel.length > 0);
    assert.ok(a.units.includes(a.canonicalUnit), a.id);
    assert.equal(toCanonical(a.id, 1, a.canonicalUnit), 1);
  }
});

test('conventional units convert to SI by molecular weight', () => {
  // glucose 180.16 g/mol: 90 mg/dL ≈ 5.0 mmol/L
  close(toCanonical('glucose', 90, 'mg/dL'), 4.996, 0.002);
  // cholesterol 386.65 g/mol: 200 mg/dL ≈ 5.17 mmol/L
  close(toCanonical('cholesterol-total', 200, 'mg/dL'), 5.173, 0.002);
  close(toCanonical('cholesterol-ldl', 100, 'mg/dL'), 2.586, 0.002);
  close(toCanonical('cholesterol-hdl', 50, 'mg/dL'), 1.293, 0.002);
  // triglycerides as triolein 885.7 g/mol: 150 mg/dL ≈ 1.69 mmol/L
  close(toCanonical('triglycerides', 150, 'mg/dL'), 1.694, 0.002);
  // creatinine 113.12 g/mol: 1.0 mg/dL ≈ 88.4 µmol/L
  close(toCanonical('creatinine', 1, 'mg/dL'), 88.4, 0.05);
  // 25-hydroxyvitamin D3 400.64 g/mol: 20 ng/mL ≈ 49.9 nmol/L
  close(toCanonical('vitamin-d-25oh', 20, 'ng/mL'), 49.92, 0.02);
  assert.equal(toCanonical('haemoglobin', 14, 'g/dL'), 140);
  assert.equal(toCanonical('crp', 0.5, 'mg/dL'), 5);
  assert.equal(toCanonical('ferritin', 80, 'ng/mL'), 80);
  assert.equal(toCanonical('tsh', 2.1, 'µIU/mL'), 2.1);
});

test('HbA1c converts with the NGSP–IFCC master equation', () => {
  // NGSP = 0.09148 × IFCC + 2.152 [NGSP-IFCC]; 48 mmol/mol ≈ 6.5 %
  close(toCanonical('hba1c', 6.5, '%'), 47.5, 0.05);
  close(toCanonical('hba1c', 2.152 + 0.09148 * 53, '%'), 53, 1e-9);
});

test('unknown analytes and units are refused', () => {
  assert.throws(() => toCanonical('unobtainium', 1, 'g/L'), /unknown analyte/);
  assert.throws(() => toCanonical('glucose', 1, 'g/L'), /unit/);
  assert.equal(analyte('glucose')?.name, 'Glucose');
  assert.equal(analyte('nope'), undefined);
});

const good = (): LabResult => ({
  analyte: 'glucose',
  value: 5.2,
  unit: 'mmol/L',
  takenOn: '2026-11-30',
  source: 'lab',
  sourceName: 'Example Pathology',
  fasting: true,
  reference: { low: 3.0, high: 5.4, unit: 'mmol/L' },
});

test('a lab result needs a known analyte and unit, a finite value and a date', () => {
  assert.deepEqual(validateLabResult(good()), []);
  assert.match(
    validateLabResult({ ...good(), value: Number.NaN }).join(),
    /value/
  );
  assert.match(validateLabResult({ ...good(), value: -1 }).join(), /value/);
  assert.match(validateLabResult({ ...good(), unit: 'g' }).join(), /unit/);
  assert.match(
    validateLabResult({ ...good(), analyte: 'x' }).join(),
    /analyte/
  );
  assert.match(
    validateLabResult({ ...good(), takenOn: '30/11/2026' }).join(),
    /date/
  );
  assert.match(
    validateLabResult({ ...good(), source: 'guess' as 'lab' }).join(),
    /source/
  );
});

test('the reference range is the one on the report, and must make sense', () => {
  assert.match(
    validateLabResult({
      ...good(),
      reference: { low: 6, high: 5, unit: 'mmol/L' },
    }).join(),
    /reference/
  );
  assert.match(
    validateLabResult({
      ...good(),
      reference: { high: 5, unit: 'furlongs' },
    }).join(),
    /reference unit/
  );
  assert.deepEqual(
    validateLabResult({ ...good(), reference: { high: 100, unit: 'mg/dL' } }),
    []
  );
});

test('a clinician note needs a type, text and a date', () => {
  assert.deepEqual(
    validateClinicalNote({
      type: 'diagnosis',
      text: 'Example diagnosis',
      madeOn: '2026-10-01',
      clinician: 'GP',
    }),
    []
  );
  assert.match(
    validateClinicalNote({
      type: 'diagnosis',
      text: ' ',
      madeOn: '2026-10-01',
    }).join(),
    /text/
  );
  assert.match(
    validateClinicalNote({
      type: 'rumour' as 'diagnosis',
      text: 'x',
      madeOn: '2026-10-01',
    }).join(),
    /type/
  );
});

const rec = (
  id: string,
  data: LabResult
): PhysioRecord<LabResult & Record<string, unknown>> => ({
  schemaVersion: 1,
  id,
  kind: 'labresult',
  createdAt: '2026-12-01T00:00:00.000Z',
  data: data as LabResult & Record<string, unknown>,
});

test('tools see the latest result per analyte, in SI, flagged against the report’s own range', () => {
  const records = [
    rec('01A', { ...good(), value: 5.0, takenOn: '2026-01-10' }),
    rec('01B', {
      ...good(),
      value: 110,
      unit: 'mg/dL',
      takenOn: '2026-11-30',
      reference: { low: 70, high: 99, unit: 'mg/dL' },
    }),
    rec('01C', {
      analyte: 'tsh',
      value: 2,
      unit: 'mIU/L',
      takenOn: '2026-06-01',
      source: 'clinician',
    }),
  ];
  const latest = latestResults(records);
  assert.deepEqual(
    latest.map((r) => r.analyte),
    ['glucose', 'tsh']
  );
  const g = latest[0];
  assert.equal(g.takenOn, '2026-11-30');
  close(g.value, 6.106, 0.002);
  assert.equal(g.unit, 'mmol/L');
  assert.equal(g.entered, '110 mg/dL');
  assert.equal(g.flag, 'above');
  assert.equal(g.previous, 1);
  assert.equal(latest[1].flag, undefined);
});
