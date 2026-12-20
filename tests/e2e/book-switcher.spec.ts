import {
  closeFolder, openFixture, placeAt, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';

const LONG = 'Метрична книга '.repeat(8);

test.describe('<BookSwitcher>', () => {
  test.beforeEach(async ({ request, page }) => {
    await openFixture(request);
    await placeAt(request, await theBook(request));
    await page.setViewportSize({ width: 700, height: 500 });
    await page.goto('/');
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
  });

  test.afterEach(async ({ request }) => {
    await closeFolder(request);
  });

  test('the list opens under the button, and Escape gives the focus back to it', async ({
    page,
  }) => {
    const button = page.locator('.book-switcher__button');
    await button.click();
    const menu = page.locator('.book-switcher__menu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('.book-switcher__item').first()).toBeFocused();
    const at = (await button.boundingBox())!;
    const box = (await menu.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(at.y + at.height);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
  });

  test('long names of the folder and the book give way, and the repository bar stays', async ({
    page,
  }) => {
    await page.evaluate((long) => {
      document.querySelector('.book-switcher__title')!.textContent = long;
      document.querySelector('.topbar__folder-name')!.textContent = long;
    }, LONG);

    const right = (selector: string) => page.locator(selector).evaluate(
      (element) => element.getBoundingClientRect().right,
    );

    const left = (selector: string) => page.locator(selector).evaluate(
      (element) => element.getBoundingClientRect().left,
    );

    const cut = (selector: string) => page.locator(selector).evaluate(
      (element) => element.scrollWidth > element.clientWidth,
    );

    expect(await cut('.book-switcher__title')).toBe(true);
    expect(await cut('.topbar__folder-name')).toBe(true);
    expect(await right('.repository-bar')).toBeLessThanOrEqual(700);
    expect(await right('.topbar__trail')).toBeLessThanOrEqual(await left('.repository-bar'));
  });
});
