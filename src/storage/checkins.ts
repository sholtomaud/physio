// Daily check-ins in IndexedDB (#20), one per local day; a second check-in
// on the same day replaces the first. Kept on this device only.

import type { CheckIn } from '../core/checkin/checkin.ts';
import { run } from './db.ts';

export const saveCheckIn = (c: CheckIn) =>
  run('checkins', 'readwrite', (s) => s.put(c)).then(() => undefined);

export const allCheckIns = () =>
  run('checkins', 'readonly', (s) => s.getAll()) as Promise<CheckIn[]>;
