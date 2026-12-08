import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

// A simulated hub's byte stream, with one dropped, one duplicated and one
// corrupted block (docs/protocol.md §6).
const stream = execFileSync(process.execPath, [
  'scripts/hub-sim.ts',
  '--seconds',
  '2',
  '--drop',
  '3',
  '--duplicate',
  '5',
  '--corrupt',
  '7',
]).toString('base64');

/** Replaces Web Serial with a port that plays `base64` in small chunks. */
function fakeSerial(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const written = [];
  const port = {
    readable: null,
    writable: new WritableStream({
      write(chunk) {
        written.push(...chunk);
      },
    }),
    async open() {
      let at = 0;
      port.readable = new ReadableStream({
        pull(controller) {
          if (at >= bytes.length) return; // stay open, like a real port
          controller.enqueue(bytes.slice(at, at + 37));
          at += 37;
        },
      });
    },
    async close() {
      window.__serialClosed = true;
    },
  };
  window.__serialWritten = written;
  Object.defineProperty(navigator, 'serial', {
    configurable: true,
    value: { requestPort: async () => port },
  });
}

test('connects to a hub over Web Serial and shows its manifest and data (DV-1, DV-2)', async ({
  page,
}) => {
  await page.addInitScript(fakeSerial, stream);
  await page.goto('/hub');
  await page.getByRole('button', { name: 'Connect a hub' }).click();

  const manifest = page.getByRole('region', { name: 'Hub' });
  await expect(manifest).toContainText('simulator');
  await expect(manifest).toContainText('0.1.0-sim');
  await expect(manifest).toContainText('battery');
  await expect(
    page.getByRole('row', { name: /HX711/ }).getByRole('cell').last()
  ).toHaveText('448000 counts');
  // The app asks the hub for its manifest on connect (docs/protocol.md §1).
  expect(await page.evaluate(() => window.__serialWritten)).toContain(0x4d);
});

test('lost and damaged data is listed, never hidden (DV-3)', async ({
  page,
}) => {
  await page.addInitScript(fakeSerial, stream);
  await page.goto('/hub');
  await page.getByRole('button', { name: 'Connect a hub' }).click();

  const log = page.getByRole('region', { name: 'Data quality' });
  await expect(log).toContainText('gap');
  await expect(log).toContainText('duplicate');
  await expect(log).toContainText('crc');
  await expect(log.getByTestId('quality-count')).toHaveText('4');
});

test('disconnect closes the port', async ({ page }) => {
  await page.addInitScript(fakeSerial, stream);
  await page.goto('/hub');
  await page.getByRole('button', { name: 'Connect a hub' }).click();
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(
    page.getByRole('button', { name: 'Connect a hub' })
  ).toBeVisible();
  expect(await page.evaluate(() => window.__serialClosed)).toBe(true);
});

test('a browser without Web Serial is told so', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'serial', {
      configurable: true,
      value: undefined,
    })
  );
  await page.goto('/hub');
  await expect(page.getByRole('note', { name: 'Web Serial' })).toContainText(
    'Chrome or Edge'
  );
  await expect(
    page.getByRole('button', { name: 'Connect a hub' })
  ).toBeDisabled();
});
