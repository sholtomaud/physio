import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createDecoder, type DecodedEvent } from './codec.ts';
import { OTA_RESULT, OTA_TYPE, encodeOtaEmpty } from './ota.ts';
import { OtaUpload } from './ota-upload.ts';
import { SimulatedHub } from './sim-hub.ts';
import { validateManifest } from './manifest.ts';

const sha256 = (b: Uint8Array) =>
  new Uint8Array(createHash('sha256').update(b).digest());

function appImage(version: string, size = 5000) {
  const b = new Uint8Array(size).fill(0x5a);
  b.fill(0, 0, 0xb0);
  b[0] = 0xe9;
  b[12] = 9;
  new DataView(b.buffer).setUint32(0x20, 0xabcd5432, true);
  b.set(new TextEncoder().encode(version), 0x30);
  b.set(new TextEncoder().encode('physio-hub'), 0x50);
  return b;
}

const manifestOf = (events: DecodedEvent[]) => {
  const m = events.filter((e) => e.kind === 'manifest').at(-1);
  assert.ok(m && m.kind === 'manifest');
  const r = validateManifest(m.manifest);
  assert.deepEqual(r.problems, []);
  return r.manifest!;
};

/** Runs an upload against the hub; returns the last step. */
function upload(hub: SimulatedHub, image: Uint8Array, cutAfter = Infinity) {
  const up = new OtaUpload(image, sha256(image));
  const decoder = createDecoder();
  let frame: Uint8Array | undefined = up.start();
  let sent = 0;
  let step = { progress: 0 } as ReturnType<OtaUpload['onReply']>;
  while (frame && sent < cutAfter) {
    sent += 1;
    const events = decoder.push(hub.receive(frame));
    const reply = events.find((e) => e.kind === 'ota');
    assert.ok(reply && reply.kind === 'ota');
    step = up.onReply(reply);
    frame = step.send;
  }
  return step;
}

test('an update switches slots, boots pending, and holds once confirmed', () => {
  const hub = new SimulatedHub({ version: '0.3.0', sha256 });
  const decoder = createDecoder();
  assert.equal(manifestOf(decoder.push(hub.boot(0))).ota?.slot, 'ota_0');

  const step = upload(hub, appImage('0.3.1'));
  assert.equal(step.done, true);
  assert.equal(hub.restarted, true);

  const after = manifestOf(decoder.push(hub.boot(1_000_000)));
  assert.equal(after.firmware, '0.3.1');
  assert.deepEqual(after.ota, {
    slot: 'ota_1',
    state: 'pending-verify',
    previous: '0.3.0',
    rolledBack: null,
  });
  const events = decoder.push(hub.receive(encodeOtaEmpty(OTA_TYPE.confirm)));
  assert.deepEqual(events[0], {
    kind: 'ota',
    request: OTA_TYPE.confirm,
    result: OTA_RESULT.ok,
    next: 0,
  });
  assert.equal(manifestOf(events).ota?.state, 'valid');
  // A later reset keeps the confirmed image.
  assert.equal(manifestOf(decoder.push(hub.boot(5_000_000))).firmware, '0.3.1');
});

test('an interrupted update leaves the old image running', () => {
  const hub = new SimulatedHub({ version: '0.3.0', sha256 });
  hub.boot(0);
  upload(hub, appImage('0.3.1'), 3); // begin and two data frames, then unplugged
  const m = manifestOf(createDecoder().push(hub.boot(1_000_000)));
  assert.equal(m.firmware, '0.3.0');
  assert.equal(m.ota?.state, 'valid');
});

test('an image failing its self-test is rolled back and reported', () => {
  const hub = new SimulatedHub({
    version: '0.3.0',
    sha256,
    selfTest: (v) => v !== '0.3.1',
  });
  hub.boot(0);
  upload(hub, appImage('0.3.1'));
  const m = manifestOf(createDecoder().push(hub.boot(1_000_000)));
  assert.equal(m.firmware, '0.3.0');
  assert.equal(m.ota?.rolledBack, '0.3.1');
});

test('no confirm in time, or a reset first, rolls back', () => {
  const hub = new SimulatedHub({
    version: '0.3.0',
    sha256,
    confirmTimeoutUs: 1_000_000,
  });
  hub.boot(0);
  upload(hub, appImage('0.3.1'));
  hub.boot(10_000_000);
  hub.tick(10_500_000);
  assert.equal(hub.restarted, false);
  hub.tick(11_000_001);
  assert.equal(hub.restarted, true);
  const m = manifestOf(createDecoder().push(hub.boot(12_000_000)));
  assert.equal(m.firmware, '0.3.0');
  assert.equal(m.ota?.rolledBack, '0.3.1');

  upload(hub, appImage('0.3.2'));
  hub.boot(20_000_000); // pending
  const m2 = manifestOf(createDecoder().push(hub.boot(21_000_000))); // reset
  assert.equal(m2.firmware, '0.3.0');
  assert.equal(m2.ota?.rolledBack, '0.3.2');
});

test('a wrong hash or a non-app image is refused and nothing switches', () => {
  const hub = new SimulatedHub({ version: '0.3.0', sha256 });
  hub.boot(0);
  const image = appImage('0.3.1');
  const up = new OtaUpload(image, new Uint8Array(32)); // wrong hash
  const decoder = createDecoder();
  let frame: Uint8Array | undefined = up.start();
  let step: ReturnType<OtaUpload['onReply']> | undefined;
  while (frame) {
    const reply: DecodedEvent | undefined = decoder
      .push(hub.receive(frame))
      .find((e) => e.kind === 'ota');
    assert.ok(reply && reply.kind === 'ota');
    step = up.onReply(reply);
    frame = step.send;
  }
  assert.match(step!.error!, /bad-hash/);
  assert.equal(hub.restarted, false);
  assert.equal(hub.version, '0.3.0');

  const notApp = new Uint8Array(3000).fill(1);
  assert.match(upload(hub, notApp).error!, /bad-image/);
  assert.equal(hub.version, '0.3.0');
});

test('protocol errors get their results', () => {
  const hub = new SimulatedHub({ version: '0.3.0', sha256, slotSize: 4096 });
  hub.boot(0);
  const decoder = createDecoder();
  const result = (bytes: Uint8Array) => {
    const e = decoder.push(hub.receive(bytes)).find((x) => x.kind === 'ota');
    return e && e.kind === 'ota' ? e.result : undefined;
  };
  assert.equal(result(encodeOtaEmpty(OTA_TYPE.end)), OTA_RESULT.badState);
  assert.equal(result(encodeOtaEmpty(OTA_TYPE.confirm)), OTA_RESULT.badState);
  assert.match(upload(hub, appImage('0.3.1', 8000)).error!, /too-large/);
  // 'M' between frames asks for the manifest.
  assert.ok(
    decoder
      .push(hub.receive(Uint8Array.of(0x4d)))
      .some((e) => e.kind === 'manifest')
  );
  // Samples flow.
  assert.ok(decoder.push(hub.tick(300_000)).some((e) => e.kind === 'samples'));
});
