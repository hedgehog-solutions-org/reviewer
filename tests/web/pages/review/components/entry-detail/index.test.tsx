import { screen } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '@typings/history';
import EntryDetailBlock from '@pages/review/components/entry-detail';
import { reviewingAppState } from '../../../../support/app-state';
import renderApp from '../../../../support/render-app';

const labels = (path: string) => `label of ${path}`;
const values = () => null;

const entry = (more: Partial<HistoryEntry> = {}): HistoryEntry => ({
  at: '2026-11-02T10:00:00Z', by: 'Ivan', action: 'changed', ...more,
});

const draw = (shown: HistoryEntry, suggested = false) => renderApp(
  <EntryDetailBlock entry={shown} suggested={suggested} labels={labels} values={values} />,
  { state: reviewingAppState() },
);

describe('what an entry says beyond its row', () => {
  it('says the version', () => {
    const { container } = draw(entry({ version: 4 }));
    expect(container.querySelector('.entry-detail__version')).toHaveTextContent('version 4');
  });

  it('says the moderator\'s note', () => {
    const { container } = draw(entry({ note: 'Wrong name' }));
    expect(container.querySelector('.entry-detail__note')).toHaveTextContent('Wrong name');
  });

  it('shows what the change changed, label, before → after', () => {
    const { container } = draw(entry({ diff: [{ path: 'year', before: 1946, after: 1947 }] }));

    const cells = Array.from(container.querySelector('.entry-detail__diff')!.children)
      .map((cell) => [cell.className, cell.textContent]);

    expect(cells).toEqual([
      ['entry-detail__label', 'label of year'],
      ['entry-detail__value entry-detail__value--before', '1946'],
      ['entry-detail__arrow', '→'],
      ['entry-detail__value entry-detail__value--after', '1947'],
    ]);
  });

  it('a side where the key is absent says so with a dash', () => {
    const { container } = draw(entry({ diff: [{ path: 'year', after: 1947 }] }));

    expect(container.querySelector('.entry-detail__value--before'))
      .toHaveClass('entry-detail__value--absent');

    expect(container.querySelector('.entry-detail__value--before')).toHaveTextContent('—');
  });

  it('draws the doubt marks of the date and the fields, and anything else as plain text', () => {
    const { container } = draw(entry({
      diff: [{ path: 'fields.name', after: '__Ivan__' }, { path: 'scans', after: '__a__' }],
    }));

    expect(container.querySelectorAll('.entry-detail__value--after .mark')).toHaveLength(1);
    expect(screen.getByText('__a__')).toBeInTheDocument();
  });

  it('a suggestion says its diff is what it proposed', () => {
    const { container } = draw(entry({ diff: [{ path: 'year', after: 1947 }] }), true);
    expect(container.querySelector('.entry-detail__proposed')).toHaveTextContent('What it proposed:');
  });

  it('an entry with nothing more draws an empty detail', () => {
    const { container } = draw(entry());
    expect(container.querySelector('.entry-detail')).toBeEmptyDOMElement();
  });

  it('shows the repository\'s words as text, never as markup', () => {
    const { container } = draw(entry({ note: '<b>bold</b>' }));
    expect(container.querySelector('b')).toBeNull();
  });
});
