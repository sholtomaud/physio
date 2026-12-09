import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

// Web Bluetooth transports (#19): the hub protocol over the Nordic UART
// Service, and RR intervals from a standard heart-rate strap.
const hubStream = execFileSync(process.execPath, [
  'scripts/hub-sim.ts',
  '--seconds',
  '2',
  '--ecg',
  '--isolation',
  'battery',
]).toString('base64');

function fakeBluetooth() {
  const HUB = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
  const characteristic = () => {
    const c = new EventTarget();
    c.startNotifications = async () => c;
    c.written = [];
    c.writeValue = async (v) => c.written.push(...v);
    c.push = (bytes) => {
      c.value = new DataView(Uint8Array.from(bytes).buffer);
      c.dispatchEvent(new Event('characteristicvaluechanged'));
    };
    return c;
  };
  const chars = {
    tx: characteristic(),
    rx: characteristic(),
    hr: characteristic(),
  };
  const device = (name, service) => {
    const d = new EventTarget();
    d.name = name;
    d.gatt = {
      connect: async () => ({
        getPrimaryService: async (uuid) => {
          if (uuid !== service) throw new Error('no such service');
          return {
            getCharacteristic: async (id) =>
              id === 'heart_rate_measurement'
                ? chars.hr
                : id.startsWith('6e400003')
                  ? chars.tx
                  : chars.rx,
          };
        },
      }),
      disconnect: () => d.dispatchEvent(new Event('gattserverdisconnected')),
    };
    return d;
  };
  window.__ble = chars;
  window.__hubBytes = (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    for (let i = 0; i < bytes.length; i += 20)
      chars.tx.push(bytes.slice(i, i + 20)); // BLE-sized notifications
  };
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      requestDevice: async ({ filters }) =>
        filters[0].services[0] === HUB
          ? device('physio hub', HUB)
          : device('Test strap', 'heart_rate'),
    },
  });
}

test('a hub over Bluetooth streams, and its battery-declared ECG is not refused (DV-1, DV-6)', async ({
  page,
}) => {
  await page.addInitScript(fakeBluetooth);
  await page.goto('/hub');
  await page.getByRole('button', { name: 'Connect over Bluetooth' }).click();
  await expect(page.getByText('Waiting for the hub’s manifest')).toBeVisible();
  // The app asked for the manifest by writing 'M' to RX.
  expect(await page.evaluate(() => window.__ble.rx.written)).toEqual([0x4d]);
  await page.evaluate((b) => window.__hubBytes(b), hubStream);
  const hub = page.getByRole('region', { name: 'Hub' });
  await expect(hub).toContainText('Bluetooth');
  await expect(hub.getByRole('row', { name: /AD8232/ })).not.toContainText(
    'Refused'
  );
  await expect(
    hub.getByRole('row', { name: /AD8232/ }).locator('[data-col="blocks"]')
  ).toHaveText('20');
  await expect(hub.getByRole('alert')).toBeHidden();
});

test('a heart-rate strap gives a 5-minute HRV recording (DV-4, MS-5)', async ({
  page,
}) => {
  await page.addInitScript(fakeBluetooth);
  await page.goto('/hrv');
  const region = page.getByRole('region', { name: 'HRV recording' });
  await region
    .getByRole('button', { name: 'Connect a heart-rate strap' })
    .click();
  await expect(
    region.getByRole('button', { name: /Connected: Test strap/ })
  ).toBeVisible();
  // flags 0x16: 8-bit HR, contact detected, RR present.
  const packet = (bpm, units) => [0x16, bpm, units & 0xff, units >> 8];
  await page.evaluate((p) => window.__ble.hr.push(p), packet(60, 1024));
  await expect(region).toContainText('60 bpm');
  await region.getByRole('button', { name: 'Record 5 minutes' }).click();
  await page.evaluate(
    ([a, b]) => {
      for (let i = 0; i < 310; i++) window.__ble.hr.push(i % 2 ? a : b);
    },
    [packet(60, 1024), packet(58, 1075)]
  );
  const results = page.getByRole('table', { name: 'HRV results' });
  await expect(results.getByRole('row', { name: /RMSSD/ })).toContainText(
    /\d+(\.\d)? ms/
  );
  await expect(results.getByRole('row', { name: /RMSSD/ })).toContainText(
    'good'
  );
  await expect(region.getByRole('status')).toContainText('Recording complete.');
});

test('without Web Bluetooth the HRV page says so and disables the strap button', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: undefined,
    });
  });
  await page.goto('/hrv');
  await expect(page.getByRole('note', { name: 'Web Bluetooth' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Connect a heart-rate strap' })
  ).toBeDisabled();
});
