import type { Page } from '@playwright/test';
import {
  closeFolder, openFixture, placeAt, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';

interface Seen {
  readonly className: string;
  readonly records: number;
  readonly inert: boolean;
  readonly hidden: boolean;
  readonly headTop: number;
  readonly cardTop: number;
  readonly recordsTop: number;
  readonly firstTop: number;
}

interface Copy {
  readonly closing: boolean;
  readonly inert: boolean;
  readonly hidden: string | null;
  readonly animation: string;
  readonly boxAnimation: string;
  readonly focus: string;
}

declare global {
  interface Window {
    seenParts: Seen[];
    seenCopies: Copy[];
  }
}

const BIRTHS = '.part[data-part="births"]';

// WHY: an animation is over in a fifth of a second: the page itself notes each state as it comes.
const watchPart = (page: Page) => page.evaluate((selector) => {
  const part = document.querySelector(selector)!;
  const body = part.querySelector<HTMLElement>('.part__body')!;
  const topOf = (within: string) => part.querySelector(within)?.getBoundingClientRect().top;
  window.seenParts = [];

  new MutationObserver(() => {
    window.seenParts.push({
      className: body.className,
      records: body.querySelectorAll('.record').length,
      inert: body.hasAttribute('inert'),
      hidden: body.hasAttribute('hidden'),
      headTop: Math.round(topOf('.part__head') ?? NaN),
      cardTop: Math.round(topOf('.record[data-record="1"]') ?? NaN),
      recordsTop: Math.round(topOf('.part__records') ?? NaN),
      firstTop: Math.round(topOf('.part__records > .record') ?? NaN),
    });
  }).observe(body, { attributes: true, attributeFilter: ['class', 'hidden'] });
}, BIRTHS);

const watchCopies = (page: Page) => page.evaluate(() => {
  window.seenCopies = [];

  new MutationObserver((changes) => {
    changes.flatMap((change) => [...change.addedNodes]).forEach((node) => {
      if (node instanceof HTMLElement && node.matches('.dialog[data-closing]')) {
        window.seenCopies.push({
          closing: node.hasAttribute('data-closing'),
          inert: node.hasAttribute('inert'),
          hidden: node.getAttribute('aria-hidden'),
          animation: getComputedStyle(node).animationName,
          boxAnimation: getComputedStyle(node.querySelector('.dialog__box')!).animationName,
          focus: document.activeElement?.className ?? '',
        });
      }
    });
  }).observe(document.body, { childList: true });
});

const animationOf = (page: Page, selector: string) => (
  page.locator(selector).evaluate((element) => getComputedStyle(element).animationName)
);

const openBook = async (page: Page, height: number) => {
  await page.setViewportSize({ width: 1100, height });
  await page.goto('/');
  await expect(page.locator('.record[data-record="0"]')).toBeVisible();
};

test.describe('<App>', () => {
  test.beforeEach(async ({ request }) => {
    await openFixture(request);
    await placeAt(request, await theBook(request));
  });

  test.afterEach(async ({ request }) => {
    await closeFolder(request);
  });

  test('a dialog fades in, and closed it fades out as a copy nothing can reach', async ({
    request, page,
  }) => {
    await closeFolder(request);
    await page.goto('/');
    await page.locator('.home-foot__settings').click();
    await expect(page.locator('.settings')).toBeVisible();
    expect(await animationOf(page, '.settings')).toBe('fade-in');
    expect(await animationOf(page, '.settings .dialog__box')).toBe('dialog-box-in');
    await watchCopies(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('.dialog')).toHaveCount(0);

    // WHY: the focus is asked as the copy appears: the dialog itself had already given it back.
    expect(await page.evaluate(() => window.seenCopies)).toEqual([{
      closing: true,
      inert: true,
      hidden: 'true',
      animation: 'fade-out',
      boxAnimation: 'dialog-box-out',
      focus: 'home-foot__settings',
    }]);
  });

  test('with reduced motion a dialog only fades, in and out', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openBook(page, 500);
    await page.locator('.panel__button--details').click();
    await expect(page.locator('.details')).toBeVisible();
    expect(await animationOf(page, '.details')).toBe('fade-in');
    expect(await animationOf(page, '.details .dialog__box')).toBe('none');
    await watchCopies(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('.dialog')).toHaveCount(0);
    const [copy] = await page.evaluate(() => window.seenCopies);
    expect(copy).toMatchObject({ animation: 'fade-out', boxAnimation: 'none' });
  });

  test('a part folds and unfolds, its records there until the fold has ended', async ({ page }) => {
    await openBook(page, 500);
    await watchPart(page);
    const records = page.locator(`${BIRTHS} .record`);
    await page.locator(`${BIRTHS} .part__title`).click();
    await expect(records).toHaveCount(0);
    await page.locator(`${BIRTHS} .part__title`).click();
    await expect(page.locator(`${BIRTHS} .part__body`)).toHaveClass('part__body');
    await expect(records).toHaveCount(2);

    expect(await page.evaluate(() => window.seenParts.map((seen) => [
      seen.className, seen.records, seen.inert, seen.hidden,
    ]))).toEqual([
      ['part__body part__body--folding', 2, true, false],
      ['part__body', 0, false, true],
      ['part__body part__body--unfolding', 2, false, false],
      ['part__body', 2, false, false],
    ]);
  });

  test('a part scrolled into folds with its heading and the record in sight in place', async ({
    page,
  }) => {
    await openBook(page, 300);
    const head = page.locator(`${BIRTHS} .part__head`);
    const card = page.locator('.record[data-record="1"]');
    await page.locator('.transcript').evaluate((transcript) => transcript.scrollTo(0, 120));
    const before = { head: (await head.boundingBox())!.y, card: (await card.boundingBox())!.y };
    await watchPart(page);
    // WHY: a click of Playwright's own first scrolls the heading to where it is when not held.
    await head.dispatchEvent('click');
    await expect(page.locator(`${BIRTHS} .record`)).toHaveCount(0);
    const [folding, folded] = await page.evaluate(() => window.seenParts);
    expect(folding).toMatchObject({ className: 'part__body part__body--folding', records: 2 });
    expect(folding!.headTop).toBe(Math.round(before.head));
    expect(folding!.cardTop).toBe(Math.round(before.card));
    expect(folded!.headTop).toBe(Math.round(before.head));
    expect(Math.round((await head.boundingBox())!.y)).toBe(Math.round(before.head));
  });

  test('a part folded where scrolled into unfolds from its heading, first record on top', async ({
    page,
  }) => {
    await openBook(page, 300);
    const head = page.locator(`${BIRTHS} .part__head`);
    const body = page.locator(`${BIRTHS} .part__body`);
    const records = page.locator(`${BIRTHS} .record`);
    await page.locator('.transcript').evaluate((transcript) => transcript.scrollTo(0, 120));
    await head.dispatchEvent('click');
    await expect(records).toHaveCount(0);
    await watchPart(page);
    await head.dispatchEvent('click');
    await expect(body).toHaveClass('part__body');
    await expect(records).toHaveCount(2);
    const [unfolding, unfolded] = await page.evaluate(() => window.seenParts);
    expect(unfolding).toMatchObject({ className: 'part__body part__body--unfolding', records: 2 });
    expect(unfolded).toMatchObject({ className: 'part__body', records: 2 });
    const gap = unfolded!.firstTop - unfolded!.recordsTop;
    expect(gap).toBeGreaterThan(0);
    expect(unfolding!.firstTop - unfolding!.recordsTop).toBe(gap);
  });

  test('with reduced motion a part folds at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openBook(page, 500);
    await watchPart(page);
    await page.locator(`${BIRTHS} .part__title`).click();
    await expect(page.locator(`${BIRTHS} .record`)).toHaveCount(0);

    expect(await page.evaluate(() => window.seenParts.map((seen) => [
      seen.className, seen.records,
    ]))).toEqual([['part__body', 0]]);
  });

  // WHY: the specs run with no repository, so no discussion can open: its place is drawn by hand.
  test('the review is drawn under the discussion as it fades in and as it fades out', async ({
    page,
  }) => {
    await openBook(page, 500);

    const shown = () => (
      page.locator('.panes__body').evaluate((body) => getComputedStyle(body).display)
    );

    // WHY: asked in the same turn as the change, so no fifth of a second can pass in between.
    const opened = await page.locator('.panes__text').evaluate((text) => {
      const pane = document.createElement('section');
      pane.className = 'discussion';
      text.append(pane);
      text.classList.add('panes__text--discussion');

      return getComputedStyle(text.querySelector('.panes__body')!).display;
    });

    expect(opened).toBe('flex');
    expect(await animationOf(page, '.discussion')).toBe('discussion-in');
    await expect.poll(shown).toBe('none');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1100);

    await page.locator('.panes__text').evaluate((text) => {
      text.querySelector('.discussion')!.setAttribute('data-closing', '');
      text.classList.remove('panes__text--discussion');
    });

    expect(await shown()).toBe('flex');
    expect(await animationOf(page, '.discussion')).toBe('discussion-out');

    expect(await page.locator('.discussion').evaluate(
      (pane) => getComputedStyle(pane).pointerEvents,
    )).toBe('none');

    // WHY: Preact puts a discussion opened again before the copy, where the next sibling was.
    const [reopened, closing] = await page.locator('.panes__text').evaluate((text) => {
      const copy = text.querySelector('.discussion[data-closing]')!;
      const pane = document.createElement('section');
      pane.className = 'discussion';
      copy.before(pane);
      text.classList.add('panes__text--discussion');

      return [pane, copy].map((each) => Number(getComputedStyle(each).zIndex));
    });

    expect(reopened).toBeGreaterThan(closing!);
  });
});
