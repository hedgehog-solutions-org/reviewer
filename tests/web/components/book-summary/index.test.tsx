import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import {
  type SummaryLines, SummarySize, SummaryTone,
} from '@models/search/book-summary-text';
import BookSummary from '@components/book-summary';
import { allElements, getElement } from '../../support/elements';

const TITLE = 'Тестова книга';
const ARCHIVE = 'Домоткань';
const YEAR = '1946';
const RECORDS = '2 records';
const ACCEPTED = '1 of 2 accepted';
const MARKUP = '<b>bold</b>';

const plain = (text: string) => ({ text, tone: SummaryTone.Plain });

const SUMMARY: SummaryLines = {
  title: TITLE,
  lines: [
    { size: SummarySize.Normal, pieces: [plain(ARCHIVE), plain(YEAR)] },
    {
      size: SummarySize.Small,
      pieces: [plain(RECORDS), { text: ACCEPTED, tone: SummaryTone.Unreviewed }],
    },
  ],
};

const show = (summary: SummaryLines) => render(<BookSummary summary={summary} />);

describe('<BookSummary>', () => {
  it('shows the title, then each line in its size, its pieces joined by a dot', () => {
    show(SUMMARY);
    expect(getElement('.book-summary__title').textContent).toBe(TITLE);
    const lines = allElements('.book-summary__line');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveClass('book-summary__line--normal');
    expect(lines[0]?.textContent).toBe(`${ARCHIVE} · ${YEAR}`);
    expect(lines[1]).toHaveClass('book-summary__line--small');
  });

  it('marks how far the book is reviewed in its tone', () => {
    show(SUMMARY);
    const status = getElement('.book-summary__status');
    expect(status).toHaveClass('book-summary__status--unreviewed');
    expect(status.textContent).toBe(ACCEPTED);
  });

  it('leaves out a line with nothing in it', () => {
    show({ title: TITLE, lines: [{ size: SummarySize.Normal, pieces: [] }] });
    expect(allElements('.book-summary__line')).toEqual([]);
  });

  it('shows what the repository says as text, never as markup', () => {
    show({ title: MARKUP, lines: [] });
    const title = getElement('.book-summary__title');
    expect(title.querySelector('b')).toBeNull();
    expect(title.textContent).toBe(MARKUP);
  });
});
