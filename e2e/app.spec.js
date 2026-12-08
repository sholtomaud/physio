import { test, expect } from '@playwright/test';

const DISCLAIMER = /self-built.*uncertified/i;

test('has title', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/physio/);
});

test('home page states what physio is and shows the uncertified-tool notice', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('home-page h1')).toContainText('physio');
  await expect(page.getByRole('note', { name: 'Disclaimer' })).toContainText(
    DISCLAIMER
  );
});

test('every page shows the uncertified-tool notice (SF-2)', async ({
  page,
}) => {
  for (const path of ['/', '/about', '/no/such/page']) {
    await page.goto(path);
    await expect(page.locator('app-footer')).toContainText(DISCLAIMER);
  }
});

test('nav links navigate without reloading and mark the current page', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() => (window.stillSamePage = true));

  const about = page
    .locator('app-nav [data-nav]')
    .getByRole('link', { name: 'How it works' });
  await about.click();
  await expect(page).toHaveURL('/about');
  await expect(page.locator('#router-outlet > about-page')).toBeVisible();
  await expect(about).toHaveAttribute('aria-current', 'page');
  expect(await page.evaluate(() => window.stillSamePage)).toBe(true);

  await page.goBack();
  await expect(page.locator('#router-outlet > home-page')).toBeVisible();
});

test('links inside pages are handled by the router', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => (window.stillSamePage = true));
  await page
    .locator('home-page')
    .getByRole('link', { name: 'How it works' })
    .click();
  await expect(page.locator('about-page')).toBeVisible();
  expect(await page.evaluate(() => window.stillSamePage)).toBe(true);
});

test('the about page lists the evidence rules', async ({ page }) => {
  await page.goto('/about');
  await expect(page.locator('about-page h1')).toHaveText('How physio works');
  await expect(page.locator('about-page')).toContainText(
    'No claim without a citation'
  );
});

test('unknown routes show the not-found page', async ({ page }) => {
  await page.goto('/no/such/page');
  await expect(page.locator('not-found-page')).toContainText('Page Not Found');
  await page.getByRole('link', { name: 'Go back home' }).click();
  await expect(page.locator('home-page')).toBeVisible();
});

test('is installable: manifest and icons resolve', async ({
  page,
  request,
}) => {
  await page.goto('/');
  const href = await page
    .locator('link[rel="manifest"]')
    .evaluate((l) => l.href);
  const manifest = await (await request.get(href)).json();
  expect(manifest.name).toBe('physio');
  for (const icon of manifest.icons) {
    expect((await request.get(new URL(icon.src, href).href)).ok()).toBe(true);
  }
});

test('works offline after the first visit (PL-1)', async ({
  page,
  context,
}, testInfo) => {
  test.skip(
    testInfo.project.name === 'chromium',
    'the service worker is only registered in production builds'
  );
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await (await caches.open('physio-v1')).keys()).length
      )
    )
    .toBeGreaterThan(2);

  await page
    .locator('app-nav')
    .getByRole('link', { name: 'How it works' })
    .click();
  await expect(page.locator('about-page')).toBeVisible();

  await context.setOffline(true);
  await page.goto('/');
  await expect(page.locator('home-page')).toBeVisible();
  await page.goto('/about');
  await expect(page.locator('about-page')).toBeVisible();
});
