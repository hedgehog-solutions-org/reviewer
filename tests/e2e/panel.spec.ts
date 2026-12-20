import {
  closeFolder, openFixture, placeAt, theBook,
} from './fixture-book';
import { expect, test } from './repository-guard';

const MARK_ICON_OPACITY = 0.35;

test.describe('<Panel>', () => {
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

  test('a mark button that waits keeps its tint, and only its icon is dimmed', async ({ page }) => {
    const button = page.locator('.panel__button--uncertain');
    await expect(button).toBeDisabled();

    const drawn = await button.evaluate((element) => ({
      button: getComputedStyle(element).opacity,
      icon: getComputedStyle(element.querySelector('.panel__icon')!).opacity,
      tint: getComputedStyle(element).backgroundColor,
    }));

    expect(Number(drawn.button)).toBe(1);
    expect(Number(drawn.icon)).toBeCloseTo(MARK_ICON_OPACITY);
    expect(drawn.tint).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('the cells of a group are one piece: only its two ends are rounded', async ({ page }) => {
    const groups = page.locator('.panel__group');

    const corners = await groups.evaluateAll((found) => found.map((group) => (
      [...group.children].map((cell) => {
        const style = getComputedStyle(cell);

        return [style.borderTopLeftRadius, style.borderTopRightRadius].map(parseFloat);
      })
    )));

    expect(corners.length).toBeGreaterThan(0);

    corners.forEach((cells) => {
      const last = cells.length - 1;

      cells.forEach(([left, right], at) => {
        expect(left! > 0).toBe(at === 0);
        expect(right! > 0).toBe(at === last);
      });
    });
  });
});
