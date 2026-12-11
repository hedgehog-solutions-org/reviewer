import fs from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import {
  BOOK_NAME, R1, closeFolder, openFixture, placeAt, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';
import { FIXTURE_ENV } from './server';

const LONG = 'Дунай Володимир Іванович, син Івана Дуная та Марії Дунай з дому Коваль, '
  + 'хрещений у храмі Святого Миколая, хресні батьки Петро Стадник і Ганна Стадник';

interface Stored {
  readonly parts: { readonly records: { id: string; fields: Record<string, string> }[] }[];
}

const bookFile = () => path.join(process.env[FIXTURE_ENV] ?? '', BOOK_NAME, 't.json');

const card = (page: Page, record: number): Locator => (
  page.locator(`.record[data-record="${record}"]`)
);

const offsetInTranscript = (page: Page, record: number) => card(page, record).evaluate(
  (element) => {
    const transcript = element.closest('.transcript')!;

    return element.getBoundingClientRect().top - transcript.getBoundingClientRect().top;
  },
);

let original: string | null = null;

test.describe('<Transcript>', () => {
  test.beforeEach(async ({ request, page }) => {
    original = null;
    original = fs.readFileSync(bookFile(), 'utf-8');
    await openFixture(request);
    await placeAt(request, await theBook(request));
    await page.setViewportSize({ width: 1100, height: 360 });
    await page.goto('/');
    await expect(card(page, 0)).toBeVisible();
  });

  test.afterEach(async ({ request }) => {
    // WHY: a book never read is not written over with nothing.
    if (original !== null) {
      fs.writeFileSync(bookFile(), original, 'utf-8');
    }

    await closeFolder(request);
  });

  // WHY: the record above the one on screen is wholly out of sight, so it is the place to keep.
  const deathsOnScreen = async (page: Page): Promise<number> => {
    const deaths = page.locator('.part[data-part="deaths"]');
    await deaths.locator('.part__head .part__title').click();
    await expect(deaths.locator('.record')).toHaveCount(1);

    await card(page, 1).evaluate((element) => {
      const transcript = element.closest('.transcript')!;
      const below = element.getBoundingClientRect().top - transcript.getBoundingClientRect().top;
      transcript.scrollTop += below + 4;
    });

    const before = await offsetInTranscript(page, 1);
    expect(before).toBeLessThan(0);

    return before;
  };

  // WHY: the record above grows on disk: only a kept place leaves the one on screen where it was.
  const longerAboveOnDisk = (): void => {
    const book = JSON.parse(original!) as Stored;
    const first = book.parts[0]!.records.find((record) => record.id === R1)!;
    first.fields.child = LONG;
    fs.writeFileSync(bookFile(), JSON.stringify(book, null, 2), 'utf-8');
  };

  test('the record on screen stays where it was when the book is read again', async ({ page }) => {
    const before = await deathsOnScreen(page);
    longerAboveOnDisk();
    const deaths = page.locator('.part[data-part="deaths"]');
    await deaths.locator('.part__status').selectOption('done');

    await expect(card(page, 0).locator('.value[data-key="fields.child"]')).toHaveText(LONG);
    await expect(deaths.locator('.part__status')).toHaveValue('draft');
    await expect.poll(() => offsetInTranscript(page, 1)).toBeCloseTo(before, 0);
  });

  test('the record on screen stays where it was when its details are saved', async ({ page }) => {
    const before = await deathsOnScreen(page);
    longerAboveOnDisk();
    await page.locator('.panel__button--details').click();
    const form = page.locator('.details');
    const file = form.locator('[data-field="archive.file"] .details__input');
    await expect(file).toHaveValue('164');
    await file.fill('165');
    await form.locator('.details__save').click();
    await expect(form).toBeHidden();

    await expect(card(page, 0).locator('.value[data-key="fields.child"]')).toHaveText(LONG);
    await expect.poll(() => offsetInTranscript(page, 1)).toBeCloseTo(before, 0);
  });
});
