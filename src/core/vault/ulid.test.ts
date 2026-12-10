import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ULID_PATTERN, ulid, ulidTime } from './ulid.ts';

test('ulid matches the spec: time prefix, entropy suffix, 26 Crockford characters', () => {
  // The spec's example time, 1469918176385 ms → 01ARYZ6S41.
  const id = ulid(1469918176385, new Uint8Array(10));
  assert.equal(id, '01ARYZ6S410000000000000000');
  assert.match(id, ULID_PATTERN);
  assert.equal(
    ulid(0, new Uint8Array(10).fill(0xff)),
    '0000000000ZZZZZZZZZZZZZZZZ'
  );
  assert.equal(ulidTime(id), 1469918176385);
});

test('ulids sort by time', () => {
  const e = new Uint8Array(10).fill(7);
  const ids = [3, 1, 2].map((t) => ulid(1_700_000_000_000 + t, e));
  assert.deepEqual([...ids].sort(), [ids[1], ids[2], ids[0]]);
});

test('ulid refuses bad time or short entropy', () => {
  assert.throws(() => ulid(-1, new Uint8Array(10)));
  assert.throws(() => ulid(1.5, new Uint8Array(10)));
  assert.throws(() => ulid(2 ** 48, new Uint8Array(10)));
  assert.throws(() => ulid(1, new Uint8Array(9)));
});
