import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { createDecoder } from './codec.ts';
import {
  OTA_CHUNK,
  OTA_RESULT,
  OTA_TYPE,
  encodeOtaBegin,
  encodeOtaData,
  encodeOtaReply,
  encodeOtaEmpty,
  otaResultName,
  validateOta,
} from './ota.ts';

const hex = (b: Uint8Array) =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const vectors = () => {
  const doc = fs.readFileSync('docs/protocol.md', 'utf8');
  const section = doc.split('## 7. Firmware updates (OTA)')[1];
  const blocks = section.split('### Golden vectors')[1].split('```');
  return [blocks[1], blocks[3]].map((b) => b.replace(/\s+/g, ''));
};

test('OTA frames match the golden vectors in docs/protocol.md §7', () => {
  const image = Uint8Array.from([0xde, 0xad, 0xbe, 0xef]);
  const sha = createHash('sha256').update(image).digest();
  assert.equal(
    hex(sha),
    '5f78c33274e43fa9de5659265c1d917e25c03722dcb0b8d27db8d5feaa813953'
  );
  const [begin, reply] = vectors();
  assert.equal(hex(encodeOtaBegin(image.length, sha)), begin);
  assert.equal(hex(encodeOtaReply(OTA_TYPE.data, OTA_RESULT.ok, 4)), reply);
});

test('replies decode as OTA events', () => {
  const events = createDecoder().push(
    encodeOtaReply(OTA_TYPE.data, OTA_RESULT.badOffset, 2048)
  );
  assert.deepEqual(events, [
    {
      kind: 'ota',
      request: OTA_TYPE.data,
      result: OTA_RESULT.badOffset,
      next: 2048,
    },
  ]);
  assert.equal(otaResultName(OTA_RESULT.badOffset), 'bad-offset');
  assert.equal(otaResultName(99), 'result 99');
  const bad = createDecoder().push(
    encodeOtaEmpty(OTA_TYPE.reply) // a reply with no payload
  );
  assert.equal(bad[0].kind, 'quality');
});

test('data frames carry an offset and at most OTA_CHUNK bytes', () => {
  const frame = encodeOtaData(0x1234, new Uint8Array(OTA_CHUNK).fill(7));
  assert.equal(frame[3], OTA_TYPE.data);
  assert.equal(frame[4] | (frame[5] << 8), 4 + OTA_CHUNK);
  assert.deepEqual([...frame.subarray(6, 10)], [0x34, 0x12, 0, 0]);
  assert.throws(() => encodeOtaData(0, new Uint8Array(OTA_CHUNK + 1)));
  assert.throws(() => encodeOtaData(0, new Uint8Array(0)));
  assert.throws(() => encodeOtaBegin(4, new Uint8Array(31)));
});

test('the manifest ota field is checked', () => {
  assert.deepEqual(
    validateOta({
      slot: 'ota_1',
      state: 'pending-verify',
      previous: '0.3.0',
      rolledBack: null,
    }),
    []
  );
  assert.deepEqual(validateOta(undefined), []);
  assert.deepEqual(
    validateOta({
      slot: 'factory',
      state: 'maybe',
      previous: 3,
      rolledBack: '',
    }),
    [
      'ota.slot: must be ota_0 or ota_1',
      'ota.state: must be valid or pending-verify',
      'ota.previous: must be a string or null',
      'ota.rolledBack: must be a string or null',
    ]
  );
  assert.deepEqual(validateOta('x'), ['ota: must be an object']);
});
