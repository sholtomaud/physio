// Encryption at rest and for exports (#26, DP-3), with WebCrypto only:
// a passphrase-derived key (PBKDF2-SHA-256, 600,000 iterations, the OWASP
// Password Storage Cheat Sheet's figure for PBKDF2-HMAC-SHA256) and
// AES-256-GCM, whose tag detects any change. Each sealed value is bound to
// its context (associated data), so a ciphertext moved to another record
// does not open. Pure apart from WebCrypto: SubtleCrypto and random bytes
// are passed in.

export const KDF_ITERATIONS = 600_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;

export class WrongKeyError extends Error {
  constructor() {
    super('Wrong passphrase, or the data was changed.');
    this.name = 'WrongKeyError';
  }
}

type Bytes = Uint8Array<ArrayBuffer>;
const enc = new TextEncoder();
const buf = (b: Uint8Array): Bytes => new Uint8Array(b) as Bytes;

export async function deriveKey(
  subtle: SubtleCrypto,
  passphrase: string,
  salt: Uint8Array,
  iterations = KDF_ITERATIONS
): Promise<CryptoKey> {
  const base = await subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: buf(salt), iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function sealBytes(
  subtle: SubtleCrypto,
  key: CryptoKey,
  plaintext: Uint8Array,
  iv: Uint8Array,
  context = ''
): Promise<Uint8Array> {
  return new Uint8Array(
    await subtle.encrypt(
      { name: 'AES-GCM', iv: buf(iv), additionalData: enc.encode(context) },
      key,
      buf(plaintext)
    )
  );
}

/** Opens sealed bytes; a wrong key, a changed byte or another context
 * throws WrongKeyError. */
export async function openBytes(
  subtle: SubtleCrypto,
  key: CryptoKey,
  ciphertext: Uint8Array,
  iv: Uint8Array,
  context = ''
): Promise<Uint8Array> {
  try {
    return new Uint8Array(
      await subtle.decrypt(
        { name: 'AES-GCM', iv: buf(iv), additionalData: enc.encode(context) },
        key,
        buf(ciphertext)
      )
    );
  } catch {
    throw new WrongKeyError();
  }
}

export interface KeyCheck {
  iv: Uint8Array;
  ct: Uint8Array;
}

const CHECK = 'physio key check';

/** A known value sealed with the key, to tell a wrong passphrase before any
 * data is touched. */
export async function makeKeyCheck(
  subtle: SubtleCrypto,
  key: CryptoKey,
  iv: Uint8Array
): Promise<KeyCheck> {
  return {
    iv,
    ct: await sealBytes(subtle, key, enc.encode(CHECK), iv, 'key-check'),
  };
}

export async function verifyKeyCheck(
  subtle: SubtleCrypto,
  key: CryptoKey,
  check: KeyCheck
): Promise<boolean> {
  try {
    const out = await openBytes(subtle, key, check.ct, check.iv, 'key-check');
    return new TextDecoder().decode(out) === CHECK;
  } catch {
    return false;
  }
}

// A sealed file: a small JSON document anyone can read the parameters of.
export const SEALED_FORMAT = 'physio-sealed';

const b64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000)
    s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

interface SealedHeader {
  format: typeof SEALED_FORMAT;
  version: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  data: string;
}

export async function sealFile(
  subtle: SubtleCrypto,
  passphrase: string,
  plaintext: Uint8Array,
  random: (n: number) => Uint8Array,
  iterations = KDF_ITERATIONS
): Promise<Uint8Array> {
  const salt = random(SALT_BYTES);
  const iv = random(IV_BYTES);
  const key = await deriveKey(subtle, passphrase, salt, iterations);
  const header: SealedHeader = {
    format: SEALED_FORMAT,
    version: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64(salt) },
    cipher: { name: 'AES-GCM', iv: b64(iv) },
    data: b64(await sealBytes(subtle, key, plaintext, iv, SEALED_FORMAT)),
  };
  return enc.encode(JSON.stringify(header));
}

function header(file: Uint8Array): SealedHeader | undefined {
  if (file[0] !== 0x7b) return undefined; // '{'
  try {
    const h = JSON.parse(
      new TextDecoder().decode(file)
    ) as Partial<SealedHeader>;
    return h.format === SEALED_FORMAT &&
      h.version === 1 &&
      h.kdf &&
      h.cipher &&
      typeof h.data === 'string'
      ? (h as SealedHeader)
      : undefined;
  } catch {
    return undefined;
  }
}

export const isSealedFile = (file: Uint8Array) => header(file) !== undefined;

export async function openFile(
  subtle: SubtleCrypto,
  passphrase: string,
  file: Uint8Array
): Promise<Uint8Array> {
  const h = header(file);
  if (!h) throw new Error('This is not a sealed physio file.');
  const key = await deriveKey(
    subtle,
    passphrase,
    unb64(h.kdf.salt),
    h.kdf.iterations
  );
  return openBytes(
    subtle,
    key,
    unb64(h.data),
    unb64(h.cipher.iv),
    SEALED_FORMAT
  );
}
