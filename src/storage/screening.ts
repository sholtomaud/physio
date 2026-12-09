// Pre-participation screening records in IndexedDB (#27). Kept on this
// device only, like all health data.

import type { ScreeningRecord } from '../core/safety/screening.ts';
import { getAllValues, putValue } from './at-rest.ts';
import { run } from './db.ts';

export const saveScreening = (record: ScreeningRecord) =>
  putValue('screening', record);

export async function latestScreening(): Promise<ScreeningRecord | undefined> {
  const all = await getAllValues<ScreeningRecord>('screening');
  return all.sort((a, b) => b.completedAt - a.completedAt)[0];
}

/** Ends the current clearance, e.g. after a reported change in health. */
export const clearScreening = () =>
  run('screening', 'readwrite', (s) => s.clear()).then(() => undefined);
