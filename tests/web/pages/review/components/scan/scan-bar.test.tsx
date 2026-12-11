import {
  describe, expect, it, vi,
} from 'vitest';
import ScanBar from '@pages/review/components/scan/scan-bar';
import { reviewingAppState } from '../../../../support/app-state';
import renderApp from '../../../../support/render-app';
import tipOf from '../../../../support/tips';
import { allElements, getElement, queryElement } from '../../../../support/elements';
import { t } from '../../../../support/words';

const SCAN = 'a.jpg';

const show = (scans: readonly string[], index: number, onShow = vi.fn()) => {
  const result = renderApp(<ScanBar scans={scans} index={index} onShow={onShow} />, {
    state: reviewingAppState(),
  });

  return { ...result, onShow, bar: getElement('.scan__bar') };
};

describe('<ScanBar>', () => {
  it('is hidden when the record has no scan', () => {
    expect(show([], 0).bar).toHaveAttribute('hidden');
  });

  it('names the scan shown, and a record with one scan has no page buttons', () => {
    const { bar } = show([SCAN], 0);
    expect(bar).not.toHaveAttribute('hidden');
    expect(getElement('.scan__id', bar).textContent).toBe(SCAN);
    expect(queryElement('.scan__page')).toBeNull();
  });

  it('a record with several scans has a numbered button for each, the scan shown marked, and pressing one asks for that scan', async () => {
    const { user, onShow } = show(['a.jpg', 'b.jpg', 'c.jpg'], 1);
    const pages = allElements('.scan__page');
    expect(pages.map((button) => button.textContent)).toEqual(['1', '2', '3']);
    expect(pages[1]).toHaveClass('scan__page--on');
    expect(pages[0]).not.toHaveClass('scan__page--on');
    expect(pages[2]).not.toHaveClass('scan__page--on');
    expect(tipOf(pages[2]!)).toBe(t('scanTitle', { id: 'c.jpg', n: 3 }));
    await user.click(pages[2]!);
    expect(onShow).toHaveBeenCalledWith(2);
  });
});
