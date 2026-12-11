import type {
  Locator, Page, Response,
} from '@playwright/test';
import {
  CHILD, type Entry, closeFolder, openFixture, placeAt, restore, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';

const valueOf = (page: Page, record: number, key = CHILD): Locator => (
  page.locator(`.record[data-record="${record}"] .value[data-key="${key}"]`)
);

const savedValue = (page: Page): Promise<Response> => page.waitForResponse((response) => (
  response.request().method() === 'PUT'
    && /^\/api\/books\/[^/]+$/.test(new URL(response.url()).pathname)
));

const sentValue = (response: Response): string => (
  (response.request().postDataJSON() as { value: string }).value
);

const UNREADABLE = '[unreadable]';
const DISMISSED = 'Дунай Володя';
const SURNAME = 'Стадник';
const GIVEN_NAME = 'Виктор';

interface Caret {
  readonly inMark: boolean;
  readonly atEnd: boolean;
  readonly selected: string;
  readonly inValue: boolean;
}

const caretIn = (value: Locator): Promise<Caret> => value.evaluate((element) => {
  const selection = getSelection()!;
  const node = selection.focusNode!;
  const mark = element.querySelector('.mark--current');
  const range = document.createRange();
  range.selectNodeContents(element);
  range.setEnd(node, selection.focusOffset);

  return {
    inMark: mark !== null && mark.contains(node),
    atEnd: mark !== null && range.toString().endsWith(mark.textContent ?? '-'),
    selected: selection.toString(),
    inValue: element === document.activeElement && element.contains(node),
  };
});

let book: Entry;

test.describe('<Transcript>', () => {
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

  test('Next issue selects the mark\'s text and scrolls it into view', async ({ page }) => {
    await page.locator('.transcript').evaluate((element) => {
      element.scrollTo({ top: element.scrollHeight });
    });

    const child = valueOf(page, 0).locator('.mark');
    await expect(child).not.toBeInViewport();
    await page.keyboard.press('Alt+ArrowDown');
    await expect(child).toHaveClass(/mark--current/);
    await expect(child).toBeInViewport();

    expect(await caretIn(valueOf(page, 0)))
      .toMatchObject({ inMark: true, atEnd: true, inValue: true });

    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('Alt+ArrowDown');
    const unreadable = valueOf(page, 0, 'fields.notes').locator('.mark--unreadable');
    await expect(unreadable).toHaveClass(/mark--current/);
    await expect(unreadable).toBeInViewport();

    expect(await caretIn(valueOf(page, 0, 'fields.notes')))
      .toMatchObject({ selected: UNREADABLE, inValue: true });
  });

  test('dismissing a mark keeps the caret in the value', async ({ page }) => {
    await page.keyboard.press('Alt+ArrowDown');
    const value = valueOf(page, 0);
    await expect(value.locator('.mark')).toHaveClass(/mark--current/);
    const saved = savedValue(page);
    await page.keyboard.press('ControlOrMeta+d');
    const response = await saved;
    expect(response.ok()).toBe(true);
    expect(sentValue(response)).toBe(DISMISSED);
    await expect(value.locator('.mark')).toHaveCount(0);
    await expect(value).toHaveText(DISMISSED);

    const caret = await value.evaluate((element) => {
      const selection = getSelection()!;
      const range = document.createRange();
      range.selectNodeContents(element);
      range.setEnd(selection.focusNode!, selection.focusOffset);

      return { focused: element === document.activeElement, before: range.toString() };
    });

    expect(caret).toEqual({ focused: true, before: DISMISSED });
  });

  test('selecting text and marking it wraps exactly the selection', async ({ page }) => {
    const value = valueOf(page, 1);
    await value.click();

    await value.evaluate((element, length) => {
      const text = element.firstChild!;
      const range = document.createRange();
      range.setStart(text, 0);
      range.setEnd(text, length);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    }, SURNAME.length);

    await expect(page.locator('.panel__button--uncertain')).toBeEnabled();
    const saved = savedValue(page);
    await page.keyboard.press('ControlOrMeta+U');
    const response = await saved;
    expect(response.ok()).toBe(true);
    expect(sentValue(response)).toBe(`__${SURNAME}__ ${GIVEN_NAME}`);
    await expect(value.locator('.mark--uncertain')).toHaveText(SURNAME);
    await expect(value).toHaveText(`${SURNAME} ${GIVEN_NAME}`);
  });

  test('marking a word typed after two spaces wraps exactly that word', async ({ page }) => {
    const value = valueOf(page, 1);
    await value.click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(`${SURNAME}  ${GIVEN_NAME}`);

    await value.evaluate((element, word) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();

      while (node && !(node.textContent ?? '').includes(word)) {
        node = walker.nextNode();
      }

      const at = (node!.textContent ?? '').indexOf(word);
      const range = document.createRange();
      range.setStart(node!, at);
      range.setEnd(node!, at + word.length);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    }, GIVEN_NAME);

    await expect(page.locator('.panel__button--uncertain')).toBeEnabled();
    const saved = savedValue(page);
    await page.keyboard.press('ControlOrMeta+U');
    const response = await saved;
    expect(response.ok()).toBe(true);
    expect(sentValue(response)).toBe(`${SURNAME} __${GIVEN_NAME}__`);
    await expect(value.locator('.mark--uncertain')).toHaveText(GIVEN_NAME);
  });
});
