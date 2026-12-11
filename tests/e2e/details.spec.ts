import {
  closeFolder, openFixture, placeAt, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';
import { t } from './words';

test.describe('<DetailsDialog>', () => {
  test.beforeEach(async ({ request, page }) => {
    await openFixture(request);
    await placeAt(request, await theBook(request));
    await page.setViewportSize({ width: 1100, height: 420 });
    await page.goto('/');
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
  });

  test.afterEach(async ({ request }) => {
    await closeFolder(request);
  });

  test('the details button has the focus again once its form is closed', async ({ page }) => {
    const button = page.locator('.panel__button--details');
    await button.focus();
    await page.keyboard.press('Enter');
    const form = page.locator('.details');
    await expect(form.locator('[data-field="title"] .details__input')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();
    await expect(button).toBeFocused();
  });

  test('a value the form cannot save is brought into sight, the focus in it', async ({ page }) => {
    await page.locator('.panel__button--details').click();
    const form = page.locator('.details');
    const title = form.locator('.details__part[data-part="deaths"] .details__input').first();
    await title.fill('');
    await form.locator('.details__body').evaluate((body) => body.scrollTo(0, 0));
    await expect(title).not.toBeInViewport();
    await form.locator('[data-field="archive.file"] .details__input').fill('165');
    await form.locator('.details__body').evaluate((body) => body.scrollTo(0, 0));
    await form.locator('.details__save').click();
    await expect(form.locator('.details__message')).toHaveText(t('detailsFix'));
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport();
    await page.keyboard.press('Escape');
    await form.locator('.details__discard-button').click();
    await expect(form).toBeHidden();
  });
});
