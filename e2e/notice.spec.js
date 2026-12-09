import { test, expect } from '@playwright/test';

// SF-2: the uncertified-tool notice on first run and on every page (#24).
const DISCLAIMER = /self-built, uncertified diagnostic tool/;

test('first run shows the notice until it is acknowledged (SF-2)', async ({
  page,
}) => {
  await page.goto('/grip');
  const notice = page.getByRole('region', { name: 'Before you start' });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(DISCLAIMER);
  await notice.getByRole('button', { name: 'I understand' }).click();
  await expect(notice).toBeHidden();
  await page.reload();
  await expect(page.locator('app-footer')).toContainText(DISCLAIMER);
  await expect(
    page.getByRole('region', { name: 'Before you start' })
  ).toBeHidden();
});

test('the notice on every route matches the one text (SF-2)', async ({
  page,
}) => {
  for (const path of [
    '/',
    '/hub',
    '/grip',
    '/screening',
    '/critical-force',
    '/isometric',
    '/hrv',
    '/check-in',
    '/about',
  ]) {
    await page.goto(path);
    await expect(page.locator('app-footer')).toContainText(DISCLAIMER);
  }
});
