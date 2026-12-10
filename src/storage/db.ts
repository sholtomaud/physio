// The app's IndexedDB database. Each version adds stores; never edit an
// earlier step, so existing data upgrades in place.

const NAME = 'physio';
const VERSION = 5;

export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      // Version 1: calibration records (#11).
      if (!db.objectStoreNames.contains('calibrations'))
        db.createObjectStore('calibrations', { keyPath: 'id' });
      // Version 2: pre-participation screening records (#27).
      if (!db.objectStoreNames.contains('screening'))
        db.createObjectStore('screening', { keyPath: 'completedAt' });
      // Version 3: daily check-ins, one per local day (#20).
      if (!db.objectStoreNames.contains('checkins'))
        db.createObjectStore('checkins', { keyPath: 'day' });
      // Version 4: the data model's records (#25), by ULID, and recording
      // samples where OPFS is not available.
      if (!db.objectStoreNames.contains('records'))
        db.createObjectStore('records', { keyPath: 'id' }).createIndex(
          'kind',
          'kind'
        );
      if (!db.objectStoreNames.contains('samples'))
        db.createObjectStore('samples', { keyPath: 'id' });
      // Version 5: settings such as the encryption parameters (#26).
      if (!db.objectStoreNames.contains('meta'))
        db.createObjectStore('meta', { keyPath: 'name' });
    };
    request.onsuccess = () => {
      // Let a newer version of the app (another tab) upgrade the schema.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

/** Runs one request in its own transaction and resolves when it commits. */
export function run<T>(
  store: string,
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const request = action(tx.objectStore(store));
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
