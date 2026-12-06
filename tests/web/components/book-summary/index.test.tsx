import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import {
  type SummaryLines, SummarySize, SummaryTone,
} from '@models/search/book-summary-text';
import BookSummary from '@components/book-summary';

const plain = (text: string) => ({ text, tone: SummaryTone.Plain });

const SUMMARY: SummaryLines = {
  title: 'Тестова книга',
  lines: [
    { size: SummarySize.Normal, pieces: [plain('Домоткань'), plain('1946')] },
    {
      size: SummarySize.Small,
      pieces: [plain('2 records'), { text: '1 of 2 accepted', tone: SummaryTone.Unreviewed }],
    },
  ],
};

const show = (summary: SummaryLines) => render(<BookSummary summary={summary} />).container;

describe('a book in a list', () => {
  it('shows its title', () => {
    const root = show(SUMMARY);
    expect(root.querySelector('.book-summary__title')).toHaveTextContent('Тестова книга');
  });

  it('shows each line in its size, its pieces joined by a dot', () => {
    const root = show(SUMMARY);
    const lines = root.querySelectorAll('.book-summary__line');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveClass('book-summary__line--normal');
    expect(lines[0]).toHaveTextContent('Домоткань · 1946');
    expect(lines[1]).toHaveClass('book-summary__line--small');
  });

  it('marks how far the book is reviewed in its tone', () => {
    const root = show(SUMMARY);
    const status = root.querySelector('.book-summary__status');
    expect(status).toHaveClass('book-summary__status--unreviewed');
    expect(status).toHaveTextContent('1 of 2 accepted');
  });

  it('leaves out a line with nothing in it', () => {
    const root = show({ title: 'T', lines: [{ size: SummarySize.Normal, pieces: [] }] });
    expect(root.querySelector('.book-summary__line')).toBeNull();
  });

  it('shows what the repository says as text, never as markup', () => {
    const root = show({ title: '<b>bold</b>', lines: [] });
    expect(root.querySelector('b')).toBeNull();
    expect(root.querySelector('.book-summary__title')).toHaveTextContent('<b>bold</b>');
  });
});
