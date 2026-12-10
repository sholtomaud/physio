import { test, expect } from '@playwright/test';

// Lab and clinician results entered by hand (#43). Nothing is sent anywhere:
// every request outside the app fails the test.

async function offline(page) {
  const outside = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'localhost' || url.protocol === 'data:')
      return route.continue();
    outside.push(url.href);
    return route.abort();
  });
  return outside;
}

test('a lab result is stored with its unit and the report’s range, and shown in SI', async ({
  page,
}) => {
  const outside = await offline(page);
  await page.goto('/results');
  const form = page.getByRole('form', { name: 'Add a lab result' });
  await form.getByRole('combobox', { name: 'Test' }).selectOption('glucose');
  await form.getByRole('combobox', { name: 'Unit' }).selectOption('mg/dL');
  await form.getByLabel('Value', { exact: true }).fill('110');
  await form.getByLabel('Date taken').fill('2026-11-30');
  await form.getByLabel('Range low').fill('70');
  await form.getByLabel('Range high').fill('99');
  await form.getByLabel('Laboratory').fill('Example Pathology');
  await form.getByRole('button', { name: 'Save result' }).click();

  const table = page.getByRole('table', { name: 'Lab results' });
  const row = table.getByRole('row', { name: /Glucose/ });
  await expect(row).toContainText('2026-11-30');
  await expect(row).toContainText('110 mg/dL');
  await expect(row).toContainText('6.11 mmol/L');
  await expect(row).toContainText('above the report’s range');

  await page.reload();
  await expect(
    page.getByRole('table', { name: 'Lab results' }).getByRole('row', {
      name: /Glucose/,
    })
  ).toContainText('110 mg/dL');
  expect(outside).toEqual([]);
});

test('an incomplete result is refused and nothing is saved', async ({
  page,
}) => {
  await offline(page);
  await page.goto('/results');
  const form = page.getByRole('form', { name: 'Add a lab result' });
  await form.getByRole('combobox', { name: 'Test' }).selectOption('tsh');
  await form.getByRole('button', { name: 'Save result' }).click();
  await expect(form.getByRole('alert')).toContainText('value');
  await expect(
    page.getByRole('table', { name: 'Lab results' }).getByRole('row')
  ).toHaveCount(1);
});

test('a clinician’s diagnosis is stored with its date', async ({ page }) => {
  const outside = await offline(page);
  await page.goto('/results');
  const form = page.getByRole('form', { name: 'Add a clinician’s note' });
  await form.getByRole('combobox', { name: 'Kind' }).selectOption('diagnosis');
  await form.getByLabel('What they said').fill('Example diagnosis for a test');
  await form.getByLabel('Date', { exact: true }).fill('2026-10-01');
  await form.getByLabel('Clinician').fill('GP');
  await form.getByRole('button', { name: 'Save note' }).click();
  const list = page.getByRole('list', { name: 'Clinician notes' });
  await expect(list).toContainText('Example diagnosis for a test');
  await expect(list).toContainText('2026-10-01');
  await page.reload();
  await expect(
    page.getByRole('list', { name: 'Clinician notes' })
  ).toContainText('Example diagnosis for a test');
  expect(outside).toEqual([]);
});
