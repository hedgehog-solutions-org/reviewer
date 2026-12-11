import type { Page } from '@playwright/test';
import { closeFolder, openFixture } from './fixture-book';
import { expect, test } from './repository-guard';

const HALF = 0.5;

test.describe('<ReviewPage>', () => {
  test.beforeEach(async ({ request, page }) => {
    await openFixture(request);
    const reset = await request.put('/api/settings', { data: { split: HALF } });
    expect(reset.ok()).toBe(true);
    await page.goto('/');
  });

  test.afterEach(async ({ request }) => {
    expect((await request.put('/api/settings', { data: { split: HALF } })).ok()).toBe(true);
    await closeFolder(request);
  });

  const boxOf = async (page: Page, selector: string) => {
    const box = await page.locator(selector).boundingBox();
    expect(box, `${selector} is on the page`).not.toBeNull();

    return box!;
  };

  const centreOf = (box: { x: number; y: number; width: number; height: number }) => ({
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  });

  test('the scan zooms at the pointer and pans when dragged', async ({ page }) => {
    const image = page.locator('.scan__image');
    await expect(image).toBeVisible();
    await expect.poll(async () => (await boxOf(page, '.scan__image')).width).toBeGreaterThan(8);
    const before = await boxOf(page, '.scan__image');
    const pointer = { x: before.x + before.width / 4, y: before.y + before.height / 4 };

    await page.mouse.move(pointer.x, pointer.y);
    // WHY: the fixture's scan is tiny and fitted past the zoom limit, so only zooming out works.
    await page.mouse.wheel(0, 300);

    await expect.poll(async () => (await boxOf(page, '.scan__image')).width)
      .toBeLessThan(before.width);

    const zoomed = await boxOf(page, '.scan__image');

    const under = (box: typeof before) => ({
      x: (pointer.x - box.x) / box.width,
      y: (pointer.y - box.y) / box.height,
    });

    expect(under(zoomed).x).toBeCloseTo(under(before).x, 1);
    expect(under(zoomed).y).toBeCloseTo(under(before).y, 1);

    const grab = centreOf(await boxOf(page, '.scan'));
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x + 40, grab.y + 25, { steps: 4 });
    await expect(page.locator('.scan')).toHaveClass(/scan--dragging/);
    await page.mouse.up();
    await expect(page.locator('.scan')).not.toHaveClass(/scan--dragging/);
    const panned = await boxOf(page, '.scan__image');
    expect(panned.x - zoomed.x).toBeCloseTo(40, 0);
    expect(panned.y - zoomed.y).toBeCloseTo(25, 0);
    expect(panned.width).toBeCloseTo(zoomed.width, 1);
  });

  test(
    'dragging the divider changes the split and it is remembered after a reload',
    async ({ page }) => {
      await expect(page.locator('.panes__divider')).toBeVisible();
      const before = await boxOf(page, '.scan');
      const grab = centreOf(await boxOf(page, '.panes__divider'));

      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      await page.mouse.move(grab.x + 120, grab.y, { steps: 6 });

      const saving = page.waitForResponse((response) => (
        response.url().endsWith('/api/settings') && response.request().method() === 'PUT'
      ));

      await page.mouse.up();
      await saving;
      const dragged = await boxOf(page, '.scan');
      expect(dragged.width).toBeCloseTo(before.width + 120, 0);

      await page.reload();
      await expect(page.locator('.panes__divider')).toBeVisible();
      const after = await boxOf(page, '.scan');
      expect(after.width).toBeCloseTo(dragged.width, -1);
    },
  );
});
