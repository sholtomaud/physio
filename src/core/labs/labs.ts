// Lab and clinician results entered by the person (#43, llm-needs §5.2).
// Values are stored as entered, with the unit and reference range from the
// report; tools read them in SI units. Pure.

import type { PhysioRecord } from '../vault/records.ts';

export interface Analyte {
  id: string;
  name: string;
  panel: string;
  /** The SI unit tools see. */
  canonicalUnit: string;
  units: string[];
}

/**
 * Each analyte's units and the factor to its canonical unit. Mass-to-molar
 * factors are 10 / molecular weight (g/mol) for mg/dL → mmol/L, or
 * 10 000 / MW for mg/dL → µmol/L.
 */
const LINEAR: Record<string, Record<string, number>> = {
  // glucose, C6H12O6, 180.16 g/mol
  glucose: { 'mmol/L': 1, 'mg/dL': 10 / 180.16 },
  // cholesterol, C27H46O, 386.65 g/mol (total, LDL and HDL alike)
  'cholesterol-total': { 'mmol/L': 1, 'mg/dL': 10 / 386.65 },
  'cholesterol-ldl': { 'mmol/L': 1, 'mg/dL': 10 / 386.65 },
  'cholesterol-hdl': { 'mmol/L': 1, 'mg/dL': 10 / 386.65 },
  // triglycerides reported as triolein, 885.7 g/mol
  triglycerides: { 'mmol/L': 1, 'mg/dL': 10 / 885.7 },
  // creatinine, C4H7N3O, 113.12 g/mol
  creatinine: { 'µmol/L': 1, 'mg/dL': 10_000 / 113.12 },
  haemoglobin: { 'g/L': 1, 'g/dL': 10 },
  ferritin: { 'µg/L': 1, 'ng/mL': 1 },
  tsh: { 'mIU/L': 1, 'µIU/mL': 1 },
  // 25-hydroxyvitamin D3, C27H44O2, 400.64 g/mol
  'vitamin-d-25oh': { 'nmol/L': 1, 'ng/mL': 1000 / 400.64 },
  crp: { 'mg/L': 1, 'mg/dL': 10 },
};

export const ANALYTES: readonly Analyte[] = [
  ['glucose', 'Glucose', 'Glucose', 'mmol/L'],
  ['hba1c', 'HbA1c', 'Glucose', 'mmol/mol'],
  ['cholesterol-total', 'Total cholesterol', 'Lipids', 'mmol/L'],
  ['cholesterol-ldl', 'LDL cholesterol', 'Lipids', 'mmol/L'],
  ['cholesterol-hdl', 'HDL cholesterol', 'Lipids', 'mmol/L'],
  ['triglycerides', 'Triglycerides', 'Lipids', 'mmol/L'],
  ['creatinine', 'Creatinine', 'Kidney', 'µmol/L'],
  ['haemoglobin', 'Haemoglobin', 'Full blood count', 'g/L'],
  ['ferritin', 'Ferritin', 'Iron studies', 'µg/L'],
  ['tsh', 'TSH', 'Thyroid', 'mIU/L'],
  ['vitamin-d-25oh', '25-hydroxyvitamin D', 'Vitamin D', 'nmol/L'],
  ['crp', 'C-reactive protein', 'Inflammation', 'mg/L'],
].map(([id, name, panel, canonicalUnit]) => ({
  id,
  name,
  panel,
  canonicalUnit,
  units: id === 'hba1c' ? ['mmol/mol', '%'] : Object.keys(LINEAR[id]),
}));

export const PANELS: readonly string[] = [
  ...new Set(ANALYTES.map((a) => a.panel)),
];

export const analyte = (id: string): Analyte | undefined =>
  ANALYTES.find((a) => a.id === id);

/** `value` in `unit` as the analyte's canonical (SI) unit. */
export function toCanonical(id: string, value: number, unit: string): number {
  const a = analyte(id);
  if (!a) throw new Error(`unknown analyte ${id}`);
  if (!a.units.includes(unit))
    throw new Error(
      `${a.name}: unit ${unit} is not one of ${a.units.join(', ')}`
    );
  if (id === 'hba1c')
    // NGSP (%) = 0.09148 × IFCC (mmol/mol) + 2.152 [NGSP-IFCC]
    return unit === '%' ? (value - 2.152) / 0.09148 : value;
  return value * LINEAR[id][unit];
}

export interface ReferenceRange {
  low?: number;
  high?: number;
  unit: string;
}

export interface LabResult {
  analyte: string;
  value: number;
  unit: string;
  /** The date the sample was taken, YYYY-MM-DD. */
  takenOn: string;
  source: 'lab' | 'clinician';
  sourceName?: string;
  fasting?: boolean;
  /** The range printed on the report, never one we supply. */
  reference?: ReferenceRange;
  note?: string;
}

export interface ClinicalNote {
  type: 'diagnosis' | 'imaging' | 'other';
  text: string;
  madeOn: string;
  clinician?: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (s: unknown): boolean =>
  typeof s === 'string' &&
  DATE.test(s) &&
  !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
  new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const finiteNonNegative = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x >= 0;

export function validateLabResult(r: LabResult): string[] {
  const problems: string[] = [];
  const a = analyte(r.analyte);
  if (!a) problems.push(`analyte: ${r.analyte} is not known`);
  else if (!a.units.includes(r.unit))
    problems.push(`unit: ${a.name} takes ${a.units.join(' or ')}`);
  if (!finiteNonNegative(r.value))
    problems.push('value: must be a number of 0 or more');
  if (!isDate(r.takenOn)) problems.push('takenOn: must be a date, YYYY-MM-DD');
  if (r.source !== 'lab' && r.source !== 'clinician')
    problems.push('source: must be lab or clinician');
  const ref = r.reference;
  if (ref) {
    if (a && !a.units.includes(ref.unit))
      problems.push(`reference unit: ${a.name} takes ${a.units.join(' or ')}`);
    if (ref.low === undefined && ref.high === undefined)
      problems.push('reference: give a low or a high limit');
    for (const x of [ref.low, ref.high])
      if (x !== undefined && !finiteNonNegative(x))
        problems.push('reference: limits must be numbers of 0 or more');
    if (ref.low !== undefined && ref.high !== undefined && ref.low > ref.high)
      problems.push('reference: low is above high');
  }
  return problems;
}

export function validateClinicalNote(n: ClinicalNote): string[] {
  const problems: string[] = [];
  if (!['diagnosis', 'imaging', 'other'].includes(n.type))
    problems.push('type: must be diagnosis, imaging or other');
  if (typeof n.text !== 'string' || n.text.trim() === '')
    problems.push('text: must not be empty');
  if (!isDate(n.madeOn)) problems.push('madeOn: must be a date, YYYY-MM-DD');
  return problems;
}

export interface LatestResult {
  analyte: string;
  name: string;
  /** In the canonical unit. */
  value: number;
  unit: string;
  /** As entered, e.g. "110 mg/dL". */
  entered: string;
  takenOn: string;
  source: LabResult['source'];
  /** Against the report's own range; absent when the report gave none. */
  flag?: 'below' | 'within' | 'above';
  /** How many earlier results there are for this analyte. */
  previous: number;
  recordId: string;
}

/** The latest result per analyte, for tools; ordered as ANALYTES. */
export function latestResults(records: PhysioRecord[]): LatestResult[] {
  const by = new Map<string, PhysioRecord<LabResult>[]>();
  for (const r of records) {
    if (r.kind !== 'labresult') continue;
    const d = r.data as unknown as LabResult;
    if (validateLabResult(d).length) continue;
    const list = by.get(d.analyte) ?? [];
    list.push(r as unknown as PhysioRecord<LabResult>);
    by.set(d.analyte, list);
  }
  const out: LatestResult[] = [];
  for (const a of ANALYTES) {
    const list = by.get(a.id);
    if (!list) continue;
    list.sort(
      (x, y) =>
        x.data.takenOn.localeCompare(y.data.takenOn) || x.id.localeCompare(y.id)
    );
    const last = list[list.length - 1];
    const d = last.data;
    const value = toCanonical(a.id, d.value, d.unit);
    let flag: LatestResult['flag'];
    if (d.reference) {
      const low =
        d.reference.low === undefined
          ? undefined
          : toCanonical(a.id, d.reference.low, d.reference.unit);
      const high =
        d.reference.high === undefined
          ? undefined
          : toCanonical(a.id, d.reference.high, d.reference.unit);
      flag =
        low !== undefined && value < low
          ? 'below'
          : high !== undefined && value > high
            ? 'above'
            : 'within';
    }
    out.push({
      analyte: a.id,
      name: a.name,
      value,
      unit: a.canonicalUnit,
      entered: `${d.value} ${d.unit}`,
      takenOn: d.takenOn,
      source: d.source,
      flag,
      previous: list.length - 1,
      recordId: last.id,
    });
  }
  return out;
}
