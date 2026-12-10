import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const guide = fs.readFileSync('hardware/load-cell-hub/README.md', 'utf8');
// The hub firmware's sources (ESP-IDF, firmware/hub/main), as one string.
const firmwareSource = () =>
  fs
    .readdirSync('firmware/hub/main')
    .filter((f) => /\.[ch]$/.test(f))
    .sort()
    .map((f) => fs.readFileSync(`firmware/hub/main/${f}`, 'utf8'))
    .join('\n');
const firmware = firmwareSource();
const pin = (name: string) =>
  firmware.match(new RegExp(`${name} = (\\d+);`))?.[1];

test('the build guide names the ECG and PPG pins the firmware uses (#15)', () => {
  assert.equal(pin('PIN_ECG'), '1');
  assert.equal(pin('PIN_LO_PLUS'), '6');
  assert.equal(pin('PIN_LO_MINUS'), '7');
  assert.equal(pin('PIN_SDA'), '8');
  assert.equal(pin('PIN_SCL'), '9');
  assert.match(guide, /AD8232 OUTPUT\s*\|\s*ESP32 \*\*GPIO 1\*\*/);
  assert.match(guide, /AD8232 LO\+, LO−\s*\|\s*ESP32 \*\*GPIO 6, 7\*\*/);
  assert.match(guide, /MAX30102 SDA\/SCL\s*\|\s*ESP32 \*\*GPIO 8 \/ 9\*\*/);
});

test('the firmware streams ECG only when built for a USB isolator (DV-6)', () => {
  assert.match(firmware, /#define STREAM_ECG \(HAS_ECG && HUB_ISOLATED_USB\)/);
  // The ECG channel's manifest entry sits inside #if STREAM_ECG.
  const at = firmware.indexOf('\\"quantity\\":\\"ecg\\"');
  assert.ok(at > 0);
  const before = firmware.slice(0, at);
  assert.ok(
    before.lastIndexOf('#if STREAM_ECG') > before.lastIndexOf('#endif'),
    'the ECG manifest entry is guarded'
  );
  assert.match(guide, /IEC 60601-1 \[IEC60601\]/);
});
