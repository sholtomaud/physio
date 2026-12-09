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

export function release(version, appSize) {
  const bins = {
    'bootloader.bin': Buffer.alloc(0x500, 0x11),
    'partition-table.bin': Buffer.alloc(0xc00, 0x22),
    'ota_data_initial.bin': Buffer.alloc(0x2000, 0xff),
    'physio-hub.bin': appImage(version, appSize),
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
