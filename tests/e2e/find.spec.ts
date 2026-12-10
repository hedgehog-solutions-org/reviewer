import type { Locator, Page } from '@playwright/test';
import {
  CHILD, type Entry, closeFolder, openFixture, placeAt, restore, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';

const valueOf = (page: Page, record: number, key = CHILD): Locator => (
  page.locator(`.record[data-record="${record}"] .value[data-key="${key}"]`)
);

const field = (page: Page): Locator => page.getByRole('textbox', { name: 'Find in the book' });

const drawn = (page: Page, name: string): Promise<string[]> => page.evaluate((highlight) => (
  [...(CSS.highlights.get(highlight) ?? [])].map((range) => range.toString())
), name);

let book: Entry;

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
  await page.keyboard.type('стадник');
  await expect(page.getByRole('status')).toHaveText('1 of 1');
  await expect.poll(() => drawn(page, 'find-current')).toEqual(['Стадник']);
  expect(await valueOf(page, 1).innerHTML()).toBe(before);
  await expect(field(page)).toBeFocused();
  await expect(page.locator('.record[data-record="1"]')).toHaveClass(/record--selected/);
});

test('a match in a folded part unfolds it and comes into view', async ({ page }) => {
  const deceased = page.locator('.value[data-key="fields.deceased"]');
  await expect(deceased).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+f');
  await page.keyboard.type('коваль');
  await expect(page.getByRole('status')).toHaveText('1 of 1');
  await expect(deceased).toBeInViewport();
  await expect.poll(() => drawn(page, 'find-current')).toEqual(['Коваль']);
});

test('Enter and Cmd+G go from match to match, and the others stay drawn', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+f');
  await page.keyboard.type('в');
  await expect(page.getByRole('status')).toHaveText(/^1 of \d+$/);
  await expect.poll(() => drawn(page, 'find-current')).toHaveLength(1);
  expect((await drawn(page, 'find')).length).toBeGreaterThan(0);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText(/^2 of \d+$/);
  await page.keyboard.press('ControlOrMeta+g');
  await expect(page.getByRole('status')).toHaveText(/^3 of \d+$/);
  await page.keyboard.press('Shift+Enter');
  await expect(page.getByRole('status')).toHaveText(/^2 of \d+$/);
  await expect(field(page)).toBeFocused();
});

test('Escape closes the bar and leaves the match selected in its value', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+f');
  await page.keyboard.type('Виктор');
  await expect(page.getByRole('status')).toHaveText('1 of 1');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('search')).toHaveCount(0);
  await expect(valueOf(page, 1)).toBeFocused();
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('Виктор');
  expect(await page.evaluate(() => CSS.highlights.size)).toBe(0);
});
