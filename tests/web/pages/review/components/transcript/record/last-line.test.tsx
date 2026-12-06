import { fireEvent, screen } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import { HistoryItem } from '@domain/history';
import type { ItemLine } from '@models/history/item-lines';
import LastLine from '@pages/review/components/transcript/record/last-line';
import { reviewing } from '../../../../../support/app-state';
import renderApp from '../../../../../support/render-app';

const line = (more: Partial<ItemLine> = {}): ItemLine => ({
  text: 'Nov 27, 2026 · changed · Ivan',
  when: 'Nov 27, 2026',
  what: 'changed',
  who: 'Ivan',
  email: 'ivan.petrenko@example.org',
  shortEmail: 'ivan.p…@example.org',
  title: 'Last change: Nov 27, 2026 · changed · Ivan',
  notReviewed: false,
  reviewTitle: null,
  opens: { item: HistoryItem.Record, id: 'r1' },
  ...more,
});

const draw = (block: string, shown: ItemLine | null) => renderApp(
  <LastLine block={block} line={shown} onOpen={() => {}} />,
  { state: reviewing() },
);

describe('an item\'s last line in the repository', () => {
  it('says when, what and who in one quiet line, with its meaning as the title', () => {
    draw('record', line());
    const text = screen.getByRole('button', { name: 'Nov 27, 2026 · changed · Ivan' });
    expect(text).toHaveClass('record__last');
    expect(text).toHaveAttribute('title', 'Last change: Nov 27, 2026 · changed · Ivan');
  });

  it('a line waiting for a moderator says so first in its title', () => {
    draw('part', line({ reviewTitle: 'Not reviewed yet' }));

    expect(screen.getByRole('button', { name: /changed · Ivan/ }))
      .toHaveAttribute('title', 'Not reviewed yet. Last change: Nov 27, 2026 · changed · Ivan');
  });

  it('the author\'s address is beside it, shortened', () => {
    draw('record', line());
    const email = screen.getByRole('button', { name: /…@example\.org$/ });
    expect(email).toHaveClass('record__email');
    expect(email).toHaveAttribute('title', 'ivan.petrenko@example.org');
  });

  it('a line with no address has none beside it', () => {
    const { container } = draw('record', line({ email: null, shortEmail: null }));
    expect(container.querySelector('.record__email')).toBeNull();
  });

  it('pressing it opens the history of its item', () => {
    const onOpen = vi.fn();
    renderApp(<LastLine block="record" line={line()} onOpen={onOpen} />, { state: reviewing() });
    fireEvent.click(screen.getByRole('button', { name: 'Nov 27, 2026 · changed · Ivan' }));
    expect(onOpen).toHaveBeenCalledWith({ item: HistoryItem.Record, id: 'r1' });
  });

  it('is hidden when there is none', () => {
    const { container } = draw('record', null);
    expect(container.querySelector('.record__written')).not.toBeVisible();
  });
});
