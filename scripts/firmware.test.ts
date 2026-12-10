import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// docs/adr/0002-firmware-toolchain.md: one pinned image, reproducible builds,
// and two app slots for A/B updates (#67, #69).
const digest = /espressif\/idf@(sha256:[0-9a-f]{64})/;

test('the Makefile and CI build the firmware in the same pinned image', () => {
  const make = fs.readFileSync('Makefile', 'utf8').match(digest)?.[1];
  const ci = fs
    .readFileSync('.github/workflows/firmware.yml', 'utf8')
    .match(digest)?.[1];
  assert.ok(make, 'the Makefile pins the ESP-IDF image by digest');
  assert.equal(ci, make);
});

test('the firmware build is set up to be reproducible', () => {
  const defaults = fs.readFileSync('firmware/hub/sdkconfig.defaults', 'utf8');
  assert.match(defaults, /^CONFIG_APP_REPRODUCIBLE_BUILD=y$/m);
  assert.match(defaults, /^CONFIG_APP_COMPILE_TIME_DATE=n$/m);
  const cmake = fs.readFileSync('firmware/hub/CMakeLists.txt', 'utf8');
  assert.match(cmake, /set\(PROJECT_VER "\d+\.\d+\.\d+"\)/);
});

test('the partition table has two equal app slots and OTA data', () => {
  const rows = fs
    .readFileSync('firmware/hub/partitions.csv', 'utf8')
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.split(',').map((c) => c.trim()));
  const slot = (name: string) => rows.find((r) => r[0] === name);
  assert.ok(slot('otadata'));
  const a = slot('ota_0');
  const b = slot('ota_1');
  assert.ok(a && b);
  assert.equal(a[2], 'ota_0');
  assert.equal(b[2], 'ota_1');
  assert.equal(a[4], b[4]);
});
