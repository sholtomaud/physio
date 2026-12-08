// Calibration records in IndexedDB (MS-2).

import type { LoadCellCalibration } from '../core/calibration/loadcell.ts';
import { run } from './db.ts';

export const saveCalibration = (cal: LoadCellCalibration) =>
  run('calibrations', 'readwrite', (s) => s.put(cal)).then(() => undefined);

/** The most recent calibration for a hub's channel, expired or not. */
export async function latestCalibration(
  deviceId: string,
  channel: number
): Promise<LoadCellCalibration | undefined> {
  const all = (await run('calibrations', 'readonly', (s) =>
    s.getAll()
  )) as LoadCellCalibration[];
  return all
    .filter((c) => c.deviceId === deviceId && c.channel === channel)
    .sort((a, b) => b.performedAt - a.performedAt)[0];
}
