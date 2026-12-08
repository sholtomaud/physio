import { test, expect } from '@playwright/test';

async function recordParq(page, outcome) {
  const screen = page.getByRole('region', { name: 'Pre-participation screen' });
  await screen.getByLabel(outcome).check();
  await screen.getByRole('button', { name: 'Save PAR-Q+ result' }).click();
  return screen;
}

async function answer(screen, answers) {
  const questions = screen.getByRole('group');
  for (const [i, yes] of answers.entries())
    await questions
      .nth(i)
      .getByLabel(yes ? 'Yes' : 'No', { exact: true })
      .check();
  await screen.getByRole('button', { name: 'Check' }).click();
}

test('exertion tests are blocked until a PAR-Q+ is recorded (SF-4)', async ({
  page,
}) => {
  await page.goto('/screening');
  const screen = page.getByRole('region', { name: 'Pre-participation screen' });
  await expect(screen.getByRole('status')).toContainText('Complete the PAR-Q+');
  await expect(
    screen.getByRole('link', { name: /official PAR-Q\+/ })
  ).toHaveAttribute('href', 'https://eparmedx.com');
  await expect(screen.getByRole('button', { name: 'Check' })).toBeHidden();
});

test('all NO on the PAR-Q+ and a clear session check allow the test', async ({
  page,
}) => {
  await page.goto('/screening');
  const screen = await recordParq(page, 'NO to every question');
  await expect(screen.getByRole('status')).toContainText('clearance on record');
  await answer(screen, [false, false, false]);
  await expect(screen).toContainText('Cleared for this session.');
  // The record survives a reload.
  await page.reload();
  await expect(
    page
      .getByRole('region', { name: 'Pre-participation screen' })
      .getByRole('status')
  ).toContainText('clearance on record');
});

test('a red-flag symptom stops the session with emergency advice', async ({
  page,
}) => {
  await page.goto('/screening');
  const screen = await recordParq(page, 'NO to every question');
  await answer(screen, [true, false, false]);
  await expect(screen.getByRole('alert')).toContainText('emergency number');
  await expect(screen).not.toContainText('Cleared for this session.');
});

test('YES without clearance blocks tests and points to follow-up', async ({
  page,
}) => {
  await page.goto('/screening');
  const screen = await recordParq(page, 'YES to one or more, not cleared yet');
  await expect(screen.getByRole('status')).toContainText('ePARmed-X+');
  await expect(screen.getByRole('button', { name: 'Check' })).toBeHidden();
});

test('a change in health ends the clearance', async ({ page }) => {
  await page.goto('/screening');
  const screen = await recordParq(page, 'NO to every question');
  await answer(screen, [false, false, true]);
  await expect(screen).toContainText('Complete the PAR-Q+ again');
  await page.reload();
  await expect(
    page
      .getByRole('region', { name: 'Pre-participation screen' })
      .getByRole('status')
  ).toContainText('Complete the PAR-Q+');
});
