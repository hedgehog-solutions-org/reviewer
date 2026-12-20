import type { Locator, Page } from '@playwright/test';
import {
  CHILD, type Entry, closeFolder, openFixture, placeAt, restore, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';
import { t } from './words';

const SECOND_CHILD = 'Стадник';
const DECEASED_WORD = 'Коваль';
const GIVEN_NAME = 'Виктор';
const COMMON_LETTER = 'в';
const NUMBER_SLOT = '#';

const valueOf = (page: Page, record: number, key = CHILD): Locator => (
  page.locator(`.record[data-record="${record}"] .value[data-key="${key}"]`)
);

const field = (page: Page): Locator => page.locator('.find__field');

const count = (page: Page): Locator => page.locator('.find__count');

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// WHY: the count is said as the dictionary says it, its total being whatever the book has.
const countAt = (at: number): RegExp => {
  const [before, after] = t('findCount', { at, count: NUMBER_SLOT }).split(NUMBER_SLOT);

  return new RegExp(`^${escaped(before!)}\\d+${escaped(after!)}$`);
};

const drawn = (page: Page, name: string): Promise<string[]> => page.evaluate((highlight) => (
  [...(CSS.highlights.get(highlight) ?? [])].map((range) => range.toString())
), name);

let book: Entry;

test.describe('<FindBar>', () => {
  test.beforeEach(async ({ request, page }) => {
    await openFixture(request);
    book = await theBook(request);
    await restore(request, book);
    await placeAt(request, book);
    await page.setViewportSize({ width: 1000, height: 360 });
    await page.goto('/');
    await expect(valueOf(page, 0)).toBeVisible();
  });

  test.afterEach(async ({ request }) => {
    await restore(request, book);
    await closeFolder(request);
  });

  test('Cmd+F finds a text whatever its case and draws it over the value', async ({ page }) => {
    const before = await valueOf(page, 1).innerHTML();
    await page.keyboard.press('ControlOrMeta+f');
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveAccessibleName(t('findPlaceholder'));
    await page.keyboard.type(SECOND_CHILD.toLowerCase());
    await expect(count(page)).toHaveText(t('findCount', { at: 1, count: 1 }));
    await expect.poll(() => drawn(page, 'find-current')).toEqual([SECOND_CHILD]);
    expect(await valueOf(page, 1).innerHTML()).toBe(before);
    await expect(field(page)).toBeFocused();
    await expect(page.locator('.record[data-record="1"]')).toHaveClass(/record--selected/);
  });

  test('a match in a folded part unfolds it and comes into view', async ({ page }) => {
    const deceased = page.locator('.value[data-key="fields.deceased"]');
    await expect(deceased).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+f');
    await page.keyboard.type(DECEASED_WORD.toLowerCase());
    await expect(count(page)).toHaveText(t('findCount', { at: 1, count: 1 }));
    await expect(deceased).toBeInViewport();

    await expect.poll(() => drawn(page, 'find-current')).toEqual([DECEASED_WORD]);
  });

  test('Enter and Cmd+G go from match to match, and the others stay drawn', async ({ page }) => {
    await page.keyboard.press('ControlOrMeta+f');
    await page.keyboard.type(COMMON_LETTER);
    await expect(count(page)).toHaveText(countAt(1));
    await expect.poll(() => drawn(page, 'find-current')).toHaveLength(1);
    expect((await drawn(page, 'find')).length).toBeGreaterThan(0);
    await page.keyboard.press('Enter');
    await expect(count(page)).toHaveText(countAt(2));
    await page.keyboard.press('ControlOrMeta+g');
    await expect(count(page)).toHaveText(countAt(3));
    await page.keyboard.press('Shift+Enter');
    await expect(count(page)).toHaveText(countAt(2));
    await expect(field(page)).toBeFocused();
  });

  test('Escape closes the bar and leaves the match selected in its value', async ({ page }) => {
    await page.keyboard.press('ControlOrMeta+f');
    await page.keyboard.type(GIVEN_NAME);
    await expect(count(page)).toHaveText(t('findCount', { at: 1, count: 1 }));
    await page.keyboard.press('Escape');
    await expect(page.locator('.find')).toHaveCount(0);
    await expect(valueOf(page, 1)).toBeFocused();
    expect(await page.evaluate(() => getSelection()?.toString())).toBe(GIVEN_NAME);
    expect(await page.evaluate(() => CSS.highlights.size)).toBe(0);
  });

  test('Escape with the caret in a value closes the bar, the typed text kept', async ({ page }) => {
    await page.keyboard.press('ControlOrMeta+f');
    await page.keyboard.type(GIVEN_NAME);
    await expect(count(page)).toHaveText(t('findCount', { at: 1, count: 1 }));
    await valueOf(page, 0).click();
    await page.keyboard.type(NUMBER_SLOT);
    await page.keyboard.press('Escape');
    await expect(page.locator('.find')).toHaveCount(0);
    await expect(valueOf(page, 0)).toBeFocused();
    await expect(valueOf(page, 0)).toContainText(NUMBER_SLOT);
    expect(await page.evaluate(() => CSS.highlights.size)).toBe(0);
  });
});
