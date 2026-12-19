import type { APIRequestContext } from '@playwright/test';
import { closeFolder } from './fixture-book';
import { expect, test } from './repository-guard';
import { t, ukrainian } from './words';

const resetLooks = async (request: APIRequestContext) => {
  const reset = await request.put('/api/settings', { data: { theme: 'system', language: 'en' } });
  expect(reset.ok()).toBe(true);
};

test.describe('<HomePage>', () => {
  test.beforeEach(async ({ request }) => {
    await closeFolder(request);
    await resetLooks(request);
  });

  test.afterEach(async ({ request }) => {
    await resetLooks(request);
  });

  test('the theme chosen in the settings is still there after a reload', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.welcome__name')).toBeVisible();
    await page.locator('.home-foot__settings').click();
    await page.locator('.settings__select--theme').selectOption({ value: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('the language chosen in the settings changes the words of the page', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.home-foot__settings')).toBeVisible();
    await expect(page.locator('.home-foot__settings')).toHaveAccessibleName(t('settings'));
    await page.locator('.home-foot__settings').click();
    await expect(page.locator('.settings .dialog__title')).toHaveText(t('settings'));
    await expect(page.locator('.dialog.settings')).toHaveAccessibleName(t('settings'));

    await expect(page.locator('.settings__select--language'))
      .toHaveAccessibleName(t('settingsInterfaceLanguage'));

    await page.locator('.settings__select--language').selectOption({ value: 'uk' });
    await expect(page.locator('.settings__close')).toHaveText(ukrainian('close'));
    await expect(page.locator('.settings__close')).toHaveAccessibleName(ukrainian('close'));
    await expect(page.locator('.dialog.settings')).toHaveAccessibleName(ukrainian('settings'));
    await expect(page.locator('.settings .dialog__title')).toHaveText(ukrainian('settings'));
  });

  test('a repository’s rules are met in the last line of its sign-in, not in the settings', async ({
    page,
  }) => {
    const repository = {
      address: 'https://ged.example.org', name: 'Archive', builtIn: true, account: null,
    };

    await page.route('**/api/repositories', (route) => route.fulfill({
      json: { repositories: [repository] },
    }));

    await page.goto('/');
    await page.locator('.home-foot__settings').click();
    await page.locator('.settings__tab--collaboration').click();
    const settings = page.locator('.dialog.settings');
    await expect(settings.locator('.repositories__item')).toHaveCount(1);
    await expect(settings.locator('.repositories__item button')).toHaveCount(1);
    await settings.locator('.repositories__button--sign-in').click();
    const signIn = page.locator('.dialog.sign-in');
    await expect(signIn.locator('.sign-in__agreement .sign-in__rules-link')).toBeVisible();
    await expect(signIn.locator('.sign-in__rules-link')).toHaveCount(1);
    await expect(signIn.getByRole('checkbox')).toHaveCount(0);
  });
});
