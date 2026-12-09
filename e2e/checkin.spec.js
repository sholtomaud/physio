import { test, expect } from '@playwright/test';

// The daily check-in (#20): context (MS-8), a 5-minute strap recording,
// saved locally, and a trend against the previous 7 days.

function fakeStrap() {
  const hr = new EventTarget();
  hr.startNotifications = async () => hr;
  hr.push = (bytes) => {
    hr.value = new DataView(Uint8Array.from(bytes).buffer);
    hr.dispatchEvent(new Event('characteristicvaluechanged'));
  };
  window.__hr = hr;
  const device = new EventTarget();
  device.name = 'Test strap';
  device.gatt = {
    connect: async () => ({
      getPrimaryService: async () => ({ getCharacteristic: async () => hr }),
    }),
    disconnect: () => {},
  };
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: { requestDevice: async () => device },
  });
}

const localDay = (offset) => {
  const d = new Date(Date.now() - offset * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function seedHistory(page, days) {
  await page.evaluate(
    (rows) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('physio', 3);
        open.onupgradeneeded = () => {
          for (const [name, keyPath] of [
            ['calibrations', 'id'],
            ['screening', 'completedAt'],
            ['checkins', 'day'],
          ])
            if (!open.result.objectStoreNames.contains(name))
              open.result.createObjectStore(name, { keyPath });
        };
        open.onsuccess = () => {
          const tx = open.result.transaction('checkins', 'readwrite');
          for (const r of rows) tx.objectStore('checkins').put(r);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    days
  );
}

const context = {
  posture: 'lying',
  fasting: true,
  caffeine: false,
  alcohol: false,
  exercise: false,
  sleepHours: 7,
  illness: false,
};

test('a check-in records context and 5 minutes of RR, saves it, and compares it with the previous 7 days', async ({
  page,
}) => {
  await page.addInitScript(fakeStrap);
  await page.goto('/');
  await seedHistory(
    page,
    [70, 72, 68].map((rmssd, i) => ({
      day: localDay(i + 1),
      context,
      rmssd,
      restingHr: 55,
      temperatureC: null,
      quality: 1,
    }))
  );
  await page.getByRole('link', { name: 'Check-in' }).click();
  const form = page.getByRole('form', { name: 'Session context' });
  await form.getByLabel('Sitting').check();
  await form.getByLabel('Caffeine in the last 12 hours').check();
  await form.getByLabel('Hours slept').fill('6.5');
  await form.getByLabel('Temperature (°C, optional)').fill('36.6');
  const region = page.getByRole('region', { name: 'Check-in recording' });
  await region
    .getByRole('button', { name: 'Connect a heart-rate strap' })
    .click();
  await region.getByRole('button', { name: 'Start check-in' }).click();
  // RR alternating 1000 and ~1050 ms: RMSSD ≈ 50 ms, below the 68–72 range.
  const packet = (units) => [0x16, 60, units & 0xff, units >> 8];
  await page.evaluate(
    ([a, b]) => {
      for (let i = 0; i < 310; i++) window.__hr.push(i % 2 ? a : b);
    },
    [packet(1024), packet(1075)]
  );
  await expect(region.getByRole('status')).toContainText('Check-in saved.');
  const today = page.getByRole('table', { name: "Today's check-in" });
  await expect(today.getByRole('row', { name: /Temperature/ })).toContainText(
    '36.6 °C'
  );
  const trend = page.getByRole('list', { name: 'Trend' });
  await expect(trend).toContainText(
    /RMSSD [\d.]+ ms is below your previous 7 days \(68–72 ms\)/
  );
  // Saved with its context.
  const saved = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('physio', 3);
        open.onsuccess = () => {
          const get = open.result
            .transaction('checkins')
            .objectStore('checkins')
            .getAll();
          get.onsuccess = () => {
            open.result.close();
            resolve(get.result);
          };
        };
      })
  );
  const todays = saved.find((c) => c.day === localDay(0));
  expect(todays.context).toEqual({
    ...context,
    posture: 'sitting',
    caffeine: true,
    sleepHours: 6.5,
  });
});

test('with no history the check-in says how many days the trend still needs', async ({
  page,
}) => {
  await page.addInitScript(fakeStrap);
  await page.goto('/check-in');
  const region = page.getByRole('region', { name: 'Check-in recording' });
  await region
    .getByRole('button', { name: 'Connect a heart-rate strap' })
    .click();
  await region.getByRole('button', { name: 'Start check-in' }).click();
  await page.evaluate(() => {
    for (let i = 0; i < 305; i++) window.__hr.push([0x16, 60, 0x00, 0x04]);
  });
  await expect(page.getByRole('list', { name: 'Trend' })).toContainText(
    'needs RMSSD on at least 3 of the previous 7 days'
  );
});
