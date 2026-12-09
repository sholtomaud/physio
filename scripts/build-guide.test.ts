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

test('the build guide names the GPIO pins the firmware uses (#14)', () => {
  const pin = (name: string) =>
    firmware.match(new RegExp(`${name} = (\\d+);`))?.[1];
  assert.equal(pin('PIN_DOUT'), '4');
  assert.equal(pin('PIN_SCK'), '5');
  assert.match(guide, /DT \(DOUT\)\s*\|\s*ESP32 \*\*GPIO 4\*\*/);
  assert.match(guide, /SCK \(PD_SCK\)\s*\|\s*ESP32 \*\*GPIO 5\*\*/);
});

test('the build guide cites only references in the evidence store', () => {
  const keys = new Set(
    (
      JSON.parse(fs.readFileSync('evidence/references.json', 'utf8')) as {
        references: { key: string }[];
      }
    ).references.map((r) => r.key)
  );
  const cited = [
    ...guide.matchAll(
      /\[([A-Z][A-Za-z-]+\d{4}[a-z]?)(?:, ([A-Z][A-Za-z-]+\d{4}[a-z]?))*\]/g
    ),
  ].flatMap((m) => m[0].slice(1, -1).split(', '));
  assert.ok(cited.length > 0);
  for (const key of cited)
    assert.ok(keys.has(key), `${key} is in references.json`);
});
