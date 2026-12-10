// The vault folder (#25, DP-2): every record as readable JSON, each
// recording's samples as CSV and EDF+, a manifest and a README with the
// uncertified-tool notice. It is the unit of backup and sharing, and what
// importing reads back. Pure: the caller supplies records, samples and the
// export time; storage and file pickers are elsewhere.

import { withNotice } from '../safety/notice.ts';
import { parseSignalCsv, signalCsv } from './csv.ts';
import { writeEdf } from './edf.ts';
import {
  RECORD_KINDS,
  SCHEMA_VERSION,
  validateRecord,
  type PhysioRecord,
  type RecordKind,
  type RecordingData,
} from './records.ts';

export const VAULT_ROOT = 'physio-vault';
export const VAULT_FORMAT = 'physio-vault';

export interface VaultFile {
  path: string;
  data: Uint8Array;
}

export interface VaultContents {
  records: PhysioRecord[];
  /** Samples by recording id. */
  samples: Map<string, ArrayLike<number>>;
}

export interface VaultManifest {
  format: typeof VAULT_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  counts: Partial<Record<RecordKind, number>>;
}

const enc = new TextEncoder();
const dec = new TextDecoder();
const json = (v: unknown) => enc.encode(JSON.stringify(v, null, 2) + '\n');

/** The local date and time fields of an ISO 8601 time with offset. */
export function localFields(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(iso);
  if (!m) throw new Error(`not an ISO time: ${iso}`);
  const [year, month, day, hour, minute, second] = m.slice(1).map(Number);
  return { year, month, day, hour, minute, second };
}

function readme(manifest: VaultManifest): string {
  const counts = Object.entries(manifest.counts)
    .map(([k, n]) => `- ${k}: ${n}`)
    .join('\n');
  return withNotice(
    `# physio vault

Exported ${manifest.exportedAt}. Format ${VAULT_FORMAT}, schema version ${manifest.schemaVersion}.

This folder is everything physio stored on the device it came from, as
plain files: keep it as a backup, read it, or import it into physio on
another device. It holds personal health data: store it somewhere private.

- \`manifest.json\`: what is here.
- \`records/<kind>/<id>.json\`: one file per record. Every record has a
  \`schemaVersion\`, a ULID \`id\`, its \`kind\`, \`createdAt\` (ISO 8601 with
  offset) and its fields in \`data\`.
- \`signals/<recording id>.csv\` and \`.edf\`: each recording's samples, as
  CSV (time in seconds, value) and EDF+ for EEG/ECG viewers.

Records:

${counts || '- none'}
`
  );
}

export function buildVault(
  contents: VaultContents,
  exportedAt: string
): VaultFile[] {
  const counts: Partial<Record<RecordKind, number>> = {};
  const files: VaultFile[] = [];
  const sorted = [...contents.records].sort((a, b) =>
    a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind.localeCompare(b.kind)
  );
  for (const r of sorted) {
    const problems = validateRecord(r);
    if (problems.length)
      throw new Error(`record ${r.id}: ${problems.join('; ')}`);
    counts[r.kind] = (counts[r.kind] ?? 0) + 1;
    files.push({
      path: `${VAULT_ROOT}/records/${r.kind}/${r.id}.json`,
      data: json(r),
    });
    if (r.kind !== 'recording') continue;
    const samples = contents.samples.get(r.id);
    if (!samples) continue;
    const d = r.data as unknown as RecordingData;
    files.push({
      path: `${VAULT_ROOT}/signals/${r.id}.csv`,
      data: enc.encode(signalCsv(samples, d.fs, d.label, d.unit)),
    });
    if (Number.isInteger(d.fs))
      files.push({
        path: `${VAULT_ROOT}/signals/${r.id}.edf`,
        data: writeEdf(
          { label: d.label, unit: d.unit, fs: d.fs, samples },
          { start: localFields(r.createdAt) }
        ),
      });
  }
  const manifest: VaultManifest = {
    format: VAULT_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    counts,
  };
  return [
    { path: `${VAULT_ROOT}/README.md`, data: enc.encode(readme(manifest)) },
    { path: `${VAULT_ROOT}/manifest.json`, data: json(manifest) },
    ...files,
  ];
}

export interface ParsedVault extends VaultContents {
  problems: string[];
}

/** Reads a vault's files (from a folder or a zip); paths may have any
 * prefix before the vault's own folders. */
export function parseVault(files: VaultFile[]): ParsedVault {
  const problems: string[] = [];
  const records: PhysioRecord[] = [];
  const samples = new Map<string, number[]>();
  const rel = (p: string) => {
    const i = p
      .split('/')
      .findIndex(
        (s) => s === 'records' || s === 'signals' || s === 'manifest.json'
      );
    return i < 0 ? undefined : p.split('/').slice(i).join('/');
  };
  const manifest = files.find((f) => rel(f.path) === 'manifest.json');
  if (!manifest)
    return {
      records,
      samples,
      problems: ['No manifest.json: this is not a physio vault.'],
    };
  try {
    const m = JSON.parse(dec.decode(manifest.data)) as Partial<VaultManifest>;
    if (m.format !== VAULT_FORMAT)
      problems.push('manifest.json: not a physio vault.');
    if (m.schemaVersion !== SCHEMA_VERSION)
      return {
        records,
        samples,
        problems: [
          `Schema version ${String(m.schemaVersion)} is not one this app reads (${SCHEMA_VERSION}).`,
        ],
      };
  } catch {
    return { records, samples, problems: ['manifest.json is not valid JSON.'] };
  }
  for (const f of files) {
    const p = rel(f.path);
    if (!p) continue;
    const rec = /^records\/([a-z]+)\/([0-9A-Z]{26})\.json$/.exec(p);
    if (rec) {
      let value: unknown;
      try {
        value = JSON.parse(dec.decode(f.data));
      } catch {
        problems.push(`${p}: not valid JSON`);
        continue;
      }
      const bad = validateRecord(value);
      const r = value as PhysioRecord;
      if (!bad.length && (r.kind !== rec[1] || r.id !== rec[2]))
        bad.push('kind or id does not match its path');
      if (bad.length) problems.push(`${p}: ${bad.join('; ')}`);
      else records.push(r);
      continue;
    }
    const sig = /^signals\/([0-9A-Z]{26})\.csv$/.exec(p);
    if (sig) samples.set(sig[1], parseSignalCsv(dec.decode(f.data)));
  }
  for (const r of records)
    if (r.kind === 'recording') {
      const s = samples.get(r.id);
      const want = (r.data as unknown as RecordingData).samples;
      if (s && s.length !== want)
        problems.push(
          `signals/${r.id}.csv: ${s.length} samples, the record says ${want}`
        );
    }
  return { records, samples, problems };
}

export interface MergePlan {
  add: PhysioRecord[];
  /** Same id, different content: the existing record is kept. */
  conflicts: string[];
  unchanged: number;
}

/** What importing `incoming` into `existing` does: add new records, never
 * overwrite one that differs. */
export function planMerge(
  existing: PhysioRecord[],
  incoming: PhysioRecord[]
): MergePlan {
  const have = new Map(existing.map((r) => [r.id, JSON.stringify(r)]));
  const plan: MergePlan = { add: [], conflicts: [], unchanged: 0 };
  for (const r of incoming) {
    const h = have.get(r.id);
    if (h === undefined) plan.add.push(r);
    else if (h === JSON.stringify(r)) plan.unchanged += 1;
    else plan.conflicts.push(r.id);
  }
  return plan;
}

export { RECORD_KINDS };
