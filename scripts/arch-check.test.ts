import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSource } from './arch-check.ts';

const core = 'src/core/dsp/filter.ts';

test('pure core code passes', () => {
  const src = `import { mean } from './stats.ts';\nexport const f = (x: number[]) => mean(x);`;
  assert.deepEqual(checkSource(core, src), []);
});

for (const [what, src] of [
  ['the DOM', 'export const el = document.createElement("div");'],
  ['window', 'export const w = window.innerWidth;'],
  ['the network', 'export const r = () => fetch("/x");'],
  ['the clock', 'export const t = () => Date.now();'],
  ['a new Date without an argument', 'export const t = () => new Date();'],
  ['randomness', 'export const r = () => Math.random();'],
  ['storage', 'export const s = () => indexedDB.open("x");'],
  ['a Node built-in', "import fs from 'node:fs';"],
  ['the device layer', "import { x } from '../../device/serial.ts';"],
  ['the storage layer', "import { x } from '../storage/db.ts';"],
  ['the assistant layer', "import { x } from '../assistant/claude.ts';"],
  ['a component', "import { x } from '../components/home-page/home-page.ts';"],
] as const) {
  test(`core code may not use ${what}`, () => {
    assert.equal(checkSource(core, src).length, 1, src);
  });
}

test('comments and strings that mention forbidden names are ignored', () => {
  const src = `// uses no document or fetch\n/* Date.now() */\nexport const label = 'window';`;
  assert.deepEqual(checkSource(core, src), []);
});

test('a Date built from an injected timestamp is allowed', () => {
  assert.deepEqual(
    checkSource(core, 'export const d = (ms: number) => new Date(ms);'),
    []
  );
});

test('only the device layer may use Web Serial or Web Bluetooth', () => {
  const src = 'export const p = () => navigator.serial.requestPort();';
  assert.equal(checkSource('src/components/x/x.ts', src).length, 1);
  assert.equal(checkSource('src/device/serial.ts', src).length, 0);
  const ble = 'export const p = () => navigator.bluetooth.requestDevice({});';
  assert.equal(checkSource('src/main.ts', ble).length, 1);
  assert.equal(checkSource('src/device/ble.ts', ble).length, 0);
});

test('only the assistant layer may call an LLM provider', () => {
  const src = 'export const u = "https://api.anthropic.com/v1/messages";';
  assert.equal(checkSource('src/components/x/x.ts', src).length, 1);
  assert.equal(checkSource('src/assistant/anthropic.ts', src).length, 0);
});

test('test files inside the core may use Node built-ins', () => {
  assert.deepEqual(
    checkSource('src/core/dsp/filter.test.ts', "import fs from 'node:fs';"),
    []
  );
});
