// Runs against a build made with `--base /sub/path/` and served from there,
// as on GitHub Pages project sites. URLs here are relative to that base.
import { test, expect } from '@playwright/test';

test('the app works when served from a sub-path', async ({ page }) => {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('./');
  await expect(page.locator('home-page')).toBeVisible();

  // In-app links are written without the base; the router adds it.
  await page
    .locator('app-nav')
    .getByRole('link', { name: 'How it works' })
    .click();
  await expect(page).toHaveURL(/\/sub\/path\/about$/);
  await expect(page.locator('about-page')).toBeVisible();

  expect(errors).toEqual([]);
});

test('nested deep links load under a sub-path', async ({ page }) => {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto('./no/such/page', { waitUntil: 'networkidle' });
  await expect(page.locator('not-found-page')).toBeVisible();
  // A relative URL requested from a nested page resolves from the base.
  const icon = await page.evaluate(async () => {
    const response = await fetch('favicon.svg');
    return { url: response.url, type: response.headers.get('content-type') };
  });
  expect(icon.url).toMatch(/\/sub\/path\/favicon\.svg$/);
  expect(icon.type).toContain('image/svg+xml');

  await page.goto('./no/such/page');
  await expect(page.locator('not-found-page')).toBeVisible();

  expect(errors).toEqual([]);
});
