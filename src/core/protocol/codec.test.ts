import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDecoder,
  encodeFrame,
  encodeSamples,
  FRAME_TYPE,
  type DecodedEvent,
} from './codec.ts';

const block = (seq: number, t0Us = seq * 1000) =>
  encodeSamples({ channel: 0, seq, t0Us, samples: [1, -2, 8388607] });

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

const hex = (b: Uint8Array) =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

const kinds = (events: DecodedEvent[]) =>
  events.map((e) => (e.kind === 'quality' ? `quality:${e.type}` : e.kind));

test('a sample frame has the documented byte layout (golden vector)', () => {
  // docs/protocol.md §3 lists these bytes; the firmware must produce them.
  const bytes = encodeSamples({
    channel: 2,
    seq: 7,
    t0Us: 1_000_000,
    samples: [1, -1],
  });
  assert.equal(
    hex(bytes),
    'a55a' + // sync
      '01' + // version
      '02' + // type: samples
      '1700' + // payload length 23
      '02' + // channel
      '07000000' + // seq
      '40420f0000000000' + // t0_us
      '0200' + // n
      '01000000' + // 1
      'ffffffff' + // -1
      hex(bytes.slice(-2))
  );
  assert.equal(bytes.length, 2 + 1 + 1 + 2 + 23 + 2);
});

test('sample blocks round-trip, split anywhere in the stream (DV-1)', () => {
  const stream = concat(block(0), block(1), block(2));
  for (let cut = 1; cut < stream.length; cut += 7) {
    const decoder = createDecoder();
    const events = [
      ...decoder.push(stream.slice(0, cut)),
      ...decoder.push(stream.slice(cut)),
    ];
    assert.deepEqual(kinds(events), ['samples', 'samples', 'samples']);
    const first = events[0];
    assert.ok(first.kind === 'samples');
    assert.deepEqual(Array.from(first.samples), [1, -2, 8388607]);
    assert.equal(first.t0Us, 0);
  }
});

test('a manifest frame decodes to its JSON object', () => {
  const manifest = { protocol: 1, hub: 'h' };
  const frame = encodeFrame(
    FRAME_TYPE.manifest,
    new TextEncoder().encode(JSON.stringify(manifest))
  );
  const [event] = createDecoder().push(frame);
  assert.deepEqual(event, { kind: 'manifest', manifest });
});

test('a dropped block is reported as a gap, never filled in (DV-3)', () => {
  const events = createDecoder().push(concat(block(0), block(1), block(4)));
  assert.deepEqual(kinds(events), [
    'samples',
    'samples',
    'quality:gap',
    'samples',
  ]);
  assert.deepEqual(events[2], {
    kind: 'quality',
    type: 'gap',
    channel: 0,
    detail: 'expected seq 2, got 4: 2 blocks missing',
  });
});

test('a duplicated block is reported and dropped (DV-3)', () => {
  const events = createDecoder().push(concat(block(0), block(1), block(1)));
  assert.deepEqual(kinds(events), ['samples', 'samples', 'quality:duplicate']);
});

test('a corrupted frame fails its CRC and the decoder resynchronises (DV-3)', () => {
  const bad = block(1);
  bad[12] ^= 0xff;
  const events = createDecoder().push(concat(block(0), bad, block(2)));
  assert.deepEqual(kinds(events), [
    'samples',
    'quality:crc',
    'quality:gap',
    'samples',
  ]);
});

test('noise between frames is skipped and reported once (DV-3)', () => {
  const noise = new Uint8Array([0x00, 0xa5, 0x13, 0x37]);
  const events = createDecoder().push(concat(noise, block(0)));
  assert.deepEqual(kinds(events), ['quality:resync', 'samples']);
});

test('unknown versions, types and oversize lengths are reported (DV-3)', () => {
  const unknownType = encodeFrame(0x7f, new Uint8Array([1]));
  const wrongVersion = encodeFrame(FRAME_TYPE.samples, new Uint8Array(), 9);
  const oversize = new Uint8Array([0xa5, 0x5a, 1, 2, 0xff, 0xff]);
  const events = createDecoder().push(
    concat(unknownType, wrongVersion, oversize, block(0))
  );
  assert.deepEqual(kinds(events), [
    'quality:unknown-type',
    'quality:version',
    'quality:oversize',
    'samples',
  ]);
});

test('a malformed sample payload is reported, not thrown (DV-3)', () => {
  const short = encodeFrame(FRAME_TYPE.samples, new Uint8Array([0, 1, 2]));
  const badJson = encodeFrame(
    FRAME_TYPE.manifest,
    new TextEncoder().encode('{')
  );
  const events = createDecoder().push(concat(short, badJson));
  assert.deepEqual(kinds(events), ['quality:malformed', 'quality:malformed']);
});

test('a status frame carries a hub message', () => {
  const frame = encodeFrame(
    FRAME_TYPE.status,
    new TextEncoder().encode('HX711 not ready')
  );
  assert.deepEqual(createDecoder().push(frame), [
    { kind: 'status', message: 'HX711 not ready' },
  ]);
});
