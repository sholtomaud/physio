// Calibration records in IndexedDB (MS-2). The whole local store, with
// export and encryption, arrives with #25 and #26; this keeps calibrations
// until then, in a database that #25 will migrate.

import type { LoadCellCalibration } from '../core/calibration/loadcell.ts';

const DB = 'physio';
const STORE = 'calibrations';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE))
        request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(request.result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      })
  );
}

export const saveCalibration = (cal: LoadCellCalibration) =>
  run('readwrite', (s) => s.put(cal)).then(() => undefined);

/** The most recent calibration for a hub's channel, expired or not. */
export async function latestCalibration(
  deviceId: string,
  channel: number
): Promise<LoadCellCalibration | undefined> {
  const all = (await run('readonly', (s) =>
    s.getAll()
  )) as LoadCellCalibration[];
  return all
    .filter((c) => c.deviceId === deviceId && c.channel === channel)
    .sort((a, b) => b.performedAt - a.performedAt)[0];
}
