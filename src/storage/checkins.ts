// Daily check-ins in IndexedDB (#20), one per local day; a second check-in
// on the same day replaces the first. Kept on this device only.

import type { CheckIn } from '../core/checkin/checkin.ts';
import { getAllValues, putValue } from './at-rest.ts';

export const saveCheckIn = (c: CheckIn) => putValue('checkins', c);

export const allCheckIns = () => getAllValues<CheckIn>('checkins');
