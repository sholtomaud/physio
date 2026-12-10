import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  KDF_ITERATIONS,
  WrongKeyError,
  deriveKey,
  isSealedFile,
  makeKeyCheck,
  openBytes,
  openFile,
  sealBytes,
  sealFile,
  verifyKeyCheck,
} from './sealed.ts';

const subtle = webcrypto.subtle as SubtleCrypto;
// Deterministic "randomness" for tests only; the app passes crypto.getRandomValues.
let seed = 1;
const rand = (n: number) =>
  Uint8Array.from(
    { length: n },
    () => (seed = (seed * 1103515245 + 12345) & 0xff)
  );
const FAST = 1000; // iterations for tests; the app uses KDF_ITERATIONS
const bytes = (s: string) => new TextEncoder().encode(s);

test('the app derives keys with PBKDF2-SHA-256 at 600,000 iterations', () => {
  assert.equal(KDF_ITERATIONS, 600_000);
});

test('bytes sealed with a key open with the same key and context', async () => {
  const key = await deriveKey(subtle, 'correct horse', rand(16), FAST);
  const iv = rand(12);
  const ct = await sealBytes(
    subtle,
    key,
    bytes('grip 30 kg'),
    iv,
    'checkins:"2026-12-09"'
  );
  assert.notDeepEqual(ct, bytes('grip 30 kg'));
  assert.equal(
    new TextDecoder().decode(
      await openBytes(subtle, key, ct, iv, 'checkins:"2026-12-09"')
    ),
    'grip 30 kg'
  );
});

test('a wrong key, a changed byte or another context is refused (tamper detection)', async () => {
  const salt = rand(16);
  const key = await deriveKey(subtle, 'correct horse', salt, FAST);
  const other = await deriveKey(subtle, 'wrong horse', salt, FAST);
  const iv = rand(12);
  const ct = await sealBytes(subtle, key, bytes('secret'), iv, 'a');
  await assert.rejects(openBytes(subtle, other, ct, iv, 'a'), WrongKeyError);
  const flipped = ct.slice();
  flipped[0] ^= 1;
  await assert.rejects(openBytes(subtle, key, flipped, iv, 'a'), WrongKeyError);
  await assert.rejects(openBytes(subtle, key, ct, iv, 'b'), WrongKeyError);
});

test('derived keys cannot be exported', async () => {
  const key = await deriveKey(subtle, 'p', rand(16), FAST);
  assert.equal(key.extractable, false);
  await assert.rejects(subtle.exportKey('raw', key));
});

test('a key check tells a right passphrase from a wrong one', async () => {
  const salt = rand(16);
  const key = await deriveKey(subtle, 'right', salt, FAST);
  const check = await makeKeyCheck(subtle, key, rand(12));
  assert.equal(await verifyKeyCheck(subtle, key, check), true);
  assert.equal(
    await verifyKeyCheck(
      subtle,
      await deriveKey(subtle, 'wrong', salt, FAST),
      check
    ),
    false
  );
});

test('a sealed file round-trips, and says what it is without the passphrase', async () => {
  const file = await sealFile(
    subtle,
    'pass phrase',
    bytes('PK zip bytes'),
    rand,
    FAST
  );
  assert.equal(isSealedFile(file), true);
  assert.equal(isSealedFile(bytes('PK\u0003\u0004')), false);
  const header = JSON.parse(new TextDecoder().decode(file));
  assert.equal(header.format, 'physio-sealed');
  assert.equal(header.kdf.name, 'PBKDF2');
  assert.equal(header.kdf.iterations, FAST);
  assert.equal(header.cipher.name, 'AES-GCM');
  assert.ok(!new TextDecoder().decode(file).includes('PK zip bytes'));
  assert.equal(
    new TextDecoder().decode(await openFile(subtle, 'pass phrase', file)),
    'PK zip bytes'
  );
});

test('a sealed file with the wrong passphrase or a changed byte is refused', async () => {
  const file = await sealFile(subtle, 'pass phrase', bytes('data'), rand, FAST);
  await assert.rejects(openFile(subtle, 'other', file), WrongKeyError);
  const header = JSON.parse(new TextDecoder().decode(file));
  const data = Buffer.from(header.data, 'base64');
  data[0] ^= 1;
  header.data = data.toString('base64');
  await assert.rejects(
    openFile(subtle, 'pass phrase', bytes(JSON.stringify(header))),
    WrongKeyError
  );
  await assert.rejects(
    openFile(subtle, 'x', bytes('{"format":"other"}')),
    /not a sealed physio file/
  );
  await assert.rejects(
    openFile(subtle, 'x', bytes('nope')),
    /not a sealed physio file/
  );
});
