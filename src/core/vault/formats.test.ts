import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, parseSignalCsv, signalCsv, toCsv } from './csv.ts';
import { edfNumber, writeEdf } from './edf.ts';
import { crc32, readZip, writeZip } from './zip.ts';

test('CSV quotes what needs quoting', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(['a', 'b']), 'a b');
  assert.equal(toCsv(['x', 'y'], [[1, 'two']]), 'x,y\r\n1,two\r\n');
});

test('a signal CSV round-trips its samples', () => {
  const s = [0.5, -1.25, 3];
  const csv = signalCsv(s, 2, 'ECG', 'mV');
  assert.ok(csv.startsWith('time_s,ECG (mV)\r\n0,0.5\r\n0.5,-1.25\r\n1,3\r\n'));
  assert.deepEqual(parseSignalCsv(csv), s);
});

const ascii = (b: Uint8Array, at: number, n: number) =>
  String.fromCharCode(...b.subarray(at, at + n)).trimEnd();

test('EDF+ header: continuous, two signals, 1-second records, timekeeping annotations', () => {
  const samples = Array.from({ length: 25 }, (_, i) => Math.sin(i / 3));
  const edf = writeEdf(
    { label: 'ECG I', unit: 'mV', fs: 10, samples },
    { start: { year: 2026, month: 12, day: 9, hour: 8, minute: 5, second: 3 } }
  );
  assert.equal(ascii(edf, 0, 8), '0');
  assert.equal(ascii(edf, 88, 80), 'Startdate 09-DEC-2026 X X X');
  assert.equal(ascii(edf, 168, 8), '09.12.26');
  assert.equal(ascii(edf, 176, 8), '08.05.03');
  assert.equal(ascii(edf, 184, 8), '768');
  assert.equal(ascii(edf, 192, 44), 'EDF+C');
  assert.equal(ascii(edf, 236, 8), '3'); // ceil(25 / 10)
  assert.equal(ascii(edf, 244, 8), '1');
  assert.equal(ascii(edf, 252, 4), '2');
  assert.equal(ascii(edf, 256, 16), 'ECG I');
  assert.equal(ascii(edf, 272, 16), 'EDF Annotations');
  assert.equal(edf.length, 768 + 3 * 2 * (10 + 30));
  // Record 2 starts with its timekeeping TAL "+2\x14\x14\0".
  const rec2 = 768 + 2 * 80 + 20;
  assert.equal(ascii(edf, rec2, 2), '+2');
  assert.deepEqual([...edf.subarray(rec2 + 2, rec2 + 5)], [0x14, 0x14, 0]);
});

test('EDF+ samples scale back to their values within one digital step', () => {
  const samples = [-2, -1, 0, 0.5, 2];
  const edf = writeEdf(
    { label: 'X', unit: 'kg', fs: 5, samples },
    { start: { year: 2026, month: 1, day: 1, hour: 0, minute: 0, second: 0 } }
  );
  const v = new DataView(edf.buffer);
  const pmin = Number(ascii(edf, 256 + 2 * (16 + 80 + 8), 8));
  const pmax = Number(ascii(edf, 256 + 2 * (16 + 80 + 8 + 8), 8));
  const step = (pmax - pmin) / 65535;
  samples.forEach((x, i) => {
    const d = v.getInt16(768 + 2 * i, true);
    const back = pmin + (d + 32768) * step;
    assert.ok(Math.abs(back - x) <= step, `${x} vs ${back}`);
  });
});

test('EDF+ refuses a fractional sample rate; numbers fit 8 characters', () => {
  assert.throws(() =>
    writeEdf(
      { label: 'X', unit: '', fs: 2.5, samples: [1] },
      { start: { year: 2026, month: 1, day: 1, hour: 0, minute: 0, second: 0 } }
    )
  );
  assert.equal(edfNumber(1.23456789), '1.234568');
  assert.equal(edfNumber(-123456.789), '-123457');
  assert.ok(edfNumber(1e12).length <= 8);
});

test('zip: CRC-32 check value, and what writeZip writes readZip reads', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const entries = [
    {
      path: 'physio-vault/manifest.json',
      data: new TextEncoder().encode('{"a":1}'),
    },
    { path: 'physio-vault/signals/ä.csv', data: new Uint8Array([1, 2, 3]) },
    { path: 'empty', data: new Uint8Array() },
  ];
  assert.deepEqual(readZip(writeZip(entries)), entries);
});

test('readZip refuses damaged or foreign files', () => {
  const zip = writeZip([{ path: 'a', data: new Uint8Array([1, 2, 3]) }]);
  const bad = zip.slice();
  bad[30 + 1] ^= 0xff; // the data byte after the name "a"
  assert.throws(() => readZip(bad), /CRC/);
  assert.throws(() => readZip(new Uint8Array(30)), /not a zip/);
  const deflated = zip.slice();
  new DataView(deflated.buffer).setUint16(zip.length - 22 - 47 + 10, 8, true);
  assert.throws(() => readZip(deflated), /compressed/);
});
