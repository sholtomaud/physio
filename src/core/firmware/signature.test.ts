import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SIG_SECTOR, shortKey, signatureSector } from './signature.ts';
import { checkBundle, type BundleFile } from './bundle.ts';

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest();

/** What `espsecure sign-data --version 2` writes: the image padded to
 * 64 KB, then a 4 KB sector with one block (#70). */
function signedImage(app: Uint8Array, keyFill = 7): Uint8Array {
  const padded = Math.ceil(app.length / 0x10000) * 0x10000;
  const out = new Uint8Array(padded + SIG_SECTOR).fill(0xff);
  out.fill(0, 0, padded);
  out.set(app, 0);
  const at = padded;
  out[at] = 0xe7;
  out[at + 1] = 0x02;
  out.fill(0, at + 2, at + 4);
  out.set(sha(out.subarray(0, padded)), at + 4);
  out.fill(keyFill, at + 36, at + 812);
  return out;
}

test('signatureSector finds the block, the signed image and the key field', () => {
  const img = signedImage(new Uint8Array(0x1234).fill(3));
  const s = signatureSector(img);
  assert.ok(s);
  assert.equal(s.signed.length, 0x10000);
  assert.deepEqual(Array.from(s.imageDigest), Array.from(sha(s.signed)));
  assert.equal(s.key.length, 776);
  assert.ok(s.key.every((b) => b === 7));
});

test('signatureSector says an unsigned or odd-sized image is unsigned', () => {
  assert.equal(signatureSector(new Uint8Array(0x200)), undefined);
  assert.equal(signatureSector(new Uint8Array(3 * SIG_SECTOR + 1)), undefined);
  const noMagic = signedImage(new Uint8Array(16));
  noMagic[noMagic.length - SIG_SECTOR] = 0xff;
  assert.equal(signatureSector(noMagic), undefined);
  const v1 = signedImage(new Uint8Array(16));
  v1[v1.length - SIG_SECTOR + 1] = 0x01;
  assert.equal(signatureSector(v1), undefined);
});

test('shortKey gives the first 16 hex digits', () => {
  assert.equal(shortKey('2605322a5408439a2bbe4a8e'), '2605322a5408439a');
});

const hex = async (b: Uint8Array) => sha(b).toString('hex');

/** A minimal app image with an esp_app_desc_t, as in bundle.test.ts. */
function app() {
  const b = new Uint8Array(0x200);
  b[0] = 0xe9;
  b[12] = 9;
  new DataView(b.buffer).setUint32(0x20, 0xabcd5432, true);
  const put = (at: number, s: string) => b.set(new TextEncoder().encode(s), at);
  put(0x30, '0.4.0');
  put(0x50, 'physio-hub');
  put(0x90, 'v6.1.1');
  return b;
}

async function bundleWith(image: Uint8Array): Promise<BundleFile[]> {
  const bins: Record<string, Uint8Array> = {
    'bootloader.bin': new Uint8Array(0x100).fill(1),
    'partition-table.bin': new Uint8Array(0xc00).fill(2),
    'ota_data_initial.bin': new Uint8Array(0x2000).fill(0xff),
    'physio-hub.bin': image,
  };
  const sums: string[] = [];
  for (const [n, b] of Object.entries(bins)) sums.push(`${await hex(b)}  ${n}`);
  const text = (s: string) => new TextEncoder().encode(s);
  return [
    {
      name: 'flash_args',
      bytes: text(
        '--flash-mode dio --flash-freq 80m --flash-size 4MB\n0x0 bootloader.bin\n' +
          '0x8000 partition-table.bin\n0xd000 ota_data_initial.bin\n0x10000 physio-hub.bin\n'
      ),
    },
    { name: 'SHA256SUMS', bytes: text(sums.join('\n') + '\n') },
    ...Object.entries(bins).map(([name, bytes]) => ({ name, bytes })),
  ];
}

test('checkBundle reports the fingerprint of the key that signed the app', async () => {
  const img = signedImage(app(), 5);
  const r = await checkBundle(await bundleWith(img), hex);
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.plan.signingKey, await hex(new Uint8Array(776).fill(5)));
  assert.equal(r.plan.version, '0.4.0');
});

test('checkBundle reports an unsigned app as unsigned', async () => {
  const r = await checkBundle(await bundleWith(app()), hex);
  assert.ok(r.ok);
  assert.equal(r.plan.signingKey, null);
});

test('checkBundle refuses an app changed after it was signed', async () => {
  const img = signedImage(app());
  img[0x100] ^= 1; // SHA256SUMS is made after, so only the signature notices
  const r = await checkBundle(await bundleWith(img), hex);
  assert.ok(!r.ok);
  assert.match(r.problems.join(' '), /changed after signing/);
});
