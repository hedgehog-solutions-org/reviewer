import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '@typings/history';
import EntryDetailBlock from '@pages/review/components/entry-detail';
import { reviewingAppState } from '../../../../support/app-state';
import { allElements, getElement, queryElement } from '../../../../support/elements';
import renderApp from '../../../../support/render-app';
import { t } from '../../../../support/words';

const NOTE = 'Wrong name';
const MARKUP_NOTE = '<b>bold</b>';
const PLAIN_TEXT = '__a__';
const labels = (path: string) => `label of ${path}`;
const values = () => null;

const entry = (more: Partial<HistoryEntry> = {}): HistoryEntry => ({
  at: '2026-11-02T10:00:00Z', by: 'Ivan', email: 'ivan@example.org', action: 'changed', ...more,
});

const draw = (shown: HistoryEntry, suggested = false) => renderApp(
  <EntryDetailBlock entry={shown} suggested={suggested} labels={labels} values={values} />,
  { state: reviewingAppState() },
);

const cellsOf = (row: number) => allElements('.entry-detail__diff > *')
  .slice(row * 4, row * 4 + 4)
  .map((cell) => [cell.className, cell.textContent]);

describe('<EntryDetailBlock>', () => {
  it('says the version, the moderator\'s note, and what the change changed: label, before → after, a side where the key is absent saying so with a dash', () => {
    draw(entry({
      version: 4,
      note: NOTE,
      diff: [{ path: 'year', before: 1946, after: 1947 }, { path: 'month', after: 5 }],
    }));

    expect(getElement('.entry-detail__version').textContent).toBe(t('historyVersion', { version: 4 }));
    expect(getElement('.entry-detail__note').textContent).toBe(NOTE);

    expect(cellsOf(0)).toEqual([
      ['entry-detail__label', labels('year')],
      ['entry-detail__value entry-detail__value--before', '1946'],
      ['entry-detail__arrow', '→'],
      ['entry-detail__value entry-detail__value--after', '1947'],
    ]);

    expect(cellsOf(1)).toEqual([
      ['entry-detail__label', labels('month')],
      ['entry-detail__value entry-detail__value--before entry-detail__value--absent', '—'],
      ['entry-detail__arrow', '→'],
      ['entry-detail__value entry-detail__value--after', '5'],
    ]);
  });

  it('draws the doubt marks of the date and the fields, and anything else as plain text', () => {
    draw(entry({
      diff: [{ path: 'fields.name', after: '__Ivan__' }, { path: 'scans', after: PLAIN_TEXT }],
    }));

    expect(allElements('.entry-detail__value--after .mark')).toHaveLength(1);
    const [, plain] = allElements('.entry-detail__value--after');
    expect(plain?.textContent).toBe(PLAIN_TEXT);
  });

  it('a suggestion says its diff is what it proposed', () => {
    draw(entry({ diff: [{ path: 'year', after: 1947 }] }), true);
    expect(getElement('.entry-detail__proposed').textContent).toBe(t('historyProposed'));
  });

  it('an entry with nothing more draws an empty detail', () => {
    draw(entry());
    expect(getElement('.entry-detail')).toBeEmptyDOMElement();
  });

  it('shows the repository\'s words as text, never as markup', () => {
    const { container } = draw(entry({ note: MARKUP_NOTE }));
    expect(queryElement('b', container)).toBeNull();
  });
});
