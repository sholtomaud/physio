import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  appDescription,
  checkBundle,
  parseFlashArgs,
  parseSha256Sums,
  type BundleFile,
} from './bundle.ts';

const sha256 = async (b: Uint8Array) =>
  createHash('sha256').update(b).digest('hex');

/** A minimal ESP-IDF app image: header, segment header, esp_app_desc_t. */
function appImage(version = '0.3.0', project = 'physio-hub', chipId = 9) {
  const b = new Uint8Array(0x200);
  b[0] = 0xe9;
  b[12] = chipId;
  new DataView(b.buffer).setUint32(0x20, 0xabcd5432, true);
  const put = (at: number, s: string) => b.set(new TextEncoder().encode(s), at);
  put(0x30, version);
  put(0x50, project);
  put(0x90, 'v6.1.1');
  return b;
}

const FLASH_ARGS = `--flash-mode dio --flash-freq 80m --flash-size 4MB
0x0 bootloader/bootloader.bin
0x8000 partition_table/partition-table.bin
0xd000 ota_data_initial.bin
0x10000 physio-hub.bin
`;

/** The files `make firmware` writes. Binary overrides get a fresh hash,
 * unless `stale` keeps the original SHA256SUMS. */
async function bundle(
  overrides: Record<string, Uint8Array | string> = {},
  stale = false
) {
  const bins: Record<string, Uint8Array> = {
    'bootloader.bin': new Uint8Array(0x100).fill(1),
    'partition-table.bin': new Uint8Array(0xc00).fill(2),
    'ota_data_initial.bin': new Uint8Array(0x2000).fill(0xff),
    'physio-hub.bin': appImage(),
  };
  for (const [n, v] of Object.entries(overrides))
    if (!stale && v instanceof Uint8Array) bins[n] = v;
  const sums = (
    await Promise.all(
      Object.entries(bins).map(async ([n, b]) => `${await sha256(b)}  ${n}`)
    )
  ).join('\n');
  const files: Record<string, Uint8Array | string> = {
    flash_args: FLASH_ARGS,
    SHA256SUMS: sums + '\n',
    ...bins,
    ...overrides,
  };
  return Object.entries(files).map(([name, v]): BundleFile => ({
    name,
    bytes: typeof v === 'string' ? new TextEncoder().encode(v) : v,
  }));
}

test('parseFlashArgs reads the flash settings and images by file name', () => {
  const p = parseFlashArgs(FLASH_ARGS);
  assert.deepEqual(p.settings, {
    flashMode: 'dio',
    flashFreq: '80m',
    flashSize: '4MB',
  });
  assert.deepEqual(p.images, [
    { address: 0x0, file: 'bootloader.bin' },
    { address: 0x8000, file: 'partition-table.bin' },
    { address: 0xd000, file: 'ota_data_initial.bin' },
    { address: 0x10000, file: 'physio-hub.bin' },
  ]);
  assert.deepEqual(p.problems, []);
});

test('parseFlashArgs reports lines it cannot read', () => {
  const p = parseFlashArgs('--flash-size 4MB\nzz bootloader.bin\n0x0\n');
  assert.equal(p.problems.length, 2);
});

test('parseSha256Sums reads sha256sum output, text or binary mode', () => {
  const sums = parseSha256Sums(
    `${'a'.repeat(64)}  bootloader.bin\n${'B'.repeat(64)} *build/physio-hub.bin\n\njunk\n`
  );
  assert.equal(sums.get('bootloader.bin'), 'a'.repeat(64));
  assert.equal(sums.get('physio-hub.bin'), 'b'.repeat(64));
  assert.equal(sums.size, 2);
});

test('appDescription reads the version and project from an app image', () => {
  assert.deepEqual(appDescription(appImage('1.2.3')), {
    version: '1.2.3',
    projectName: 'physio-hub',
    idfVersion: 'v6.1.1',
    chipId: 9,
  });
  assert.equal(appDescription(new Uint8Array(0x100).fill(1)), undefined);
  assert.equal(appDescription(new Uint8Array(8)), undefined);
});

test('a complete bundle with matching hashes gives a flash plan', async () => {
  const r = await checkBundle(await bundle(), sha256);
  assert.ok(r.ok, r.ok ? '' : r.problems.join('; '));
  assert.equal(r.plan.version, '0.3.0');
  assert.deepEqual(
    r.plan.images.map((i) => [i.address, i.file]),
    [
      [0x0, 'bootloader.bin'],
      [0x8000, 'partition-table.bin'],
      [0xd000, 'ota_data_initial.bin'],
      [0x10000, 'physio-hub.bin'],
    ]
  );
  assert.equal(r.plan.settings.flashSize, '4MB');
});

test('a hash mismatch refuses the bundle', async () => {
  const tampered = appImage();
  tampered[0x1ff] = 0x42;
  const r = await checkBundle(
    await bundle({ 'physio-hub.bin': tampered }, true),
    sha256
  );
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.problems.join('\n'), /physio-hub\.bin.*SHA-256/);
});

test('missing files and missing hashes refuse the bundle', async () => {
  const files = (await bundle()).filter((f) => f.name !== 'bootloader.bin');
  const r1 = await checkBundle(files, sha256);
  assert.match(
    r1.ok ? '' : r1.problems.join('\n'),
    /bootloader\.bin is missing/
  );

  const noSums = (await bundle()).filter((f) => f.name !== 'SHA256SUMS');
  const r2 = await checkBundle(noSums, sha256);
  assert.match(r2.ok ? '' : r2.problems.join('\n'), /SHA256SUMS/);

  const r3 = await checkBundle(await bundle({ SHA256SUMS: '' }), sha256);
  assert.match(r3.ok ? '' : r3.problems.join('\n'), /no SHA-256/);

  const noArgs = (await bundle()).filter((f) => f.name !== 'flash_args');
  const r4 = await checkBundle(noArgs, sha256);
  assert.match(r4.ok ? '' : r4.problems.join('\n'), /flash_args/);
});

test('an image for another project or chip is refused', async () => {
  const other = appImage('1.0.0', 'blink');
  const r = await checkBundle(
    await bundle({ 'physio-hub.bin': other }),
    sha256
  );
  assert.equal(r.ok, false);
  const s3 = appImage('1.0.0', 'physio-hub', 5);
  const r2 = await checkBundle(await bundle({ 'physio-hub.bin': s3 }), sha256);
  assert.match(r2.ok ? '' : r2.problems.join('\n'), /ESP32-S3/);
});

test('overlapping, unaligned or oversized images are refused', async () => {
  const overlap = FLASH_ARGS.replace('0x8000 partition', '0x0080 partition');
  const r = await checkBundle(await bundle({ flash_args: overlap }), sha256);
  assert.match(r.ok ? '' : r.problems.join('\n'), /overlap|4 KB/);

  const big = FLASH_ARGS.replace('--flash-size 4MB', '--flash-size 64KB');
  const r2 = await checkBundle(await bundle({ flash_args: big }), sha256);
  assert.match(r2.ok ? '' : r2.problems.join('\n'), /past the end/);
});
