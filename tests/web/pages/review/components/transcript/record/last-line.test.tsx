import { fireEvent } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import { HistoryItem } from '@domain/history';
import type { ItemLine } from '@models/history/item-lines';
import LastLine from '@pages/review/components/transcript/record/last-line';
import { reviewingAppState } from '../../../../../support/app-state';
import { allElements, getElement } from '../../../../../support/elements';
import renderApp from '../../../../../support/render-app';
import tipOf from '../../../../../support/tips';

const TEXT = 'Nov 27, 2026 · changed · Ivan';
const TITLE = 'Last change: Nov 27, 2026 · changed · Ivan';
const NOT_REVIEWED = 'Not reviewed yet';

const line = (more: Partial<ItemLine> = {}): ItemLine => ({
  text: TEXT,
  when: 'Nov 27, 2026',
  what: 'changed',
  who: 'Ivan',
  title: TITLE,
  notReviewed: false,
  reviewTitle: null,
  opens: { item: HistoryItem.Record, id: 'r1' },
  ...more,
});

const draw = (block: string, shown: ItemLine | null) => renderApp(
  <LastLine block={block} line={shown} onOpen={() => {}} />,
  { state: reviewingAppState() },
);

describe('<LastLine>', () => {
  it('says when, what and who in one quiet line, with its meaning as its tip and no address', () => {
    const { container } = draw('record', line());
    expect(getElement('.record__last').textContent).toBe(TEXT);
    expect(tipOf(getElement('.record__last'))).toBe(TITLE);
    expect(getElement('.record__last')).toHaveAccessibleName(TEXT);
    expect(container.textContent).not.toContain('@');
    expect(allElements('button')).toHaveLength(1);
  });

  it('a line waiting for a moderator says so first in its tip', () => {
    draw('part', line({ reviewTitle: NOT_REVIEWED }));
    expect(tipOf(getElement('.part__last'))).toBe(`${NOT_REVIEWED}. ${TITLE}`);
  });

  it('pressing it opens the history of its item', () => {
    const onOpen = vi.fn();
    renderApp(<LastLine block="record" line={line()} onOpen={onOpen} />, { state: reviewingAppState() });
    fireEvent.click(getElement('.record__last'));
    expect(onOpen).toHaveBeenCalledWith({ item: HistoryItem.Record, id: 'r1' });
  });

  it('is hidden when there is none', () => {
    draw('record', null);
    expect(getElement('.record__written')).not.toBeVisible();
  });
});
