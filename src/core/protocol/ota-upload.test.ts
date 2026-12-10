import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OTA_CHUNK, OTA_RESULT, OTA_TYPE } from './ota.ts';
import { OtaUpload, shouldConfirm } from './ota-upload.ts';

const image = new Uint8Array(2 * OTA_CHUNK + 10).map((_, i) => i & 0xff);
const sha = new Uint8Array(32).fill(9);
const typeOf = (frame: Uint8Array) => frame[3];
const offsetOf = (frame: Uint8Array) =>
  new DataView(frame.buffer, frame.byteOffset).getUint32(6, true);
const ok = (request: number, next: number) => ({
  request,
  result: OTA_RESULT.ok,
  next,
});

test('an upload sends begin, the data in order, then end', () => {
  const up = new OtaUpload(image, sha);
  const begin = up.start();
  assert.equal(typeOf(begin), OTA_TYPE.begin);
  let step = up.onReply(ok(OTA_TYPE.begin, 0));
  const offsets: number[] = [];
  while (step.send && typeOf(step.send) === OTA_TYPE.data) {
    offsets.push(offsetOf(step.send));
    const next = Math.min(image.length, offsetOf(step.send) + OTA_CHUNK);
    step = up.onReply(ok(OTA_TYPE.data, next));
  }
  assert.deepEqual(offsets, [0, OTA_CHUNK, 2 * OTA_CHUNK]);
  assert.equal(typeOf(step.send!), OTA_TYPE.end);
  assert.equal(step.progress, 1);
  const done = up.onReply(ok(OTA_TYPE.end, image.length));
  assert.equal(done.done, true);
  assert.equal(done.send, undefined);
});

test('bad-offset resends from where the hub is', () => {
  const up = new OtaUpload(image, sha);
  up.start();
  up.onReply(ok(OTA_TYPE.begin, 0));
  const step = up.onReply({
    request: OTA_TYPE.data,
    result: OTA_RESULT.badOffset,
    next: OTA_CHUNK,
  });
  assert.equal(offsetOf(step.send!), OTA_CHUNK);
});

test('a timeout resends the last frame, then gives up', () => {
  const up = new OtaUpload(image, sha, 2);
  const begin = up.start();
  assert.deepEqual(up.onTimeout().send, begin);
  assert.deepEqual(up.onTimeout().send, begin);
  const last = up.onTimeout();
  assert.equal(last.send, undefined);
  assert.match(last.error!, /no answer/);
});

test('a failure result stops the upload with its name', () => {
  const small = image.subarray(0, 10);
  const up = new OtaUpload(small, sha);
  up.start();
  up.onReply(ok(OTA_TYPE.begin, 0));
  const end = up.onReply(ok(OTA_TYPE.data, 10));
  assert.equal(typeOf(end.send!), OTA_TYPE.end);
  const step = up.onReply({
    request: OTA_TYPE.end,
    result: OTA_RESULT.badHash,
    next: 10,
  });
  assert.match(step.error!, /refused end: bad-hash/);
  assert.equal(step.send, undefined);
  assert.equal(up.onTimeout().send, undefined);
});

test('replies to other requests are ignored', () => {
  const up = new OtaUpload(image, sha);
  up.start();
  assert.deepEqual(up.onReply(ok(OTA_TYPE.confirm, 0)), {
    progress: 0,
  });
});

test('confirm only for the version sent, pending, with samples flowing', () => {
  const manifest = {
    firmware: '0.3.1',
    ota: {
      slot: 'ota_1',
      state: 'pending-verify',
      previous: '0.3.0',
      rolledBack: null,
    },
  } as const;
  assert.equal(shouldConfirm(manifest, '0.3.1', 1), true);
  assert.equal(shouldConfirm(manifest, '0.3.1', 0), false);
  assert.equal(shouldConfirm(manifest, '0.3.2', 1), false);
  assert.equal(
    shouldConfirm(
      { ...manifest, ota: { ...manifest.ota, state: 'valid' } },
      '0.3.1',
      1
    ),
    false
  );
  assert.equal(shouldConfirm({ firmware: '0.3.1' }, '0.3.1', 1), false);
});
