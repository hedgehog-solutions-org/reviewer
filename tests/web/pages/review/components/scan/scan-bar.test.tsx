import { screen } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import ScanBar from '@pages/review/components/scan/scan-bar';
import { reviewingAppState } from '../../../../support/app-state';
import renderApp from '../../../../support/render-app';
import tipOf from '../../../../support/tips';
import { allElements } from '../../../../support/elements';

const show = (scans: readonly string[], index: number, onShow = vi.fn()) => {
  const result = renderApp(<ScanBar scans={scans} index={index} onShow={onShow} />, {
    state: reviewingAppState(),
  });

  return { ...result, onShow, bar: result.container.querySelector('.scan__bar')! };
};

describe('the scan bar', () => {
  it('is hidden when the record has no scan', () => {
    expect(show([], 0).bar).toHaveAttribute('hidden');
  });

  it('names the scan shown', () => {
    const { bar } = show(['a.jpg'], 0);
    expect(bar).not.toHaveAttribute('hidden');
    expect(bar.querySelector('.scan__id')).toHaveTextContent('a.jpg');
  });

  it('a record with one scan has no page buttons', () => {
    show(['a.jpg'], 0);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('a record with several scans has a numbered button for each', () => {
    show(['a.jpg', 'b.jpg', 'c.jpg'], 1);
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['1', '2', '3']);
  });

  it('the button of the scan shown is marked', () => {
    show(['a.jpg', 'b.jpg'], 1);
    const [first, second] = screen.getAllByRole('button');
    expect(second).toHaveClass('scan__page--on');
    expect(first).not.toHaveClass('scan__page--on');
  });

  it('a button says which scan it is and which keys reach it', () => {
    show(['a.jpg', 'b.jpg'], 0);
    expect(tipOf(allElements('.scan__page')[1]!)).toBe('b.jpg (Alt+2, or Ctrl+← / Ctrl+→)');
  });

  it('pressing a button asks for that scan', async () => {
    const { user, onShow } = show(['a.jpg', 'b.jpg'], 0);
    await user.click(screen.getAllByRole('button')[1]!);
    expect(onShow).toHaveBeenCalledWith(1);
  });
});
