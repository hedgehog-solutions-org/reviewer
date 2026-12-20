import type {
  Locator, Page, Response,
} from '@playwright/test';
import {
  CHILD, type Entry, closeFolder, openFixture, placeAt, restore, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';
import { t } from './words';

const SECOND_VALUE = 'Стадник Виктор';
const YAT = 'ѣ';
const HARD_SIGN = 'ъ';
const TYPED_AFTER = 'x';
const AT = 3;

const withAt = (text: string): string => (
  `${SECOND_VALUE.slice(0, AT)}${text}${SECOND_VALUE.slice(AT)}`
);

// WHY: no room under a caret low in the window, room enough above it (the second record's value).
const LOW_WINDOW = { width: 1200, height: 420 };

const valueOf = (page: Page, record: number): Locator => (
  page.locator(`.record[data-record="${record}"] .value[data-key="${CHILD}"]`)
);

const table = (page: Page): Locator => page.locator('.letters');

const savedValue = (page: Page): Promise<Response> => page.waitForResponse((response) => (
  response.request().method() === 'PUT'
    && /^\/api\/books\/[^/]+$/.test(new URL(response.url()).pathname)
));

// WHY: the caret put in the value's text, and where it is drawn, as the table opens under it.
const caretAt = (value: Locator, at: number) => value.evaluate((element, offset) => {
  (element as HTMLElement).focus();
  const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()!;
  const range = document.createRange();
  range.setStart(text, offset);
  range.collapse(true);
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(range);
  const { left, top, bottom } = range.getBoundingClientRect();

  return { left, top, bottom };
}, at);

const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();

  return box!;
};

const isFocused = (value: Locator) => (
  value.evaluate((element) => element === document.activeElement)
);

let book: Entry;

test.beforeEach(async ({ request, page }) => {
  await openFixture(request);
  book = await theBook(request);
  await restore(request, book);
  await placeAt(request, book);
  await page.goto('/');
  await expect(valueOf(page, 1)).toBeVisible();
});

test.afterEach(async ({ request }) => {
  await restore(request, book);
  await closeFolder(request);
});

test.describe('useLetterKeys()', () => {
  test('Ctrl+Alt+Q types ѣ at the caret of a value, kept after a reload', async ({ page }) => {
    const value = valueOf(page, 1);
    await caretAt(value, AT);
    await page.keyboard.press('Control+Alt+q');
    await expect(value).toHaveText(withAt(YAT));
    const saved = savedValue(page);
    await page.keyboard.press('Tab');
    expect((await saved).ok()).toBe(true);

    await page.reload();
    await expect(valueOf(page, 1)).toHaveText(withAt(YAT));
  });
});

test.describe('<LetterTable>', () => {
  test('the Ѣ button opens the table under the caret; a key types there', async ({ page }) => {
    const value = valueOf(page, 1);
    const caret = await caretAt(value, AT);
    await page.locator('.panel__button--letters').click();
    await expect(table(page)).toBeVisible();
    const box = await boxOf(table(page));
    const window = page.viewportSize()!;
    expect(box.y).toBeGreaterThanOrEqual(caret.bottom);
    expect(box.y - caret.bottom).toBeLessThan(12);
    expect(box.x).toBeLessThan(caret.left);
    expect(caret.left - box.x).toBeLessThan(32);
    expect(box.x + box.width).toBeLessThanOrEqual(window.width);
    expect(box.y + box.height).toBeLessThanOrEqual(window.height);

    await page.keyboard.press('w');
    await expect(table(page)).toHaveCount(0);
    expect(await isFocused(value)).toBe(true);
    await page.keyboard.type(TYPED_AFTER);
    await expect(value).toHaveText(withAt(`${HARD_SIGN}${TYPED_AFTER}`));
    await page.keyboard.press('Escape');
  });

  test('a press on the table itself leaves its keys working; Escape gives the caret back', async ({
    page,
  }) => {
    const value = valueOf(page, 1);
    await caretAt(value, AT);
    await page.locator('.panel__button--letters').click();
    await table(page).locator('.letters__head').click();
    await page.keyboard.press('w');
    await expect(value).toHaveText(withAt(HARD_SIGN));

    await page.locator('.panel__button--letters').click();
    await table(page).locator('.letters__foot').click();
    await page.keyboard.press('Escape');
    await expect(table(page)).toHaveCount(0);
    expect(await isFocused(value)).toBe(true);
    await page.keyboard.press('Escape');
  });

  test('low in the window the table opens above the caret, in the window', async ({ page }) => {
    await page.setViewportSize(LOW_WINDOW);
    const caret = await caretAt(valueOf(page, 1), AT);
    await page.locator('.panel__button--letters').click();
    await expect(table(page)).toBeVisible();
    const box = await boxOf(table(page));
    expect(box.y + box.height).toBeLessThanOrEqual(caret.top);
    expect(caret.top - (box.y + box.height)).toBeLessThan(12);
    expect(box.y).toBeGreaterThanOrEqual(0);
    await page.keyboard.press('Escape');
    await expect(table(page)).toHaveCount(0);
    expect(await isFocused(valueOf(page, 1))).toBe(true);
  });

  test('with no caret, a pick copies the letter and a note under the button says so', async ({
    page,
  }) => {
    const mac = await page.evaluate(() => /Mac/.test(navigator.platform));
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const button = page.locator('.panel__button--letters');
    await button.click();
    await expect(table(page)).toBeVisible();
    const under = await boxOf(button);
    const box = await boxOf(table(page));
    expect(Math.abs(box.x + box.width - (under.x + under.width))).toBeLessThan(2);
    expect(box.y).toBeGreaterThan(under.y + under.height);

    await page.keyboard.press('q');
    const note = page.locator('.letter-copied');
    await expect(note).toBeVisible();
    await expect(note).toHaveText(t('lettersCopied', { letter: YAT, keys: mac ? '⌘V' : 'CtrlV' }));
    const shown = await boxOf(note);
    expect(shown.y).toBeGreaterThan(under.y + under.height);
  });
});
