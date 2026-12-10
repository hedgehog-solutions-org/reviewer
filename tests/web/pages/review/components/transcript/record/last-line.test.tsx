import { fireEvent, screen } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import { HistoryItem } from '@domain/history';
import type { ItemLine } from '@models/history/item-lines';
import LastLine from '@pages/review/components/transcript/record/last-line';
import { reviewingAppState } from '../../../../../support/app-state';
import renderApp from '../../../../../support/render-app';
import tipOf from '../../../../../support/tips';

const line = (more: Partial<ItemLine> = {}): ItemLine => ({
  text: 'Nov 27, 2026 · changed · Ivan',
  when: 'Nov 27, 2026',
  what: 'changed',
  who: 'Ivan',
  title: 'Last change: Nov 27, 2026 · changed · Ivan',
  notReviewed: false,
  reviewTitle: null,
  opens: { item: HistoryItem.Record, id: 'r1' },
  ...more,
});

const draw = (block: string, shown: ItemLine | null) => renderApp(
  <LastLine block={block} line={shown} onOpen={() => {}} />,
  { state: reviewingAppState() },
);

describe('an item\'s last line in the repository', () => {
  it('says when, what and who in one quiet line, with its meaning as its tip', () => {
    draw('record', line());
    const text = screen.getByRole('button', { name: 'Nov 27, 2026 · changed · Ivan' });
    expect(text).toHaveClass('record__last');
    expect(tipOf(text)).toBe('Last change: Nov 27, 2026 · changed · Ivan');
  });

  it('a line waiting for a moderator says so first in its tip', () => {
    draw('part', line({ reviewTitle: 'Not reviewed yet' }));

    expect(tipOf(screen.getByRole('button', { name: /changed · Ivan/ })))
      .toBe('Not reviewed yet. Last change: Nov 27, 2026 · changed · Ivan');
  });

  it('shows no address: addresses are for the history and the log alone', () => {
    const { container } = draw('record', line());
    expect(container.textContent).not.toContain('@');
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('pressing it opens the history of its item', () => {
    const onOpen = vi.fn();
    renderApp(<LastLine block="record" line={line()} onOpen={onOpen} />, { state: reviewingAppState() });
    fireEvent.click(screen.getByRole('button', { name: 'Nov 27, 2026 · changed · Ivan' }));
    expect(onOpen).toHaveBeenCalledWith({ item: HistoryItem.Record, id: 'r1' });
  });

  it('is hidden when there is none', () => {
    const { container } = draw('record', null);
    expect(container.querySelector('.record__written')).not.toBeVisible();
  });
});
