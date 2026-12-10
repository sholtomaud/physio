import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideUpdate, keyChange, signerText } from './trust.ts';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

test('a hub signed with the same key as the files takes the update', () => {
  const d = decideUpdate({ bundleKey: A, hubKey: A, knownKey: A });
  assert.equal(d.allowed, true);
  assert.match(d.message, /aaaaaaaaaaaaaaaa/);
});

test('a signed hub refuses unsigned files or another key, and says why', () => {
  const unsigned = decideUpdate({ bundleKey: null, hubKey: A, knownKey: A });
  assert.equal(unsigned.allowed, false);
  assert.match(unsigned.message, /unsigned/);
  const other = decideUpdate({ bundleKey: B, hubKey: A, knownKey: undefined });
  assert.equal(other.allowed, false);
  assert.match(other.message, /bbbbbbbbbbbbbbbb.*aaaaaaaaaaaaaaaa.*USB/);
  assert.equal(other.keyChanged, false);
});

test('an unsigned or pre-signing hub takes anything, and says so', () => {
  for (const hubKey of [null, undefined]) {
    const signed = decideUpdate({ bundleKey: A, hubKey, knownKey: undefined });
    assert.equal(signed.allowed, true);
    assert.match(signed.message, /takes only images signed/);
    const plain = decideUpdate({
      bundleKey: null,
      hubKey,
      knownKey: undefined,
    });
    assert.equal(plain.allowed, true);
    assert.match(plain.message, /anyone/);
  }
});

test('a hub whose key changed is held until the user accepts the new key', () => {
  const d = decideUpdate({ bundleKey: B, hubKey: B, knownKey: A });
  assert.equal(d.allowed, false);
  assert.equal(d.keyChanged, true);
  assert.match(d.message, /aaaaaaaaaaaaaaaa.*bbbbbbbbbbbbbbbb/);
  assert.equal(keyChange(A, A), undefined);
  assert.equal(keyChange(A, undefined), undefined);
  assert.equal(keyChange(null, A), undefined);
});

test('signerText names the key or warns that the files are unsigned', () => {
  assert.match(signerText(A), /Signed with key aaaaaaaaaaaaaaaa/);
  assert.match(signerText(null), /Unsigned/);
});
