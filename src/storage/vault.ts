// Gathers everything stored on this device into vault contents, and imports
// a vault back without overwriting anything (#25, DP-2).

import type { LoadCellCalibration } from '../core/calibration/loadcell.ts';
import type { CheckIn } from '../core/checkin/checkin.ts';
import type { ScreeningRecord } from '../core/safety/screening.ts';
import { wrapLegacy, type LegacyKind } from '../core/vault/legacy.ts';
import type { PhysioRecord, RecordingData } from '../core/vault/records.ts';
import {
  planMerge,
  type ParsedVault,
  type VaultContents,
} from '../core/vault/vault.ts';
import { run } from './db.ts';
import { allRecords, putRecord } from './records.ts';
import { loadSamples, saveSamples } from './samples.ts';

const LEGACY: Record<LegacyKind, { store: string; key: string }> = {
  calibration: { store: 'calibrations', key: 'id' },
  screening: { store: 'screening', key: 'completedAt' },
  checkin: { store: 'checkins', key: 'day' },
};

const offset = () => -new Date().getTimezoneOffset();

async function legacyRecords(): Promise<PhysioRecord[]> {
  const out: PhysioRecord[] = [];
  for (const [kind, { store }] of Object.entries(LEGACY) as [
    LegacyKind,
    { store: string },
  ][]) {
    const rows = (await run(store, 'readonly', (s) => s.getAll())) as (
      LoadCellCalibration | ScreeningRecord | CheckIn
    )[];
    for (const row of rows)
      out.push(
        wrapLegacy(kind, row as unknown as Record<string, unknown>, offset())
      );
  }
  return out;
}

export async function collectVault(): Promise<VaultContents> {
  const records = [...(await allRecords()), ...(await legacyRecords())];
  const samples = new Map<string, ArrayLike<number>>();
  for (const r of records)
    if (r.kind === 'recording') {
      const s = await loadSamples(r.id);
      if (s) samples.set(r.id, s);
    }
  return { records, samples };
}

export interface ImportResult {
  added: number;
  unchanged: number;
  conflicts: string[];
  problems: string[];
}

export async function importVault(parsed: ParsedVault): Promise<ImportResult> {
  const existing = [...(await allRecords()), ...(await legacyRecords())];
  const plan = planMerge(existing, parsed.records);
  let added = 0;
  for (const r of plan.add) {
    const legacy = LEGACY[r.kind as LegacyKind];
    if (legacy) {
      // Back into its own store, keyed as before; never over an existing one.
      const key = (r.data as Record<string, unknown>)[
        legacy.key
      ] as IDBValidKey;
      const there = await run(legacy.store, 'readonly', (s) => s.get(key));
      if (there !== undefined) {
        plan.conflicts.push(r.id);
        continue;
      }
      await run(legacy.store, 'readwrite', (s) => s.add(r.data));
      added += 1;
      continue;
    }
    await putRecord(r);
    if (r.kind === 'recording') {
      const s = parsed.samples.get(r.id);
      const want = (r.data as unknown as RecordingData).samples;
      if (s && s.length === want) await saveSamples(r.id, Float32Array.from(s));
    }
    added += 1;
  }
  return {
    added,
    unchanged: plan.unchanged,
    conflicts: plan.conflicts,
    problems: parsed.problems,
  };
}
