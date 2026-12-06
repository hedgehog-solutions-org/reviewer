import type { APIRequestContext } from '@playwright/test';
import { closeFolder } from './fixture-book';
import { expect, test } from './repository-guard';

const resetLooks = async (request: APIRequestContext) => {
  const reset = await request.put('/api/settings', { data: { theme: 'system', language: 'en' } });
  expect(reset.ok()).toBe(true);
};

test.beforeEach(async ({ request }) => {
  await closeFolder(request);
  await resetLooks(request);
});

test.afterEach(async ({ request }) => {
  await resetLooks(request);
});

test('the home page shows the wordmark and the settings button', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Reviewer', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
});

test('the theme chosen in the settings is still there after a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Theme').selectOption('Dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the language chosen in the settings changes the labels', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Interface language').selectOption('Українська');
  await expect(page.getByRole('button', { name: 'Закрити' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Налаштування' })).toBeVisible();
});
