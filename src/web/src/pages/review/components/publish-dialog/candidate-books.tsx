import { useMemo } from 'preact/hooks';
import BookSummary from '@components/book-summary';
import { usePublish } from '@contexts/publish';
import type { PublishQuestion } from '@typings/publish-context';
import { useTranslator } from '@i18n/provider';
import BookSummaryText from '@models/search/book-summary-text';

const CandidateBooks = ({ question }: { question: PublishQuestion }) => {
  const i18n = useTranslator();
  const { adopt } = usePublish();
  const summaries = useMemo(() => new BookSummaryText(i18n), [i18n]);
  const { books, adoptable, busy } = question;

  return (
    <ul className="publish__books" hidden={books.length === 0}>
      {books.map((book) => (
        <li key={book.id} className="publish__book">
          <BookSummary summary={summaries.candidate(book)} />
          {adoptable && (
            <button
              className="publish__adopt"
              type="button"
              disabled={busy}
              onClick={() => adopt(book.id)}
            >
              {i18n.t('publishAdopt')}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
};

export default CandidateBooks;
