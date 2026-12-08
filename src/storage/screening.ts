// Pre-participation screening records in IndexedDB (#27). Kept on this
// device only, like all health data.

import type { ScreeningRecord } from '../core/safety/screening.ts';
import { run } from './db.ts';

export const saveScreening = (record: ScreeningRecord) =>
  run('screening', 'readwrite', (s) => s.put(record)).then(() => undefined);

export async function latestScreening(): Promise<ScreeningRecord | undefined> {
  const all = (await run('screening', 'readonly', (s) =>
    s.getAll()
  )) as ScreeningRecord[];
  return all.sort((a, b) => b.completedAt - a.completedAt)[0];
}

/** Ends the current clearance, e.g. after a reported change in health. */
export const clearScreening = () =>
  run('screening', 'readwrite', (s) => s.clear()).then(() => undefined);
