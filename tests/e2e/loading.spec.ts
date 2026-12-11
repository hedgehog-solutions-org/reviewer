import type { Locator, Page } from '@playwright/test';
import {
  type Entry, closeFolder, openFixture, placeAt, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';
import { t } from './words';

interface Seen {
  readonly state: string;
  readonly at: number;
}

declare global {
  interface Window {
    seenSkeletons: Seen[];
  }
}

const ROWS = '.transcript__skeleton .skeleton__rows';
const BAR = '.transcript__skeleton .skeleton__line';
const RING = '.welcome__opening .spinner';
const HELD_MS = 1200;
const SHOW_DELAY_MS = 180;
// WHY: a timer is never early by more than the clock's own grain.
const GRAIN_MS = 20;

const held = (page: Page, url: RegExp, ms = HELD_MS) => page.route(url, async (route) => {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

  await route.continue();
});

// WHY: a skeleton is there for a moment: the page itself notes each state of it as it comes.
const watchSkeletons = (page: Page) => page.addInitScript(() => {
  window.seenSkeletons = [];

  const note = () => {
    const skeleton = document.querySelector('.skeleton');
    const last = window.seenSkeletons[window.seenSkeletons.length - 1];
    let state = last ? 'gone' : '';

    if (skeleton) {
      state = skeleton.classList.contains('skeleton--waiting') ? 'waiting' : 'shown';
    }

    if (state !== '' && last?.state !== state) {
      window.seenSkeletons.push({ state, at: performance.now() });
    }
  };

  new MutationObserver(note).observe(document, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['class'],
  });
});

// WHY: a status inside a busy place may be held back, so none is.
const busyAround = (status: Locator) => status.evaluate(
  (element) => element.closest('[aria-busy="true"]'),
);

const barStyleOf = (page: Page, selector: string, property: string) => (
  page.locator(selector).first().evaluate(
    (element, name) => getComputedStyle(element, '::after').getPropertyValue(name),
    property,
  )
);

const styleOf = (page: Page, selector: string, property: string) => (
  page.locator(selector).first().evaluate(
    (element, name) => getComputedStyle(element).getPropertyValue(name),
    property,
  )
);

const bookRead = (book: Entry) => new RegExp(`/api/books/${book.id}$`);

let book: Entry;

test.describe('<Skeleton>', () => {
  test.beforeEach(async ({ request, page }) => {
    await openFixture(request);
    book = await theBook(request);
    await placeAt(request, book);
    await page.setViewportSize({ width: 1100, height: 700 });
  });

  test.afterEach(async ({ request }) => {
    await closeFolder(request);
  });

  test('a book slow to open shows the shape of its parts after a moment, and says so', async ({
    page,
  }) => {
    await watchSkeletons(page);
    await held(page, bookRead(book));
    await page.goto('/');
    const skeleton = page.locator('.transcript__skeleton');
    await expect(skeleton).toHaveRole('status');
    await expect(skeleton).toHaveText(t('opening'));
    expect(await busyAround(skeleton)).toBeNull();
    await expect(skeleton).not.toHaveClass(/skeleton--waiting/);
    expect(await styleOf(page, ROWS, 'visibility')).toBe('visible');
    // WHY: the sheen is on the bars alone, so it never crosses the gaps between the rows.
    expect(await barStyleOf(page, BAR, 'animation-name')).toBe('skeleton-sheen');
    expect(await styleOf(page, `${ROWS} > .skeleton__row`, 'animation-name')).toBe('none');
    expect(await page.locator('.transcript__skeleton .skeleton__sheen').count()).toBe(0);
    const row = await page.locator('.transcript__skeleton .skeleton__row').nth(1).boundingBox();
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
    await expect(skeleton).toHaveCount(0);
    const head = await page.locator('.part__head').first().boundingBox();
    expect(row!.height).toBe(head!.height);
    expect(row!.x).toBe(head!.x);
    expect(row!.width).toBe(head!.width);
    const seen = await page.evaluate(() => window.seenSkeletons);
    expect(seen.map((each) => each.state)).toEqual(['waiting', 'shown', 'gone']);
    expect(seen[1]!.at - seen[0]!.at).toBeGreaterThanOrEqual(SHOW_DELAY_MS - GRAIN_MS);
  });

  test('while it waits to be shown a skeleton is not seen, yet holds its place', async ({
    page,
  }) => {
    // WHY: only a skeleton's delay is held back (a timer of its length, set while one waits).
    await page.addInitScript((delay) => {
      const { setTimeout: set } = window;
      const waiting = (ms?: number) => ms === delay && document.querySelector('.skeleton--waiting');

      window.setTimeout = ((run: TimerHandler, ms?: number, ...rest: unknown[]) => (
        set(run, waiting(ms) ? 60_000 : ms, ...rest)
      )) as typeof window.setTimeout;
    }, SHOW_DELAY_MS);

    await held(page, bookRead(book));
    await page.goto('/');
    await expect(page.locator('.transcript__skeleton')).toHaveClass(/skeleton--waiting/);
    expect(await styleOf(page, ROWS, 'visibility')).toBe('hidden');
    expect(await styleOf(page, ROWS, 'animation-name')).toBe('none');
    const rows = await page.locator(ROWS).boundingBox();
    expect(rows!.height).toBeGreaterThan(200);
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
  });

  test('a book that opens at once shows no skeleton at all', async ({ page }) => {
    await watchSkeletons(page);
    await page.goto('/');
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
    const seen = await page.evaluate(() => window.seenSkeletons);
    const waited = seen[seen.length - 1]!.at - seen[0]!.at;
    // WHY: on a machine so slow that the book takes longer than the delay, a skeleton is due.
    test.skip(waited >= SHOW_DELAY_MS - GRAIN_MS, `the book took ${Math.round(waited)} ms to open`);
    expect(seen.map((each) => each.state)).toEqual(['waiting', 'gone']);
  });

  test('the details form keeps its box, and its fields their size, when they come', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
    await held(page, /\/details$/);
    await page.locator('.panel__button--details').click();
    const skeleton = page.locator('.details__skeleton');
    await expect(skeleton).not.toHaveClass(/skeleton--waiting/);
    await expect(skeleton).toHaveText(t('detailsLoading'));
    expect(await busyAround(skeleton)).toBeNull();
    const waiting = await page.locator('.details__box').boundingBox();
    const shape = await skeleton.locator('.skeleton__row').first().boundingBox();
    await expect(page.locator('[data-field="title"] .details__input')).toBeVisible();
    await expect(skeleton).toHaveCount(0);
    expect(await page.locator('.details__box').boundingBox()).toEqual(waiting);
    const narrow = page.locator('.details__field:not(.details__field--wide)').first();
    const field = await narrow.boundingBox();
    expect(shape!.height).toBe(field!.height);
    expect(shape!.width).toBe(field!.width);
    await page.keyboard.press('Escape');
  });

  test('a folder slow to open shows a ring that turns beside the words that say it opens', async ({
    request, page,
  }) => {
    await closeFolder(request);
    await page.goto('/');
    await held(page, /\/api\/open$/);
    await page.locator('.recent__open').first().click();
    const opening = page.locator('.welcome__opening');
    await expect(opening).toHaveText(t('opening'));
    await expect(page.locator('.welcome__busy')).toHaveRole('status');
    const spinner = opening.locator('progress.spinner');
    await expect(spinner).toHaveAttribute('aria-hidden', 'true');
    await expect(spinner).not.toHaveClass(/spinner--waiting/);
    expect(await styleOf(page, RING, 'animation-name')).toBe('spinner-turn, fade-in');
    expect(await styleOf(page, RING, 'animation-duration')).toBe('0.8s, 0.18s');
    expect(await styleOf(page, RING, '-webkit-mask-image')).toContain('radial-gradient');
    expect(await styleOf(page, RING, 'background-image')).toContain('conic-gradient');

    // WHY: as wide and as tall as the words beside it are set, whatever its turn at the moment.
    expect(await spinner.evaluate((ring: HTMLElement) => [ring.offsetWidth, ring.offsetHeight]))
      .toEqual([13, 13]);

    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
  });

  test('with reduced motion a skeleton is a still tint and a spinner turns slowly', async ({
    request, page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await held(page, bookRead(book));
    await page.goto('/');
    await expect(page.locator('.transcript__skeleton')).not.toHaveClass(/skeleton--waiting/);
    expect(await barStyleOf(page, BAR, 'animation-name')).toBe('none');
    expect(await styleOf(page, ROWS, 'animation-name')).toBe('fade-in');
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
    await closeFolder(request);
    await page.unrouteAll({ behavior: 'wait' });
    await page.goto('/');
    await held(page, /\/api\/open$/);
    await page.locator('.recent__open').first().click();
    await expect(page.locator(RING)).not.toHaveClass(/spinner--waiting/);
    expect(await styleOf(page, RING, 'animation-name')).toBe('spinner-turn, fade-in');
    expect(await styleOf(page, RING, 'animation-duration')).toBe('6s, 0.1s');
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
  });

  test('a skeleton is tinted in the colours of the theme, light and dark', async ({ page }) => {
    await held(page, bookRead(book), HELD_MS * 2);
    await page.goto('/');
    await expect(page.locator('.transcript__skeleton')).not.toHaveClass(/skeleton--waiting/);

    const tint = () => page.locator('.transcript__skeleton .skeleton__line').first().evaluate(
      (line) => getComputedStyle(line, '::after').backgroundColor,
    );

    await page.emulateMedia({ colorScheme: 'light' });
    expect(await tint()).toBe('rgb(225, 228, 232)');
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await tint()).toBe('rgb(42, 42, 42)');
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
  });
});
