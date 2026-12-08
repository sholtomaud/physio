import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

// The isolation guard (DV-6, #15): ECG over USB needs a declared isolator.
const stream = (isolation) =>
  execFileSync(process.execPath, [
    'scripts/hub-sim.ts',
    '--seconds',
    '2',
    '--ecg',
    '--isolation',
    isolation,
  ]).toString('base64');

function fakeSerial(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const port = {
    readable: null,
    writable: new WritableStream(),
    async open() {
      let at = 0;
      port.readable = new ReadableStream({
        pull(controller) {
          if (at >= bytes.length) return;
          controller.enqueue(bytes.slice(at, at + 64));
          at += 64;
        },
      });
    },
    async close() {},
  };
  Object.defineProperty(navigator, 'serial', {
    configurable: true,
    value: { requestPort: async () => port },
  });
}

test('ECG from a battery hub over USB is refused and discarded (DV-6)', async ({
  page,
}) => {
  await page.addInitScript(fakeSerial, stream('battery'));
  await page.goto('/hub');
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  const hub = page.getByRole('region', { name: 'Hub' });
  await expect(hub.getByRole('alert')).toContainText(
    'Electrode channels (ECG, EDA) on this hub are refused'
  );
  const ecg = hub.getByRole('row', { name: /AD8232/ });
  await expect(ecg).toContainText('Refused: over USB');
  // The force channel is unaffected.
  await expect(hub.getByRole('row', { name: /HX711/ })).not.toContainText(
    'Refused'
  );
  await expect(
    page.getByRole('region', { name: 'Data quality' })
  ).toContainText('isolation ch1: samples refused');
});

test('ECG streams from a hub that declares a USB isolator', async ({
  page,
}) => {
  await page.addInitScript(fakeSerial, stream('isolated-usb'));
  await page.goto('/hub');
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  const hub = page.getByRole('region', { name: 'Hub' });
  const ecg = hub.getByRole('row', { name: /AD8232/ });
  await expect(ecg).toContainText('ecg');
  await expect(ecg.locator('[data-col="blocks"]')).toHaveText('20');
  await expect(hub.getByRole('alert')).toBeHidden();
});
