import type { Locator, Page } from '@playwright/test';
import {
  closeFolder, openFixture, placeAt, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';
import { t } from './words';

enum Turn {
  None = 'none',
  Escape = 'escape',
  Return = 'return',
}

interface Frame {
  readonly state: string;
  readonly opacity: number;
  readonly transform: string;
  readonly change: boolean;
}

declare global {
  interface Window {
    tipFrames: Frame[];
    overDisabled: boolean;
  }
}

const SHOW_TIP_MS = 500;
const MARGIN = 8;
// WHY: the gap of 6 between a tip and its control, and the part of a pixel each may be placed at.
const BESIDE = 10;
const DETAILS = '.panel__button--details';

// WHY: a fade is over in a fifth of a second: the page itself notes the tip in every frame.
const watchTips = (page: Page, turn = Turn.None) => page.evaluate(({ turnAt, selector }) => {
  window.tipFrames = [];
  let turned = false;

  const stateOf = (tip: Element): string => {
    if (tip.classList.contains('tooltip--leaving')) {
      return 'leaving';
    }

    return tip.classList.contains('tooltip--on') ? 'on' : 'placed';
  };

  const note = (change: boolean) => {
    const tip = document.querySelector('.tooltip');
    const style = tip && getComputedStyle(tip);

    const noted = {
      state: tip ? stateOf(tip) : 'gone',
      opacity: Number(style?.opacity ?? 0),
      transform: style?.transform ?? 'none',
      change,
    };

    window.tipFrames.push(noted);

    return noted;
  };

  // WHY: a fade is turned back once it is seen under way: before its first frame it has not begun.
  const turnBack = ({ state, opacity }: { state: string; opacity: number }) => {
    const fading = opacity > 0.02 && opacity < 0.98;

    const awaited = turnAt === 'escape' ? 'on' : 'leaving';

    if (turned || turnAt === 'none' || !fading || state !== awaited) {
      return;
    }

    turned = true;
    const target = turnAt === 'escape' ? document.body : document.querySelector(selector)!;

    target.dispatchEvent(turnAt === 'escape'
      ? new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      : new PointerEvent('pointerover', { bubbles: true }));
  };

  const frame = () => {
    turnBack(note(false));
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);

  new MutationObserver(() => turnBack(note(true))).observe(document.body, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['class'],
  });
}, { turnAt: String(turn), selector: DETAILS });

// WHY: the states a tip went through, each once, in their order: gone before it came is left out.
const states = (frames: readonly Frame[]) => frames.map((frame) => frame.state)
  .filter((state, index, all) => state !== 'placed' && state !== all[index - 1])
  .filter((state, index) => index > 0 || state !== 'gone');

const framesOf = async (page: Page) => page.evaluate(() => window.tipFrames);

const opacitiesOf = (frames: readonly Frame[], state: string) => (
  frames.filter((frame) => frame.state === state).map((frame) => frame.opacity)
);

const isMonotone = (values: readonly number[], sign: number) => values.every(
  (value, index) => index === 0 || sign * (value - values[index - 1]!) >= -0.001,
);

const between = (values: readonly number[]) => values.filter(
  (value) => value > 0.02 && value < 0.98,
);

const pointAt = async (page: Page, target: Locator) => {
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
};

// WHY: Safari's Tab reaches only the fields; Option+Tab reaches every button.
const tabTo = async (page: Page, target: Locator, key = 'Alt+Tab') => {
  await expect.poll(async () => {
    await page.keyboard.press(key);

    return target.evaluate((element) => element === document.activeElement);
  }).toBe(true);
};

const expectBeside = async (tooltip: Locator, target: Locator) => {
  const tip = (await tooltip.boundingBox())!;
  const box = (await target.boundingBox())!;
  const below = Math.abs(tip.y - (box.y + box.height));
  const above = Math.abs(box.y - (tip.y + tip.height));
  const gap = Math.min(below, above);
  expect(gap).toBeLessThanOrEqual(BESIDE);
};

const openBook = async (page: Page) => {
  await page.setViewportSize({ width: 1100, height: 600 });
  await page.goto('/');
  await expect(page.locator('.record[data-record="0"]')).toBeVisible();
};

const atHome = async (page: Page, request: Parameters<typeof closeFolder>[0]) => {
  await closeFolder(request);
  await page.setViewportSize({ width: 1100, height: 600 });
  await page.goto('/');
  await expect(page.locator('.home')).toBeVisible();
};

test.describe('<Tooltip>', () => {
  test.beforeEach(async ({ request }) => {
    await openFixture(request);
    await placeAt(request, await theBook(request));
  });

  test.afterEach(async ({ request }) => {
    await closeFolder(request);
  });

  test('a tip shows its words a moment after the pointer rests on a button, below it', async ({
    page,
  }) => {
    await openBook(page);
    const details = page.locator(DETAILS);
    const tooltip = page.locator('.tooltip');
    await expect(details).toHaveAccessibleName(t('detailsOpen'));
    await pointAt(page, details);
    await page.waitForTimeout(SHOW_TIP_MS / 2);
    await expect(tooltip).toHaveCount(0);
    await expect(tooltip).toHaveText(t('detailsOpen'));
    const button = (await details.boundingBox())!;
    const tip = (await tooltip.boundingBox())!;
    expect(tip.y).toBeGreaterThan(button.y + button.height);
    await page.mouse.move(5, 590);
    await expect(tooltip).toHaveCount(0);
  });

  test('a tip is centred on its button, and kept inside the window by a margin', async ({
    page,
  }) => {
    await openBook(page);
    const tooltip = page.locator('.tooltip');

    const placed = async (target: Locator) => {
      await pointAt(page, target);
      await expect(tooltip).toBeVisible();
      const button = (await target.boundingBox())!;
      const tip = (await tooltip.boundingBox())!;
      await page.mouse.move(5, 590);
      await expect(tooltip).toHaveCount(0);

      return { centre: button.x + button.width / 2, left: tip.x, right: tip.x + tip.width };
    };

    const middle = await placed(page.locator('.panel__button--uncertain'));
    expect(Math.abs((middle.left + middle.right) / 2 - middle.centre)).toBeLessThanOrEqual(1);
    const edge = await placed(page.locator('.panel__button--details'));
    expect(edge.right).toBeLessThanOrEqual(1100 - MARGIN);
    expect(edge.right).toBeGreaterThan(1100 - MARGIN - 1);
  });

  test('a tip with no room below its button shows above it', async ({ page, request }) => {
    await atHome(page, request);
    const settings = page.locator('.home-foot__settings');
    await pointAt(page, settings);
    const tooltip = page.locator('.tooltip');
    await expect(tooltip).toHaveText(t('settingsOpenTitle'));
    const tip = (await tooltip.boundingBox())!;
    expect(tip.y + tip.height).toBeLessThan((await settings.boundingBox())!.y);
  });

  test('a tip shows at once when the keys bring the focus to its button', async ({
    page, request,
  }) => {
    await atHome(page, request);
    await tabTo(page, page.locator('.home-foot__settings'));
    const shown = await page.evaluate(() => document.querySelector('.tooltip')?.textContent);
    expect(shown).toBe(t('settingsOpenTitle'));
  });

  test('a tip fades in and out with a slight move, and is there until it has faded', async ({
    page,
  }) => {
    await openBook(page);
    await watchTips(page);
    await pointAt(page, page.locator(DETAILS));
    await expect(page.locator('.tooltip')).toHaveText(t('detailsOpen'));
    await expect.poll(async () => (await framesOf(page)).at(-1)?.opacity).toBe(1);
    await page.mouse.move(5, 590);
    await expect(page.locator('.tooltip')).toHaveCount(0);
    const frames = await framesOf(page);
    const fadingIn = opacitiesOf(frames, 'on');
    const fadingOut = opacitiesOf(frames, 'leaving');
    expect(isMonotone(fadingIn, 1)).toBe(true);
    expect(between(fadingIn).length).toBeGreaterThan(1);
    expect(isMonotone(fadingOut, -1)).toBe(true);
    expect(between(fadingOut).length).toBeGreaterThan(1);
    expect(opacitiesOf(frames, 'placed').every((opacity) => opacity === 0)).toBe(true);
    const firstOn = frames.find((frame) => frame.state === 'on')!;
    expect(firstOn.transform).toMatch(/^matrix\(1, 0, 0, 1, 0, -[1-4]/);
    expect(frames.filter((frame) => frame.state === 'on').at(-1)?.transform).toBe('none');
    expect(frames.at(-1)?.state).toBe('gone');
  });

  test('sent away as it fades in, a tip fades out from where it was, never brighter', async ({
    page,
  }) => {
    await openBook(page);
    await watchTips(page, Turn.Escape);
    await pointAt(page, page.locator(DETAILS));
    await expect.poll(async () => (await framesOf(page)).at(-1)?.state).toBe('gone');
    await expect.poll(async () => states(await framesOf(page))).toEqual(['on', 'leaving', 'gone']);
    const frames = await framesOf(page);
    const turn = frames.findIndex((frame) => frame.change && frame.state === 'leaving');
    const from = frames[turn]!.opacity;
    expect(from).toBeGreaterThan(0.02);
    expect(from).toBeLessThan(0.98);
    const fadingOut = opacitiesOf(frames.slice(turn), 'leaving');
    expect(Math.max(...fadingOut)).toBeLessThanOrEqual(from + 0.001);
    expect(isMonotone(fadingOut, -1)).toBe(true);
  });

  test('the pointer back as a tip fades out turns it back from where it was', async ({ page }) => {
    await openBook(page);
    await watchTips(page, Turn.Return);
    await pointAt(page, page.locator(DETAILS));
    await expect(page.locator('.tooltip')).toHaveText(t('detailsOpen'));
    await page.mouse.move(5, 590);

    await expect.poll(async () => states(await framesOf(page)))
      .toEqual(['on', 'leaving', 'on']);

    await expect.poll(async () => (await framesOf(page)).at(-1)?.opacity).toBe(1);
    const frames = await framesOf(page);
    const left = frames.findIndex((frame) => frame.state === 'leaving');
    const turn = frames.findIndex((frame, index) => index > left && frame.state === 'on');
    const from = frames[turn]!.opacity;
    expect(from).toBeGreaterThan(0.02);
    expect(from).toBeLessThan(0.98);
    const fadingIn = opacitiesOf(frames.slice(turn), 'on');
    expect(Math.min(...fadingIn)).toBeGreaterThanOrEqual(from - 0.001);
    expect(isMonotone(fadingIn, 1)).toBe(true);
  });

  test('with reduced motion a tip only fades, in and out', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openBook(page);
    await watchTips(page);
    await pointAt(page, page.locator(DETAILS));
    await expect(page.locator('.tooltip')).toHaveText(t('detailsOpen'));
    await expect.poll(async () => (await framesOf(page)).at(-1)?.opacity).toBe(1);
    await page.mouse.move(5, 590);
    await expect(page.locator('.tooltip')).toHaveCount(0);
    const frames = await framesOf(page);
    expect(frames.every((frame) => frame.transform === 'none')).toBe(true);
    expect(between(opacitiesOf(frames, 'on')).length).toBeGreaterThan(0);
    expect(between(opacitiesOf(frames, 'leaving')).length).toBeGreaterThan(0);
  });

  test('a tip the keys bring into sight in the transcript stays beside its control', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 300 });
    await page.goto('/');
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
    const transcript = page.locator('.transcript');
    const status = page.locator('.part[data-part="deaths"] .part__status');
    const before = await transcript.evaluate((element) => element.scrollTop);
    await page.locator('.record[data-record="1"] .value').last().focus();
    await tabTo(page, status, 'Tab');
    await page.waitForTimeout(SHOW_TIP_MS / 2);
    expect(await transcript.evaluate((element) => element.scrollTop)).toBeGreaterThan(before);
    const tooltip = page.locator('.tooltip');
    await expect(tooltip).toHaveText(t('statusTitle'));
    await expectBeside(tooltip, status);
  });

  test('a tip of a field the details form brings into sight stays beside it', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 420 });
    await page.goto('/');
    await expect(page.locator('.record[data-record="0"]')).toBeVisible();
    await page.locator(DETAILS).click();
    const form = page.locator('.details');
    const choice = form.locator('.details__select--license');
    await expect(choice).toBeVisible();
    const body = form.locator('.details__body');

    // WHY: the licence row half out of sight, so the field the other choice focuses is scrolled in.
    await body.evaluate((element) => {
      const row = element.querySelector('.details__license')!.getBoundingClientRect();
      const top = row.top - element.getBoundingClientRect().top + element.scrollTop;
      element.scrollTo(0, top - element.clientHeight + 12);
    });

    const before = await body.evaluate((element) => element.scrollTop);
    await page.keyboard.press('Shift');
    await choice.selectOption('');
    const other = form.locator('.details__input--license');
    await expect(other).toBeFocused();
    await page.waitForTimeout(SHOW_TIP_MS / 2);
    expect(await body.evaluate((element) => element.scrollTop)).toBeGreaterThan(before);
    const tooltip = page.locator('.tooltip');
    await expect(tooltip).toHaveText(t('detailsLicenseOtherTitle'));
    await expectBeside(tooltip, other);
  });

  test('Escape takes a tip in a dialog away and leaves the dialog open', async ({ page }) => {
    await openBook(page);
    await page.locator('.panel__button--details').click();
    const form = page.locator('.details');
    await form.locator('.details__select--license').selectOption('');
    const other = form.locator('.details__input--license');
    await pointAt(page, other);
    const tooltip = page.locator('.tooltip');
    await expect(tooltip).toHaveText(t('detailsLicenseOtherTitle'));
    const tip = (await tooltip.boundingBox())!;

    expect(await page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.closest('.tooltip') !== null,
      [tip.x + tip.width / 2, tip.y + tip.height / 2],
    )).toBe(true);

    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
    await expect(form).toBeVisible();
  });

  test('a disabled button still shows its tip, which says why it is disabled', async ({
    page, request,
  }) => {
    await atHome(page, request);
    const open = page.locator('.welcome__action--open');
    await expect(open).toBeDisabled();
    await expect(open).toHaveAccessibleName(t('openFolder'));

    await open.evaluate((button) => {
      window.overDisabled = false;

      document.addEventListener('pointerover', (event) => {
        window.overDisabled ||= event.target instanceof Node && button.contains(event.target);
      }, true);
    });

    await pointAt(page, open);
    await expect(page.locator('.tooltip')).toHaveText(t('openFolderBrowser'));
    // WHY: WebKit gives a disabled button pointer events of its own; the tip does not depend on it.
    expect(await page.evaluate(() => window.overDisabled)).toBe(true);
  });

  test('no element of the page has a title, so the browser shows no tip of its own', async ({
    page, request,
  }) => {
    await openBook(page);
    await expect(page.locator('.panel__button--details')).toBeEnabled();
    await expect(page.locator('[title]')).toHaveCount(0);
    await page.locator('.panel__button--details').click();
    await expect(page.locator('.details')).toBeVisible();
    await expect(page.locator('[title]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await atHome(page, request);
    await expect(page.locator('[title]')).toHaveCount(0);
  });
});
