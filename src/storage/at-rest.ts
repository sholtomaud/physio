// Optional encryption at rest (#26, DP-3). With it on, every value in the
// data stores is sealed with AES-GCM under a key derived from the user's
// passphrase; only each store's key field (and a record's kind, for its
// index) stays readable. The key lives in this tab's memory only: after a
// reload the data is locked until the passphrase is entered again. Reads
// accept sealed and plain values alike, so an interrupted switch on or off
// loses nothing and can simply be run again.

import {
  IV_BYTES,
  KDF_ITERATIONS,
  SALT_BYTES,
  WrongKeyError,
  deriveKey,
  makeKeyCheck,
  openBytes,
  sealBytes,
  verifyKeyCheck,
  type KeyCheck,
} from '../core/crypto/sealed.ts';
import { run } from './db.ts';

export { WrongKeyError };

export class LockedError extends Error {
  constructor() {
    super('Your data is encrypted and locked: unlock it on the Data page.');
    this.name = 'LockedError';
  }
}

/** Each data store and its key field. */
export const DATA_STORES: Record<string, string> = {
  calibrations: 'id',
  screening: 'completedAt',
  checkins: 'day',
  records: 'id',
  samples: 'id',
};

export const MIN_PASSPHRASE = 12;

interface Config {
  name: 'encryption';
  salt: Uint8Array;
  iterations: number;
  check: KeyCheck;
}

interface Sealed {
  __sealed: { iv: Uint8Array; ct: Uint8Array };
}

let key: CryptoKey | undefined;
const subtle = () => crypto.subtle;
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const changed = () => window.dispatchEvent(new Event('physio:encryption'));

// A hint, not a secret: whether encryption was switched on in this browser,
// so pages can say "locked" without opening the database on every load.
const HINT = 'physio.encryption-on';
export const encryptionHinted = (): boolean =>
  localStorage.getItem(HINT) === '1';

const config = () =>
  run('meta', 'readonly', (s) => s.get('encryption')) as Promise<
    Config | undefined
  >;

export type EncryptionState = 'off' | 'locked' | 'unlocked';

export async function encryptionState(): Promise<EncryptionState> {
  if (!(await config())) return 'off';
  return key ? 'unlocked' : 'locked';
}

// Values hold typed arrays (samples), which JSON cannot: tag them.
function serialize(v: unknown): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify(v, (_k, x: unknown) =>
      x instanceof Float32Array
        ? { __f32: Array.from(x) }
        : x instanceof Uint8Array
          ? { __u8: Array.from(x) }
          : x
    )
  );
}
function deserialize(b: Uint8Array): unknown {
  return JSON.parse(new TextDecoder().decode(b), (_k, x: unknown) => {
    if (x && typeof x === 'object' && '__f32' in x)
      return Float32Array.from((x as { __f32: number[] }).__f32);
    if (x && typeof x === 'object' && '__u8' in x)
      return Uint8Array.from((x as { __u8: number[] }).__u8);
    return x;
  });
}

const isSealed = (v: unknown): v is Sealed & Record<string, unknown> =>
  typeof v === 'object' && v !== null && '__sealed' in v;

const context = (store: string, value: Record<string, unknown>) =>
  `${store}:${JSON.stringify(value[DATA_STORES[store]])}`;

async function seal(
  store: string,
  value: Record<string, unknown>,
  k: CryptoKey
): Promise<unknown> {
  const iv = random(IV_BYTES);
  const out: Record<string, unknown> = {
    [DATA_STORES[store]]: value[DATA_STORES[store]],
    __sealed: {
      iv,
      ct: await sealBytes(
        subtle(),
        k,
        serialize(value),
        iv,
        context(store, value)
      ),
    },
  };
  if (store === 'records') out.kind = value.kind;
  return out;
}

async function open(store: string, value: unknown): Promise<unknown> {
  if (!isSealed(value)) return value;
  if (!key) throw new LockedError();
  return deserialize(
    await openBytes(
      subtle(),
      key,
      value.__sealed.ct,
      value.__sealed.iv,
      context(store, value)
    )
  );
}

/** A value as it should be written now: sealed when encryption is on. */
async function prepare(
  store: string,
  value: Record<string, unknown>
): Promise<unknown> {
  if (!(await config())) return value;
  if (!key) throw new LockedError();
  return seal(store, value, key);
}

export async function putValue(store: string, value: object): Promise<void> {
  const v = await prepare(store, value as Record<string, unknown>);
  await run(store, 'readwrite', (s) => s.put(v));
}

export async function addValue(store: string, value: object): Promise<void> {
  const v = await prepare(store, value as Record<string, unknown>);
  await run(store, 'readwrite', (s) => s.add(v));
}

export async function getValue<T>(
  store: string,
  k: IDBValidKey
): Promise<T | undefined> {
  return (await open(store, await run(store, 'readonly', (s) => s.get(k)))) as
    T | undefined;
}

export async function getAllValues<T>(store: string): Promise<T[]> {
  const raw = (await run(store, 'readonly', (s) => s.getAll())) as unknown[];
  return (await Promise.all(raw.map((v) => open(store, v)))) as T[];
}

// OPFS sample files: "PSE1", 12-byte IV, then the AES-GCM ciphertext.
const MAGIC = [0x50, 0x53, 0x45, 0x31];

export async function sealFileBytes(
  id: string,
  data: Uint8Array
): Promise<Uint8Array> {
  if (!(await config())) return data;
  if (!key) throw new LockedError();
  const iv = random(IV_BYTES);
  const ct = await sealBytes(subtle(), key, data, iv, `samples-file:${id}`);
  const out = new Uint8Array(4 + IV_BYTES + ct.length);
  out.set(MAGIC);
  out.set(iv, 4);
  out.set(ct, 4 + IV_BYTES);
  return out;
}

export async function openFileBytes(
  id: string,
  data: Uint8Array
): Promise<Uint8Array> {
  if (!MAGIC.every((b, i) => data[i] === b)) return data;
  if (!key) throw new LockedError();
  return openBytes(
    subtle(),
    key,
    data.subarray(4 + IV_BYTES),
    data.subarray(4, 4 + IV_BYTES),
    `samples-file:${id}`
  );
}

/** Rewrites every stored value (and sample file) as `to` says. */
async function rewriteAll(
  to: 'sealed' | 'plain',
  files: SampleFiles
): Promise<void> {
  for (const store of Object.keys(DATA_STORES)) {
    const raw = (await run(store, 'readonly', (s) => s.getAll())) as unknown[];
    const out: unknown[] = [];
    for (const v of raw) {
      const plain = (await open(store, v)) as Record<string, unknown>;
      out.push(to === 'sealed' ? await seal(store, plain, key!) : plain);
    }
    if (!out.length) continue;
    await run(store, 'readwrite', (s) => {
      let last: IDBRequest = s.put(out[0]);
      for (const v of out.slice(1)) last = s.put(v);
      return last;
    });
  }
  for (const { id, read, write } of await files.list()) {
    const plain = await openFileBytes(id, await read());
    await write(to === 'sealed' ? await sealFileBytes(id, plain) : plain);
  }
}

/** The OPFS sample files, for rewriting (src/storage/samples.ts). */
export interface SampleFiles {
  list(): Promise<
    {
      id: string;
      read(): Promise<Uint8Array>;
      write(b: Uint8Array): Promise<void>;
    }[]
  >;
}

export async function enableEncryption(
  passphrase: string,
  files: SampleFiles
): Promise<void> {
  if (passphrase.length < MIN_PASSPHRASE)
    throw new Error(
      `Use a passphrase of at least ${MIN_PASSPHRASE} characters.`
    );
  if (await config()) throw new Error('Encryption is already on.');
  const salt = random(SALT_BYTES);
  const k = await deriveKey(subtle(), passphrase, salt, KDF_ITERATIONS);
  const cfg: Config = {
    name: 'encryption',
    salt,
    iterations: KDF_ITERATIONS,
    check: await makeKeyCheck(subtle(), k, random(IV_BYTES)),
  };
  // The parameters first: values sealed after this can always be opened.
  await run('meta', 'readwrite', (s) => s.put(cfg));
  localStorage.setItem(HINT, '1');
  key = k;
  await rewriteAll('sealed', files);
  changed();
}

/** Checks the passphrase before anything else; a wrong one changes nothing. */
export async function unlock(passphrase: string): Promise<void> {
  const cfg = await config();
  if (!cfg) return;
  const k = await deriveKey(subtle(), passphrase, cfg.salt, cfg.iterations);
  if (!(await verifyKeyCheck(subtle(), k, cfg.check)))
    throw new WrongKeyError();
  key = k;
  changed();
}

export function lock(): void {
  key = undefined;
  changed();
}

export async function disableEncryption(files: SampleFiles): Promise<void> {
  if (!(await config())) return;
  if (!key) throw new LockedError();
  await rewriteAll('plain', files);
  // The parameters last: until then, sealed values can still be opened.
  await run('meta', 'readwrite', (s) => s.delete('encryption'));
  localStorage.removeItem(HINT);
  key = undefined;
  changed();
}
