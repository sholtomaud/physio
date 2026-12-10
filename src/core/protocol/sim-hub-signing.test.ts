import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createDecoder, type DecodedEvent } from './codec.ts';
import { OtaUpload } from './ota-upload.ts';
import { SimulatedHub } from './sim-hub.ts';
import { validateManifest } from './manifest.ts';
import { validateOta } from './ota.ts';

// #70: a hub built with signed apps takes only images signed with the key
// of the app it runs, and reports that key in its manifest.

const sha256 = (b: Uint8Array) =>
  new Uint8Array(createHash('sha256').update(b).digest());
const hex = (b: Uint8Array) => Buffer.from(sha256(b)).toString('hex');

function appImage(version: string) {
  const b = new Uint8Array(5000).fill(0x5a);
  b.fill(0, 0, 0xb0);
  b[0] = 0xe9;
  b[12] = 9;
  new DataView(b.buffer).setUint32(0x20, 0xabcd5432, true);
  b.set(new TextEncoder().encode(version), 0x30);
  b.set(new TextEncoder().encode('physio-hub'), 0x50);
  return b;
}

/** espsecure's layout: padded to 64 KB, then one signature sector. */
function sign(app: Uint8Array, keyFill: number) {
  const out = new Uint8Array(0x10000 + 4096).fill(0xff);
  out.fill(0, 0, 0x10000);
  out.set(app);
  out[0x10000] = 0xe7;
  out[0x10001] = 0x02;
  out.set(sha256(out.subarray(0, 0x10000)), 0x10004);
  out.fill(keyFill, 0x10024, 0x10024 + 776);
  return out;
}
const keyOf = (fill: number) => hex(new Uint8Array(776).fill(fill));

const manifestOf = (events: DecodedEvent[]) => {
  const m = events.filter((e) => e.kind === 'manifest').at(-1);
  assert.ok(m && m.kind === 'manifest');
  const r = validateManifest(m.manifest);
  assert.deepEqual(r.problems, []);
  return r.manifest!;
};

function upload(hub: SimulatedHub, image: Uint8Array) {
  const up = new OtaUpload(image, sha256(image));
  const decoder = createDecoder();
  let frame: Uint8Array | undefined = up.start();
  let step = { progress: 0 } as ReturnType<OtaUpload['onReply']>;
  while (frame) {
    const events: DecodedEvent[] = decoder.push(hub.receive(frame));
    const reply = events.find((e) => e.kind === 'ota');
    assert.ok(reply && reply.kind === 'ota');
    step = up.onReply(reply);
    frame = step.send;
  }
  return step;
}

test('a signed hub reports its key and takes an image signed with it', () => {
  const hub = new SimulatedHub({
    version: '0.3.0',
    sha256,
    signingKey: keyOf(1),
  });
  const decoder = createDecoder();
  assert.equal(manifestOf(decoder.push(hub.boot(0))).ota?.signingKey, keyOf(1));
  assert.equal(upload(hub, sign(appImage('0.4.0'), 1)).done, true);
  const after = manifestOf(decoder.push(hub.boot(1_000_000)));
  assert.equal(after.firmware, '0.4.0');
  assert.equal(after.ota?.signingKey, keyOf(1));
});

test('a signed hub refuses an unsigned image or one signed with another key', () => {
  for (const image of [appImage('0.4.0'), sign(appImage('0.4.0'), 2)]) {
    const hub = new SimulatedHub({
      version: '0.3.0',
      sha256,
      signingKey: keyOf(1),
    });
    hub.boot(0);
    const step = upload(hub, image);
    assert.equal(step.error, 'the hub refused end: bad-image');
    assert.equal(hub.restarted, false);
    assert.equal(hub.version, '0.3.0');
  }
});

test('a signed hub refuses an image changed after signing', () => {
  const hub = new SimulatedHub({
    version: '0.3.0',
    sha256,
    signingKey: keyOf(1),
  });
  hub.boot(0);
  const image = sign(appImage('0.4.0'), 1);
  image[0x200] ^= 1;
  assert.equal(upload(hub, image).error, 'the hub refused end: bad-image');
});

test('an unsigned hub reports null and takes a signed image, which then holds the key', () => {
  const hub = new SimulatedHub({ version: '0.3.0', sha256, signingKey: null });
  const decoder = createDecoder();
  assert.equal(manifestOf(decoder.push(hub.boot(0))).ota?.signingKey, null);
  assert.equal(upload(hub, sign(appImage('0.4.0'), 3)).done, true);
  assert.equal(manifestOf(decoder.push(hub.boot(1))).ota?.signingKey, keyOf(3));
});

test('validateOta accepts a key, null or none, and refuses anything else', () => {
  const base = {
    slot: 'ota_0',
    state: 'valid',
    previous: null,
    rolledBack: null,
  };
  assert.deepEqual(validateOta(base), []);
  assert.deepEqual(validateOta({ ...base, signingKey: null }), []);
  assert.deepEqual(validateOta({ ...base, signingKey: 'a'.repeat(64) }), []);
  for (const bad of ['A'.repeat(64), 'a'.repeat(63), 7])
    assert.equal(validateOta({ ...base, signingKey: bad }).length, 1);
});
