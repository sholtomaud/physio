import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { OTA_CHUNK, OTA_RESULT, OTA_TYPE } from '../src/core/protocol/ota.ts';

// The firmware and the app must agree on docs/protocol.md §7 (#69).
const header = fs.readFileSync('firmware/hub/main/ota.h', 'utf8');
const value = (name: string) => {
  const m = new RegExp(`\\b${name} = (0x[0-9a-f]+|\\d+)`, 'i').exec(header);
  assert.ok(m, `ota.h defines ${name}`);
  return Number(m[1]);
};

test('the firmware uses the app’s OTA frame types and results', () => {
  assert.equal(value('TYPE_OTA_BEGIN'), OTA_TYPE.begin);
  assert.equal(value('TYPE_OTA_DATA'), OTA_TYPE.data);
  assert.equal(value('TYPE_OTA_END'), OTA_TYPE.end);
  assert.equal(value('TYPE_OTA_ABORT'), OTA_TYPE.abort);
  assert.equal(value('TYPE_OTA_CONFIRM'), OTA_TYPE.confirm);
  assert.equal(value('TYPE_OTA_REPLY'), OTA_TYPE.reply);
  const names = {
    OTA_OK: OTA_RESULT.ok,
    OTA_BAD_STATE: OTA_RESULT.badState,
    OTA_BAD_OFFSET: OTA_RESULT.badOffset,
    OTA_TOO_LARGE: OTA_RESULT.tooLarge,
    OTA_FLASH_ERROR: OTA_RESULT.flashError,
    OTA_BAD_HASH: OTA_RESULT.badHash,
    OTA_BAD_IMAGE: OTA_RESULT.badImage,
    OTA_BAD_LENGTH: OTA_RESULT.badLength,
    OTA_MALFORMED: OTA_RESULT.malformed,
  };
  for (const [name, v] of Object.entries(names))
    assert.equal(value(name), v, name);
  assert.match(header, new RegExp(`#define OTA_CHUNK ${OTA_CHUNK}\\b`));
});

test('the firmware is built with app rollback and reports its OTA state', () => {
  const defaults = fs.readFileSync('firmware/hub/sdkconfig.defaults', 'utf8');
  assert.match(defaults, /^CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE=y$/m);
  const manifest = fs.readFileSync('firmware/hub/main/manifest.c', 'utf8');
  assert.match(manifest, /\\"ota\\":%s/);
  const main = fs.readFileSync('firmware/hub/main/main.c', 'utf8');
  assert.match(main, /CONFIRM_TIMEOUT_US = 120ULL/);
});
