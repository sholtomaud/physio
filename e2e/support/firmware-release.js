// Firmware files as `make firmware` writes them (build/release), with a
// minimal physio-hub app image at `version`, for setInputFiles.
import { createHash } from 'node:crypto';

const sha256 = (b) => createHash('sha256').update(b).digest('hex');

export function appImage(version, size = 0x3000) {
  const b = Buffer.alloc(size, 0x5a);
  b.fill(0, 0, 0xb0);
  b[0] = 0xe9;
  b[12] = 9; // ESP32-S3
  b.writeUInt32LE(0xabcd5432, 0x20);
  b.write(version, 0x30);
  b.write('physio-hub', 0x50);
  b.write('v6.1.1', 0x90);
  return b;
}

/** espsecure's layout (#70): the app padded to 64 KB, then a 4 KB sector
 * whose block holds the image's SHA-256 and a key field filled with
 * `keyFill`. The RSA signature is left blank: the app never checks it. */
export function sign(app, keyFill) {
  const padded = Math.ceil(app.length / 0x10000) * 0x10000;
  const out = Buffer.alloc(padded + 0x1000, 0xff);
  out.fill(0, 0, padded);
  app.copy(out);
  out[padded] = 0xe7;
  out[padded + 1] = 0x02;
  out.fill(0, padded + 2, padded + 4);
  createHash('sha256')
    .update(out.subarray(0, padded))
    .digest()
    .copy(out, padded + 4);
  out.fill(keyFill, padded + 36, padded + 812);
  return out;
}

/** The fingerprint of the key `sign(app, keyFill)` uses. */
export const keyOf = (keyFill) => sha256(Buffer.alloc(776, keyFill));

export function release(version, appSize, keyFill) {
  const app = appImage(version, appSize);
  const bins = {
    'bootloader.bin': Buffer.alloc(0x500, 0x11),
    'partition-table.bin': Buffer.alloc(0xc00, 0x22),
    'ota_data_initial.bin': Buffer.alloc(0x2000, 0xff),
    'physio-hub.bin': keyFill === undefined ? app : sign(app, keyFill),
  };
  const sums = Object.entries(bins)
    .map(([n, b]) => `${sha256(b)}  ${n}`)
    .join('\n');
  const flashArgs = [
    '--flash-mode dio --flash-freq 80m --flash-size 4MB',
    '0x0 bootloader.bin',
    '0x8000 partition-table.bin',
    '0xd000 ota_data_initial.bin',
    '0x10000 physio-hub.bin',
  ].join('\n');
  return [
    ...Object.entries(bins).map(([name, buffer]) => ({
      name,
      mimeType: 'application/octet-stream',
      buffer,
    })),
    { name: 'SHA256SUMS', mimeType: 'text/plain', buffer: Buffer.from(sums) },
    {
      name: 'flash_args',
      mimeType: 'text/plain',
      buffer: Buffer.from(flashArgs),
    },
  ];
}
