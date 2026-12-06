import type {
  Locator, Page, Response,
} from '@playwright/test';
import {
  CHILD, type Entry, closeFolder, openFixture, placeAt, restore, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';

const valueOf = (page: Page, record: number): Locator => (
  page.locator(`.record[data-record="${record}"] .value[data-key="${CHILD}"]`)
);

const savedValue = (page: Page): Promise<Response> => page.waitForResponse((response) => (
  response.request().method() === 'PUT'
    && /^\/api\/books\/[^/]+$/.test(new URL(response.url()).pathname)
));

const caretAtEnd = async (value: Locator) => {
  await value.click();

  await value.evaluate((element) => {
    getSelection()?.selectAllChildren(element);
    getSelection()?.collapseToEnd();
  });
};

const isFocused = (value: Locator) => value.evaluate((element) => (
  element === document.activeElement
));

let book: Entry;

test.beforeEach(async ({ request, page }) => {
  await openFixture(request);
  book = await theBook(request);
  await restore(request, book);
  await placeAt(request, book);
  await page.goto('/');
  await expect(valueOf(page, 0)).toBeVisible();
});

test.afterEach(async ({ request }) => {
  await restore(request, book);
  await closeFolder(request);
});

test('typed text is saved when the value is left and is there after a reload', async ({ page }) => {
  const value = valueOf(page, 0);
  await value.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Дунай Володимир');
  const saved = savedValue(page);
  await page.keyboard.press('Tab');
  expect((await saved).ok()).toBe(true);

  await page.reload();
  await expect(valueOf(page, 0)).toHaveText('Дунай Володимир');
});

test('pasted rich text lands as plain text', async ({ page }) => {
  const value = valueOf(page, 1);
  await caretAtEnd(value);

  await value.evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text/html', '<b>Іван</b>\n<i>син</i>');
    data.setData('text/plain', 'Іван\n син');

    element.dispatchEvent(new ClipboardEvent('paste', {
      clipboardData: data, bubbles: true, cancelable: true,
    }));
  });

  await expect(value).toHaveText('Стадник ВикторІван син');

  const markup = await value.evaluate((element) => (
    element.querySelectorAll('b, i, br, div').length
  ));

  expect(markup).toBe(0);
});

test('Enter ends the edit: the value is saved as one line and the focus leaves it', async ({
  page,
}) => {
  const value = valueOf(page, 1);
  await caretAtEnd(value);
  await page.keyboard.type(' Іванович');
  const saved = savedValue(page);
  await page.keyboard.press('Enter');
  expect((await saved).ok()).toBe(true);
  expect(await isFocused(value)).toBe(false);
  await expect(value).toHaveText('Стадник Виктор Іванович');
  expect(await value.evaluate((element) => element.querySelectorAll('br, div').length)).toBe(0);
});

test('the caret stays where it was when the transcript re-renders under it', async ({ page }) => {
  const value = valueOf(page, 1);
  await caretAtEnd(value);
  await page.keyboard.type(' Іва');

  // WHY: as the panel's buttons do, a press that must not take the focus from the value.
  await page.evaluate(() => {
    document.addEventListener('mousedown', (event) => event.preventDefault(), true);
  });

  const deaths = page.locator('.part[data-part="deaths"]');
  await deaths.locator('.part__head .part__title').click();
  await expect(deaths.locator('.record')).toHaveCount(1);
  await deaths.locator('.part__head .part__title').click();
  await expect(deaths.locator('.record')).toHaveCount(0);
  await page.locator('.record[data-record="0"] .record__head').click();
  await expect(page.locator('.record[data-record="0"]')).toHaveClass(/record--selected/);
  expect(await isFocused(value)).toBe(true);
  await page.keyboard.type('нович');
  await expect(value).toHaveText('Стадник Виктор Іванович');
});
